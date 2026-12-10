ALTER TABLE "org_invitations" ADD COLUMN "invited_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "org_invitations" ADD COLUMN "grants_owner" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "org_invitations_owner_pending_uq" ON "org_invitations" USING btree ("org_id") WHERE status = 'pending' and grants_owner;--> statement-breakpoint
-- Invitations now last 48 hours: no older 7-day link outlives the new rule, and none dies the moment this ships.
UPDATE "org_invitations" SET "expires_at" = least("expires_at", now() + interval '48 hours') WHERE "status" = 'pending';
