// An image's size read from the first bytes of the file (src/attach/imagesize.ts), and the size a new picture
// is stored at. Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { PICTURE_MAX_WIDTH, extensionOfMime, imageSize, storedSize } from './imagesize';

const be32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le16 = (n: number): number[] => [n & 255, (n >> 8) & 255];
const le32 = (n: number): number[] => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const bytes = (...parts: number[][]): Uint8Array => new Uint8Array(parts.flat());

// PNG: signature, IHDR with width and height.
assert.deepEqual(imageSize(bytes([137, 80, 78, 71, 13, 10, 26, 10], be32(13), ascii('IHDR'), be32(640), be32(480), [8, 6, 0, 0, 0])), { w: 640, h: 480 });
// GIF: "GIF89a", then width and height, little endian.
assert.deepEqual(imageSize(bytes(ascii('GIF89a'), le16(320), le16(200), [0, 0, 0])), { w: 320, h: 200 });
// BMP: "BM", the header says 40 bytes, then width and height (a negative height means top-down).
assert.deepEqual(imageSize(bytes(ascii('BM'), le32(0), le32(0), le32(54), le32(40), le32(100), le32(-60 >>> 0), [1, 0, 24, 0])), { w: 100, h: 60 });
// JPEG: markers until a frame (SOF0) with the height, then the width; other segments are skipped by their length.
assert.deepEqual(imageSize(bytes(
  [0xff, 0xd8], [0xff, 0xe0, 0, 16], ascii('JFIF'), [0, 1, 1, 0, 0, 1, 0, 1, 0, 0],
  [0xff, 0xc0, 0, 17, 8], [0x03, 0x00], [0x04, 0x00], [3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1],
)), { w: 1024, h: 768 });
// WebP: lossy (VP8 ), lossless (VP8L) and extended (VP8X).
assert.deepEqual(imageSize(bytes(ascii('RIFF'), le32(0), ascii('WEBP'), ascii('VP8 '), le32(10), [0, 0, 0, 0x9d, 0x01, 0x2a], le16(500), le16(300))), { w: 500, h: 300 });
{
  // VP8L packs (width - 1) and (height - 1) in 14 bits each after the 0x2f signature byte.
  const w = 123 - 1, h = 45 - 1;
  const packed = (w | (h << 14)) >>> 0;
  assert.deepEqual(imageSize(bytes(ascii('RIFF'), le32(0), ascii('WEBP'), ascii('VP8L'), le32(5), [0x2f], le32(packed))), { w: 123, h: 45 });
}
assert.deepEqual(imageSize(bytes(ascii('RIFF'), le32(0), ascii('WEBP'), ascii('VP8X'), le32(10), [0, 0, 0, 0], [0x0f, 0x27, 0], [0xc7, 0x1d, 0])), { w: 10000, h: 7624 });

// Not an image Forma can read the size of (an SVG, a PDF, a cut-off file, nothing): null.
assert.equal(imageSize(new Uint8Array(0)), null);
assert.equal(imageSize(bytes(ascii('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))), null);
assert.equal(imageSize(bytes(ascii('%PDF-1.7'))), null);
assert.equal(imageSize(bytes([137, 80, 78, 71, 13, 10, 26, 10], be32(13), ascii('IHDR'), be32(640))), null, 'cut off in the middle');
assert.equal(imageSize(bytes(ascii('GIF89a'), le16(0), le16(0))), null, 'a size of 0 is no size');

// The size a new picture is stored at: its own size, or 300 wide with the same shape when it is wider.
assert.equal(PICTURE_MAX_WIDTH, 300);
assert.deepEqual(storedSize({ w: 200, h: 100 }), { w: 200, h: 100 });
assert.deepEqual(storedSize({ w: 300, h: 100 }), { w: 300, h: 100 });
assert.deepEqual(storedSize({ w: 1920, h: 1080 }), { w: 300, h: 169 });
assert.deepEqual(storedSize({ w: 4000, h: 3000 }), { w: 300, h: 225 });
assert.deepEqual(storedSize({ w: 3000, h: 1 }), { w: 300, h: 1 }, 'never thinner than 1 px');
assert.equal(storedSize(null), null);

// The extension for a picture from the clipboard.
assert.equal(extensionOfMime('image/png'), 'png');
assert.equal(extensionOfMime('image/jpeg'), 'jpg');
assert.equal(extensionOfMime('image/svg+xml'), 'svg');
assert.equal(extensionOfMime('image/webp'), 'webp');
assert.equal(extensionOfMime('image/x-unknown'), 'png', 'unknown picture types are saved as png names');
assert.equal(extensionOfMime('IMAGE/GIF'), 'gif');

console.log('attach imagesize ok');
