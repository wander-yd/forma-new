// Which file goes where, when files and folders are moved or renamed in the app's file list (docs/design/standalone-app.md
// §13, A3b): worked out before anything is moved, so that what cannot go is said first and nothing is ever put over
// another file. What belongs together (a page and its subpages, a map and its conflict copies) goes together or not at all.
// Only calculates. (What becomes of the links: moves/links.ts. Doing it: moves/mover.ts.)

import { uniqueName } from '../attach/names';
import { type PageFile, pageWithSubpages, treeOfFolder } from '../pagetree';
import { COPY_FOLDER, inFolder } from '../search/folder';
import { conflictOriginal, isConflictCopy, movedPath } from '../store/saves';

/** One file or folder that gets another path. */
export interface Move { from: string; to: string; dir: boolean }

/** Moves that are done together or not at all: what was picked first, then what goes along. */
export type Group = Move[];

export interface Refused { path: string; why: string }

export interface MovePlan { groups: Group[]; refused: Refused[] }

/** A file or folder of the vault, also those whose name starts with a dot. */
export interface Found { path: string; dir: boolean }

export const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
export const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export const joined = (dir: string, name: string): string => (dir === '' ? name : `${dir}/${name}`);
const stemOf = (name: string): string => (name.lastIndexOf('.') > 0 ? name.slice(0, name.lastIndexOf('.')) : name);

/** Forma's own folders: it finds what is in them by their names (the Daywheel would look empty). */
export const OWN_FOLDERS = ['planner', COPY_FOLDER];

/** Where [path] is after [moves] (of which no two are about the same file). */
export function movedBy(path: string, moves: readonly Move[]): string {
  for (const m of moves) {
    const to = m.dir ? movedPath(path, m.from, m.to) : path === m.from ? m.to : null;
    if (to !== null) return to;
  }
  return path;
}

/** The way back, the last one first. */
export const reversed = (moves: readonly Move[]): Move[] => [...moves].reverse().map(({ from, to, dir }) => ({ from: to, to: from, dir }));

/** Syncthing's name for a file that is on its way here. */
const COMING = /^(?:~syncthing~|\.syncthing\.)(.+)\.tmp$/;
export const coming = (path: string): boolean => COMING.test(nameOf(path));

/** Why the file or folder [path] stays where it is, whatever is asked; null when it may go. */
export function mayNotGo(path: string, items: readonly Found[]): string | null {
  const own = OWN_FOLDERS.find((f) => inFolder(f, path));
  if (own !== undefined) return `Forma looks for the folder "${own}" by its name`;
  if (path.split('/').some((part) => part.startsWith('.'))) return 'it belongs to another program';
  const name = nameOf(path);
  for (const i of items) {
    if (dirOf(i.path) === dirOf(path) && COMING.exec(nameOf(i.path))?.[1] === name) return 'it is being synced now';
    if (!i.path.startsWith(`${path}/`)) continue;
    if (COMING.test(nameOf(i.path))) return 'files in it are being synced now';
    // (.obsidian, .stfolder, .git: what they are for would stop. A hidden file goes along.)
    const parts = i.path.slice(path.length + 1).split('/');
    const theirs = (i.dir ? parts : parts.slice(0, -1)).find((p) => p.startsWith('.'));
    if (theirs !== undefined) return `the folder "${theirs}" in it belongs to another program`;
  }
  return null;
}

/** Why nothing goes into the folder [into]; null when it may. (From there it could not be moved again, and the page list and the links leave it out.) */
function notInto(into: string): string | null {
  const own = into === '' ? undefined : OWN_FOLDERS.find((f) => inFolder(f, into));
  if (own !== undefined) return `the folder "${own}" is for what Forma itself keeps`;
  return into.split('/').some((part) => part.startsWith('.')) ? `the folder "${into}" is of another program` : null;
}

/** The names that are taken in a folder, whatever their case. */
class Names {
  private readonly taken: Set<string>;
  constructor(items: readonly Found[]) { this.taken = new Set(items.map((i) => i.path.toLowerCase())); }
  /** A free name for [name] in [dir], kept from now on. */
  take(dir: string, name: string): string {
    const to = joined(dir, uniqueName(name, (n) => this.taken.has(joined(dir, n).toLowerCase())));
    this.taken.add(to.toLowerCase());
    return to;
  }
  has(path: string): boolean { return this.taken.has(path.toLowerCase()); }
}

/** The folder [dir], typed in any case, as the folders that are there are called. */
export function spelled(dir: string, items: readonly Found[]): string {
  return dir.split('/').reduce((at, name) => {
    const path = joined(at, name);
    return items.find((i) => i.dir && i.path.toLowerCase() === path.toLowerCase())?.path ?? path;
  }, '');
}

