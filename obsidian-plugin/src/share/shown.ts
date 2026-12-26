// A clean copy (share/copy.ts) as a look-only screen reads it: the map as a file, its pictures, and the names and sizes of
// its other files, all in memory. The friend's page shows a share by it (web/share/), Preview what would be sent
// (sharing/preview.ts). Nothing of it can be written, and nothing is kept on the device. No page here (the caller hands in
// how an address is made of bytes), so a test can check it.

import type { Links, Vault, VaultFile } from '../core/platform';
import type { Files } from '../core/files';
import { writeMap } from '../forma';
import { type CleanCopy, mapName } from './copy';

export interface Opened {
  /** The map's path in it. */
  path: string;
  title: string;
  version: number;
  sent: string;
  /** The maps and the pictures by path; a file card has its size, and no bytes until it is asked for. */
  files: Map<string, { bytes: Uint8Array | null; size: number }>;
  /** The names of the file cards whose bytes can be had. */
  cards: Set<string>;
  /** The title of each map, by its path: the one shared, and those behind its doors. */
  titles: Map<string, string>;
}

/** [copy] as files, with no picture in it yet: put each into [files] under its name. */
export function openedCopy(copy: CleanCopy, version: number, sent: string): Opened {
  const path = mapName(copy.title), maps = [{ name: path, title: copy.title, sheet: copy.sheet }, ...(copy.behind ?? [])];
  const files: Opened['files'] = new Map();
  for (const m of maps) {
    const bytes = writeMap({ sheets: [m.sheet], entries: {} }, 'forma');
    files.set(m.name, { bytes, size: bytes.length });
  }
  for (const f of copy.files) files.set(f.name, { bytes: null, size: f.size });
  return { path, title: copy.title, version, sent, files, cards: new Set(copy.files.filter((f) => !f.off).map((f) => f.name)), titles: new Map(maps.map((m) => [m.name, m.title])) };
}

export { mapName };

const MIME: Record<string, string> = {
  jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', opus: 'audio/ogg', aac: 'audio/aac', '3gp': 'video/3gpp',
};

export interface ShownSpace {
  files: Files;
  vault: Vault;
  links: Links;
  /** The addresses made for the pictures are given up. */
  close(): void;
}

const refuse = (): Promise<never> => Promise.reject(new Error('this space is look only'));

/** [opened] as the screen reads it. [address] makes a page address of bytes (a blob URL); [drop] gives one up; [go] shows another of its maps. */
export function platformOf(opened: Opened, address: (bytes: Uint8Array, type: string) => string, drop: (url: string) => void, go?: (path: string) => void): ShownSpace {
  const urls = new Map<string, string>();
  const entries = new Map<string, VaultFile>();
  for (const [path, { size }] of opened.files) {
    const dot = path.lastIndexOf('.');
    entries.set(path, { path, name: path, basename: dot > 0 ? path.slice(0, dot) : path, extension: dot > 0 ? path.slice(dot + 1).toLowerCase() : '', mtime: 0, size });
  }
  const bytesOf = (path: string): Uint8Array | null => opened.files.get(path)?.bytes ?? null;
  const readBytes = async (path: string): Promise<Uint8Array> => {
    const b = bytesOf(path);
    if (!b) throw new Error(`${path} is not in this copy`);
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
      const made = urls.get(path), bytes = bytesOf(path), type = MIME[entries.get(path)?.extension ?? ''] ?? 'application/octet-stream';
      if (made !== undefined || !bytes || entries.get(path)?.extension === 'forma') return made ?? null;
      const url = address(bytes, type);
      urls.set(path, url);
      return url;
    },
    attachmentPath: refuse,
    watch: () => () => {},
  };
  // Nothing outside this space can be opened: the screen itself says "Not shared" (src/mapscreen.ts).
  const links: Links = {
    open: (target) => { if (opened.titles.has(target.path)) go?.(target.path); }, follow: () => {},
    resolve: (text) => { const name = text.split('#')[0]; return entries.has(name) ? name : null; },
    textFor: (path) => path,
    placeLinks: () => [],
    tags: () => [],
  };
  return { files, vault, links, close: () => { for (const url of urls.values()) drop(url); urls.clear(); } };
}
