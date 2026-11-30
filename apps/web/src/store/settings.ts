import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsState {
  theme: 'light' | 'dark';
  sfx: boolean;
  music: boolean;
  volume: number;
  vibration: boolean;
  /** User ids whose chat is hidden on this device. */
  muted: string[];
  set: (patch: Partial<Omit<SettingsState, 'set'>>) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'dark',
      sfx: true,
      music: false,
      volume: 0.6,
      vibration: true,
      muted: [],
      set: (patch) => set(patch),
    }),
    { name: 'ludo-settings', skipHydration: true },
  ),
);
