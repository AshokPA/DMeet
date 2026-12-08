import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDMeet } from '@dmeet/react';

export const devicesQueryKey = ['devices'] as const;

/** Cameras, microphones and speakers. Refreshes when devices are plugged in or out. */
export function useDevices() {
  const dmeet = useDMeet();
  const queryClient = useQueryClient();
  useEffect(
    () => dmeet.devices.onChange(() => void queryClient.invalidateQueries({ queryKey: devicesQueryKey })),
    [dmeet, queryClient],
  );
  return useQuery({
    queryKey: devicesQueryKey,
    queryFn: () => dmeet.devices.list(),
    staleTime: Infinity,
  });
}

/** Call after camera/mic permission is granted: device names become available. */
export function useRefreshDevices() {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: devicesQueryKey });
}
