import { COMPANY_NAME_NOT_ALLOWED, INVITATION_FOR_OTHER_EMAIL, INVITATION_NO_LONGER_VALID, INVITATION_REQUIRED, type ErrorParams } from '@dmeet/core/errors';
import type { InvitationDto } from '@dmeet/contracts';
import type { ApiErrorDef } from './errors.js';

/**
 * The rules of invite-only registration (docs/designs/invite-only-registration.md), as pure functions
 * so unit tests can call them directly. The routes load the rows and act on the answer.
 */

/** What the rules need to know about an invitation row. */
export interface InvitationFacts {
  status: string;
  email: string;
  expiresAt: Date;
  grantsOwner: boolean;
}

/** `pending` until the moment it expires: an invitation exactly at `expiresAt` is already `expired`. */
export function invitationStatus(i: Pick<InvitationFacts, 'status' | 'expiresAt'>, now = new Date()): InvitationDto['status'] {
  if (i.status === 'pending' && i.expiresAt.getTime() <= now.getTime()) return 'expired';
  return i.status as InvitationDto['status'];
}

/** When an invitation sent at `sentAt` stops working. */
export function invitationExpiresAt(sentAt: Date, ttlHours: number): Date {
  return new Date(sentAt.getTime() + ttlHours * 3_600_000);
}

/** Allowed, or the registry entry (and its values) to refuse with. */
export type RegistrationDecision = { ok: true } | { ok: false; error: ApiErrorDef; params?: ErrorParams };

/**
 * May this account be made (or this invitation accepted)? `hasToken` is whether the request named an
 * invitation; `invitation` is the row it points to (null when there is no such token).
 */
export function registrationDecision(input: {
  mode: 'invite' | 'open';
  hasToken: boolean;
  invitation: InvitationFacts | null;
  email: string;
  companyName?: string;
  now?: Date;
}): RegistrationDecision {
  const { invitation } = input;
  if (!input.hasToken) {
    if (input.mode === 'invite') return { ok: false, error: INVITATION_REQUIRED };
    if (input.companyName) return { ok: false, error: COMPANY_NAME_NOT_ALLOWED };
    return { ok: true };
  }
  if (!invitation || invitationStatus(invitation, input.now) !== 'pending') return { ok: false, error: INVITATION_NO_LONGER_VALID };
  if (invitation.email.toLowerCase() !== input.email.trim().toLowerCase()) return { ok: false, error: INVITATION_FOR_OTHER_EMAIL, params: { email: invitation.email } };
  if (input.companyName && !invitation.grantsOwner) return { ok: false, error: COMPANY_NAME_NOT_ALLOWED };
  return { ok: true };
}

/**
 * May DMeet staff send (or withdraw) a company's Super admin invitation from the web? Only while the
 * company has no owner and nobody in it; after that only the set-company-owner script changes the seat.
 */
export function canStaffInviteOwner(org: { type: string; ownerUserId: string | null; memberCount: number }): boolean {
  return org.type === 'company' && !org.ownerUserId && org.memberCount === 0;
}
