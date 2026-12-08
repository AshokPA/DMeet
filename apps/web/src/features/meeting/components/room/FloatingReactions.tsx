import { useShallow } from 'zustand/react/shallow';
import { useRoomUi } from '@dmeet/shared';

/** Emoji reactions rising from a participant's tile. */
export function FloatingReactions({ participantId }: { participantId: string }) {
  const reactions = useRoomUi(useShallow((s) => s.reactions.filter((r) => r.participantId === participantId)));
  if (!reactions.length) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-12 flex justify-center">
      {reactions.map((r, i) => (
        <span
          key={r.key}
          className="absolute animate-float-up text-4xl drop-shadow-lg"
          style={{ marginInlineStart: `${((i % 3) - 1) * 36}px` }}
        >
          {r.emoji}
        </span>
      ))}
    </div>
  );
}
