'use client';
import { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { usePathname } from 'next/navigation';
import { useSettings } from '@/store/settings';
import { isReducedMotion } from '@/lib/motion';
import { useAuth } from '@/store/auth';
import { api } from '@/lib/api';
import { reportClientError } from '@/lib/reportError';
import type { PublicUser } from '@ludo/shared';
import { setMusic } from '@/lib/sound';
import { useLudoSocket } from '@/lib/useLudoSocket';
import { queryClient } from '@/lib/queryClient';
import { InviteToasts } from '@/components/InviteToasts';
import { AchievementToasts } from '@/components/AchievementToasts';
import { TournamentToasts } from '@/components/TournamentToasts';

export function Providers({ children }: { children: React.ReactNode }) {
  const theme = useSettings((s) => s.theme);
  const music = useSettings((s) => s.music);
  const pathname = usePathname();
  useLudoSocket();

  // Keep the profile (coins, level, stats) fresh: rewards also arrive from games, tournaments and other tabs.
  const token = useAuth((s) => s.token);
  useEffect(() => {
    if (!token) return;
    const refresh = () => {
      if (document.hidden) return;
      api<PublicUser>('/api/users/me').then((u) => useAuth.getState().setUser(u)).catch(() => undefined);
    };
    refresh();
    window.addEventListener('focus', refresh);
    const id = setInterval(refresh, 30_000);
    return () => { window.removeEventListener('focus', refresh); clearInterval(id); };
  }, [token, pathname]);

  // Report crashes that happen outside React rendering too (event handlers, promises, third-party scripts).
  useEffect(() => {
    const onError = (e: ErrorEvent) => reportClientError(e.error ?? e.message);
    const onRejection = (e: PromiseRejectionEvent) => reportClientError(e.reason);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRejection); };
  }, []);

  // Load persisted state after mount; doing it during store creation breaks SSR and left the app on the splash screen.
  useEffect(() => {
    void useAuth.persist.rehydrate();
    void useSettings.persist.rehydrate();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);
  useEffect(() => setMusic(music), [music]);
  const language = useSettings((s) => s.language);
  useEffect(() => { document.documentElement.lang = language; }, [language]);

  // One switch for every animation: Framer Motion (through MotionConfig) and the CSS animations (through the data attribute).
  const motionPref = useSettings((s) => s.motion);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => { document.documentElement.dataset.motion = isReducedMotion(motionPref) ? 'reduced' : 'full'; };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [motionPref]);

  return (
    <MotionConfig reducedMotion={motionPref === 'system' ? 'user' : motionPref === 'reduce' ? 'always' : 'never'}>
    <QueryClientProvider client={queryClient}>
      <InviteToasts />
      <AchievementToasts />
      <TournamentToasts />
      <AnimatePresence mode="wait">
        <motion.main
          key={pathname}
          id="content"
          tabIndex={-1}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.25 }}
          className={`mx-auto min-h-dvh w-full p-4 outline-none ${pathname === '/' ? 'max-w-7xl' : 'max-w-6xl'} pb-24 lg:pb-6`}
        >
          {children}
        </motion.main>
      </AnimatePresence>
    </QueryClientProvider>
    </MotionConfig>
  );
}
