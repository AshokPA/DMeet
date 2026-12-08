import { useCallback, useEffect, useRef, useState } from 'react';
import { useRefreshDevices } from '@/hooks/use-devices';

/** Microphone input level (0–1) for the pre-join mic check. `release()` frees the mic before joining. */
export function useAudioLevel(enabled: boolean, deviceId: string) {
  const [level, setLevel] = useState(0);
  const refreshDevices = useRefreshDevices();
  const stopRef = useRef<() => void>(() => undefined);
  const release = useCallback(() => {
    stopRef.current();
    setLevel(0);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLevel(0);
      return;
    }
    let cancelled = false;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;

    navigator.mediaDevices
      .getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        refreshDevices();
        context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        context.createMediaStreamSource(s).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        timer = setInterval(() => {
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
          setLevel(Math.min(1, peak / 64));
        }, 100);
      })
      .catch(() => undefined);

    const stop = () => {
      clearInterval(timer);
      void context?.close().catch(() => undefined);
      context = null;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };
    stopRef.current = stop;
    return () => {
      cancelled = true;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, deviceId]);

  return { level, release };
}
