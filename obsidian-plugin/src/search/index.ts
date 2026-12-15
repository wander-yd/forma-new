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

  private async read(f: { path: string; mtime: number; size: number }): Promise<SearchEntry[] | null> {
    const version = `${f.mtime}:${f.size}`;
    const hit = this.cache.get(f.path);
    if (hit && hit.version === version) return hit.entries;
    let entries: SearchEntry[] | null;
    try { entries = entriesIn(readMap(await this.src.read(f.path)).sheets[0].rootTopic); } catch { entries = null; }
    this.cache.set(f.path, { version, entries });
    return entries;
  }
}
