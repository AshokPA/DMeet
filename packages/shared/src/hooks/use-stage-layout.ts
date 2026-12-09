import { useEffect, useMemo } from 'react';
import { useMeeting, useMeetingStore, useMeetingStoreShallow } from '@dmeet/react';
import { stageLayout, type StageInput, type StageLayout } from '../lib/stage-layout';
import { usePreferences } from '../stores/preferences';
import { useRoomUi } from '../stores/room-ui';
import { useStageSpeaker } from './use-stage-speaker';

const NOBODY: readonly string[] = [];

/**
 * The call's layout: gallery, or a big tile and a filmstrip (pin, screen share, spotlight, speaker view).
 * The platform measures the area (web: ResizeObserver, React Native: onLayout) and says how many
 * filmstrip cells fit. Re-runs only when ids, sharers, spotlight, pins, choice or the held
 * speaker change, not on speaking rings. Also asks for small camera layers by default ('*' low), so
 * cameras without a tile on screen don't arrive at full size; each tile then asks for its own size.
 */
export function useStageLayout(area: StageInput['area'], stripMax: number): StageLayout {
  const meeting = useMeeting();
  const joined = useMeetingStore((s) => s.state === 'joined');
  const localId = useMeetingStore((s) => s.localId);
  const order = useMeetingStore((s) => s.order);
  const sharing = useMeetingStoreShallow((s) => s.order.filter((id) => !!s.participants[id]?.screenStream));
  const spotlight = useMeetingStoreShallow((s) => s.info?.spotlight ?? NOBODY);
  const pins = useRoomUi((s) => s.pins);
  const choice = usePreferences((s) => s.layout);
  const speakerId = useStageSpeaker();

  useEffect(() => {
    // Older servers refuse '*': tiles still ask for their own sizes.
    if (joined) void meeting.setVideoQuality('*', 'low').catch(() => undefined);
  }, [meeting, joined]);

  const { width, height, gap, aspect } = area;
  return useMemo(
    () =>
      stageLayout({
        choice,
        localId,
        order,
        sharing,
        spotlight,
        pins,
        speakerId,
        area: { width, height, gap, aspect },
        stripMax,
      }),
    [choice, localId, order, sharing, spotlight, pins, speakerId, width, height, gap, aspect, stripMax],
  );
}
