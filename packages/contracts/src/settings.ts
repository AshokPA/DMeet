import { z } from 'zod';

/**
 * Meeting options, version 1 (see docs/backend/plan.md §9).
 * Resolved as: platform defaults → company defaults → this meeting.
 *
 * Enforced by the DMeet server: whoCanJoin, waitingRoom, lobbyBypass, joinBeforeHost, maxParticipants,
 * chat, screenShare, reactions. Applied by the app before joining: muteOnEntry, videoOffOnEntry.
 */
export const meetingSettingsSchema = z.object({
  /** Who may join: anyone with the link, signed-in DMeet users, or only people of this company. */
  whoCanJoin: z.enum(['anyone', 'signed_in', 'company']),
  /** New people wait in the lobby until a host admits them. */
  waitingRoom: z.boolean(),
  /**
   * Who skips the lobby when it's on, from narrowest to widest: hosts only; hosts and invited people;
   * those and everyone in the company; everyone.
   */
  lobbyBypass: z.enum(['organizers', 'invited', 'company', 'everyone']),
  /** People may join before a host is there (otherwise they wait for the host). */
  joinBeforeHost: z.boolean(),
  /** Participants start with the microphone muted (they can unmute). */
  muteOnEntry: z.boolean(),
  /** Participants start with the camera off. */
  videoOffOnEntry: z.boolean(),
  /** Meeting chat on or off. */
  chat: z.boolean(),
  /** Who can share their screen. */
  screenShare: z.enum(['everyone', 'hosts']),
  /** Emoji reactions on or off. */
  reactions: z.boolean(),
  /** Most people in the meeting at once. */
  maxParticipants: z.number().int().min(2).max(500),
});
export type MeetingSettings = z.infer<typeof meetingSettingsSchema>;

export const meetingSettingsPatchSchema = meetingSettingsSchema.partial();
export type MeetingSettingsPatch = z.infer<typeof meetingSettingsPatchSchema>;

export const PLATFORM_MEETING_DEFAULTS: MeetingSettings = {
  whoCanJoin: 'anyone',
  waitingRoom: true,
  lobbyBypass: 'company',
  joinBeforeHost: true,
  muteOnEntry: false,
  videoOffOnEntry: false,
  chat: true,
  screenShare: 'everyone',
  reactions: true,
  maxParticipants: 100,
};

/** Company defaults on top of the platform defaults, then the meeting's own values. */
export function resolveMeetingSettings(orgDefaults: MeetingSettingsPatch | null | undefined, meeting: MeetingSettingsPatch | null | undefined): MeetingSettings {
  return meetingSettingsSchema.parse({ ...PLATFORM_MEETING_DEFAULTS, ...(orgDefaults ?? {}), ...(meeting ?? {}) });
}

/**
 * What the DMeet server needs to enforce a company meeting. Carried in the join ticket and,
 * for joins without a ticket, published by the API under `dmeet:meeting:<code>` in Valkey.
 */
export interface MeetingPolicy {
  meetingId: string;
  orgId: string;
  title: string;
  /** Joining requires a ticket (sign-in, company only, or a passcode). */
  ticketRequired: boolean;
  settings: MeetingSettings;
}

/**
 * What the API leaves under a code that can no longer be joined, for `POLICY_TOMBSTONE_TTL_SEC`.
 * The DMeet server refuses it even with a ticket: `revoked` (a replaced personal-room link) as
 * `meeting-not-found`, the others as `meeting-ended`.
 */
export interface MeetingTombstone {
  gone: 'ended' | 'cancelled' | 'revoked';
  meetingId: string;
}

/** A value under `dmeet:meeting:<code>`: the live rules, or a tombstone. */
export type PolicyRecord = MeetingPolicy | MeetingTombstone;

export const isTombstone = (r: PolicyRecord): r is MeetingTombstone => 'gone' in r;

/** How long a closed code stays refused (after that it is simply unknown, which is refused too). */
export const POLICY_TOMBSTONE_TTL_SEC = 30 * 86_400;

/** Set by the worker after a full policy resync; missing means Valkey lost its keys and needs one. */
export const POLICY_SYNC_SENTINEL = 'dmeet:policies:synced';

/** An instant meeting nobody started within this time is over. */
export const INSTANT_UNUSED_MS = 24 * 3_600_000;

/** A personal room starts like Zoom's advice for a fixed link: people wait to be let in, and not before the host. */
export const PERSONAL_ROOM_DEFAULTS: MeetingSettingsPatch = { waitingRoom: true, joinBeforeHost: false };

/** The meeting fields the policy and lifetime rules need (a `meetings` row has them). */
export interface MeetingRuleRow {
  id: string;
  orgId: string;
  title: string;
  type: string;
  status: string;
  passcodeEncrypted: string | null;
  createdAt: Date;
}

/** The policy the DMeet server enforces for this meeting, from its resolved options. */
export function toMeetingPolicy(m: Pick<MeetingRuleRow, 'id' | 'orgId' | 'title' | 'passcodeEncrypted'>, settings: MeetingSettings): MeetingPolicy {
  return {
    meetingId: m.id,
    orgId: m.orgId,
    title: m.title,
    ticketRequired: settings.whoCanJoin !== 'anyone' || !!m.passcodeEncrypted,
    settings,
  };
}

/**
 * Whether a meeting's link still works. An instant meeting's link ends with the meeting, or after
 * 24 hours if nobody started it. Scheduled meetings, meetings for later and personal rooms stay joinable.
 */
export function meetingLife(m: Pick<MeetingRuleRow, 'type' | 'status' | 'createdAt'>, now: number = Date.now()): 'joinable' | 'ended' | 'cancelled' {
  if (m.status === 'cancelled') return 'cancelled';
  if (m.type !== 'instant') return 'joinable';
  if (m.status === 'ended') return 'ended';
  if (m.status === 'scheduled' && now - m.createdAt.getTime() > INSTANT_UNUSED_MS) return 'ended';
  return 'joinable';
}
