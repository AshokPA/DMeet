import { useEffect, useMemo, useRef } from 'react';
import { useParticipants } from '@dmeet/react';
import { usePreferences } from '@dmeet/shared';

/**
 * Plays everyone else's microphone, one hidden <audio> per person. Audio has its own element on
 * purpose: inside the camera tile's <video> it only played once video frames arrived, so people with
 * their camera off were silent. Mount once per call; it doesn't depend on the layout.
 */
export function RemoteAudio() {
  const remotes = useParticipants().filter((p) => !p.isLocal);
  return (
    <div hidden>
      {remotes.map((p) => (
        <ParticipantAudio key={p.id} stream={p.stream} />
      ))}
    </div>
  );
}

function ParticipantAudio({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLAudioElement>(null);
  const speakerId = usePreferences((s) => s.speakerId);
  const track = stream?.getAudioTracks()[0] ?? null;
  // A new stream object only when the audio track itself changes (not on every camera change).
  const audioStream = useMemo(() => (track ? new MediaStream([track]) : null), [track]);

  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    audio.srcObject = audioStream;
    if (!audioStream) return;
    // Autoplay can be refused when the page hasn't been clicked yet (e.g. rejoining after a reload).
    // Then the first click or key press anywhere starts it.
    const start = () => void audio.play().catch(() => undefined);
    audio.play().catch(() => {
      document.addEventListener('pointerdown', start, { once: true });
      document.addEventListener('keydown', start, { once: true });
    });
    return () => {
      document.removeEventListener('pointerdown', start);
      document.removeEventListener('keydown', start);
    };
  }, [audioStream]);

  useEffect(() => {
    const audio = ref.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (audio?.setSinkId) void audio.setSinkId(speakerId).catch(() => undefined);
  }, [speakerId]);

  return <audio ref={ref} autoPlay data-testid="remote-audio" />;
}
