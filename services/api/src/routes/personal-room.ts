import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { PERSONAL_ROOM_DEFAULTS, personalRoomQuery, regenerateCodeSchema, updatePersonalRoomSchema, type MeetingDto } from '@dmeet/contracts';
import { meetings, type Db } from '@dmeet/db';
import type { Deps } from '../app.js';
import { audit } from '../lib/audit.js';
import { requireAuth, type AuthContext } from '../lib/auth.js';
import { meetingCode } from '../lib/crypto.js';
import { MEETING_CODE_NOT_CREATED, PERSONAL_ROOM_NOT_FOUND } from '@dmeet/core/errors';
import { ApiError, parse } from '../lib/errors.js';
import { toDtos } from '../lib/meeting-dto.js';
import { conflict, editMetadata, insertWithCode, sameVersion, saveMeetingChanges } from '../lib/meeting-update.js';
import { ensurePersonalWorkspace, type Tx } from '../lib/personal-workspace.js';
import { publish, publishTombstone, type MeetingRow } from '../lib/policy.js';

const isRoomOf = (userId: string) => and(eq(meetings.ownerUserId, userId), eq(meetings.type, 'personal_room'));

async function findRoom(db: Db | Tx, userId: string): Promise<MeetingRow | undefined> {
  const [room] = await db.select().from(meetings).where(isRoomOf(userId));
  return room;
}

/**
 * Each person's one personal room, with a fixed link. It lives in their personal workspace, so it is
 * the same room whichever company is active, and company admins never see or manage it.
 */
export async function personalRoomRoutes(app: FastifyInstance, deps: Deps) {
  const { db } = deps;
  const dto = async (auth: AuthContext, room: MeetingRow): Promise<MeetingDto> => (await toDtos(db, auth, [room]))[0]!;

  async function loadRoom(auth: AuthContext) {
    const room = await findRoom(db, auth.user.id);
    if (!room) throw new ApiError(PERSONAL_ROOM_NOT_FOUND);
    return { auth, room };
  }

  /** Get or create. `?title=` (localized by the app) is used only when the room is created. */
  app.get<{ Querystring: Record<string, string> }>('/me/personal-room', async (req) => {
    const auth = requireAuth(req);
    const { title } = parse(personalRoomQuery, req.query);
    const { room, created } = await db.transaction(async (tx) => {
      // Locks the user row first, so two first visits at once (two tabs, two devices) make one room.
      const orgId = await ensurePersonalWorkspace(tx, auth.user.id);
      const existing = await findRoom(tx, auth.user.id);
      if (existing) return { room: existing, created: false };
      const row = await insertWithCode(tx, {
        orgId,
        type: 'personal_room',
        title: title ?? `${auth.user.displayName}'s personal room`,
        ownerUserId: auth.user.id,
        createdByUserId: auth.user.id,
        startAt: null,
        timezone: auth.user.timezone,
        settings: PERSONAL_ROOM_DEFAULTS,
      });
      const room = row ?? (await findRoom(tx, auth.user.id));
      if (!room) throw new ApiError(MEETING_CODE_NOT_CREATED);
      return { room, created: !!row };
    });
    if (created) {
      await publish(deps, room);
      await audit(db, req, {
        orgId: room.orgId,
        actorUserId: auth.user.id,
        action: 'meeting.created',
        targetType: 'meeting',
        targetId: room.id,
        metadata: { type: room.type, code: room.code },
      });
    }
    return dto(auth, room);
  });

  /** Edit the room's title, passcode and options (never "company only"). */
  app.patch('/me/personal-room', async (req) => {
    const { auth, room } = await loadRoom(requireAuth(req));
    const body = parse(updatePersonalRoomSchema, req.body);
    const updated = await saveMeetingChanges(db, room, body, null);
    await publish(deps, updated);
    await audit(db, req, { orgId: room.orgId, actorUserId: auth.user.id, action: 'meeting.updated', targetType: 'meeting', targetId: room.id, metadata: editMetadata(body) });
    return dto(auth, updated);
  });

  /** A new link: the old one stops working at once (people already inside stay). */
  app.post('/me/personal-room/regenerate-code', async (req) => {
    const { auth, room } = await loadRoom(requireAuth(req));
    const { updatedAt } = parse(regenerateCodeSchema, req.body);
    const updated = await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ id: meetings.id })
        .from(meetings)
        .where(and(eq(meetings.id, room.id), sameVersion(updatedAt)))
        .for('update');
      if (!current) throw conflict();
      let code = meetingCode();
      for (let i = 0; i < 5 && (await tx.select({ id: meetings.id }).from(meetings).where(eq(meetings.code, code))).length; i++) code = meetingCode();
      const [row] = await tx.update(meetings).set({ code, updatedAt: new Date() }).where(eq(meetings.id, room.id)).returning();
      return row!;
    });
    await publish(deps, updated);
    await publishTombstone(deps, room.code, 'revoked', room.id);
    await audit(db, req, {
      orgId: room.orgId,
      actorUserId: auth.user.id,
      action: 'meeting.code_regenerated',
      targetType: 'meeting',
      targetId: room.id,
      metadata: { oldCode: room.code, newCode: updated.code },
    });
    return dto(auth, updated);
  });
}
