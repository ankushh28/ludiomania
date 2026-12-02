'use client';
import { motion } from 'framer-motion';

const TONES = {
  gold: 'linear-gradient(120deg, #f59e0b, #ef4444)',
  violet: 'linear-gradient(120deg, #7c3aed, #db2777)',
  green: 'linear-gradient(120deg, #059669, #0ea5e9)',
  blue: 'linear-gradient(120deg, #2563eb, #7c3aed)',
  rose: 'linear-gradient(120deg, #e11d48, #f97316)',
} as const;

/** The title banner at the top of every screen: a big icon tile, the title, a short line of help and an optional slot on the right. */
export function PageBanner({ icon, title, subtitle, tone = 'violet', children }: { icon: string; title: string; subtitle?: string; tone?: keyof typeof TONES; children?: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="banner mb-5 flex flex-wrap items-center gap-4 p-4 sm:p-5" style={{ background: TONES[tone] }}>
      <motion.span initial={{ rotate: -12, scale: 0.7 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 12 }}
        className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/25 text-3xl shadow-[inset_0_1px_0_rgba(255,255,255,.5),0_3px_0_rgba(0,0,0,.2)] sm:h-16 sm:w-16 sm:text-4xl" aria-hidden="true">{icon}</motion.span>
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-black leading-tight drop-shadow-[0_2px_0_rgba(0,0,0,.25)] sm:text-3xl">{title}</h1>
        {subtitle && <p className="text-sm font-semibold text-white/85">{subtitle}</p>}
      </div>
      {children && <div className="relative z-10 flex flex-wrap items-center gap-2 font-bold">{children}</div>}
    </motion.div>
  );
}
