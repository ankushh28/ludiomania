import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { normalizeUser, type PublicUser } from '@ludo/shared';

interface AuthState {
  token: string | null;
  user: PublicUser | null;
  hydrated: boolean;
  markHydrated: () => void;
  setSession: (token: string, user: PublicUser) => void;
  setUser: (user: PublicUser) => void;
  logout: () => void;
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      hydrated: false,
      markHydrated: () => set({ hydrated: true }),
      setSession: (token, user) => set({ token, user }),
      setUser: (user) => set({ user: normalizeUser(user) }),
      logout: () => set({ token: null, user: null }),
    }),
    {
      name: 'ludo-auth',
      partialize: (s) => ({ token: s.token, user: s.user }),
      // Rehydrated from an effect after mount (see Providers) so server and first client render agree.
      skipHydration: true,
      // A profile saved by an older version (or damaged storage) is repaired instead of crashing screens that expect newer fields.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as { token?: unknown; user?: unknown };
        const user = normalizeUser(p.user);
        return { ...current, token: typeof p.token === 'string' && user ? p.token : null, user };
      },
      onRehydrateStorage: () => (state) => state?.markHydrated(),
    },
  ),
);
