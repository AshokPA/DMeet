import { mayChat, mayReact, mayShareScreen, mayUnmute, type MeetingFeatures, type Role } from '@dmeet/core';

/** What one person may do in the meeting right now. */
export interface MeetingPermissions {
  canUnmute: boolean;
  canChat: boolean;
  canReact: boolean;
  canShare: boolean;
}

/**
 * What someone may do, from their role, the meeting's features, whether a host asked them to unmute and
 * whether a host turned off their chat.
 * The same rule as the SDK (`meeting.canUnmute`…) and the DMeet server, which decides in the end. Missing
 * features (an older server) allow everything.
 */
export function meetingPermissions(role: Role, features: MeetingFeatures | null | undefined, unmuteAllowed = false, chatBlocked = false): MeetingPermissions {
  return {
    canUnmute: mayUnmute(role, features, unmuteAllowed),
    canChat: mayChat(role, features, chatBlocked),
    canReact: mayReact(role, features),
    canShare: mayShareScreen(role, features),
  };
}
