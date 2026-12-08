import { create } from 'zustand';

export type RoomPanel = 'people' | 'chat' | null;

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
  /** Open a panel, or close it if it's already open. */
  togglePanel: (panel: Exclude<RoomPanel, null>) => void;
  closePanel: () => void;
  addUnread: () => void;
  addReaction: (participantId: string, emoji: string) => void;
  setSettingsOpen: (open: boolean) => void;
  setEndConfirmOpen: (open: boolean) => void;
  reset: () => void;
}

const REACTION_MS = 2500;
let nextKey = 1;

const initial = { panel: null, unreadChat: 0, reactions: [], settingsOpen: false, endConfirmOpen: false } satisfies Partial<RoomUiState>;

/** UI state of the call screen (open panel, unread chat, floating reactions). Same on every platform; not persisted. */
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
  reset: () => set(initial),
}));
