CREATE TABLE "meeting_invitees" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"meeting_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid,
	"email" "citext" NOT NULL,
	"added_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_domains" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"domain" "citext" NOT NULL,
	"join_mode" text DEFAULT 'request' NOT NULL,
	"verified_at" timestamp with time zone,
	"verification_token" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_join_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"role_id" uuid,
	"decided_by_user_id" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_roles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"key" text,
	"name" text NOT NULL,
	"description" text,
	"permissions" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "org_invitations" ALTER COLUMN "role" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "org_members" ALTER COLUMN "role" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "org_invitations" ADD COLUMN "role_id" uuid;--> statement-breakpoint
ALTER TABLE "org_members" ADD COLUMN "role_id" uuid;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "owner_user_id" uuid;--> statement-breakpoint
ALTER TABLE "meeting_invitees" ADD CONSTRAINT "meeting_invitees_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_invitees" ADD CONSTRAINT "meeting_invitees_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_domains" ADD CONSTRAINT "org_domains_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_join_requests" ADD CONSTRAINT "org_join_requests_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_join_requests" ADD CONSTRAINT "org_join_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_roles" ADD CONSTRAINT "org_roles_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "meeting_invitees_meeting_email_uq" ON "meeting_invitees" USING btree ("meeting_id","email");--> statement-breakpoint
CREATE INDEX "meeting_invitees_user_idx" ON "meeting_invitees" USING btree ("user_id","meeting_id") WHERE user_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "meeting_invitees_email_idx" ON "meeting_invitees" USING btree ("email") WHERE user_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "org_domains_org_domain_uq" ON "org_domains" USING btree ("org_id","domain");--> statement-breakpoint
CREATE INDEX "org_domains_domain_idx" ON "org_domains" USING btree ("domain");--> statement-breakpoint
CREATE UNIQUE INDEX "org_join_requests_pending_uq" ON "org_join_requests" USING btree ("org_id","user_id") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "org_join_requests_org_status_idx" ON "org_join_requests" USING btree ("org_id","status","created_at");--> statement-breakpoint
CREATE INDEX "org_join_requests_user_idx" ON "org_join_requests" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "org_join_requests_decided_idx" ON "org_join_requests" USING btree ("decided_at");--> statement-breakpoint
CREATE UNIQUE INDEX "org_roles_key_uq" ON "org_roles" USING btree ("org_id","key") WHERE key IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "org_roles_name_uq" ON "org_roles" USING btree ("org_id",lower("name"));--> statement-breakpoint
ALTER TABLE "org_invitations" ADD CONSTRAINT "org_invitations_role_id_org_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."org_roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_role_id_org_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."org_roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_hosts_user_idx" ON "meeting_hosts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "org_members_role_idx" ON "org_members" USING btree ("role_id");--> statement-breakpoint
CREATE INDEX "organizations_owner_idx" ON "organizations" USING btree ("owner_user_id");--> statement-breakpoint
-- Backfill (docs/designs/employee-accounts-and-roles.md, "Migration 0003 backfill"). Every statement
-- only fills what is still empty, so running it again changes nothing.
-- 1. Built-in roles for every company: Admin (its permissions are computed in code) and Employee
--    (today's "member" permissions, so nobody's access changes).
INSERT INTO org_roles (org_id, key, name, permissions)
SELECT o.id, r.key, r.name, r.permissions
FROM organizations o
CROSS JOIN (VALUES
  ('admin', 'Admin', '{}'::text[]),
  ('employee', 'Employee', ARRAY['meetings.create', 'insights.view_own', 'members.view']::text[])
) AS r(key, name, permissions)
WHERE o.type = 'company'
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- 2. A custom "Guest" role with no permissions where a company has guests (members or pending
--    invitations). New companies don't get one.
INSERT INTO org_roles (org_id, key, name, permissions)
SELECT DISTINCT o.id, NULL::text, 'Guest', '{}'::text[]
FROM organizations o
WHERE o.type = 'company'
  AND (EXISTS (SELECT 1 FROM org_members m WHERE m.org_id = o.id AND m.role = 'guest')
    OR EXISTS (SELECT 1 FROM org_invitations i WHERE i.org_id = o.id AND i.role = 'guest' AND i.status = 'pending'))
  AND NOT EXISTS (SELECT 1 FROM org_roles r WHERE r.org_id = o.id AND lower(r.name) = 'guest')
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- 3. One owner seat per company, chosen by rule: the active owner who created it, else the earliest
--    active owner, else the earliest active admin, else the earliest active member, else none
--    (recovered by DMeet support). A company whose seat wasn't simply its only owner gets an audit row.
WITH owners AS (
  SELECT org_id, array_agg(user_id ORDER BY joined_at, id) AS user_ids, count(*) FILTER (WHERE status = 'active') AS active_count
  FROM org_members
  WHERE role = 'owner'
  GROUP BY org_id
), chosen AS (
  SELECT DISTINCT ON (m.org_id) m.org_id, m.user_id,
    CASE
      WHEN m.role = 'owner' AND m.user_id = o.created_by_user_id THEN 'creator_owner'
      WHEN m.role = 'owner' THEN 'earliest_owner'
      WHEN m.role = 'admin' THEN 'earliest_admin'
      ELSE 'earliest_member'
    END AS rule
  FROM org_members m
  JOIN organizations o ON o.id = m.org_id
  WHERE o.type = 'company' AND o.owner_user_id IS NULL AND m.status = 'active'
  ORDER BY m.org_id,
    CASE WHEN m.role = 'owner' AND m.user_id = o.created_by_user_id THEN 1 WHEN m.role = 'owner' THEN 2 WHEN m.role = 'admin' THEN 3 ELSE 4 END,
    m.joined_at, m.id
), seated AS (
  UPDATE organizations o SET owner_user_id = c.user_id
  FROM chosen c
  WHERE o.id = c.org_id AND o.owner_user_id IS NULL
  RETURNING o.id
)
INSERT INTO audit_logs (org_id, actor_type, action, target_type, target_id, metadata)
SELECT c.org_id, 'system', 'org.owner_assigned', 'user', c.user_id::text,
  jsonb_build_object('source', 'migration_0003', 'rule', c.rule, 'formerOwnerUserIds', to_jsonb(coalesce(ow.user_ids, '{}'::uuid[])))
