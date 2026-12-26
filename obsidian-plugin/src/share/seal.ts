// Sealing what is shared (docs/design/share-link.md §4 and §9.3): AES-256-GCM of the browser, every piece with new random bytes.
//
//   main key (32 random bytes; on the owner's devices only)
//     ├─ token        shows the server that a device is the owner's; the server knows its SHA-256 only
//     ├─ list keys    the list of what is shared
//     └─ link key     one for each share, from its id: the part of the link after #
//          └─ share keys: one that seals, one that names files
//
// A piece says what it is (which share, which file, which part of how many): a server that mixes pieces up, leaves one
// out or gives one of another share is found out, not only one that changes bytes.
// Needs no page: only crypto.subtle, which Obsidian, browsers (https) and Node all have.

import { ID, LIST, PIECE, SEAL, ShareError } from './wire';

type Bytes = Uint8Array<ArrayBuffer>;
/** (The types of crypto.subtle want bytes that no other thread can change: these never are such.) */
const own = (b: Uint8Array): Bytes => b as Bytes;
const utf8 = (s: string): Bytes => own(new TextEncoder().encode(s));

// ---------------------------------------------------------------- base64url

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VALUE = new Map([...ABC].map((c, i) => [c, i]));

/** [b] in letters that need no care in an address. */
export function toText(b: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out.push(ABC[n >> 18], ABC[(n >> 12) & 63], i + 1 < b.length ? ABC[(n >> 6) & 63] : '', i + 2 < b.length ? ABC[n & 63] : '');
  }
  return out.join('');
}

/** The bytes of [s]; null when toText did not write it (each text is one row of bytes, and the other way round). */
export function fromText(s: string): Bytes | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let n = 0, bits = 0, at = 0;
  for (const c of s) {
    n = ((n << 6) | VALUE.get(c)!) & 0xffff;
    bits += 6;
    if (bits >= 8) { bits -= 8; out[at++] = (n >> bits) & 255; }
  }
  return (n & ((1 << bits) - 1)) === 0 ? out : null;
}

// ---------------------------------------------------------------- keys

const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
/** The owner's main key: made once, when sharing is set up. */
export const newMainKey = (): Uint8Array => random(32);
/** The id of a new share. Nobody can guess it. */
export const newShareId = (): string => toText(random(16));

/** 32 bytes that only who has [key] can make, others for every [what]. */
async function derive(key: Uint8Array, what: string): Promise<Bytes> {
  if (key.length !== 32) throw new ShareError('broken', 'a key has 32 bytes');
  const from = await crypto.subtle.importKey('raw', own(key), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8(`forma share 1/${what}`) }, from, 256));
}

const sha256 = async (b: Uint8Array): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', own(b)));

/** What an owner's device shows the server with everything it changes there. */
export const ownerToken = async (main: Uint8Array): Promise<string> => toText(await derive(main, 'owner'));
/** What the server is told once, when it is set up: it knows the token by this, and cannot make the token from it. */
export const ownerMark = async (token: string): Promise<string> => toText(await sha256(utf8(token)));

/** The key of share [id]: the part of its link after #. Every device of the owner makes the same one. */
export const linkKey = (main: Uint8Array, id: string): Promise<Uint8Array> => derive(main, `link/${id}`);

/** What seals and names the things of one share (or of the list). */
export interface Keys { id: string; seal: CryptoKey; name: CryptoKey }

/** The keys that the link key [key] of share [id] stands for. */
export async function keysOf(id: string, key: Uint8Array): Promise<Keys> {
  const [seal, name] = await Promise.all([derive(key, 'seal'), derive(key, 'name')]);
  return {
    id,
    seal: await crypto.subtle.importKey('raw', seal, 'AES-GCM', false, ['encrypt', 'decrypt']),
    name: await crypto.subtle.importKey('raw', name, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
  };
}
/** The keys of share [id] ([LIST]: of the list), on an owner's device. */
export const ownerKeys = async (main: Uint8Array, id: string): Promise<Keys> => keysOf(id, await (id === LIST ? derive(main, 'list') : linkKey(main, id)));

// ---------------------------------------------------------------- the link

/** The link of share [id] at the server [address] (https://….workers.dev). What is after # is never sent by a browser. */
export const linkOf = (address: string, id: string, key: Uint8Array, pitch = false): string => `${address.replace(/\/+$/, '')}/s/${id}#${toText(key)}${pitch ? AS_PITCH : ''}`;

/** After the key, in a link that opens as a Pitch: part of what is after #, so the server never sees it. */
const AS_PITCH = '&pitch';

/** What a link says; null when a part of it is missing (some apps cut off what is after #). */
export function readLink(link: string): { address: string; id: string; key: Uint8Array; pitch?: true } | null {
  const m = /^(https?:\/\/[^/?#]+)\/s\/([^/?#]+)\/?(?:\?[^#]*)?#([^#]*)$/.exec(link.trim());
  if (!m) return null;
  const pitch = m[3].endsWith(AS_PITCH), key = fromText(pitch ? m[3].slice(0, -AS_PITCH.length) : m[3]);
  return ID.test(m[2]) && key?.length === 32 ? { address: m[1], id: m[2], key, ...(pitch ? { pitch } : {}) } : null;
}

// ---------------------------------------------------------------- sealing

/** [plain], sealed: random bytes, then what nobody can read. [what] says what it is; it opens only as that. */
export async function seal(keys: Keys, what: string, plain: Uint8Array): Promise<Uint8Array> {
  const iv = random(12);
  const shut = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(`${keys.id}/${what}`) }, keys.seal, own(plain));
  const out = new Uint8Array(iv.length + shut.byteLength);
  out.set(iv);
  out.set(new Uint8Array(shut), iv.length);
  return out;
}

/** What [sealed] holds; throws when it was changed, is something else than [what], or the key is another. */
export async function unseal(keys: Keys, what: string, sealed: Uint8Array): Promise<Uint8Array> {
  if (sealed.length < SEAL) throw new ShareError('broken', what);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: own(sealed.subarray(0, 12)), additionalData: utf8(`${keys.id}/${what}`) }, keys.seal, own(sealed.subarray(12))));
  } catch { throw new ShareError('broken', what); }
}

/** What the head of version [version] is sealed as. */
export const headName = (version: number): string => `head/${version}`;
/** What piece [i] of the [n] of file [file] is sealed as. */
export const pieceName = (file: string, i: number, n: number): string => `file/${file}/${i}/${n}`;

/** Into how many pieces a file of [size] bytes is cut. */
export const piecesOf = (size: number): number => Math.max(1, Math.ceil(size / PIECE));
/** Piece [i] of [bytes]. */
export const pieceAt = (bytes: Uint8Array, i: number): Uint8Array => bytes.subarray(i * PIECE, (i + 1) * PIECE);

/**
 * The id a file has on the server: from what is in it, so that a picture that did not change is known there and is not
 * sent again. Made with the share's key: the server cannot tell from it whether it is some picture it knows. (The size
 * of the pieces is in it: cut another way, it is another file.)
 */
export async function fileId(keys: Keys, bytes: Uint8Array): Promise<string> {
  const hash = await sha256(bytes), text = utf8(`file/${PIECE}/${toText(hash)}`);
  return toText(new Uint8Array(await crypto.subtle.sign('HMAC', keys.name, text)).subarray(0, 16));
}
