// The files inside an EPUB (a zip), unpacked one at a time and never past a limit (docs/design/read-books.md §6). A book is
// made by somebody else: what the zip says about itself is not believed. A file that unpacks to more than it says is
// damaged, whatever it says, and a zip that says more than the limit is not unpacked at all.

import { Inflate, inflateSync } from 'fflate';

/** Why a book cannot be shown. */
export type BookTrouble = 'damaged' | 'locked' | 'toobig';

const WORDS: Record<BookTrouble, string> = {
  damaged: 'This book is damaged.',
  locked: 'This book is locked (DRM).',
  toobig: 'This book is too big to show here.',
};
/** The sentence that says so. */
export const bookTroubleText = (t: BookTrouble): string => WORDS[t];

export class BookError extends Error {
  constructor(readonly why: BookTrouble) { super(bookTroubleText(why)); }
}

const MB = 1024 * 1024;
/** [unpacked]: all files that can be read, together. [file]: the book itself (ask bookTooBig before it is read at all). */
const LIMITS = { phone: { unpacked: 40 * MB, file: 100 * MB }, desktop: { unpacked: 150 * MB, file: 300 * MB } };
export const bookTooBig = (bytes: number, phone: boolean): boolean => bytes > LIMITS[phone ? 'phone' : 'desktop'].file;

/** Never read: fonts, sound, video, scripts and styles. They do not count for the limit either. */
const UNUSED = /\.(?:ttf|otf|ttc|woff2?|mp3|mp4|m4a|m4v|aac|ogg|oga|ogv|opus|wav|webm|mov|css|js)$/i;
/** How much is unpacked before looking again whether it is too much: 1 byte can become 1,032, so at most 17 MB. */
const STEP = 16 * 1024;

interface Entry { at: number; packed: number; size: number; sum: number; method: number; locked: boolean }

const latin = new TextDecoder('latin1'), utf8 = new TextDecoder('utf-8', { fatal: true });
/** A name in the zip: UTF-8, also where the zip does not say so; else byte by byte. */
function nameOf(b: Uint8Array): string {
  try { return utf8.decode(b); } catch { return latin.decode(b); }
}

const alike = (name: string): string => name.normalize('NFC').toLowerCase();

export class Zip {
  private readonly entries = new Map<string, Entry>();
  private lower: Map<string, string> | null = null;

  constructor(private readonly bytes: Uint8Array, phone: boolean) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = (i: number): number => view.getUint16(i, true), u32 = (i: number): number => view.getUint32(i, true);
    // The end record is at the end, before a comment of up to 65,535 bytes.
    let end = bytes.length - 22;
    for (const stop = Math.max(0, end - 65_535); end >= stop && u32(end) !== 0x06054b50;) end--;
    if (end < 0 || u32(end) !== 0x06054b50) throw new BookError('damaged');
    let at = u32(end + 16), total = 0;
    for (let n = u16(end + 10); n > 0; n--) {
      if (at + 46 > bytes.length || u32(at) !== 0x02014b50) throw new BookError('damaged');
      const nameLength = u16(at + 28);
      const name = nameOf(bytes.subarray(at + 46, at + 46 + nameLength)).replace(/\\/g, '/').replace(/^\/+/, '');
      const e: Entry = { at: u32(at + 42), packed: u32(at + 20), size: u32(at + 24), sum: u32(at + 16), method: u16(at + 10), locked: (u16(at + 8) & 1) !== 0 };
      if (!UNUSED.test(name) && !name.endsWith('/')) {
        // (Of two files with one name the last counts, as for any zip program; both are in the total.)
        total += e.size;
        if (total > LIMITS[phone ? 'phone' : 'desktop'].unpacked) throw new BookError('toobig');
        this.entries.set(name, e);
      }
      at += 46 + nameLength + u16(at + 30) + u16(at + 32);
    }
  }

  names(): string[] { return [...this.entries.keys()]; }

  /** The name the file [path] has in the zip: some books write it in other capitals, or é as e and an accent. Null when it is not there. */
  find(path: string): string | null {
    if (this.entries.has(path)) return path;
    if (!this.lower) {
      this.lower = new Map();
      for (const n of this.entries.keys()) if (!this.lower.has(alike(n))) this.lower.set(alike(n), n);
    }
    return this.lower.get(alike(path)) ?? null;
  }

  /** The file called [name] (as find gives it), or null when it is not there. Throws BookError when it cannot be unpacked. */
  read(name: string): Uint8Array | null {
    const e = this.entries.get(name), b = this.bytes;
    if (!e) return null;
    if (e.locked) throw new BookError('locked');
    if (e.at + 30 > b.length || b[e.at] !== 0x50 || b[e.at + 1] !== 0x4b || b[e.at + 2] !== 3 || b[e.at + 3] !== 4) throw new BookError('damaged');
    const start = e.at + 30 + (b[e.at + 26] | (b[e.at + 27] << 8)) + (b[e.at + 28] | (b[e.at + 29] << 8));
    if (start + e.packed > b.length) throw new BookError('damaged');
    const packed = b.subarray(start, start + e.packed);
    if (e.method !== 0 && e.method !== 8) throw new BookError('damaged');
    const out = e.method === 0 ? packed : unpack(packed, e.size);
    // (Damaged words often unpack without an error, into others.)
    if (out.length !== e.size || sumOf(out) !== e.sum) throw new BookError('damaged');
    return out;
  }
}

let table: Uint32Array | null = null;
/** The check sum (CRC-32) a zip keeps of each file. */
function sumOf(b: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  let c = -1;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

/** A block that is only copied is given out when all of it is there: 64 KB, so 4 steps can pass with nothing. */
const IDLE = 8;

/** [packed] unpacked, [size] bytes at most. */
function unpack(packed: Uint8Array, size: number): Uint8Array {
  if (packed.length <= STEP) { // small enough to take whole, which is quicker; one byte more tells when it is more than it says
    let whole: Uint8Array;
    try { whole = inflateSync(packed, { out: new Uint8Array(size + 1) }); } catch { throw new BookError('damaged'); }
    if (whole.length > size) throw new BookError('damaged');
    return whole;
  }
  const out = new Uint8Array(size);
  let n = 0;
  const inflate = new Inflate((part) => {
    if (n + part.length > size) throw new BookError('damaged');
    out.set(part, n);
    n += part.length;
  });
  try {
    // What comes after the end of the packed words is not pushed: fflate piles it up and copies the pile each time.
    for (let i = 0, idle = 0; i < packed.length && idle < IDLE; i += STEP) {
      const before = n;
      inflate.push(packed.subarray(i, i + STEP), i + STEP >= packed.length);
      idle = n > before ? 0 : idle + 1;
    }
  } catch (e) {
    throw e instanceof BookError ? e : new BookError('damaged');
  }
  return n === size ? out : out.subarray(0, n);
}