/** The conflict copies of the file that [m] moves: each keeps belonging to it, under its new name too. */
function copiesOf(m: Move, items: readonly Found[], names: Names): Move[] {
  if (m.dir) return [];
  return items.filter((i) => !i.dir && dirOf(i.path) === dirOf(m.from) && conflictOriginal(i.path) === m.from).flatMap((i) => {
    const stem = stemOf(nameOf(m.from)), name = nameOf(i.path);
    const to = joined(dirOf(m.to), stemOf(nameOf(m.to)) + name.slice(stem.length));
    if (!name.startsWith(stem) || (names.has(to) && to.toLowerCase() !== i.path.toLowerCase())) return []; // (it stays, a file of its own)
    names.take(dirOf(to), nameOf(to));
    return [{ from: i.path, to, dir: false }];
  });
}

/**
 * [picked] files and folders go into the folder [into] ('' for the top). [items]: all there is, hidden names too;
 * [pages]: the Forma files with their places in the page list, whose subpages go along.
 */
export function planMove(picked: readonly string[], into: string, items: readonly Found[], pages: readonly PageFile[]): MovePlan {
  const kinds = new Map(items.map((i) => [i.path, i.dir]));
  const folders = picked.filter((p) => kinds.get(p) === true);
  const names = new Names(items);
  const groups: Group[] = [], refused: Refused[] = [];
  const own = notInto(into);
  if (own !== null) return { groups, refused: picked.map((path) => ({ path, why: own })) };
  const going = new Set<string>();
  // (What is in a folder that was picked too goes with it.)
  const asked = [...new Set(picked)].filter((p) => !folders.some((f) => p.startsWith(`${f}/`)));
  // An upper page before its subpages, wherever they stand in the list: they go in its group.
  const withKids = new Map(asked.map((p) => [p, kinds.get(p) === false && pages.some((f) => f.path === p) ? pageWithSubpages(treeOfFolder([...pages], dirOf(p)), p) : [p]]));
  for (const path of [...asked].sort((a, b) => withKids.get(b)!.length - withKids.get(a)!.length)) {
    if (going.has(path) || dirOf(path) === into) continue;
    const dir = kinds.get(path);
    if (dir === undefined) { refused.push({ path, why: 'it is not there any more' }); continue; }
    if (dir && (into === path || into.startsWith(`${path}/`))) { refused.push({ path, why: 'a folder cannot go into itself' }); continue; }
    const all = withKids.get(path)!.filter((p) => !going.has(p));
    const why = all.map((p) => mayNotGo(p, items)).find((w) => w !== null);
    if (why) { refused.push({ path, why }); continue; }
    const group: Group = [];
    for (const p of all) {
      going.add(p);
      const m = { from: p, to: names.take(into, nameOf(p)), dir };
      group.push(m, ...copiesOf(m, items, names).filter((c) => !going.has(c.from)));
    }
    for (const m of group) going.add(m.from);
    groups.push(group);
  }
  return { groups, refused };
}

/** One thing that was picked, copied: [files] with where their copies go, the folders made for them, and what is new in the folder they go into (Undo takes that away again). */
export interface CopyGroup { tops: Found[]; files: Move[]; folders: string[] }

/**
 * [picked] files and folders are copied into the folder [into], also when they are in it (then under another name). A page
 * goes with its subpages; of a folder, what other programs keep in it with a dot in front stays behind, and so do conflict copies.
 */
export function planCopy(picked: readonly string[], into: string, items: readonly Found[], pages: readonly PageFile[]): { groups: CopyGroup[]; refused: Refused[] } {
  const by = new Map(items.map((i) => [i.path, i])), names = new Names(items);
  const groups: CopyGroup[] = [], refused: Refused[] = [], going = new Set<string>();
  const own = notInto(into);
  if (own !== null) return { groups, refused: picked.map((path) => ({ path, why: own })) };
  // (An upper page before its subpages, wherever they stand in the list.)
  const withKids = (path: string): string[] => (pages.some((f) => f.path === path) ? pageWithSubpages(treeOfFolder([...pages], dirOf(path)), path) : [path]);
  const asked = [...new Set(picked)].map((path) => ({ path, kids: withKids(path) })).sort((a, b) => b.kids.length - a.kids.length);
  for (const { path, kids } of asked) {
    if (going.has(path) || picked.some((f) => by.get(f)?.dir && path.startsWith(`${f}/`))) continue;
    const item = by.get(path);
    const why = !item ? 'it is not there any more' : item.dir && (into === path || into.startsWith(`${path}/`)) ? 'a folder cannot go into itself'
      : !item.dir && isConflictCopy(path) ? 'it is what another device had of a file, and is merged into that' : mayNotGo(path, items);
    if (why !== null) { refused.push({ path, why }); continue; }
    if (item!.dir) {
      const to = names.take(into, nameOf(path));
      const inside = items.filter((i) => i.path.startsWith(`${path}/`) && !i.path.slice(path.length + 1).split('/').some((p) => p.startsWith('.')) && (i.dir || !isConflictCopy(i.path)));
      const at = (i: Found): string => to + i.path.slice(path.length);
      groups.push({ tops: [{ path: to, dir: true }], files: inside.filter((i) => !i.dir).map((i) => ({ from: i.path, to: at(i), dir: false })), folders: [to, ...inside.filter((i) => i.dir).map(at)] });
      continue;
    }
    for (const p of kids.filter((k) => !going.has(k))) {
      going.add(p);
      const to = names.take(into, nameOf(p));
      const file: Move = { from: p, to, dir: false };
      // (A page and its subpages are copied together, so that the copies know each other.)
      if (p === path) groups.push({ tops: [], files: [], folders: [] });
      groups[groups.length - 1].files.push(file);
      groups[groups.length - 1].tops.push({ path: to, dir: false });
    }
  }
  return { groups, refused };
}

