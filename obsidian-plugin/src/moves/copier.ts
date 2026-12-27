// Copies files and folders in the app's file list (docs/design/standalone-app.md §13, A3c): Copy to…. A copied Forma file
// gets ids of its own (store/pagemarks.ts), or a door would not know which of the two is meant. The links in a copy lead
// where those of the original lead, or to the copy of that where it was copied along.
// No page: the files and the open maps are handed in. Nothing is written over a file that is there.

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
  /** Forma files, all or none, with ids of their own; words when they could not be. */
  pages(files: readonly Move[], relink: (doc: XmindDoc, from: string, to: string) => void): Promise<string | null>;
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

/** Copies [groups]: the copies that are there now (what is new in the folder they went into), and what was not copied and why. */
export async function copyFiles(groups: readonly CopyGroup[], items: readonly Found[], format: LinkFormat, host: CopierHost): Promise<{ made: Found[]; left: Refused[] }> {
  const files = items.filter((i) => !i.dir && !i.path.split('/').some((p) => p.startsWith('.'))).map((i) => i.path);
  const copies = groups.flatMap((g) => g.files);
  const r: Relink = { before: new Paths(files), after: new CopyPaths(files, copies), moves: copies, format };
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
    const isPage = (m: Move): boolean => /\.forma$/i.test(m.from);
    const pages = g.files.filter(isPage);
    if (pages.length > 0) {
      const why = await host.pages(pages, (doc, from, to) => { relinkSheets(doc.sheets, from, to, r); }).catch((e: Error) => e.message);
      if (why === null) any = true; else no(pages[0].from, why);
    }
    for (const m of g.files.filter((f) => !isPage(f))) {
      try {
        if (/\.md$/i.test(m.from)) await host.make(m.to, relinkText(await host.read(m.from), m.from, m.to, r)); else await host.copy(m.from, m.to);
        any = true;
      } catch (e) {
        no(m.from, (e as Error).message);
      }
    }
    if (any) made.push(...g.tops);
  }
  return { made, left };
}
