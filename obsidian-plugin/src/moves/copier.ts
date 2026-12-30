// Copies files and folders in the app's file list (docs/design/standalone-app.md §13, A3c): Copy to…. A copied Forma file
// gets ids of its own (store/pagemarks.ts), or a door would not know which of the two is meant. The links in a copy lead
// where those of the original lead, or to the copy of that where it was copied along.
// No page: the files and the open maps are handed in. Nothing is written over a file that is there.

import { DOOR_KEY } from '../doorkey';
import { newId } from '../edit';
import { retarget } from '../note/syntax/link';
import type { PageFile } from '../pagetree';
import { COPY_FOLDER, inFolder } from '../search/folder';
import type { XmindDoc } from '../xmind';
import { decoded, type LinkFormat, Paths, type Relink, relinkSheets, relinkText } from './links';
import { type CopyGroup, type Found, type Move, type Refused, dirOf } from './plan';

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
  private readonly from: ReadonlyMap<string, string>;
  private readonly idAt: ReadonlyMap<string, string>;
  /** The files with this id: two have the same after a copy made outside Forma. */
  private readonly having = new Map<string, string[]>();
  constructor(copies: readonly Move[], pages: readonly PageFile[], private readonly files: ReadonlySet<string>, private readonly links: Paths) {
    this.to = new Map(copies.map((m) => [m.from, m.to]));
    this.from = new Map(copies.map((m) => [m.to, m.from]));
    this.idAt = new Map(pages.flatMap((p) => (p.id ? [[p.path, p.id] as const] : [])));
    for (const m of copies) if (isPage(m)) this.fresh.set(m.from, newId());
    for (const [path, id] of this.idAt) this.having.set(id, [...(this.having.get(id) ?? []), path]);
  }
  of = (path: string): string => this.fresh.get(path) ?? newId();

  /** The file that something in [near] means by an id alone: itself, one beside it, one that is copied along, any. */
  private meant(id: string, near: string): string | undefined {
    const all = this.having.get(id) ?? [];
    return all.find((p) => p === near) ?? all.find((p) => dirOf(p) === dirOf(near)) ?? all.find((p) => this.fresh.has(p)) ?? all[0];
  }
  private now(id: string, near: string): string | undefined { const path = this.meant(id, near); return path === undefined ? undefined : this.fresh.get(path); }

  /** [s], in the copy at [to], with its links' files as they are to be: the ids behind them. */
  text(s: string, to: string): string {
    if (!s.includes('#^')) return s;
    /** "Rome#^id" as it is to be; null: as it is. */
    const target = (words: string, name = (s: string): string => s): string | null => {
      const at = words.indexOf('#^'), there = at < 1 ? null : this.links.find(name(words.slice(0, at)), to), copied = there === null ? undefined : this.from.get(there);
      return copied !== undefined && this.idAt.get(copied) === words.slice(at + 2).trim() ? `${words.slice(0, at)}#^${this.fresh.get(copied)}` : null;
    };
    return retarget(s, target).replace(/(\]\(<?)([^<>\n]*?#\^[\w-]+)/g, (whole, before: string, words: string) => { const now = target(words, decoded); return now === null ? whole : before + now; });
  }
  sheets(v: unknown, from: string, to: string): unknown {
    if (typeof v === 'string') return this.now(v, from) ?? this.text(v, to);
    if (Array.isArray(v)) { v.forEach((x, i) => { v[i] = this.sheets(x, from, to); }); return v; }
    if (v === null || typeof v !== 'object') return v;
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) if (k !== DOOR_KEY) o[k] = this.sheets(o[k], from, to);
    const door = o[DOOR_KEY] as { file?: unknown; id?: unknown } | undefined;
    if (typeof door?.id === 'string') {
      // (The file it names, while that is there; its id finds one that has another name now.)
      const path = this.files.has(String(door.file)) ? String(door.file) : this.meant(door.id, from), id = path === undefined ? undefined : this.fresh.get(path);
      if (id !== undefined) { door.file = this.to.get(path!); door.id = id; }
    }
    return v;
  }
}

const isPage = (m: Move): boolean => /\.forma$/i.test(m.from);

/** Copies [groups] ([pages]: the Forma files with their ids): the copies that are there now (what is new in the folder they went into), and what was not copied and why. */
export async function copyFiles(groups: readonly CopyGroup[], items: readonly Found[], pages: readonly PageFile[], format: LinkFormat, host: CopierHost): Promise<{ made: Found[]; left: Refused[] }> {
  const files = items.filter((i) => !i.dir && !inFolder(COPY_FOLDER, i.path) && !i.path.split('/').some((p) => p.startsWith('.'))).map((i) => i.path);
  const known = new Set(pages.map((p) => p.path)), texts = new Map<string, string>(), closed = new Map<string, string>();
  for (const m of groups.flatMap((g) => g.files)) {
    if (/\.md$/i.test(m.from)) await host.read(m.from).then((t) => { texts.set(m.from, t); }, (e: Error) => { closed.set(m.from, e.message); });
  }
  // (What cannot be read gets no copy: links and doors go on leading to the one that is there.)
  const copies = groups.flatMap((g) => g.files).filter((m) => (isPage(m) ? known.has(m.from) : !closed.has(m.from)));
  const after = new CopyPaths(files, copies), r: Relink = { before: new Paths(files), after, moves: copies, format };
  const ids = new Ids(copies, pages, new Set(files), after);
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
      const why = await host.pages(set, ids.of, (doc, from, to) => { relinkSheets(doc.sheets, from, to, r); ids.sheets(doc.sheets, from, to); }).catch((e: Error) => e.message);
      if (why === null) any = true; else for (const m of set) no(m.from, why);
    }
    for (const m of g.files.filter((f) => !isPage(f))) {
      try {
        const why = closed.get(m.from), text = texts.get(m.from) ?? '', now = ids.text(relinkText(text, m.from, m.to, r), m.to);
        if (why !== undefined) throw new Error(why);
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
