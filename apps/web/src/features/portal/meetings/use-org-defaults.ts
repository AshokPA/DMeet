import { resolveMeetingSettings, type MeetingSettings } from '@dmeet/contracts';
import { useAuth, useOrg } from '@dmeet/shared';

/** The options a meeting gets when it sets nothing: company defaults on top of the platform's. */
export function useOrgDefaults(): MeetingSettings {
  const org = useOrg(useAuth((s) => s.me?.activeOrgId));
  return resolveMeetingSettings(org.data?.meetingDefaults, {});
}
