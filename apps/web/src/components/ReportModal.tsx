'use client';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '@/lib/api';
import { useSettings } from '@/store/settings';
import { play } from '@/lib/sound';

const REASONS = [
  { id: 'cheating', label: 'Cheating' },
  { id: 'abusive-chat', label: 'Abusive chat' },
  { id: 'offensive-name', label: 'Offensive name' },
  { id: 'spam', label: 'Spam' },
  { id: 'afk', label: 'Leaving / AFK' },
  { id: 'other', label: 'Other' },
] as const;

export interface ReportTarget { userId: string; name: string; roomCode?: string }

export function ReportModal({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const [reason, setReason] = useState<(typeof REASONS)[number]['id']>('abusive-chat');
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [alsoMute, setAlsoMute] = useState(true);
  const [done, setDone] = useState(false);
  const { muted, set } = useSettings();

  const submit = useMutation({
    mutationFn: async () => {
      await api('/api/reports', { body: { userId: target!.userId, reason, details: details || undefined, roomCode: target!.roomCode } });
      if (alsoBlock) await api('/api/friends/block', { body: { userId: target!.userId } }).catch(() => undefined);
    },
    onSuccess: () => {
      play('click');
      if (alsoMute && !muted.includes(target!.userId)) set({ muted: [...muted, target!.userId] });
      setDone(true);
    },
  });

  const close = () => { setDone(false); setDetails(''); submit.reset(); onClose(); };

  return (
    <AnimatePresence>
      {target && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={close}>
          <motion.div role="dialog" aria-modal="true" aria-label={`Report ${target.name}`} initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0 }}
            onClick={(e) => e.stopPropagation()} className="glass w-full max-w-sm space-y-4 p-6">
            {done ? (
              <>
                <div className="text-center text-5xl">✅</div>
                <p className="text-center font-semibold">Thanks – our moderators will review your report.</p>
                <button className="btn w-full" onClick={close}>Close</button>
              </>
            ) : (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
                <h2 className="text-xl font-extrabold">Report {target.name}</h2>
                <div className="grid grid-cols-2 gap-2">
                  {REASONS.map((r) => (
                    <button type="button" key={r.id} aria-pressed={reason === r.id} onClick={() => setReason(r.id)}
                      className={`rounded-xl px-3 py-2 text-sm font-semibold transition ${reason === r.id ? 'bg-gradient-to-r from-indigo-500 to-pink-500 text-white' : 'bg-black/10'}`}>{r.label}</button>
                  ))}
                </div>
                <textarea className="input min-h-20" maxLength={500} placeholder="Add details (optional)" value={details} onChange={(e) => setDetails(e.target.value)} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={alsoMute} onChange={(e) => setAlsoMute(e.target.checked)} /> Mute their chat for me</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} /> Block this player (no invites or friend requests)</label>
                {submit.error && <p role="alert" className="rounded-xl bg-red-500/20 p-2 text-sm text-red-600 dark:text-red-300">{submit.error.message}</p>}
                <div className="flex gap-2">
                  <button type="button" className="btn-ghost flex-1" onClick={close}>Cancel</button>
                  <button className="btn flex-1" disabled={submit.isPending}>{submit.isPending ? 'Sending…' : 'Submit report'}</button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
