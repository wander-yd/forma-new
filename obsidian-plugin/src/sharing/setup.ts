// What this device knows of the owner's share server (docs/design/share-link.md §4 and §9.5): its address and the main
// key, typed or pasted in Settings. Kept on the device only: not in data.json and not in the vault, so no sync carries it.
// Only calculates (the storage is handed in).

import type { KeyValue } from '../space/viewmemory';
import { fromText, toText } from '../share/seal';

/** Before the main key in the setup code, so that it is not taken for the server lock or for a link. */
const CODE = 'forma-setup-';
/** Before the owner mark, for the same reason. (share-server/deploy.mjs takes it off, and refuses a setup code.) */
const LOCK = 'forma-lock-';

/** What is copied to another device: whoever has it can change and stop everything that is shared. */
export const setupCode = (main: Uint8Array): string => CODE + toText(main);
/** What the server is told, so that it knows its owner. Nobody can make the key from it. */
export const serverLock = (mark: string): string => LOCK + mark;

/** The main key in a pasted setup code; null when it is none (a part is missing, or it is something else). */
export function readSetupCode(text: string): Uint8Array | null {
  const t = text.replace(/\s+/g, '');
  if (!t.startsWith(CODE)) return null;
  const key = fromText(t.slice(CODE.length));
  return key?.length === 32 ? key : null;
}

/**
 * The address of the server in what was typed: https and the name, whatever stands behind it (a link that was sent may be
 * pasted). null: no address. Plain http only on this computer itself: elsewhere the owner's token could be read on the way.
 */
export function readAddress(text: string): string | null {
  const t = text.trim();
  if (t === '') return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`);
    const here = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.username || u.password || (u.protocol !== 'https:' && !(here && u.protocol === 'http:'))) return null;
    return here || /^[^.]+(\.[^.]+)+$/.test(u.hostname) ? u.origin : null;
  } catch { return null; }
}

const KEY = 'forma-share-setup';

export interface Setup { address: string; main: Uint8Array }

export class SetupStore {
  constructor(private readonly kept: KeyValue) {}

  private read(): { address?: string; main?: string } {
    try {
      const v: unknown = JSON.parse(this.kept.get(KEY) ?? '{}');
      return v && typeof v === 'object' ? v : {};
    } catch { return {}; }
  }

  /** The address; '' while there is none. */
  get address(): string { const a = this.read().address; return typeof a === 'string' ? a : ''; }
  get main(): Uint8Array | null {
    const m = this.read().main, key = typeof m === 'string' ? fromText(m) : null;
    return key?.length === 32 ? key : null;
  }

  /** Both, or null: then nothing can be sent, and nobody is asked anything. */
  get ready(): Setup | null {
    const { address, main } = this;
    return address !== '' && main ? { address, main } : null;
  }

  setAddress(address: string): void { this.write({ ...this.read(), address }); }
  /** null: this device forgets the key. */
  setMain(main: Uint8Array | null): void { this.write({ ...this.read(), main: main ? toText(main) : undefined }); }

  private write(v: { address?: string; main?: string }): void { this.kept.set(KEY, JSON.stringify(v)); }
}
