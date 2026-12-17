-- Migration 0006 (NEXT RELEASE, not applied yet; 0005 is password_reset): drops the old fixed-role columns
-- that 0003 made nullable and stopped reading, and the "Ask to join" tables that invite-only
-- registration retired (org_domains, org_join_requests). It lives outside packages/db/drizzle on purpose, so `npm run db:migrate`
-- doesn't apply it: until it runs, the previous release can still be rolled back.
--
-- When the release after "employee accounts and roles" ships:
--   1. remove `role` from orgMembers and orgInvitations in packages/db/src/schema.ts, and the legacy
--      `role` fields from MembershipDto, MeResponse and MemberDto in @dmeet/contracts; remove the
--      orgDomains and orgJoinRequests tables from the schema, and their clean-up in the worker's retention.ts;
--   2. run `npm run db:generate -- --name drop_legacy_roles` and check that it matches this file;
--   3. delete this file.
ALTER TABLE "org_members" DROP COLUMN "role";--> statement-breakpoint
ALTER TABLE "org_invitations" DROP COLUMN "role";--> statement-breakpoint
DROP TABLE "org_join_requests";--> statement-breakpoint
DROP TABLE "org_domains";
