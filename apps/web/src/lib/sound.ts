import { useSettings } from '@/store/settings';

/**
 * Game audio. Everything is synthesised with WebAudio, so the game works with no asset files.
 *
 * "Meme" sounds (the default) are voice-like shouts and stings built from a formant filter bank, so they sound
 * like a person shouting "FAAAH!" without shipping anyone's copyrighted recording. To use a real recording
 * instead, drop an mp3 named after the event into `apps/web/public/sounds/` (for example `cut.mp3`): a file that
 * exists always wins over the synthesised sound. See `public/sounds/README.md` for the list of names.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    // A soft limiter on the master bus so stacked shouts never clip.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    master = ctx.createGain();
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

const vol = () => useSettings.getState().volume;
const out = () => master ?? ctx!.destination;

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain: number) {
  const c = audio();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  const v = vol() * gain;
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(Math.max(v, 0.0002), c.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(out());
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.02);
}

const seq = (notes: [number, number, number][], type: OscillatorType = 'triangle', gain = 0.3) =>
  notes.forEach(([f, s, d]) => tone(f, s, d, type, gain));

/** A pitch glide, used for slides, booms and boings. */
function glide(from: number, to: number, start: number, dur: number, type: OscillatorType, gain: number) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(to, 20), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(vol() * gain, 0.0002), t + Math.min(0.02, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out());
  o.start(t);
  o.stop(t + dur + 0.03);
}

function noise(start: number, dur: number, gain: number, hp = 0, lp = 8000) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + start;
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = buf;
  const hpf = c.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.frequency.value = hp;
  const lpf = c.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.value = lp;
  const g = c.createGain();
  g.gain.setValueAtTime(Math.max(vol() * gain, 0.0002), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(hpf).connect(lpf).connect(g).connect(out());
  s.start(t);
}

/** Drum hit: a fast pitch drop. `pitch` is the starting frequency (dhol ~150, tabla ~330). */
const drum = (start: number, pitch: number, gain = 0.5) => {
  glide(pitch, pitch * 0.35, start, 0.16, 'sine', gain);
  noise(start, 0.04, gain * 0.35, 1200);
};

// Rough formant frequencies (Hz) of vowels; a sawtooth through these sounds like a sung or shouted vowel.
const VOWEL = {
  a: [800, 1150, 2900],
  o: [500, 900, 2800],
  e: [400, 2000, 2800],
  u: [320, 800, 2500],
  i: [300, 2300, 3000],
} as const;
type Vowel = keyof typeof VOWEL;

/**
 * A human-sounding shout. `pitch` is the fundamental over time as [seconds, Hz] points, `vowel` shapes the mouth.
 * `vibrato` adds the wobble of a held note, `rasp` adds the roughness of shouting.
 */
