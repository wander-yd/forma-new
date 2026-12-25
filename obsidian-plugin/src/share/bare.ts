// The last thing done to a picture of a clean copy: only what draws it is left in its file. The pictures were drawn on
// a canvas and saved again (share/pictures.ts), so where and when a photo was taken is gone by then; but what a browser
// writes into the new file is its own business (Safari's have an EXIF block). A list of what stays, like the copy's.
// Only calculates.

const u32 = (b: Uint8Array, i: number): number => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;

function joined(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** The chunks that make the picture: its size, colours, what is see-through, the points. */
const PNG_KEPT = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'sRGB', 'gAMA', 'cHRM', 'IEND']);
const PNG_START = [137, 80, 78, 71, 13, 10, 26, 10];

function barePng(b: Uint8Array): Uint8Array | null {
  const parts = [b.slice(0, 8)];
  for (let i = 8; i + 12 <= b.length;) {
    const end = i + 12 + u32(b, i), type = String.fromCharCode(...b.slice(i + 4, i + 8));
    if (end > b.length) return null;
    if (PNG_KEPT.has(type)) parts.push(b.slice(i, end));
    if (type === 'IEND') return joined(parts); // (what comes after it is no part of the picture)
    i = end;
  }
  return null;
}

/** Of the segments of a JPEG only these are not needed to draw it: APP1 to APP15 but Adobe's APP14 (how its colours are written), and comments. */
const jpegExtra = (marker: number): boolean => (marker > 0xe0 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;

function bareJpeg(b: Uint8Array): Uint8Array | null {
  const parts = [b.slice(0, 2)];
  let i = 2;
  while (i + 2 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; } // (filling)
    if (marker === 0xd9) return joined([...parts, b.slice(i, i + 2)]);
    if (i + 4 > b.length) return null;
    let end = i + 2 + ((b[i + 2] << 8) | b[i + 3]);
    // The points follow the start of a scan, up to the next marker (ff 00 is a point, ff d0 to d7 are marks among them).
    if (marker === 0xda) while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end++;
    if (end > b.length) return null;
    if (!jpegExtra(marker)) parts.push(b.slice(i, end));
    i = end;
  }
  return null;
}

/** [b], a PNG or a JPEG, with nothing in it but the picture; null when it is neither, or damaged: then it does not go. */
export function barePicture(b: Uint8Array): Uint8Array | null {
  if (b.length > 8 && PNG_START.every((x, i) => b[i] === x)) return barePng(b);
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) return bareJpeg(b);
  return null;
}
