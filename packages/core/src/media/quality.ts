import type { VideoQuality } from '../protocol.js';

const ORDER: readonly VideoQuality[] = ['low', 'medium', 'high'];

/** The smaller of two qualities. */
export function lowerQuality(a: VideoQuality, b: VideoQuality): VideoQuality {
  return ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b;
}

/** Received video packets lost above this share: step down one layer. */
const STEP_DOWN_LOSS = 0.08;
/** Below this share for GOOD_CHECKS checks in a row: step back up one layer. */
const STEP_UP_LOSS = 0.02;
const GOOD_CHECKS = 3;
/** Too few packets in a check to judge the network. */
const MIN_PACKETS = 50;

/**
 * The highest camera layer this device's network can take, judged from packet loss on the video it
 * receives. Steps down fast (one check) and back up slowly (several good checks), so it doesn't flap.
 */
export class NetworkQualityCap {
  private level = ORDER.length - 1;
  private goodChecks = 0;

  get quality(): VideoQuality {
    return ORDER[this.level]!;
  }

  /** Feed the packets received and lost since the last check. Returns the cap afterwards. */
  update(received: number, lost: number): VideoQuality {
    const total = received + lost;
    if (total < MIN_PACKETS) return this.quality;
    const loss = lost / total;
    if (loss > STEP_DOWN_LOSS) {
      this.goodChecks = 0;
      if (this.level > 0) this.level--;
    } else if (loss < STEP_UP_LOSS) {
      if (++this.goodChecks >= GOOD_CHECKS && this.level < ORDER.length - 1) {
        this.level++;
        this.goodChecks = 0;
      }
    } else {
      this.goodChecks = 0;
    }
    return this.quality;
  }
}