/** What is dropped on the list from elsewhere on the computer ([dropped]: paths from the folder it was dragged out of) goes into the folder [into], as a copy does. */
export function planBring(dropped: readonly Found[], into: string, items: readonly Found[]): { groups: CopyGroup[]; refused: Refused[] } {
  const groups: CopyGroup[] = [], refused: Refused[] = [], names = new Names(items);
  const tops = dropped.filter((d) => !d.path.includes('/')), own = notInto(into);
  if (own !== null) return { groups, refused: tops.map(({ path }) => ({ path, why: own })) };
  const why = (path: string): string | null => {
    const name = nameOf(path);
    return COMING.test(name) ? 'it is being synced now' : name.startsWith('.') ? 'it belongs to another program' : isConflictCopy(path) ? 'it is what another device had of a file' : null;
  };
  for (const { path, dir } of tops) {
    const theirs = dir && into === '' && OWN_FOLDERS.some((f) => f.toLowerCase() === path.toLowerCase());
    const no = theirs ? 'in a folder of that name at the top, Forma keeps its own files' : dir && !path.startsWith('.') ? null : why(path);
    if (no !== null) { refused.push({ path, why: no }); continue; }
    const to = names.take(into, path), at = (p: string): string => to + p.slice(path.length);
    const inside = dir ? dropped.filter((d) => d.path.startsWith(`${path}/`) && !d.path.split('/').some((p) => p.startsWith('.')) && (d.dir || why(d.path) === null)) : [{ path, dir }];
    groups.push({ tops: [{ path: to, dir }], files: inside.filter((d) => !d.dir).map((d) => ({ from: d.path, to: at(d.path), dir: false })), folders: [...(dir ? [to] : []), ...inside.filter((d) => d.dir).map((d) => at(d.path))] });
  }
  return { groups, refused };
}

/** Characters no file name has on Windows, or that a link to it could not have. */
const NOT_IN_NAMES = /[\\/:*?"<>|#^[\]\u0000-\u001f]/;
const DEVICE = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;

/** What is wrong with [name] (without its extension) as a new name; null when nothing is. */
export function nameProblem(name: string): string | null {
  const bad = NOT_IN_NAMES.exec(name);
  if (bad) return `A name cannot have ${bad[0]} in it`;
  if (name.trim() === '') return 'A name cannot be empty';
  if (name.startsWith('.')) return 'A name cannot start with a dot';
  if (DEVICE.test(name)) return 'Windows keeps that name for itself';
  return null;
}

/** The file or folder [path] is called [typed] from now on (a file keeps its extension); words when it cannot be. */
export function planRename(path: string, typed: string, items: readonly Found[]): Group | string {
  const name = typed.trim().replace(/[. ]+$/, '');
  const wrong = nameProblem(name);
  if (wrong) return wrong;
  const item = items.find((i) => i.path === path);
  if (!item) return `${nameOf(path)} is not there any more`;
  const why = mayNotGo(path, items);
  if (why) return `${nameOf(path)} keeps its name: ${why}`;
  const old = nameOf(path), ext = item.dir ? '' : old.slice(stemOf(old).length);
  const to = joined(dirOf(path), name + ext);
  if (to === path) return [];
  const names = new Names(items.filter((i) => i.path !== path));
  if (names.has(to)) return `There is already a ${item.dir ? 'folder' : 'file'} called ${name}`;
  names.take(dirOf(to), nameOf(to));
  const m = { from: path, to, dir: item.dir };
  return [m, ...copiesOf(m, items, names)];
}
