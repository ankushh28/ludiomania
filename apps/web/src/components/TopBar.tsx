'use client';
import { isStaff } from '@ludo/shared';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '@/store/auth';
import { useSettings } from '@/store/settings';
import { useGame } from '@/store/game';
import { play } from '@/lib/sound';
import { Logo, LogoMark } from '@/components/Logo';

const LINKS = [
  { href: '/tournaments', label: 'Tournaments' },
  { href: '/season', label: 'Season' },
  { href: '/store', label: 'Store' },
  { href: '/achievements', label: 'Achievements' },
  { href: '/rewards', label: 'Rewards' },
  { href: '/friends', label: 'Friends' },
  { href: '/leaderboard', label: 'Leaderboard' },
  { href: '/profile', label: 'Profile' },
];

export function TopBar() {
  const user = useAuth((s) => s.user);
  const { theme, sfx, music, set } = useSettings();
  const connected = useGame((s) => s.connected);
  const latency = useGame((s) => s.latency);
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const links = isStaff(user?.role) ? [...LINKS, { href: '/admin', label: user?.role === 'moderator' ? 'Moderate' : 'Admin' }] : LINKS;
  const icon = 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/60 text-lg shadow dark:bg-white/10';

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="glass relative z-30 mb-4 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <Link href="/" aria-label="Ludomania home" className="shrink-0" onClick={() => play('click')}>
          <span className="hidden sm:inline-flex"><Logo height={34} /></span>
          <LogoMark size={36} className="sm:hidden" />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-4 text-sm font-semibold lg:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname === l.href ? 'page' : undefined}
              className={`whitespace-nowrap transition hover:opacity-100 ${pathname.startsWith(l.href) ? 'opacity-100 underline decoration-2 underline-offset-4' : 'opacity-80'}`}>{l.label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 text-sm font-semibold">
          {user && (
            <motion.span key={user.coins} initial={{ scale: 1.4 }} animate={{ scale: 1 }} className="whitespace-nowrap rounded-full bg-amber-400/90 px-3 py-1 text-slate-900">
              🪙 {user.coins}
            </motion.span>
          )}
          <span title={connected ? `Connected${latency ? ` · ${latency}ms` : ''}` : 'Reconnecting…'} className={`h-3 w-3 shrink-0 rounded-full ${connected ? 'bg-green-500' : 'animate-pulse bg-red-500'}`} />
          <button aria-label="Toggle sound effects" className={icon} onClick={() => set({ sfx: !sfx })}>{sfx ? '🔊' : '🔇'}</button>
          <button aria-label="Toggle music" className={`${icon} hidden sm:grid`} onClick={() => set({ music: !music })}>{music ? '🎵' : '🎶'}</button>
          <button aria-label="Toggle theme" className={icon} onClick={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })}>{theme === 'dark' ? '🌙' : '☀️'}</button>
          {user && (
            <button aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="mobile-menu" className={`${icon} lg:hidden`} onClick={() => { play('click'); setOpen((o) => !o); }}>
              {open ? '✕' : '☰'}
            </button>
          )}
        </div>
      </div>
      <AnimatePresence>
        {open && user && (
          <motion.nav id="mobile-menu" aria-label="Menu" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden lg:hidden">
            <div className="grid grid-cols-2 gap-2 pt-3">
              {links.map((l) => (
                <Link key={l.href} href={l.href} aria-current={pathname === l.href ? 'page' : undefined}
                  className={`rounded-2xl px-4 py-3 text-center text-sm font-semibold ${pathname.startsWith(l.href) ? 'bg-gradient-to-r from-indigo-500 to-pink-500 text-white' : 'bg-white/50 dark:bg-white/10'}`}>{l.label}</Link>
              ))}
              <button className="col-span-2 rounded-2xl bg-white/50 px-4 py-3 text-sm font-semibold dark:bg-white/10 sm:hidden" onClick={() => set({ music: !music })}>{music ? '🎵 Music on' : '🎶 Music off'}</button>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
