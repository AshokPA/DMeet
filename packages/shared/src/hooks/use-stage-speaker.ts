import { useEffect, useRef, useState } from 'react';
import { useMeetingStore } from '@dmeet/react';
import { INITIAL_SPEAKER, nextStageSpeaker } from '../lib/stage-speaker';

/**
 * Who speaker view puts on the big tile: the active speaker, held (see nextStageSpeaker), never you.
 * Reads only the store keys it needs, so a speaking ring elsewhere doesn't re-run it.
 */
export function useStageSpeaker(): string | null {
  const localId = useMeetingStore((s) => s.localId);
  const order = useMeetingStore((s) => s.order);
  const activeId = useMeetingStore((s) => s.activeSpeakerId);
  const activeSpeaking = useMeetingStore((s) => {
    const p = s.activeSpeakerId ? s.participants[s.activeSpeakerId] : undefined;
    return !!p && p.speaking && !p.micMuted;
  });
  const firstWithVideo = useMeetingStore((s) => s.order.find((id) => id !== s.localId && !!s.participants[id]?.hasVideo) ?? null);
  const [shownId, setShownId] = useState<string | null>(null);
  // Something was pending (speech to confirm, a hold to end): run the reducer again.
  const [recheck, setRecheck] = useState(0);
  const state = useRef(INITIAL_SPEAKER);
  const since = useRef<{ id: string | null; at: number }>({ id: null, at: 0 });

  useEffect(() => {
    const now = Date.now();
    if (!activeSpeaking) since.current = { id: null, at: 0 };
    else if (since.current.id !== activeId) since.current = { id: activeId, at: now };
    const input = {
      localId,
      present: new Set(order),
      activeId,
      activeSpeaking,
      activeSince: since.current.at,
      firstWithVideo,
      firstRemote: order.find((id) => id !== localId) ?? null,
    };
    const { state: next, recheckAt } = nextStageSpeaker(state.current, input, now);
    state.current = next;
    setShownId(next.shownId);
    if (recheckAt === null) return;
    const timer = setTimeout(() => setRecheck((n) => n + 1), Math.max(0, recheckAt - now));
    return () => clearTimeout(timer);
  }, [localId, order, activeId, activeSpeaking, firstWithVideo, recheck]);

  return shownId;
}
