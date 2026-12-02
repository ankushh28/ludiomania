'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '@/lib/api';

interface Announcement { id: string; title: string; body: string; kind: 'info' | 'event' | 'warning' }

const LOOK = {
  info: { icon: '📣', bg: 'linear-gradient(120deg,#2563eb,#7c3aed)' },
  event: { icon: '🎉', bg: 'linear-gradient(120deg,#f59e0b,#ef4444)' },
  warning: { icon: '⚠️', bg: 'linear-gradient(120deg,#dc2626,#9a3412)' },
} as const;
const DISMISSED = 'ludo-dismissed-announcements';

const readDismissed = (): string[] => {
  try { return JSON.parse(localStorage.getItem(DISMISSED) ?? '[]') as string[]; } catch { return []; }
};

/** Messages from the team, shown at the top of the lobby until the player closes them (a closed one stays closed on that device). */
export function AnnouncementBanner() {
  const { data } = useQuery({ queryKey: ['announcements'], queryFn: () => api<Announcement[]>('/api/announcements'), staleTime: 60_000, refetchInterval: 5 * 60_000 });
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);
  const close = (id: string) => {
    const next = [...dismissed, id].slice(-50);
    setDismissed(next);
    localStorage.setItem(DISMISSED, JSON.stringify(next));
  };
  const shown = (data ?? []).filter((a) => !dismissed.includes(a.id));
  if (shown.length === 0) return null;

  return (
    <section aria-label="Announcements" className="mb-4 space-y-2">
      <AnimatePresence>
        {shown.map((a) => (
          <motion.div key={a.id} layout initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}
            role={a.kind === 'warning' ? 'alert' : 'status'} className="banner flex items-start gap-3 p-4" style={{ background: LOOK[a.kind].bg }}>
            <span className="text-2xl" aria-hidden="true">{LOOK[a.kind].icon}</span>
            <div className="relative z-10 min-w-0 flex-1"><p className="font-black">{a.title}</p><p className="text-sm text-white/90">{a.body}</p></div>
            <button type="button" aria-label={`Close: ${a.title}`} className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-black/25 hover:bg-black/40" onClick={() => close(a.id)}>✕</button>
          </motion.div>
        ))}
      </AnimatePresence>
    </section>
  );
}
