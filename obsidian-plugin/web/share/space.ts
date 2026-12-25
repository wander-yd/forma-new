// A shared space as the friend's page holds it (docs/design/share-link.md §9.4): the map as a file, its pictures, and the
// names and sizes of its other files, all in memory. [platformOf] gives the look-only screen what it reads them through:
// nothing of it can be written, and nothing is kept on the device. No page here (the browser hands in how an address is
// made of bytes), so a test can check it.

import { fileKind } from '../../src/attach/embed';
import type { Links, Vault, VaultFile } from '../../src/core/platform';
import type { Files } from '../../src/core/files';
import { writeMap } from '../../src/forma';
import type { SharedSpace } from '../../src/share/receive';
import { Lanes } from '../../src/share/wire';
import { mapName } from './words';

export interface Opened {
  /** The map's path on this page. */
  path: string;
  title: string;
  version: number;
  sent: string;
  /** The map and the pictures by path; a file card has its size and no bytes. */
  files: Map<string, { bytes: Uint8Array | null; size: number }>;
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png' };

/**
 * All of [space] that is shown: the pictures are fetched now (a few at a time; [progress]: how many are there), the other
 * files are cards that are not fetched (S6). Throws 'newer' or 'gone' when the owner changed something meanwhile.
 */
export async function openSpace(space: SharedSpace, progress?: (done: number, of: number) => void): Promise<Opened> {
  const { copy } = space, path = mapName(copy.title);
  const map = writeMap({ sheets: [copy.sheet], entries: {} }, 'forma');
  const files: Opened['files'] = new Map([[path, { bytes: map, size: map.length }]]);
  const cards = new Set(copy.files.map((f) => f.name));
  for (const f of copy.files) files.set(f.name, { bytes: null, size: f.size });
  const pictures = space.names.filter((n) => !cards.has(n) && fileKind(n) === 'image'), lanes = new Lanes(4);
  let done = 0;
  progress?.(done, pictures.length);
  for (const name of pictures) {
    await lanes.run(async () => {
      const bytes = await space.file(name);
      if (bytes) files.set(name, { bytes, size: bytes.length });
      progress?.(++done, pictures.length);
    });
  }
  await lanes.done();
  return { path, title: copy.title, version: space.version, sent: space.sent, files };
}

export interface ShownSpace {
  files: Files;
  vault: Vault;
  links: Links;
  /** The addresses made for the pictures are given up. */
  close(): void;
}

const refuse = (): Promise<never> => Promise.reject(new Error('this space is look only'));

/** [opened] as the screen reads it. [address] makes a page address of bytes (a blob URL); [drop] gives one up. */
export function platformOf(opened: Opened, address: (bytes: Uint8Array, type: string) => string, drop: (url: string) => void): ShownSpace {
  const urls = new Map<string, string>();
  const entries = new Map<string, VaultFile>();
  for (const [path, { size }] of opened.files) {
    const dot = path.lastIndexOf('.');
    entries.set(path, { path, name: path, basename: dot > 0 ? path.slice(0, dot) : path, extension: dot > 0 ? path.slice(dot + 1).toLowerCase() : '', mtime: 0, size });
  }
  const bytesOf = (path: string): Uint8Array | null => opened.files.get(path)?.bytes ?? null;
  const readBytes = async (path: string): Promise<Uint8Array> => {
    const b = bytesOf(path);
    if (!b) throw new Error(`${path} is not on this page`);
    return b;
  };
  const files: Files = {
    exists: async (path) => opened.files.has(path),
    read: async (path) => new TextDecoder().decode(await readBytes(path)),
    readBytes,
    write: refuse, writeBytes: refuse, mkdir: refuse,
  };
  const vault: Vault = {
    list: (extensions) => [...entries.values()].filter((f) => !extensions || extensions.includes(f.extension)),
    get: (path) => entries.get(path) ?? null,
    url: (path) => {
      const made = urls.get(path), bytes = bytesOf(path), type = MIME[entries.get(path)?.extension ?? ''];
      if (made !== undefined || !bytes || !type) return made ?? null;
      const url = address(bytes, type);
      urls.set(path, url);
      return url;
    },
    attachmentPath: refuse,
    watch: () => () => {},
  };
  // Nothing outside this space can be opened: the screen itself says "Not shared" (src/mapscreen.ts).
  const links: Links = {
    open: () => {}, follow: () => {},
    resolve: (text) => { const name = text.split('#')[0]; return entries.has(name) ? name : null; },
    textFor: (path) => path,
    placeLinks: () => [],
    tags: () => [],
  };
  return { files, vault, links, close: () => { for (const url of urls.values()) drop(url); urls.clear(); } };
}