FROM chosen c
JOIN seated s ON s.id = c.org_id
LEFT JOIN owners ow ON ow.org_id = c.org_id
WHERE NOT (c.rule IN ('creator_owner', 'earliest_owner') AND coalesce(ow.active_count, 0) = 1 AND cardinality(ow.user_ids) = 1);--> statement-breakpoint
-- Personal workspaces: their person.
UPDATE organizations o SET owner_user_id = u.id
FROM users u
WHERE u.personal_org_id = o.id AND o.type = 'personal' AND o.owner_user_id IS NULL;--> statement-breakpoint
-- 4. Members' roles: owner and admin → Admin (the seat holder too, so after a transfer they're simply
--    an admin), member → Employee, guest → Guest. Personal workspace members keep no role.
UPDATE org_members m SET role_id = r.id
FROM organizations o, org_roles r
WHERE o.id = m.org_id AND o.type = 'company' AND m.role_id IS NULL AND r.org_id = m.org_id
  AND ((m.role IN ('owner', 'admin') AND r.key = 'admin')
    OR (m.role = 'member' AND r.key = 'employee')
    OR (m.role = 'guest' AND r.key IS NULL AND lower(r.name) = 'guest'));--> statement-breakpoint
-- 5. Invitations: the same mapping (a pending owner invitation becomes Admin).
UPDATE org_invitations i SET role_id = r.id
FROM org_roles r
WHERE i.role_id IS NULL AND r.org_id = i.org_id
  AND ((i.role IN ('owner', 'admin') AND r.key = 'admin')
    OR (i.role = 'member' AND r.key = 'employee')
    OR (i.role = 'guest' AND r.key IS NULL AND lower(r.name) = 'guest'));--> statement-breakpoint
-- 6. DMeet staff: the platform role is now called platform_admin (superadmin meant two things).
UPDATE users SET platform_role = 'platform_admin' WHERE platform_role = 'superadmin';
