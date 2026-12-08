import { useQuery } from '@tanstack/react-query';
import { resolveMeetingSettings, type MeetingSettings } from '@dmeet/contracts';
import { useApi, useAuth } from '@dmeet/shared';

/** The options a meeting gets when it sets nothing: company defaults on top of the platform's. */
export function useOrgDefaults(): MeetingSettings {
  const { api } = useApi();
  const orgId = useAuth((s) => s.me?.activeOrgId);
  const org = useQuery({ queryKey: ['org', orgId], queryFn: () => api.org(orgId!), enabled: !!orgId });
  return resolveMeetingSettings(org.data?.meetingDefaults, {});
}
