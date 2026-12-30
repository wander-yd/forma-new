// Files and folders deleted in the app's file list, and taken back (docs/design/standalone-app.md §13, A3c). They go to the
// computer's recycle bin or to the folder .trash, as Obsidian is set; nothing is ever deleted for good here. Only what was
// picked goes: the subpages of a page stay, one level up, as in the page list. What is in .trash can be taken back.
// No page: the files, the open maps and the page list's places are handed in. (What is asked and said: words.ts.)

import { type PageFile, type TreeWrite, isListed, removePage, treeOfFolder } from '../pagetree';
import { withWrites } from '../pagelist';
import { type Found, type Refused, dirOf, mayNotGo } from './plan';

export interface DeletePlan {
  /** What goes, each file or folder once. */
  goes: Found[];
  refused: Refused[];
  /** How many files are in the folders that go, those with a dot in front not counted, and how many of them the list does not show. */
  inside: number;
  hidden: number;
  /** Pages that stay, one level up. */
  subpages: number;
  /** The Forma files with their places in the page list. */
  pages: readonly PageFile[];
}

/** A place as it was before; [under]: its upper page is that file, which went. */
export type PlaceBefore = TreeWrite & { under: string | null };

/** What the pages that stay write when [gone] went (the subpages of each take its place, one level up), and what they had before. */
export function placesWithout(gone: readonly string[], pages: readonly PageFile[]): { after: TreeWrite[]; before: PlaceBefore[] } {
  let now = [...pages];
  const written = new Set<string>();
  for (const path of gone) {
    const writes = removePage(treeOfFolder(now, dirOf(path)), path) ?? [];
    now = withWrites(now, writes).filter((f) => f.path !== path);
    for (const w of writes) written.add(w.path);
  }
  const mark = (files: readonly PageFile[]) => files.filter((f) => written.has(f.path) && !gone.includes(f.path)).map((f): TreeWrite => ({ path: f.path, mark: f.tree }));
  const after = mark(now);
  const under = (w: TreeWrite): string | null => gone.find((g) => dirOf(g) === dirOf(w.path) && w.mark?.parent !== undefined && pages.some((p) => p.path === g && p.id === w.mark!.parent)) ?? null;
  return { after, before: mark(pages).filter((b) => after.some((a) => a.path === b.path)).map((b) => ({ ...b, under: under(b) })) };
}

/** What deleting [picked] does. [shown]: whether the list shows that file; [pages]: the Forma files with their places in the page list. */
export function planDelete(picked: readonly string[], items: readonly Found[], pages: readonly PageFile[], shown: (path: string) => boolean = () => true): DeletePlan {
  const by = new Map(items.map((i) => [i.path, i]));
  const refused: Refused[] = [], goes: Found[] = [];
  const folders = picked.filter((p) => by.get(p)?.dir);
  for (const path of new Set(picked)) {
    if (folders.some((f) => path.startsWith(`${f}/`))) continue; // (it goes with that)
    const item = by.get(path), why = item ? mayNotGo(path, items) : 'it is not there any more';
    if (why !== null) refused.push({ path, why }); else goes.push({ path, dir: item!.dir });
  }
  const inside = items.filter((i) => !i.dir && !i.path.slice(i.path.lastIndexOf('/') + 1).startsWith('.') && goes.some((g) => g.dir && i.path.startsWith(`${g.path}/`)));
  const stay = new Set(goes.flatMap((g) => treeOfFolder([...pages], dirOf(g.path)).nodes.get(g.path)?.kids.map((k) => k.file.path) ?? []));
  for (const g of goes) stay.delete(g.path);
  return { goes, refused, inside: inside.length, hidden: inside.filter((i) => !shown(i.path)).length, subpages: stay.size, pages };
}

export interface BinHost {
  /** Moves it to the computer's recycle bin; false when that takes none from here (it stays then). */
  recycle(path: string): Promise<boolean>;
  /** Moves it to the folder .trash: where it is there; null when it was not there any more. */
  toTrash(path: string): Promise<string | null>;
  putBack(kept: string, path: string): Promise<void>;
  /** Runs [work] in turn with whoever writes that file, or a file in that folder. */
  hold(path: string, work: () => Promise<void>): Promise<void>;
  exists(path: string): Promise<boolean>;
  /** It went: whoever knows files by their path is told. */
  gone(g: Found): void;
  /** It is there again. */
  back(g: Found): void | Promise<void>;
  /** Writes places in the page list. */
  places(writes: TreeWrite[]): Promise<unknown>;
}

/** What went. */
export interface Deleted {
  /** [kept]: where it is in .trash; null: in the computer's bin. */
  gone: (Found & { kept: string | null })[];
  left: Refused[];
  /** The computer's bin was asked and did not take them all, so those are in .trash. */
  instead: boolean;
  /** The places of the pages that stay, as they were. */
  before: PlaceBefore[];
}

/** Deletes what [plan] says. [system]: to the computer's recycle bin where it takes them. */
export async function deleteFiles(plan: DeletePlan, system: boolean, host: BinHost): Promise<Deleted> {
  const out: Deleted = { gone: [], left: [], instead: false, before: [] };
  for (const g of plan.goes) {
    try {
      await host.hold(g.path, async () => {
        let kept: string | null = null;
        if (!system || !(await host.recycle(g.path))) {
          kept = await host.toTrash(g.path);
          if (kept === null) { host.gone(g); throw new Error('it is not there any more'); }
          if (system) out.instead = true;
        }
        out.gone.push({ ...g, kept });
        host.gone(g);
      });
    } catch (e) {
      out.left.push({ path: g.path, why: (e as Error).message });
    }
  }
  const { after, before } = placesWithout(out.gone.filter((g) => !g.dir && isListed(g.path)).map((g) => g.path), plan.pages);
  if (after.length > 0) {
    out.before = before;
    await host.places(after);
  }
  return out;
}

/** Takes back what is in .trash, the last one first: what is back, and what is not and why. */
export async function takeBack(d: Deleted, host: BinHost): Promise<{ back: Found[]; left: Refused[] }> {
  const back: Found[] = [], left: Refused[] = [];
  for (const { path, dir, kept } of [...d.gone].reverse()) {
    if (kept === null) { left.push({ path, why: 'it is in the recycle bin of the computer, and can be taken back there' }); continue; }
    try {
      await host.hold(path, async () => { await host.putBack(kept, path); });
      back.push({ path, dir });
      await host.back({ path, dir });
    } catch (e) {
      left.push({ path, why: (e as Error).message });
    }
  }
  const before: TreeWrite[] = [];
  // (A subpage goes under its page again when that is back, whatever else is not.)
  for (const { under, ...w } of d.before) if ((under === null ? left.length === 0 : back.some((b) => b.path === under)) && (await host.exists(w.path))) before.push(w);
  if (before.length > 0) await host.places(before);
  return { back, left };
}
