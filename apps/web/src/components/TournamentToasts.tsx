'use client';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { useSocial } from '@/store/social';
import { play } from '@/lib/sound';

/** "Your tournament match is ready" popups. */
export function TournamentToasts() {
  const { matchCalls, dismissMatch } = useSocial();
  const router = useRouter();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-[60] flex flex-col items-center gap-2 px-3">
      <AnimatePresence>
        {matchCalls.map((m) => (
          <motion.div key={m.key} initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} role="alert"
            className="glass pointer-events-auto flex w-full max-w-md items-center gap-3 p-3 ring-2 ring-green-400">
            <span className="text-3xl">🏆</span>
            <p className="flex-1 text-sm"><b>{m.tournament}</b> – {m.round} vs <b>{m.opponent}</b> is ready</p>
            <button className="btn !px-4 !py-2 text-sm" onClick={() => { play('click'); dismissMatch(m.key); router.push(`/room/${m.code}`); }}>Play</button>
            <button className="btn-ghost !px-3 !py-2 text-sm" aria-label="Dismiss" onClick={() => dismissMatch(m.key)}>✕</button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
