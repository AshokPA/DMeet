import type { FastifyRequest } from 'fastify';
import { auditLogs, safeError, type Db } from '@dmeet/db';
import { hashIp } from './crypto.js';

/** Records an admin or security action (plan §13). Never throws: an audit failure is logged, not fatal. */
export async function audit(
  db: Db,
  req: FastifyRequest,
  entry: { orgId: string | null; actorUserId: string | null; action: string; targetType?: string; targetId?: string; metadata?: Record<string, unknown> },
) {
  try {
    await db.insert(auditLogs).values({
      orgId: entry.orgId,
      actorType: entry.actorUserId ? 'user' : 'system',
      actorUserId: entry.actorUserId,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      metadata: entry.metadata ?? {},
      ipHash: hashIp(req.ip),
      userAgent: req.headers['user-agent']?.slice(0, 400) ?? null,
    });
  } catch (err) {
    req.log.error({ err: safeError(err), action: entry.action }, 'audit log write failed');
  }
}
