'use client';
import { motion } from 'framer-motion';

/** Shown while the saved login is being loaded, so pages never flash "please sign in" or redirect too early. */
export function Splash() {
  return (
    <div role="status" aria-label="Loading" className="grid min-h-[60dvh] place-items-center text-6xl">
      <motion.span animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}>🎲</motion.span>
    </div>
  );
}
