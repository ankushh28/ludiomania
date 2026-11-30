import { useSettings } from '@/store/settings';

/** All audio is synthesised with WebAudio, so no asset files are required. */
let ctx: AudioContext | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain: number) {
  const c = audio();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  const vol = useSettings.getState().volume * gain;
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), c.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.02);
}

const seq = (notes: [number, number, number][], type: OscillatorType = 'triangle', gain = 0.3) =>
  notes.forEach(([f, s, d]) => tone(f, s, d, type, gain));

const sfxs = {
  click: () => seq([[660, 0, 0.06]], 'square', 0.12),
  dice: () => seq(Array.from({ length: 7 }, (_, i) => [300 + Math.random() * 300, i * 0.07, 0.05] as [number, number, number]), 'square', 0.14),
  step: () => seq([[520, 0, 0.06]], 'sine', 0.25),
  cut: () => seq([[400, 0, 0.12], [260, 0.1, 0.12], [140, 0.2, 0.2]], 'sawtooth', 0.22),
  home: () => seq([[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.2]], 'triangle', 0.3),
  win: () => seq([[523, 0, 0.15], [659, 0.15, 0.15], [784, 0.3, 0.15], [1047, 0.45, 0.4]], 'triangle', 0.35),
  lose: () => seq([[392, 0, 0.2], [330, 0.2, 0.2], [262, 0.4, 0.35]], 'sine', 0.3),
  reward: () => seq([[880, 0, 0.08], [1175, 0.08, 0.08], [1568, 0.16, 0.2]], 'sine', 0.3),
  turn: () => seq([[740, 0, 0.08], [988, 0.08, 0.1]], 'sine', 0.2),
};
export type Sfx = keyof typeof sfxs;

export function play(name: Sfx) {
  if (!useSettings.getState().sfx) return;
  sfxs[name]();
}

export function vibrate(pattern: number | number[]) {
  if (useSettings.getState().vibration && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
}

const MELODY = [261.6, 329.6, 392, 523.3, 392, 329.6, 293.7, 349.2, 440, 587.3, 440, 349.2];
export function setMusic(on: boolean) {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
  if (!on) return;
  let i = 0;
  musicTimer = setInterval(() => {
    if (!useSettings.getState().music) return;
    tone(MELODY[i % MELODY.length], 0, 0.45, 'sine', 0.12);
    i++;
  }, 420);
}
