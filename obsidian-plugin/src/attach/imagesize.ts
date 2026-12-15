// An image's size from the first bytes of its file, and the size a new picture is stored at. Plain functions, no
// browser: the note stores the size in its embed line (![[pic.png|300x169]]) so a note is laid out before its
// pictures have loaded.

export interface Size { w: number; h: number }

/** A new picture is stored at most this wide (a note is 300 px wide by default). */
export const PICTURE_MAX_WIDTH = 300;

const u16le = (b: Uint8Array, i: number): number => b[i] | (b[i + 1] << 8);
const u16be = (b: Uint8Array, i: number): number => (b[i] << 8) | b[i + 1];
const u32le = (b: Uint8Array, i: number): number => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const u32be = (b: Uint8Array, i: number): number => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const tag = (b: Uint8Array, i: number, s: string): boolean => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));

const sized = (w: number, h: number): Size | null => (w > 0 && h > 0 ? { w, h } : null);

/** The size of a PNG, GIF, JPEG, WebP or BMP file, or null (another kind, or the start of the file is cut off). */
export function imageSize(b: Uint8Array): Size | null {
  if (b.length >= 24 && b[0] === 137 && tag(b, 1, 'PNG') && tag(b, 12, 'IHDR')) return sized(u32be(b, 16), u32be(b, 20));
  if (b.length >= 10 && (tag(b, 0, 'GIF87a') || tag(b, 0, 'GIF89a'))) return sized(u16le(b, 6), u16le(b, 8));
  if (b.length >= 26 && tag(b, 0, 'BM') && u32le(b, 14) >= 40) return sized(u32le(b, 18), Math.abs(u32le(b, 22) | 0));
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) return jpegSize(b);
  if (b.length >= 25 && tag(b, 0, 'RIFF') && tag(b, 8, 'WEBP')) return webpSize(b);
  return null;
}

/** JPEG: walk the segments (each has its length) to a start-of-frame one, which holds the height, then the width. */
function jpegSize(b: Uint8Array): Size | null {
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; } // padding
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; } // markers with no length
    const len = u16be(b, i + 2);
    const frame = m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
    if (frame) return i + 9 <= b.length ? sized(u16be(b, i + 7), u16be(b, i + 5)) : null;
    i += 2 + len;
  }
  return null;
}

function webpSize(b: Uint8Array): Size | null {
  if (tag(b, 12, 'VP8 ')) return b.length >= 30 ? sized(u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff) : null;
  if (tag(b, 12, 'VP8L')) {
    if (b.length < 25 || b[20] !== 0x2f) return null;
    const v = u32le(b, 21);
    return sized((v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1);
  }
  if (tag(b, 12, 'VP8X')) return b.length < 30 ? null : sized((b[24] | (b[25] << 8) | (b[26] << 16)) + 1, (b[27] | (b[28] << 8) | (b[29] << 16)) + 1);
  return null;
}

/** The size to store for a picture of [natural] size: as it is, or [PICTURE_MAX_WIDTH] wide in the same shape. */
export function storedSize(natural: Size | null): Size | null {
  if (!natural) return null;
  if (natural.w <= PICTURE_MAX_WIDTH) return { ...natural };
  return { w: PICTURE_MAX_WIDTH, h: Math.max(1, Math.round((natural.h * PICTURE_MAX_WIDTH) / natural.w)) };
}

const MIME_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/avif': 'avif' };

/** The file extension for a picture of MIME type [mime] (an unknown picture type is named like a PNG). */
export function extensionOfMime(mime: string): string {
  return MIME_EXT[mime.toLowerCase()] ?? 'png';
}
