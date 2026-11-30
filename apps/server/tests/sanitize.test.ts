import { describe, expect, it } from 'vitest';
import sanitizeText from '../src/lib/sanitize';

const ch = (...codes: number[]) => String.fromCharCode(...codes);

describe('sanitizeText', () => {
  it('removes angle brackets without entity-encoding the rest', () => {
    expect(sanitizeText('<script>alert("x")</script>')).toBe('scriptalert("x")/script');
    expect(sanitizeText("Tom & Jerry's")).toBe("Tom & Jerry's");
  });
  it('strips control, zero-width and bidi-override characters', () => {
    const dirty = `a${ch(0)}b${ch(0x200b)}c${ch(0x202e)}d${ch(0x2066)}e${ch(0xfeff)}f`;
    expect(sanitizeText(dirty)).toBe('a b c d e f');
  });
  it('collapses whitespace and trims', () => {
    expect(sanitizeText('  hello \n\t  world  ')).toBe('hello world');
  });
  it('keeps unicode text and emoji', () => {
    expect(sanitizeText('Zoë 🎲 ルドー')).toBe('Zoë 🎲 ルドー');
  });
  it('returns an empty string for only-invisible input', () => {
    expect(sanitizeText(`${ch(0x200b, 0x200b)}  `)).toBe('');
  });
});