function voice(start: number, dur: number, pitch: [number, number][], vowel: Vowel, gain = 0.5, opts: { vibrato?: number; rasp?: number; vowelTo?: Vowel } = {}) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + start;
  const src = c.createOscillator();
  src.type = 'sawtooth';
  src.frequency.setValueAtTime(pitch[0][1], t);
  for (const [s, f] of pitch.slice(1)) src.frequency.linearRampToValueAtTime(f, t + s);

  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(Math.max(vol() * gain, 0.0002), t + 0.03);
  env.gain.setValueAtTime(Math.max(vol() * gain, 0.0002), t + Math.max(0.04, dur - 0.12));
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  const to = VOWEL[opts.vowelTo ?? vowel];
  VOWEL[vowel].forEach((f, i) => {
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 7 + i * 3;
    bp.frequency.setValueAtTime(f, t);
    if (opts.vowelTo) bp.frequency.linearRampToValueAtTime(to[i], t + dur);
    const g = c.createGain();
    g.gain.value = [1, 0.7, 0.35][i];
    src.connect(bp).connect(g).connect(env);
  });
  if (opts.vibrato) {
    const lfo = c.createOscillator();
    const lg = c.createGain();
    lfo.frequency.value = 5.5;
    lg.gain.value = opts.vibrato;
    lfo.connect(lg).connect(src.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
  env.connect(out());
  src.start(t);
  src.stop(t + dur + 0.05);
  if (opts.rasp) noise(start, dur * 0.8, opts.rasp * gain, 1500, 6000);
}

/** The classic loud air-horn: a detuned stack of saws, a minor-third cluster. */
function airhorn(start: number, dur: number, gain = 0.3) {
  [440, 554, 659, 466].forEach((f, i) => tone(f * (1 + (i % 2 ? 0.004 : -0.004)), start, dur, 'sawtooth', gain / 2));
}

// ---------------------------------------------------------------------------------------------------------------
// Sound table. Every game moment has a meme version and a plain version.
// ---------------------------------------------------------------------------------------------------------------
const plain = {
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
export type Sfx = keyof typeof plain
  | 'six' | 'one' | 'enter' | 'gotCut' | 'threeSixes' | 'skip' | 'safe';

const meme: Partial<Record<Sfx, () => void>> = {
  // Rolled a 6: air horn, a hype shout and a dhol roll.
  six: () => {
    airhorn(0, 0.5, 0.3);
    voice(0.05, 0.7, [[0, 300], [0.25, 460], [0.7, 420]], 'a', 0.5, { vibrato: 8, rasp: 0.25 });
    [0.5, 0.62, 0.74].forEach((s) => drum(s, 150, 0.5));
  },
  // Rolled a 1: the sad trombone, "wah wah wah waaah".
  one: () => {
    [[311, 0], [293, 0.32], [277, 0.64]].forEach(([f, s]) => glide(f * 1.02, f, s, 0.3, 'sawtooth', 0.28));
    glide(262, 196, 0.98, 0.7, 'sawtooth', 0.3);
  },
  // Token leaves the yard and enters the board: a bouncy "boing" with a tabla pat and a "yo!".
  enter: () => {
    glide(220, 660, 0, 0.18, 'sine', 0.4);
    drum(0.02, 330, 0.4);
    voice(0.14, 0.22, [[0, 330], [0.22, 420]], 'o', 0.35, { vibrato: 4 });
  },
  // Cutting a token: an over-the-top "FAAAAAH!" with a bass boom.
  cut: () => {
    voice(0, 1.15, [[0, 440], [0.12, 620], [0.9, 540], [1.15, 380]], 'a', 0.7, { vibrato: 10, rasp: 0.5 });
    glide(110, 40, 0, 0.5, 'sine', 0.7);
    noise(0, 0.12, 0.5, 600);
  },
  // Your own token got cut: a falling "aiyooo".
  gotCut: () => {
    voice(0, 0.9, [[0, 520], [0.35, 600], [0.9, 260]], 'a', 0.55, { vibrato: 7, vowelTo: 'u' });
    glide(160, 55, 0.05, 0.5, 'sine', 0.5);
  },
  // Token reaches home: a tabla run and a happy "yeahh".
  home: () => {
    [0, 0.09, 0.18, 0.27].forEach((s, i) => drum(s, 300 + i * 40, 0.35));
    voice(0.35, 0.5, [[0, 350], [0.4, 520]], 'e', 0.45, { vibrato: 6 });
    seq([[784, 0.35, 0.12], [988, 0.47, 0.12], [1319, 0.59, 0.25]], 'triangle', 0.25);
  },
  // Won the game: dhol celebration, air horn, a shout and a victory run.
  win: () => {
    for (let i = 0; i < 8; i++) drum(i * 0.12, i % 2 ? 140 : 190, 0.5);
    airhorn(0.2, 0.7, 0.3);
    voice(0.15, 1, [[0, 330], [0.3, 500], [1, 450]], 'a', 0.55, { vibrato: 9, rasp: 0.3 });
    seq([[523, 1, 0.14], [659, 1.14, 0.14], [784, 1.28, 0.14], [1047, 1.42, 0.5]], 'triangle', 0.35);
  },
  // Lost the game: the long sad trombone.
  lose: () => {
    [[392, 0], [370, 0.4], [349, 0.8]].forEach(([f, s]) => glide(f * 1.02, f, s, 0.38, 'sawtooth', 0.28));
    glide(330, 165, 1.2, 1, 'sawtooth', 0.3);
  },
  // Three sixes in a row and the turn is lost: a record-scratch and a groan.
  threeSixes: () => {
    glide(900, 120, 0, 0.35, 'sawtooth', 0.3);
    noise(0, 0.3, 0.3, 2000);
    voice(0.3, 0.7, [[0, 260], [0.7, 150]], 'o', 0.5, { vowelTo: 'u', rasp: 0.2 });
  },
  // Turn passed because no move was possible: a small "bruh" thud.
  skip: () => {
    voice(0, 0.4, [[0, 200], [0.4, 130]], 'u', 0.4, { vowelTo: 'o' });
  },
  // Your turn: a temple-bell "tring".
  turn: () => {
    tone(1568, 0, 0.5, 'sine', 0.25);
    tone(2349, 0, 0.35, 'sine', 0.12);
    tone(1175, 0.12, 0.45, 'sine', 0.2);
  },
};

// Events that only exist in meme mode fall back to a plain equivalent when meme sounds are off.
const plainFallback: Partial<Record<Sfx, keyof typeof plain>> = {
  six: 'reward', one: 'lose', enter: 'step', gotCut: 'cut', threeSixes: 'lose', skip: 'turn', safe: 'step',
};

// ---------------------------------------------------------------------------------------------------------------
// Custom recordings: apps/web/public/sounds/<name>.mp3 (or .ogg/.wav) override the synthesised sound.
// ---------------------------------------------------------------------------------------------------------------
const custom = new Map<string, AudioBuffer>();
let preloading = false;

/** `public/sounds/manifest.json` maps a sound name to a file, e.g. {"cut": "cut.mp3"}. Empty by default: one request, no 404s. */
async function preloadCustom(c: AudioContext) {
  try {
    const res = await fetch('/sounds/manifest.json', { cache: 'no-cache' });
    if (!res.ok) return;
    const files = (await res.json()) as Record<string, unknown>;
    await Promise.all(Object.entries(files).map(async ([name, file]) => {
      if (typeof file !== 'string' || !/^[\w.-]+$/.test(file)) return;
      try {
        const r = await fetch(`/sounds/${file}`, { cache: 'force-cache' });
        if (r.ok) custom.set(name, await c.decodeAudioData(await r.arrayBuffer()));
      } catch { /* a bad file just means the built-in sound plays */ }
    }));
  } catch { /* no manifest: built-in sounds only */ }
}

function preload() {
  const c = audio();
  if (!c || preloading) return;
  preloading = true;
  void preloadCustom(c);
}

function playBuffer(buf: AudioBuffer) {
  const c = audio();
  if (!c) return;
  const g = c.createGain();
  g.gain.value = vol();
  const s = c.createBufferSource();
  s.buffer = buf;
  s.connect(g).connect(out());
  s.start();
}

const lastPlayed = new Map<string, number>();

export function play(name: Sfx) {
  const st = useSettings.getState();
  if (!st.sfx) return;
  // Never let the same sound stack on itself (a burst of events after a lag spike).
  const now = performance.now();
  if (name !== 'step' && now - (lastPlayed.get(name) ?? 0) < 120) return;
  lastPlayed.set(name, now);

  preload();
  const buf = custom.get(name);
  if (buf) return playBuffer(buf);

  if (st.memeSounds) {
    const m = meme[name];
    if (m) return m();
  }
  const p = plain[(name in plain ? name : plainFallback[name] ?? 'click') as keyof typeof plain];
  p();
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
