import { describe, expect, it } from 'vitest';
import { readImageInfo } from '../src/lib/imageInfo';

// Minimal files: only the headers a decoder would read first, which is all the parser looks at.
const png = (w: number, h: number) => {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};

const jpeg = (w: number, h: number) => {
  // SOI, an APP0 segment to skip, then the frame header (SOF0).
  const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x10]), Buffer.alloc(14)]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x01, 0x01, 0x11, 0x00]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof]);
};

const webpExtended = (w: number, h: number) => {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'ascii');
  b.write('WEBP', 8, 'ascii');
  b.write('VP8X', 12, 'ascii');
  b.writeUIntLE(w - 1, 24, 3);
  b.writeUIntLE(h - 1, 27, 3);
  return b;
};

const webpLossy = (w: number, h: number) => {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'ascii');
  b.write('WEBP', 8, 'ascii');
  b.write('VP8 ', 12, 'ascii');
  b.writeUInt16LE(w, 26);
  b.writeUInt16LE(h, 28);
  return b;
};

describe('image header reader', () => {
  it('reads PNG sizes', () => expect(readImageInfo(png(256, 200))).toEqual({ kind: 'png', width: 256, height: 200 }));
  it('reads JPEG sizes past other segments', () => expect(readImageInfo(jpeg(300, 150))).toEqual({ kind: 'jpeg', width: 300, height: 150 }));
  it('reads WebP sizes (extended and lossy)', () => {
    expect(readImageInfo(webpExtended(256, 256))).toEqual({ kind: 'webp', width: 256, height: 256 });
    expect(readImageInfo(webpLossy(128, 64))).toEqual({ kind: 'webp', width: 128, height: 64 });
  });
  it('rejects everything else', () => {
    expect(readImageInfo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(readImageInfo(Buffer.from('GIF89a......................................'))).toBeNull();
    expect(readImageInfo(Buffer.alloc(0))).toBeNull();
    expect(readImageInfo(Buffer.from([0xff, 0xd8, 0xff]))).toBeNull(); // truncated
    expect(readImageInfo(Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(50, 0x11)]))).toBeNull(); // not a marker stream
  });
});
