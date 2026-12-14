import { create } from 'zustand';
import type { StageItem } from '../lib/stage-layout';

export type RoomPanel = 'people' | 'chat' | 'backgrounds' | null;

export interface FloatingReaction {
  key: number;
  participantId: string;
  emoji: string;
}

interface RoomUiState {
  panel: RoomPanel;
  unreadChat: number;
  reactions: FloatingReaction[];
  settingsOpen: boolean;
  endConfirmOpen: boolean;
  /** Tiles you pinned for yourself (the big tile). One today: pinning another replaces it. */
  pins: StageItem[];
  /** Open a panel, or close it if it's already open. */
  togglePanel: (panel: Exclude<RoomPanel, null>) => void;
  closePanel: () => void;
  addUnread: () => void;
  addReaction: (participantId: string, emoji: string) => void;
  setSettingsOpen: (open: boolean) => void;
  setEndConfirmOpen: (open: boolean) => void;
  pin: (item: StageItem) => void;
  unpin: (participantId: string) => void;
  clearPins: () => void;
  /** Someone left: their pin goes when they left or were removed, and stays while they reconnect. */
  participantLeft: (participantId: string, reason: 'left' | 'removed' | 'disconnected') => void;
  reset: () => void;
}

const REACTION_MS = 2500;
let nextKey = 1;

const initial = { panel: null, unreadChat: 0, reactions: [], settingsOpen: false, endConfirmOpen: false, pins: [] } satisfies Partial<RoomUiState>;

/** UI state of the call screen (open panel, unread chat, floating reactions, pins). Same on every platform; not persisted. */
export const useRoomUi = create<RoomUiState>()((set) => ({
  ...initial,
  togglePanel: (panel) =>
    set((s) => {
      const next = s.panel === panel ? null : panel;
      return { panel: next, unreadChat: next === 'chat' ? 0 : s.unreadChat };
    }),
  closePanel: () => set({ panel: null }),
  addUnread: () => set((s) => ({ unreadChat: s.unreadChat + 1 })),
  addReaction: (participantId, emoji) => {
    const key = nextKey++;
    set((s) => ({ reactions: [...s.reactions, { key, participantId, emoji }] }));
    setTimeout(() => set((s) => ({ reactions: s.reactions.filter((r) => r.key !== key) })), REACTION_MS);
  },
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setEndConfirmOpen: (endConfirmOpen) => set({ endConfirmOpen }),
  pin: (item) => set({ pins: [item] }),
  unpin: (participantId) => set((s) => ({ pins: s.pins.filter((p) => p.participantId !== participantId) })),
  clearPins: () => set({ pins: [] }),
  participantLeft: (participantId, reason) => {
    if (reason !== 'disconnected') useRoomUi.getState().unpin(participantId);
  },
  reset: () => set(initial),
}));
