/**
 * Cleans user-provided display text (names, chat, notes).
 *
 * Output is rendered by React, which already escapes HTML, so entity-encoding here would only
 * show players "&lt;" instead of "<". Instead we remove what is never legitimate in a display
 * string: angle brackets, control characters, and invisible / bidi-override characters that
 * are used to spoof names. Whitespace is collapsed.
 */
const INVISIBLE_RANGES: [number, number][] = [
  [0x0000, 0x001f], // C0 controls
  [0x007f, 0x009f], // DEL and C1 controls
  [0x200b, 0x200f], // zero-width space/joiners, LRM/RLM
  [0x2028, 0x202e], // line/paragraph separators, bidi embeddings and overrides
  [0x2060, 0x2069], // word joiner, invisible operators, bidi isolates
  [0xfeff, 0xfeff], // BOM / zero-width no-break space
];

const INVISIBLE = new RegExp(
  `[${INVISIBLE_RANGES.map(([a, b]) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`).join('')}]`,
  'g',
);

export default function sanitizeText(input: string): string {
  return input.replace(INVISIBLE, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
}
