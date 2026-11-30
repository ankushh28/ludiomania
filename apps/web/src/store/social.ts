import { create } from 'zustand';
import type { AchievementUnlock, InviteView, TournamentMatchCall } from '@ludo/shared';

interface SocialStore {
  invites: InviteView[];
  matchCalls: (TournamentMatchCall & { key: number })[];
  addMatch: (m: TournamentMatchCall) => void;
  dismissMatch: (key: number) => void;
  unlocks: (AchievementUnlock & { key: number })[];
  addUnlock: (a: AchievementUnlock) => void;
  dismissUnlock: (key: number) => void;
  addInvite: (i: InviteView) => void;
  dismiss: (at: number) => void;
}

export const useSocial = create<SocialStore>()((set) => ({
  invites: [],
  matchCalls: [],
  addMatch: (m) => set((s) => ({ matchCalls: [...s.matchCalls.filter((x) => x.code !== m.code), { ...m, key: Date.now() + Math.random() }].slice(-3) })),
  dismissMatch: (key) => set((s) => ({ matchCalls: s.matchCalls.filter((m) => m.key !== key) })),
  unlocks: [],
  addUnlock: (a) => set((s) => ({ unlocks: [...s.unlocks, { ...a, key: Date.now() + Math.random() }].slice(-3) })),
  dismissUnlock: (key) => set((s) => ({ unlocks: s.unlocks.filter((u) => u.key !== key) })),
  addInvite: (i) => set((s) => ({ invites: [...s.invites.filter((x) => x.from.id !== i.from.id), i].slice(-3) })),
  dismiss: (at) => set((s) => ({ invites: s.invites.filter((i) => i.at !== at) })),
}));
