import type { Config } from 'tailwindcss';

export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      screens: { land: { raw: '(min-aspect-ratio: 5/4)' } },
      colors: {
        ludo: { red: '#ef4444', green: '#22c55e', yellow: '#facc15', blue: '#3b82f6' },
      },
      keyframes: {
        pulseRing: { '0%': { boxShadow: '0 0 0 0 rgba(255,255,255,.9)' }, '100%': { boxShadow: '0 0 0 14px rgba(255,255,255,0)' } },
      },
      animation: { pulseRing: 'pulseRing 1.1s ease-out infinite' },
    },
  },
  plugins: [],
} satisfies Config;
