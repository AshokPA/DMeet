CREATE UNIQUE INDEX "meetings_personal_room_uq" ON "meetings" USING btree ("owner_user_id") WHERE type = 'personal_room';--> statement-breakpoint
CREATE INDEX "meetings_updated_idx" ON "meetings" USING btree ("updated_at");--> statement-breakpoint
-- Every account gets a personal workspace (its personal room lives there). Until now only people who
-- signed up without a company had one. One statement, and a no-op on a second run. It doesn't touch
-- last_active_org_id, so nobody's portal switches company.
WITH missing AS (
  SELECT id AS user_id, display_name, uuidv7() AS org_id
  FROM users
  WHERE personal_org_id IS NULL AND deleted_at IS NULL
), new_orgs AS (
  INSERT INTO organizations (id, type, name, slug, created_by_user_id)
  SELECT org_id, 'personal', display_name || '''s workspace', 'ws-' || substr(md5(random()::text || user_id::text), 1, 10), user_id
  FROM missing
  RETURNING id
), new_members AS (
  INSERT INTO org_members (org_id, user_id, role, source)
  SELECT org_id, user_id, 'owner', 'signup'
  FROM missing
  RETURNING id
)
UPDATE users SET personal_org_id = missing.org_id
FROM missing
WHERE users.id = missing.user_id;
