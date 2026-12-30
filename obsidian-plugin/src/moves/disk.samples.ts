// A disk in memory and small Forma files, for the tests of moves/ (no test itself).

import type { Files } from '../core/files';
import { newFormaPage, readMap, writeMap } from '../forma';
import { type RawTopic, detachedOf } from '../xmind';
import type { FoundFile } from './mover';

export const utf = new TextEncoder();
export const text = (b: Uint8Array): string => new TextDecoder().decode(b);
class Cut extends Error {}

/** The disk: what is on it outlives the app. After [left] more changes the power is cut: every later one fails. */
export class Disk {
  readonly map = new Map<string, { bytes: Uint8Array; at: number }>();
  readonly folders = new Set<string>();
  kept: string | null = null;
  clock = 1000;
  left = Infinity;
  /** Renames that fail, by their file. */
  readonly stuck = new Set<string>();
  /** Files that cannot be read. */
  readonly shut = new Set<string>();
  change(): void { if (this.left <= 0) throw new Cut('no power'); this.left--; this.clock += 10; }
  put(path: string, data: string | Uint8Array): void { this.map.set(path, { bytes: typeof data === 'string' ? utf.encode(data) : data, at: ++this.clock }); }
  say(path: string): string { const f = this.map.get(path); if (!f) throw new Error(`no ${path}`); return text(f.bytes); }
  items(): FoundFile[] {
    const dirs = new Set(this.folders);
    for (const p of this.map.keys()) for (let d = p; d.includes('/');) { d = d.slice(0, d.lastIndexOf('/')); dirs.add(d); }
    return [...[...dirs].map((path) => ({ path, dir: true, mtime: 0, size: 0 })), ...[...this.map].map(([path, f]) => ({ path, dir: false, mtime: f.at, size: f.bytes.length }))];
  }
  rename(from: string, to: string): void {
    if (this.stuck.has(from)) throw new Error(`${from}: another program has it`);
    const items = this.items();
    if (!items.some((i) => i.path === from)) throw new Error(`${from}: not there`);
    if (items.some((i) => i.path === to)) throw new Error(`There is already something at ${to}`);
    this.change();
    for (const [p, f] of [...this.map]) if (p === from || p.startsWith(`${from}/`)) { this.map.delete(p); this.map.set(to + p.slice(from.length), f); }
    for (const d of [...this.folders]) if (d === from || d.startsWith(`${from}/`)) { this.folders.delete(d); this.folders.add(to + d.slice(from.length)); }
  }
}

/** The disk as Forma's files. */
export function filesOf(disk: Disk): Files & Required<Pick<Files, 'exclusive'>> {
  const turns = new Map<string, Promise<unknown>>();
  return {
    exists: async (p) => disk.items().some((i) => i.path === p),
    read: async (p) => { if (disk.shut.has(p)) throw new Error(`${p}: another program has it`); return disk.say(p); },
    write: async (p, d) => { disk.change(); disk.put(p, d); },
    mkdir: async (p) => { disk.folders.add(p); },
    readBytes: async (p) => { const f = disk.map.get(p); if (!f) throw new Error(`no ${p}`); return f.bytes; },
    writeBytes: async (p, b) => { await null; disk.change(); disk.put(p, b); },
    modified: async (p) => disk.map.get(p)?.at ?? null,
    list: async (d) => [...disk.map.keys()].filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === d),
    exclusive: async (p, work) => {
      const run = (turns.get(p) ?? Promise.resolve()).then(work);
      turns.set(p, run.catch(() => {}));
      return run;
    },
  };
}

export const node = (id: string, title: string, more: Partial<RawTopic> = {}): RawTopic => ({ id, title, position: { x: 0, y: 0 }, ...more }) as RawTopic;
export const map = (id: string, nodes: RawTopic[]): Uint8Array => {
  const doc = readMap(newFormaPage(new Date('2026-12-27T10:00:00Z')));
  const root = doc.sheets[0].rootTopic;
  root.id = id;
  root.children = { detached: nodes };
  return writeMap(doc, 'forma');
};
export const nodes = (disk: Disk, path: string): RawTopic[] => detachedOf(readMap(disk.map.get(path)!.bytes).sheets[0].rootTopic);
