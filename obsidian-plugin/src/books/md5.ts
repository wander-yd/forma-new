// The MD5 of a whole file: how the Reading app and Reading Log know a book, whatever its file is called
// (docs/design/read-books.md §5). Written here because crypto.subtle has none.

const SHIFTS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const SINES = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
const BLOCK = 64;

/** Hex, in small letters. */
export function md5(bytes: Uint8Array): string {
  const state = Int32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476);
  const whole = bytes.length - (bytes.length % BLOCK);
  add(state, bytes, whole);
  // The rest, a 1 bit, and the length in bits in the last 8 bytes.
  const rest = bytes.length - whole;
  const last = new Uint8Array(rest < 56 ? BLOCK : 2 * BLOCK);
  last.set(bytes.subarray(whole));
  last[rest] = 0x80;
  const view = new DataView(last.buffer);
  view.setUint32(last.length - 8, (bytes.length * 8) >>> 0, true);
  view.setUint32(last.length - 4, Math.floor(bytes.length / 2 ** 29), true);
  add(state, last, last.length);
  return [...new Uint8Array(Int32Array.from(state).buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Takes the first [length] bytes (whole blocks) of [bytes] into [state]. */
function add(state: Int32Array, bytes: Uint8Array, length: number): void {
  const words = new Int32Array(16);
  let [a0, b0, c0, d0] = state;
  for (let at = 0; at < length; at += BLOCK) {
    for (let i = 0, p = at; i < 16; i++, p += 4) words[i] = bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24);
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      let f: number, g: number;
      if (round === 0) { f = (b & c) | (~b & d); g = i; }
      else if (round === 1) { f = (d & b) | (~d & c); g = (5 * i + 1) & 15; }
      else if (round === 2) { f = b ^ c ^ d; g = (3 * i + 5) & 15; }
      else { f = c ^ (b | ~d); g = (7 * i) & 15; }
      const sum = (a + f + SINES[i] + words[g]) | 0, by = SHIFTS[(round << 2) | (i & 3)];
      a = d; d = c; c = b;
      b = (b + ((sum << by) | (sum >>> (32 - by)))) | 0;
    }
    a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
  }
  state.set([a0, b0, c0, d0]);
}
