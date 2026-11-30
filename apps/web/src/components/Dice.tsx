'use client';
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

export function Dice({ value, rolling, canRoll, color, onRoll, size = 80, flat = false, skin = { face: '#ffffff', pip: '#111827', glow: '#ffffff' } }: {
  value: number | null; rolling: boolean; canRoll: boolean; color: string; onRoll: () => void; size?: number;
  /** Drop the glow/outline so the die can sit inside a coloured pad. */
  flat?: boolean;
  skin?: { face: string; pip: string; glow: string };
}) {
  const [face, setFace] = useState(value ?? 1);

  useEffect(() => {
    if (!rolling) {
      if (value) setFace(value);
      return;
    }
    const id = setInterval(() => setFace(1 + Math.floor(Math.random() * 6)), 80);
    return () => clearInterval(id);
  }, [rolling, value]);

  return (
    <motion.button
      type="button"
      aria-label={canRoll ? 'Roll dice' : 'Dice'}
      disabled={!canRoll}
      onClick={onRoll}
      animate={
        rolling
          ? { rotate: [0, 200, 400, 720], scale: [1, 1.25, 0.9, 1], y: [0, -26, 0, -8, 0] }
          : canRoll
            ? { scale: [1, 1.08, 1], rotate: 0 }
            : { scale: 1, rotate: 0 }
      }
      transition={rolling ? { duration: 0.75, ease: 'easeOut' } : canRoll ? { repeat: Infinity, duration: 1.2 } : { duration: 0.2 }}
      whileTap={canRoll ? { scale: 0.88 } : undefined}
      className="grid shrink-0 grid-cols-3 grid-rows-3 shadow-xl disabled:cursor-default"
      style={{
        width: size, height: size, padding: size * 0.15, gap: size * 0.02, borderRadius: size * 0.2, background: skin.face,
        boxShadow: flat ? '0 3px 6px rgba(0,0,0,.35), inset 0 -3px 5px rgba(0,0,0,.12)' : canRoll ? `0 0 0 4px ${color}, 0 10px 30px ${color}88` : `0 10px 24px ${skin.glow}55`,
      }}
    >
      {Array.from({ length: 9 }, (_, i) => {
        const x = i % 3;
        const y = Math.floor(i / 3);
        const on = PIPS[face].some(([px, py]) => px === x && py === y);
        return <span key={i} className="m-auto rounded-full" style={{ width: size * 0.17, height: size * 0.17, background: on ? skin.pip : 'transparent' }} />;
      })}
    </motion.button>
  );
}
