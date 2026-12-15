// The search entries of the other Forma files of the vault: a file is read once per version (its modified time and
// size), so a search costs nothing for the files that did not change. A file that cannot be read has no entries. Same
// source as the link box's FormaIndex (note/linkindex.ts). No Obsidian and no page. Design 2026-12-15,
// docs/design/search.md.

import { readMap } from '../forma';
import type { IndexSource } from '../note/linkindex';
import { SearchEntry, entriesIn } from './entries';

interface Cached { version: string; entries: SearchEntry[] | null }

export class SearchIndex {
  private cache = new Map<string, Cached>();
  /** Files being read now, so a search typed while one is still reading does not read it again. */
  private reading = new Map<string, Promise<SearchEntry[] | null>>();
  constructor(private readonly src: IndexSource) {}

  /** The entries of every readable Forma file but [except] (the open one: the map has it as it is now). */
  async all(except?: string): Promise<{ path: string; entries: SearchEntry[] }[]> {
    const out: { path: string; entries: SearchEntry[] }[] = [];
    const files = this.src.files();
    const there = new Set(files.map((f) => f.path));
    for (const path of [...this.cache.keys()]) if (!there.has(path)) this.cache.delete(path); // a deleted or moved file is forgotten
    for (const f of files) {
      if (f.path === except) continue;
      const entries = await this.read(f);
      if (entries) out.push({ path: f.path, entries });
    }
    return out;
  }

  private read(f: { path: string; mtime: number; size: number }): Promise<SearchEntry[] | null> {
    const version = `${f.mtime}:${f.size}`;
    const hit = this.cache.get(f.path);
    if (hit && hit.version === version) return Promise.resolve(hit.entries);
    const key = `${f.path}\n${version}`;
    let going = this.reading.get(key);
    if (!going) {
      going = this.load(f.path, version).finally(() => this.reading.delete(key));
      this.reading.set(key, going);
    }
    return going;
  }

  private async load(path: string, version: string): Promise<SearchEntry[] | null> {
    let entries: SearchEntry[] | null;
    try { entries = entriesIn(readMap(await this.src.read(path)).sheets[0].rootTopic); } catch { entries = null; }
    this.cache.set(path, { version, entries });
    return entries;
  }
}
