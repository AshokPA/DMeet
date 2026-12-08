import { Hand, Mic, MicOff, PhoneOff, Video } from 'lucide-react';
import { Avatar } from '@/components/ui';
import { cn } from '@/lib/cn';

const PEOPLE = [{ name: 'Layla Haddad', speaking: true }, { name: 'Arjun Mehta', muted: true }, { name: 'Sofia Rossi', hand: true }, { name: 'Omar Khalid' }];

/** A decorative, illustration-style call preview for the home page (no real media). */
export function HeroPreview() {
  return (
    <div aria-hidden className="relative animate-bob">
      <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-primary/30 via-accent/10 to-transparent blur-2xl" />
      <div className="rounded-[2rem] border border-border bg-stage p-3 shadow-float">
        <div className="grid grid-cols-2 gap-2.5">
          {PEOPLE.map((p) => (
            <div
              key={p.name}
              className={cn('relative flex aspect-[4/3] items-center justify-center rounded-2xl bg-tile', p.speaking && 'ring-2 ring-primary ring-offset-2 ring-offset-stage')}
            >
              {/* Only the ring pulses: fading the whole tile would fade the initials below readable contrast. */}
              {p.speaking && <span className="absolute -inset-1 rounded-[1.15rem] ring-2 ring-primary/60 [animation:live_2.4s_ease-in-out_infinite]" />}
              <Avatar name={p.name} size="lg" />
              <span className="absolute bottom-2 start-2 inline-flex items-center gap-1 rounded-lg bg-black/45 px-2 py-1 text-[11px] font-medium text-white backdrop-blur">
                {p.muted && <MicOff className="size-3 text-danger" />}
                {p.name.split(' ')[0]}
              </span>
              {p.hand && (
                <span className="absolute top-2 start-2 flex size-7 items-center justify-center rounded-full bg-warning text-black">
                  <Hand className="size-4" />
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="mt-3 flex justify-center gap-2">
          {[Mic, Video, Hand].map((Icon, i) => (
            <span key={i} className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-white">
              <Icon className="size-[18px]" />
            </span>
          ))}
          <span className="flex h-10 w-14 items-center justify-center rounded-xl bg-danger text-white">
            <PhoneOff className="size-[18px]" />
          </span>
        </div>
      </div>
    </div>
  );
}
