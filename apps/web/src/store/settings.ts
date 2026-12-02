import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsState {
  theme: 'light' | 'dark';
  sfx: boolean;
  /** Funny voice and horn sounds for game moments (otherwise plain beeps). */
  memeSounds: boolean;
  music: boolean;
  volume: number;
  vibration: boolean;
  /** Follow the device's reduced-motion setting, always reduce animation, or always use full animation. */
  motion: 'system' | 'reduce' | 'full';
  /** User ids whose chat is hidden on this device. */
  muted: string[];
  set: (patch: Partial<Omit<SettingsState, 'set'>>) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'dark',
      sfx: true,
      memeSounds: true,
      music: false,
      volume: 0.6,
      vibration: true,
      motion: 'system',
      muted: [],
      set: (patch) => set(patch),
    }),
    { name: 'ludo-settings', skipHydration: true },
  ),
);
