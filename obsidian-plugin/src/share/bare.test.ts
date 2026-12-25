// What is left in the file of a picture of a clean copy (src/share/bare.ts). Run with `npm test`.
// (Real pictures, from a browser: smoke/share.mjs.)
import assert from 'node:assert/strict';
import { barePicture } from './bare';

const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const has = (b: Uint8Array | null, s: string): boolean => Buffer.from(b!).toString('latin1').includes(s);

// ---- JPEG
const seg = (marker: number, body: number[]): number[] => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const picture = [...seg(0xdb, [1, 2]), ...seg(0xc0, [8, 0, 1, 0, 1]), ...seg(0xda, [9]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, ...seg(0xc4, [7]), ...seg(0xda, [9]), 0x78, 0xff, 0xd9];
const jpeg = [0xff, 0xd8, ...seg(0xe0, ascii('JFIF')), ...seg(0xe1, ascii('Exif SECRET gps')), ...seg(0xe2, ascii('ICC SECRET')), ...seg(0xed, ascii('SECRET')), ...seg(0xee, ascii('Adobe')), ...seg(0xfe, ascii('SECRET words')), 0xff, ...picture, ...ascii('SECRET at the end')];
assert.deepEqual([...barePicture(new Uint8Array(jpeg))!], [0xff, 0xd8, ...seg(0xe0, ascii('JFIF')), ...seg(0xee, ascii('Adobe')), ...picture], 'all scans stay, nothing else');
assert.equal(barePicture(new Uint8Array(jpeg.slice(0, 60))), null, 'cut off');
const between = [0xff, 0xd8, ...seg(0xda, [9]), 0x12, ...seg(0xe1, ascii('SECRET')), 0xff, 0xd9];
assert.ok(!has(barePicture(new Uint8Array(between)), 'SECRET'), 'also behind the points');

// ---- PNG
const chunk = (type: string, body: number[]): number[] => [0, 0, 0, body.length, ...ascii(type), ...body, 1, 2, 3, 4];
const start = [137, 80, 78, 71, 13, 10, 26, 10], kept = [...chunk('IHDR', Array(13).fill(1)), ...chunk('IDAT', [5, 6])];
const png = [...start, ...chunk('IHDR', Array(13).fill(1)), ...chunk('tEXt', ascii('SECRET')), ...chunk('eXIf', ascii('SECRET')), ...chunk('iTXt', ascii('SECRET')), ...chunk('IDAT', [5, 6]), ...chunk('IEND', []), ...ascii('SECRET')];
assert.deepEqual([...barePicture(new Uint8Array(png))!], [...start, ...kept, ...chunk('IEND', [])]);
assert.equal(barePicture(new Uint8Array(png.slice(0, 50))), null, 'cut off');

for (const other of ['GIF89a and more', 'RIFF....WEBP', '<svg>', '']) assert.equal(barePicture(new Uint8Array(ascii(other))), null, `${other} does not go`);
console.log('share/bare: nothing but the picture ok');
