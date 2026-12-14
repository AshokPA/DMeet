import { useCallback, useEffect, useRef, useState } from 'react';
import { toMediaError, type VideoEffect, type VideoEffectProcessor } from '@dmeet/core';
import { useRefreshDevices } from '@/hooks/use-devices';
import { loadEffectsEngine } from '@/lib/dmeet-client';

export interface PreviewEffect {
  effect: VideoEffect;
  /** Changes only when the chosen background changes (see useResolvedBackground). */
  key: string;
  /** Still resolving the choice: wait before showing the camera. */
  pending: boolean;
}

const NONE: PreviewEffect = { effect: { type: 'none' }, key: 'none', pending: false };

/**
 * A local camera preview for the pre-join screen, through the background effect when one is chosen.
 * Stops the camera (and the effect) when disabled, released or unmounted. If the effect fails, the
 * camera stops too and `error` says why (fail closed, as in the meeting); `onEffectError` is called.
 */
export function useCameraPreview(enabled: boolean, deviceId: string, background: PreviewEffect = NONE, onEffectError?: (err: unknown) => void) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [shown, setShown] = useState<MediaStream | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [starting, setStarting] = useState(false);
  const [applying, setApplying] = useState(false);
  const current = useRef<MediaStream | null>(null);
  // Kept referenced while running: an unreferenced track processor can be collected and stall.
  const processor = useRef<{ proc: VideoEffectProcessor; input: MediaStreamTrack; output: MediaStream } | null>(null);
  const refreshDevices = useRefreshDevices();
  const onEffectErrorRef = useRef(onEffectError);
  useEffect(() => {
    onEffectErrorRef.current = onEffectError;
  });

  const stopEffect = useCallback(() => {
    processor.current?.proc.stop();
    processor.current = null;
  }, []);

  /**
   * Stop the camera right now. Call before joining: some cameras (many on
   * Windows) can't be opened twice, so the meeting must get it free.
   */
  const release = useCallback(() => {
    stopEffect();
    current.current?.getTracks().forEach((t) => t.stop());
    current.current = null;
    setStream(null);
    setShown(null);
  }, [stopEffect]);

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

  // Run the camera through the chosen effect. The raw camera isn't shown while an effect is starting.
  useEffect(() => {
    const raw = stream?.getVideoTracks()[0];
    if (!stream || !raw) return;
    const { effect, pending } = background;
    if (pending) {
      setApplying(false);
      setShown(null);
      return;
    }
    if (effect.type === 'none') {
      setApplying(false);
      stopEffect();
      setShown(stream);
      return;
    }
    let cancelled = false;
    const fail = (err: unknown) => {
      if (cancelled) return;
      release();
      setError(err);
      onEffectErrorRef.current?.(err);
    };
    const running = processor.current;
    setApplying(true);
    const apply = running
      ? (running.input === raw ? Promise.resolve() : running.proc.setInput(raw)).then(() => {
          running.input = raw;
          return running.proc.update(effect);
        })
      : (setShown(null),
        loadEffectsEngine()
          .then((engine) => engine.start(raw, effect))
          .then((proc) => {
            if (cancelled) return proc.stop();
            processor.current = { proc, input: raw, output: new MediaStream([proc.output]) };
            proc.onError(fail);
            setShown(processor.current.output);
          }));
    apply.catch(fail).finally(() => !cancelled && setApplying(false));
    return () => {
      cancelled = true;
    };
    // The key stands for the effect: a new image buffer for the same upload isn't a change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream, background.key, background.pending]);

  useEffect(() => stopEffect, [stopEffect]);

  return { stream: shown, error, starting: starting || (!!stream && !shown), applying, release };
}
