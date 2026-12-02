'use client';
import { motion } from 'framer-motion';

/** A small bar chart: one bar per day. */
export function Bars({ title, data }: { title: string; data: { day: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="glass space-y-3 p-5">
      <h3 className="font-bold">{title}</h3>
      <div className="flex h-32 items-end gap-px sm:gap-1" role="img" aria-label={`${title}: ${data.map((d) => `${d.day} ${d.count}`).join(', ')}`}>
        {data.map((d, i) => (
          <div key={d.day} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            {data.length <= 14 && <span className="text-xs font-semibold">{d.count}</span>}
            <motion.div className="w-full rounded-t bg-gradient-to-t from-fuchsia-600 to-amber-400" title={`${d.day}: ${d.count}`} initial={{ height: 0 }} animate={{ height: `${(d.count / max) * 100}%` }} style={{ minHeight: 2 }} />
            {(data.length <= 14 || i % 5 === 0) && <span className="text-[10px] opacity-60">{d.day.slice(5)}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
