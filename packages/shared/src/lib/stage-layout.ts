import { galleryLayout } from './gallery-layout';

/** How someone wants the call laid out. Remembered per device (usePreferences). */
export type LayoutChoice = 'auto' | 'gallery' | 'speaker';
export type StageSource = 'camera' | 'screen';
/** One tile: someone's camera or their shared screen. */
export interface StageItem {
  participantId: string;
  source: StageSource;
}
export type StageReason = 'pin' | 'screen' | 'spotlight' | 'speaker';

export interface StageInput {
  choice: LayoutChoice;
  localId: string | null;
  /** You first, then join order (the store's order). Someone not in it is away: skipped. */
  order: readonly string[];
  /** Ids with a shared screen, in join order. */
  sharing: readonly string[];
  /** Raw ids from MeetingInfo.spotlight. */
  spotlight: readonly string[];
  /** Your pins (useRoomUi); at most 1 today. */
  pins: readonly StageItem[];
  /** The held speaker (nextStageSpeaker). */
  speakerId: string | null;
  /** The area the stage fills, in the platform's pixels, and the tile shape the gallery would use. */
  area: { width: number; height: number; gap: number; aspect: number };
  /** Filmstrip cells, the "+N" cell included (25 on desktop, 9 on phones). */
  stripMax: number;
}

export interface StageLayout {
  kind: 'gallery' | 'stage';
  /** The big tile (stage only). */
  main: (StageItem & { reason: StageReason }) | null;
  /** Gallery tiles or the filmstrip, in order, already capped. */
  tiles: StageItem[];
  /** Tiles not shown (a "+N" cell that opens the People panel). */
  more: number;
  /** Nobody else is here: the gallery shows an invite card next to you. */
  alone: boolean;
  /** Gallery only (galleryLayout()); 0 for the stage. */
  columns: number;
  tileWidth: number;
}

/** The most tiles a gallery shows, "+N" included (Zoom's and Daily's limit). */
export const GALLERY_MAX = 49;
/** `auto` switches to speaker view when gallery tiles would get narrower than this (css px). */
export const AUTO_MIN_TILE_WIDTH = 180;

const camera = (participantId: string): StageItem => ({ participantId, source: 'camera' });
const same = (a: StageItem, b: StageItem) => a.participantId === b.participantId && a.source === b.source;

/**
 * What goes on the big tile and what goes in the filmstrip, or a gallery. The first match fills the big
 * tile: your pin, then a shared screen, then the host's spotlight (not on your own screen), then speaker
 * view (your layout choice). Pure: every platform measures its area and calls this.
 */
export function stageLayout(input: StageInput): StageLayout {
  const present = new Set(input.order);
  const alone = input.order.length <= 1;
  const main = pickMain(input, present);
  if (main) return { kind: 'stage', main, ...strip(input, present, main), alone, columns: 0, tileWidth: 0 };

  const gallery = galleryTiles(input);
  const cells = gallery.tiles.length + (gallery.more ? 1 : 0) + (alone ? 1 : 0);
  const { width, height, gap, aspect } = input.area;
  const { columns, tileWidth } = galleryLayout(cells, width, height, gap, aspect);
  const wantsSpeaker = input.choice === 'speaker' || (input.choice === 'auto' && width > 0 && tileWidth < AUTO_MIN_TILE_WIDTH);
  if (!alone && wantsSpeaker) {
    const others = input.order.filter((id) => id !== input.localId);
    const speakerId = input.speakerId && present.has(input.speakerId) && input.speakerId !== input.localId ? input.speakerId : others[0];
    if (speakerId) {
      const speakerMain = { ...camera(speakerId), reason: 'speaker' as const };
      return { kind: 'stage', main: speakerMain, ...strip(input, present, speakerMain), alone, columns: 0, tileWidth: 0 };
    }
  }
  return { kind: 'gallery', main: null, ...gallery, alone, columns, tileWidth };
}

function pickMain(input: StageInput, present: Set<string>): StageLayout['main'] {
  const pin = input.pins.find((p) => present.has(p.participantId) && (p.source === 'camera' || input.sharing.includes(p.participantId)));
  if (pin) return { ...pin, reason: 'pin' };
  const sharer = input.spotlight.find((id) => input.sharing.includes(id)) ?? input.sharing[0];
  if (sharer) return { participantId: sharer, source: 'screen', reason: 'screen' };
  // Your own spotlight shows the room instead, so you can see who you're talking to.
  const spotlit = input.spotlight.find((id) => present.has(id) && id !== input.localId);
  if (spotlit) return { ...camera(spotlit), reason: 'spotlight' };
  return null;
}

/** The filmstrip: you, then spotlighted and pinned people, then other screens, then join order. */
function strip(input: StageInput, present: Set<string>, main: StageItem): Pick<StageLayout, 'tiles' | 'more'> {
  const items: StageItem[] = [];
  const add = (item: StageItem) => {
    if (!same(item, main) && !items.some((x) => same(x, item))) items.push(item);
  };
  if (input.localId && present.has(input.localId)) add(camera(input.localId));
  for (const id of input.spotlight) if (present.has(id)) add(camera(id));
  for (const pin of input.pins) if (present.has(pin.participantId) && (pin.source === 'camera' || input.sharing.includes(pin.participantId))) add(pin);
  const head = items.length;
  for (const id of input.sharing) add({ participantId: id, source: 'screen' });
  for (const id of input.order) add(camera(id));
  return cap(items, input.stripMax, head, input.speakerId);
}

/** Gallery: you first, then join order. */
function galleryTiles(input: StageInput): Pick<StageLayout, 'tiles' | 'more'> {
  const items = input.order.map(camera);
  const head = input.localId && input.order.includes(input.localId) ? 1 : 0;
  return cap(items, GALLERY_MAX, head, input.speakerId);
}

/**
 * Keeps the first `max` cells, the "+N" cell included. The speaker, if they'd be hidden, takes the last
 * visible slot (Zoom also brings the active speaker onto the page you're viewing). The first `head`
 * tiles (you, spotlighted, pinned) are never displaced.
 */
function cap(items: StageItem[], max: number, head: number, speakerId: string | null): Pick<StageLayout, 'tiles' | 'more'> {
  if (items.length <= max) return { tiles: items, more: 0 };
  const visible = Math.max(1, max - 1);
  const tiles = items.slice(0, visible);
  const hidden = speakerId ? items.slice(visible).find((x) => x.participantId === speakerId && x.source === 'camera') : undefined;
  if (hidden && visible - 1 >= head) tiles[visible - 1] = hidden;
  return { tiles, more: items.length - visible };
}
