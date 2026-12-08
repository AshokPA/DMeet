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
  /** Who skips the lobby when it's on. */
  lobbyBypass: z.enum(['organizers', 'company', 'everyone']),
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
  /** Cancelled meetings can't be joined at all. */
  cancelled?: boolean;
  settings: MeetingSettings;
}
