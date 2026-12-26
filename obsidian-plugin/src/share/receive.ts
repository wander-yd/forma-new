// Reading a shared space with its link (docs/design/share-link.md §9.3): what the friend's page (S4) and Preview use. It
// needs the link and nothing else, and it can change nothing.

import { inflateSync } from 'fflate';
import type { CleanCopy } from './copy';
import { headName, keysOf, pieceName, unseal, type Keys } from './seal';
import { Lanes, ShareError, headPath, jsonOf, piecePath, type Answer, type Wire } from './wire';

/** A file as the head knows it: its id on the server, in how many pieces, how many bytes. */
export interface FileRef { id: string; pieces: number; size: number }

/** The head of a version: what the space is made of. Sealed. */
export interface Head {
  /** How this is written. A page that does not know it is too old. */
  v: 1;
  /** When it was sent (ISO). */
  sent: string;
  /** The Nodes and words (share/copy.ts), as packed JSON. */
  copy: FileRef;
  /** The pictures and files, by their name in the copy. */
  files: Record<string, FileRef>;
}

/** An answer that is not what was asked for, as an error. */
export function errorOf(a: Answer, what: string): ShareError {
  const why = a.status === 404 || a.status === 410 ? 'gone' : a.status === 401 ? 'denied' : a.status === 501 ? 'not-set-up' : a.status === 413 ? 'too-big' : a.status === 429 ? 'quota' : a.status === 507 ? 'full' : 'server';
  return new ShareError(why, `${what}: ${a.status}`);
}

/** One version of a shared space. */
export interface SharedSpace {
  version: number;
  sent: string;
  copy: CleanCopy;
  /** The names of the pictures and files that were sent. */
  names: string[];
  /** The bytes of a picture or file of the copy; null when it was not sent. Throws 'newer' or 'gone' when the owner changed something since. [progress]: how many of its pieces are there. */
  file(name: string, progress?: (done: number, of: number) => void): Promise<Uint8Array | null>;
}

/** The sealed head with the number of its version in front, as the server gives it. */
export function splitHead(bytes: Uint8Array): { version: number; sealed: Uint8Array } {
  if (bytes.length < 4) throw new ShareError('server', 'head');
  return { version: new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0), sealed: bytes.subarray(4) };
}

async function ask(wire: Wire, path: string): Promise<Answer> {
  try { return await wire('GET', path); } catch { throw new ShareError('offline', path); }
}

/** Is there another version than [version] now? 'gone': it is not shared any more. (Asks for a few bytes only.) */
export async function lookAgain(wire: Wire, id: string, version: number): Promise<'same' | 'newer' | 'gone'> {
  const a = await ask(wire, `${headPath(id)}?not=${version}`);
  if (a.status === 204) return 'same';
  if (a.status === 404 || a.status === 410) return 'gone';
  if (a.status !== 200) throw errorOf(a, 'head');
  return 'newer';
}

/** The space that share [id] shows now, opened with the [key] of its link. */
export async function readShared(wire: Wire, id: string, key: Uint8Array): Promise<SharedSpace> {
  const keys = await keysOf(id, key);
  for (let tries = 0; ; tries++) {
    const a = await ask(wire, headPath(id));
    if (a.status !== 200) throw errorOf(a, 'head');
    const { version, sealed } = splitHead(a.bytes), head = jsonOf(await unseal(keys, headName(version), sealed)) as Head;
    if (head?.v !== 1) throw new ShareError('old-forma', 'head');
    try {
      const copy = jsonOf(inflateSync(await readFile(wire, keys, version, head.copy))) as CleanCopy;
      if (copy?.rules !== 1) throw new ShareError('old-forma', 'copy');
      return { version, sent: head.sent, copy, names: Object.keys(head.files), file: async (name, progress) => (Object.prototype.hasOwnProperty.call(head.files, name) ? readFile(wire, keys, version, head.files[name], progress) : null) };
    } catch (e) {
      // (A new version came between the two questions: read that one.)
      if (!(e instanceof ShareError) || e.why !== 'newer' || tries >= 3) throw e;
    }
  }
}

async function readFile(wire: Wire, keys: Keys, version: number, ref: FileRef, progress?: (done: number, of: number) => void): Promise<Uint8Array> {
  const parts: Uint8Array[] = [], lanes = new Lanes(4);
  let done = 0;
  for (let i = 0; i < ref.pieces; i++) {
    await lanes.run(async () => {
      const a = await ask(wire, piecePath(keys.id, ref.id, i));
      if (a.status === 404) {
        const now = await lookAgain(wire, keys.id, version);
        throw new ShareError(now === 'same' ? 'server' : now, 'file');
      }
      if (a.status !== 200) throw errorOf(a, 'file');
      parts[i] = await unseal(keys, pieceName(ref.id, i, ref.pieces), a.bytes);
      progress?.(++done, ref.pieces);
    });
  }
  await lanes.done();
  if (ref.pieces === 1) return parts[0];
  const out = new Uint8Array(ref.size);
  let at = 0;
  for (const p of parts) { if (at + p.length > out.length) throw new ShareError('broken', 'file'); out.set(p, at); at += p.length; }
  return out;
}
