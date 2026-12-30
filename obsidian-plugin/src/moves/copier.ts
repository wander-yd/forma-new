// Copies files and folders in the app's file list (docs/design/standalone-app.md §13, A3c): Copy to…. A copied Forma file
// gets ids of its own (store/pagemarks.ts), or a door would not know which of the two is meant. The links in a copy lead
// where those of the original lead, or to the copy of that where it was copied along.
// No page: the files and the open maps are handed in. Nothing is written over a file that is there.

import { DOOR_KEY } from '../doorkey';
import { newId } from '../edit';
import type { PageFile } from '../pagetree';
import { COPY_FOLDER, inFolder } from '../search/folder';
import type { XmindDoc } from '../xmind';
import { type LinkFormat, Paths, type Relink, relinkSheets, relinkText } from './links';
import { type CopyGroup, type Found, type Move, type Refused } from './plan';

export interface CopierHost {
  read(path: string): Promise<string>;
  /** A new file with this text; fails when there is one. */
  make(path: string, text: string): Promise<void>;
  /** The file as it is, by the disk; fails when there is one at [to]. */
  copy(from: string, to: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  /** Forma files, all or none, each with a new id for its central Node ([fresh], by its path before); words when they could not be. */
  pages(files: readonly Move[], fresh: (from: string) => string, relink: (doc: XmindDoc, from: string, to: string) => void): Promise<string | null>;
}

/** Links as seen from the copies: what they lead to counts as its copy where it has one. */
class CopyPaths extends Paths {
  private readonly copies: Map<string, string>;
  constructor(files: readonly string[], copies: readonly Move[]) {
    super([...files, ...copies.map((m) => m.to)]);
    this.copies = new Map(copies.map((m) => [m.from, m.to]));
  }
  override find(name: string, from: string): string | null {
    const there = super.find(name, from);
    return there === null ? null : this.copies.get(there) ?? there;
  }
}

/** What leads to a space by the id of its central Node (a door, its upper page, a link "[[Rome#^id]]") leads to the copy of it, where there is one. */
class Ids {
  private readonly fresh = new Map<string, string>();
  private readonly to: ReadonlyMap<string, string>;
  /** By the id from before: the file that has it. */
  private readonly from = new Map<string, string>();
  constructor(copies: readonly Move[], pages: readonly PageFile[]) {
    this.to = new Map(copies.map((m) => [m.from, m.to]));
    for (const m of copies) if (isPage(m)) this.fresh.set(m.from, newId());
    for (const p of pages) if (p.id && this.fresh.has(p.path) && !this.from.has(p.id)) this.from.set(p.id, p.path);
  }
  of = (path: string): string => this.fresh.get(path) ?? newId();
  private now(id: string): string | undefined { const path = this.from.get(id); return path === undefined ? undefined : this.fresh.get(path); }
  text(s: string): string { return s.includes('#^') ? s.replace(/#\^([\w-]+)/g, (whole, id: string) => { const now = this.now(id); return now === undefined ? whole : `#^${now}`; }) : s; }
  sheets(v: unknown): unknown {
    if (typeof v === 'string') return this.now(v) ?? this.text(v);
    if (Array.isArray(v)) { v.forEach((x, i) => { v[i] = this.sheets(x); }); return v; }
    if (v === null || typeof v !== 'object') return v;
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) if (k !== DOOR_KEY) o[k] = this.sheets(o[k]);
    const door = o[DOOR_KEY] as { file?: unknown; id?: unknown } | undefined;
    if (typeof door?.id === 'string') {
      // (The file it names comes first: two files may have the same id.)
      const path = this.fresh.has(String(door.file)) ? String(door.file) : this.from.get(door.id);
      if (path !== undefined) { door.file = this.to.get(path); door.id = this.fresh.get(path); }
    }
    return v;
  }
}

const isPage = (m: Move): boolean => /\.forma$/i.test(m.from);

/** Copies [groups] ([pages]: the Forma files with their ids): the copies that are there now (what is new in the folder they went into), and what was not copied and why. */
export async function copyFiles(groups: readonly CopyGroup[], items: readonly Found[], pages: readonly PageFile[], format: LinkFormat, host: CopierHost): Promise<{ made: Found[]; left: Refused[] }> {
  const files = items.filter((i) => !i.dir && !inFolder(COPY_FOLDER, i.path) && !i.path.split('/').some((p) => p.startsWith('.'))).map((i) => i.path);
  const copies = groups.flatMap((g) => g.files);
  const r: Relink = { before: new Paths(files), after: new CopyPaths(files, copies), moves: copies, format };
  const ids = new Ids(copies, pages);
  const made: Found[] = [], left: Refused[] = [];
  for (const g of groups) {
    let any = g.folders.length > 0;
    const no = (path: string, why: string): void => { left.push({ path, why }); };
    try {
      for (const dir of g.folders) await host.mkdir(dir);
    } catch (e) {
      no(g.tops[0].path, (e as Error).message);
      continue;
    }
    // (A page that was picked and its subpages: all or none. In a folder one that cannot be read keeps back no other.)
    const own = g.files.filter(isPage);
    for (const set of g.folders.length > 0 ? own.map((m) => [m]) : own.length > 0 ? [own] : []) {
      const why = await host.pages(set, ids.of, (doc, from, to) => { relinkSheets(doc.sheets, from, to, r); ids.sheets(doc.sheets); }).catch((e: Error) => e.message);
      if (why === null) any = true; else for (const m of set) no(m.from, why);
    }
    for (const m of g.files.filter((f) => !isPage(f))) {
      try {
        const text = /\.md$/i.test(m.from) ? await host.read(m.from) : '', now = ids.text(relinkText(text, m.from, m.to, r));
        // (The very same bytes where nothing changes, or where the file is not in UTF-8: its letters would be lost.)
        if (now === text || text.includes('\uFFFD')) await host.copy(m.from, m.to); else await host.make(m.to, now);
        any = true;
      } catch (e) {
        no(m.from, (e as Error).message);
      }
    }
    if (any) made.push(...g.tops);
  }
  return { made, left };
}
