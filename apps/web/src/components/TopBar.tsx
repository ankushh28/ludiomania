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
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { useT, type MessageKey } from '@/lib/i18n';

/** `key` is a translated label; `label` is for the few entries that are not translated (staff pages). */
interface NavItem { href: string; key?: MessageKey; label?: string; icon: string }

const HOME: NavItem = { href: '/', key: 'nav.home', icon: '🏠' };
const MAIN: NavItem[] = [
  { href: '/tournaments', key: 'nav.tournaments', icon: '🏆' },
  { href: '/store', key: 'nav.store', icon: '🛍️' },
  { href: '/friends', key: 'nav.friends', icon: '👥' },
];
const MORE: NavItem[] = [
  { href: '/watch', key: 'nav.watch', icon: '👀' },
  { href: '/rewards', key: 'nav.rewards', icon: '🎁' },
  { href: '/achievements', key: 'nav.achievements', icon: '🏅' },
  { href: '/leaderboard', key: 'nav.leaderboard', icon: '📊' },
  { href: '/profile', key: 'nav.profile', icon: '👤' },
];

/** The game HUD: logo, navigation, coins and gems. On phones the navigation moves to a bottom tab bar, like a mobile game. */
export function TopBar() {
  const t = useT();
  const text = (l: NavItem) => (l.key ? t(l.key) : l.label ?? '');
  const user = useAuth((s) => s.user);
  const { theme, sfx, music, set } = useSettings();
  const connected = useGame((s) => s.connected);
  const latency = useGame((s) => s.latency);
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const staff: NavItem[] = isStaff(user?.role) ? [{ href: '/admin', label: user?.role === 'moderator' ? 'Moderate' : 'Admin', icon: '🛡️' }] : [];
  const all = [HOME, ...MAIN, ...MORE, ...staff];
  const more = [...MORE, ...staff];
  const isOn = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  const icon = 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/70 text-lg shadow dark:bg-white/10';

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <header className="glass relative z-30 mb-5 px-3 py-2.5 sm:px-4">
        <div className="flex items-center gap-3">
          <Link href="/" aria-label="Ludomania home" className="shrink-0" onClick={() => play('click')}>
            <span className="hidden sm:inline-flex"><Logo height={34} /></span>
            <LogoMark size={38} className="sm:hidden" />
          </Link>

          <nav aria-label="Main" className="ml-2 hidden flex-1 items-center justify-center gap-1 lg:flex">
            {all.map((l) => (
              <Link key={l.href} href={l.href} title={text(l)} aria-current={isOn(l.href) ? 'page' : undefined} onClick={() => play('click')}
                className={`flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-extrabold transition ${isOn(l.href) ? 'tab-on !px-2.5 !py-2' : 'opacity-80 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10'}`}>
                <span aria-hidden="true" className="text-base">{l.icon}</span><span className={isOn(l.href) ? 'inline' : 'hidden 2xl:inline'}>{text(l)}</span>
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {user && (
              <>
                <motion.span key={`c${user.coins}`} initial={{ scale: 1.35 }} animate={{ scale: 1 }} className="chip bg-gradient-to-b from-amber-300 to-amber-500" aria-label={`${user.coins} coins`}>🪙 {user.coins}</motion.span>
                <motion.span key={`d${user.diamonds}`} initial={{ scale: 1.35 }} animate={{ scale: 1 }} className="chip hidden bg-gradient-to-b from-cyan-200 to-sky-400 sm:inline-flex" aria-label={`${user.diamonds} diamonds`}>💎 {user.diamonds}</motion.span>
              </>
            )}
            <span title={connected ? `Connected${latency ? ` · ${latency}ms` : ''}` : 'Reconnecting…'} className={`h-3 w-3 shrink-0 rounded-full ${connected ? 'bg-green-500' : 'animate-pulse bg-red-500'}`} />
            <LanguageSwitch className={`${icon} !w-auto px-3 text-sm font-black`} />
            <button aria-label="Toggle sound effects" className={icon} onClick={() => set({ sfx: !sfx })}>{sfx ? '🔊' : '🔇'}</button>
            <button aria-label="Toggle music" className={`${icon} hidden sm:grid`} onClick={() => set({ music: !music })}>{music ? '🎵' : '🎶'}</button>
            <button aria-label="Toggle theme" className={`${icon} hidden sm:grid`} onClick={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })}>{theme === 'dark' ? '🌙' : '☀️'}</button>
          </div>
        </div>
      </header>

      {/* Phone: bottom tab bar */}
      {user && (
        <nav aria-label="Menu" className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#1f0e2a]/95 px-2 pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 text-white backdrop-blur lg:hidden">
          <ul className="mx-auto grid max-w-md grid-cols-5 gap-1">
            {[HOME, ...MAIN].map((l) => (
              <li key={l.href}>
                <Link href={l.href} aria-current={isOn(l.href) ? 'page' : undefined} onClick={() => play('click')}
                  className={`flex flex-col items-center rounded-xl py-1 text-[11px] font-extrabold ${isOn(l.href) ? 'bg-gradient-to-b from-amber-300 to-orange-500 text-orange-950' : 'text-white/75'}`}>
                  <span className="text-xl leading-none" aria-hidden="true">{l.icon}</span>{l.href === '/tournaments' ? t('nav.cups') : text(l)}
                </Link>
              </li>
            ))}
            <li>
              <button type="button" aria-expanded={open} aria-controls="more-menu" onClick={() => { play('click'); setOpen((o) => !o); }}
                className={`flex w-full flex-col items-center rounded-xl py-1 text-[11px] font-extrabold ${open || more.some((m) => isOn(m.href)) ? 'bg-gradient-to-b from-amber-300 to-orange-500 text-orange-950' : 'text-white/75'}`}>
                <span className="text-xl leading-none" aria-hidden="true">{open ? '✕' : '☰'}</span>{t('nav.more')}
              </button>
            </li>
          </ul>
        </nav>
      )}
      <AnimatePresence>
        {open && user && (
          <motion.div key="more" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setOpen(false)}>
            <motion.div id="more-menu" role="menu" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} onClick={(e) => e.stopPropagation()}
              className="absolute inset-x-3 bottom-20 rounded-3xl bg-[#2b1538] p-3 text-white shadow-2xl ring-1 ring-white/15">
              <div className="grid grid-cols-2 gap-2">
                {more.map((l) => (
                  <Link key={l.href} href={l.href} role="menuitem" onClick={() => play('click')}
                    className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold ${isOn(l.href) ? 'tab-on' : 'bg-white/10'}`}><span aria-hidden="true" className="text-xl">{l.icon}</span>{text(l)}</Link>
                ))}
                <button type="button" role="menuitem" className="flex items-center gap-2 rounded-2xl bg-white/10 px-4 py-3 text-sm font-extrabold" onClick={() => set({ music: !music })}><span aria-hidden="true" className="text-xl">{music ? '🎵' : '🎶'}</span>{music ? 'Music on' : 'Music off'}</button>
                <button type="button" role="menuitem" className="flex items-center gap-2 rounded-2xl bg-white/10 px-4 py-3 text-sm font-extrabold" onClick={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })}><span aria-hidden="true" className="text-xl">{theme === 'dark' ? '🌙' : '☀️'}</span>{theme === 'dark' ? 'Dark' : 'Light'}</button>
              </div>
              <p className="mt-3 text-center text-sm font-bold text-white/70">💎 {user.diamonds} diamonds</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
