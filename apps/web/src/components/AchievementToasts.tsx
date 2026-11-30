'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useSocial } from '@/store/social';

/** Slide-in popups when an achievement unlocks; each dismisses itself after 6 seconds. */
export function AchievementToasts() {
  const { unlocks, dismissUnlock } = useSocial();

  useEffect(() => {
    const timers = unlocks.map((u) => setTimeout(() => dismissUnlock(u.key), 6000));
    return () => timers.forEach(clearTimeout);
  }, [unlocks, dismissUnlock]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-3">
      <AnimatePresence>
        {unlocks.map((u) => (
          <motion.div key={u.key} initial={{ y: 60, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18 }} role="status"
            className="glass pointer-events-auto flex w-full max-w-md items-center gap-3 p-3 ring-2 ring-amber-400">
            <motion.span animate={{ rotate: [0, -15, 15, 0], scale: [1, 1.3, 1] }} transition={{ duration: 0.8 }} className="text-4xl">{u.icon}</motion.span>
            <div className="flex-1 text-sm">
              <p className="font-extrabold">Achievement unlocked: {u.title}</p>
              <p className="opacity-80">{[u.reward.coins && `+${u.reward.coins} 🪙`, u.reward.diamonds && `+${u.reward.diamonds} 💎`].filter(Boolean).join('  ')}</p>
            </div>
            <Link href="/achievements" className="btn-ghost !px-3 !py-1 text-xs" onClick={() => dismissUnlock(u.key)}>View</Link>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
