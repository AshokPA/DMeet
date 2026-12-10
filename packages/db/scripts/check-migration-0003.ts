/**
 * Checks migration 0003 (roles, owner seat, invitees) on a scratch database: loads a fixture with the
 * awkward cases (two owners with the creator deactivated, an admins-only company, a guest, a pending
 * owner invitation, a platform admin, a personal workspace), runs 0003, runs its backfill a second
 * time, and asserts the result and that the second run changed nothing. Run by hand, not in CI:
 *
 *   wsl -d Ubuntu -u postgres -- psql -c "CREATE DATABASE dmeet_mcheck OWNER dmeet"
 *   npx tsx packages/db/scripts/check-migration-0003.ts postgres://dmeet:dmeet@localhost:5432/dmeet_mcheck
 *
 * It wipes the scratch database's public schema, so it refuses a database called "dmeet".
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const url = process.argv[2];
if (!url || /\/dmeet(\?|$)/.test(url)) {
  console.error('Usage: check-migration-0003 <scratch database url> (never the real "dmeet" database)');
  process.exit(1);
}
const folder = fileURLToPath(new URL('../drizzle/', import.meta.url));
const statements = (file: string) =>
  fs
    .readFileSync(folder + file, 'utf8')
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean);

const sql = postgres(url, { max: 1, onnotice: () => undefined });
const run = async (list: string[]) => {
  for (const s of list) await sql.unsafe(s);
};

try {
  await sql.unsafe('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; CREATE EXTENSION IF NOT EXISTS citext;');
  for (const f of ['0000_init.sql', '0001_retention_indexes.sql', '0002_personal_room.sql']) await run(statements(f));

  // ---------------------------------------------------------------- fixture (as the old code wrote it)
  const u = async (email: string, platformRole = 'none') =>
    (await sql`insert into users (email, display_name, platform_role) values (${email}, ${email.split('@')[0]!}, ${platformRole}) returning id`)[0]!.id as string;
  const creator = await u('creator@a.test');
  const owner2 = await u('owner2@a.test');
  const member = await u('member@a.test');
  const guest = await u('guest@a.test');
  const adminB1 = await u('admin1@b.test');
  const adminB2 = await u('admin2@b.test');
  const soloC = await u('solo@c.test');
  const staff = await u('staff@dmeet.test', 'superadmin');
  const org = async (name: string, by: string | null, type = 'company') =>
    (await sql`insert into organizations (type, name, slug, created_by_user_id) values (${type}, ${name}, ${name.toLowerCase().replace(/\W/g, '-')}, ${by}) returning id`)[0]!
      .id as string;
  const A = await org('Acme', creator);
  const B = await org('Beta', null);
  const C = await org('Gamma', soloC);
  const P = await org('Member workspace', member, 'personal');
  await sql`update users set personal_org_id = ${P} where id = ${member}`;
  const join = (orgId: string, userId: string, role: string, at: string, status = 'active') =>
    sql`insert into org_members (org_id, user_id, role, source, status, joined_at) values (${orgId}, ${userId}, ${role}, 'signup', ${status}, ${at}::timestamptz)`;
  await join(A, creator, 'owner', '2026-01-01T00:00:00Z', 'deactivated');
  await join(A, owner2, 'owner', '2026-01-02T00:00:00Z');
  await join(A, member, 'member', '2026-01-03T00:00:00Z');
  await join(A, guest, 'guest', '2026-01-04T00:00:00Z');
  await join(B, adminB2, 'admin', '2026-01-06T00:00:00Z');
  await join(B, adminB1, 'admin', '2026-01-05T00:00:00Z');
  await join(C, soloC, 'owner', '2026-01-07T00:00:00Z');
  await join(P, member, 'owner', '2026-01-03T00:00:00Z');
  await sql`insert into org_invitations (org_id, email, role, token_hash, expires_at) values (${A}, 'boss@a.test', 'owner', 'h1', now() + interval '7 days')`;

  // ---------------------------------------------------------------- 0003, then its backfill again
  const all = statements('0003_roles_owner_invitees.sql');
  const backfillStart = all.findIndex((s) => s.includes('-- Backfill'));
  assert.ok(backfillStart > 0, 'the backfill section is marked');
  await run(all);
  const snapshot = async () =>
    JSON.stringify([
      await sql`select org_id, key, name, permissions from org_roles order by org_id, name`,
      await sql`select id, owner_user_id from organizations order by id`,
      await sql`select id, role_id from org_members order by id`,
      await sql`select id, role_id from org_invitations order by id`,
      await sql`select count(*)::int as n from audit_logs`,
      await sql`select id, platform_role from users order by id`,
    ]);
  const first = await snapshot();
  await run(all.slice(backfillStart));
  assert.equal(await snapshot(), first, 'a second run of the backfill changes nothing');

  // ---------------------------------------------------------------- the result
  const ownerOf = async (id: string) => (await sql`select owner_user_id from organizations where id = ${id}`)[0]!.owner_user_id as string | null;
  assert.equal(await ownerOf(A), owner2, 'two owners, creator deactivated: the earliest active owner');
  assert.equal(await ownerOf(B), adminB1, 'admins only: the earliest admin');
  assert.equal(await ownerOf(C), soloC, 'one owner who created it');
  assert.equal(await ownerOf(P), member, 'a personal workspace: its person');

  const audits = await sql`select org_id, target_id, metadata from audit_logs where action = 'org.owner_assigned' order by org_id`;
  assert.equal(audits.length, 2, 'audit rows only where the seat was chosen by rule');
  const auditA = audits.find((a) => a.org_id === A)!;
  assert.equal(auditA.metadata.rule, 'earliest_owner');
  assert.deepEqual(auditA.metadata.formerOwnerUserIds, [creator, owner2]);
  assert.equal(audits.find((a) => a.org_id === B)!.metadata.rule, 'earliest_admin');

  const roleOf = async (orgId: string, userId: string) =>
    (await sql`select r.key, r.name from org_members m left join org_roles r on r.id = m.role_id where m.org_id = ${orgId} and m.user_id = ${userId}`)[0]!;
  assert.equal((await roleOf(A, creator)).key, 'admin');
  assert.equal((await roleOf(A, owner2)).key, 'admin');
  assert.equal((await roleOf(A, member)).key, 'employee');
  assert.deepEqual({ ...(await roleOf(A, guest)) }, { key: null, name: 'Guest' });
  assert.equal((await roleOf(B, adminB2)).key, 'admin');
  assert.equal((await roleOf(P, member)).key, null, 'no role in a personal workspace');
  const guestRoles = await sql`select org_id from org_roles where name = 'Guest'`;
  assert.deepEqual(
    guestRoles.map((r) => r.org_id),
    [A],
    'a Guest role only where there were guests',
  );
  const employee = await sql`select permissions from org_roles where org_id = ${C} and key = 'employee'`;
  assert.deepEqual(employee[0]!.permissions, ['meetings.create', 'insights.view_own', 'members.view']);
  const invitation = await sql`select r.key from org_invitations i join org_roles r on r.id = i.role_id where i.email = 'boss@a.test'`;
  assert.equal(invitation[0]!.key, 'admin', 'a pending owner invitation becomes Admin');
  assert.equal((await sql`select platform_role from users where id = ${staff}`)[0]!.platform_role, 'platform_admin');
  console.log('Migration 0003 check passed: owner seats, audit rows, role ids, platform_admin, and a second run changed nothing.');
} catch (err) {
  console.error('Migration 0003 check FAILED:', err);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
