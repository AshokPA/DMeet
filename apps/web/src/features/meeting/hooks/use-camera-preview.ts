import { useCallback, useEffect, useRef, useState } from 'react';
import { toMediaError } from '@dmeet/core';
import { useRefreshDevices } from '@/hooks/use-devices';

/** A local camera preview for the pre-join screen. Stops the camera when disabled, released or unmounted. */
export function useCameraPreview(enabled: boolean, deviceId: string) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [starting, setStarting] = useState(false);
  const current = useRef<MediaStream | null>(null);
  const refreshDevices = useRefreshDevices();

  /**
   * Stop the camera right now. Call before joining: some cameras (many on
   * Windows) can't be opened twice, so the meeting must get it free.
   */
  const release = useCallback(() => {
    current.current?.getTracks().forEach((t) => t.stop());
    current.current = null;
    setStream(null);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setStarting(true);
    setError(null);
    navigator.mediaDevices
      .getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId } } : { width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        current.current = s;
        setStream(s);
        refreshDevices(); // permission granted: device names are now readable
      })
      // The same id and text as the SDK gives for the camera in a meeting (30001 blocked, 30005 in use…).
      .catch((err: unknown) => !cancelled && setError(toMediaError(err, 'camera')))
      .finally(() => !cancelled && setStarting(false));
    return () => {
      cancelled = true;
      release();
      setStarting(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, deviceId]);

  return { stream, error, starting, release };
}
