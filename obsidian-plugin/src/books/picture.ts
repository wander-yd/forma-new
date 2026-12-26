// Which pictures of a book can be shown, by what is in the file and not by its name (docs/design/read-books.md §6).

import { imageSize, type Size } from '../attach/imagesize';

/** A picture of a book, safe to put in an img. */
export interface BookPicture { bytes: Uint8Array; type: string; size: Size }

/** A picture with more pixels than this takes hundreds of MB once shown, however small its file is. */
const MAX_PIXELS = 50_000_000;

/** What a picture is, by its first bytes. A drawing (svg) is none: it is a page of its own. */
function typeOf(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49) return 'image/webp';
  return b[0] === 0x42 && b[1] === 0x4d ? 'image/bmp' : null;
}

/** The size a browser gives a GIF: that of its screen, or of a frame that is larger. */
function gifSize(b: Uint8Array, screen: Size): Size {
  const u16 = (i: number): number => b[i] | (b[i + 1] << 8), table = (flags: number): number => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let { w, h } = screen, i = 13 + table(b[10]);
  while (i < b.length) {
    if (b[i] === 0x2c && i + 10 < b.length) {
      w = Math.max(w, u16(i + 1) + u16(i + 5));
      h = Math.max(h, u16(i + 3) + u16(i + 7));
      i += 11 + table(b[i + 9]);
    } else if (b[i] === 0x21) i += 2;
    else break;
    while (i < b.length && b[i] !== 0) i += b[i] + 1; // its data, in pieces that each say how long they are
    i++;
  }
  return { w, h };
}

/** The picture in [bytes]; null when it is damaged, of a kind that is not shown, or far too large. */
export function bookPicture(bytes: Uint8Array): BookPicture | null {
  const type = typeOf(bytes), said = type && imageSize(bytes);
  if (!type || !said) return null;
  const size = type === 'image/gif' ? gifSize(bytes, said) : said;
  return size.w * size.h <= MAX_PIXELS ? { bytes, type, size } : null;
}
