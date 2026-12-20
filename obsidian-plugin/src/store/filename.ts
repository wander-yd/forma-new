// The file's name follows the central Node's title (docs/design/file-name-follows-root.md, FN1): the pure rules. What a
// title becomes as a file name (FN6-FN8), the name that is free (FN9), whether a file follows its Node (choice A), and
// the file names a map keeps in its forma.json (FN11). No page, no Obsidian, no timers.

import { strFromU8, strToU8 } from 'fflate';
import type { XmindDoc } from '../xmind';

/** The title of an untouched central Node: it gives no name (FN8). */
export const DEFAULT_ROOT = 'Central Node';
/** How many file names a map remembers (FN11). */
export const NAMES = 10;
/** The longest a name made from a title is (FN7). */
export const NAME_MAX = 60;

const RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
// Characters a file name or a link cannot take on some system (FN6), and control characters.
const BAD = /[\\/:*?"<>|#^[\]\u0000-\u001f\u007f]/g;

/**
 * The file name a central Node title [plain] (plain text, first line) becomes, without the extension (FN6-FN8); '' when
 * it gives none (nothing left, the untouched default, a name Windows keeps for itself). [page]: the title of a page
 * (docs/design/page-space.md), whose untouched default is an empty title, so "Central Node" is a name like any other.
 */
export function cleanName(plain: string, page = false): string {
  let name = plain.normalize('NFC').replace(BAD, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '');
  const chars = Array.from(name);
  if (chars.length > NAME_MAX) {
    const head = chars.slice(0, NAME_MAX).join('');
    const space = head.lastIndexOf(' ');
    // Cut at the last space before the limit when there is one, never in the middle of a character (FN7).
    name = (chars[NAME_MAX] === ' ' || space <= 0 ? head : head.slice(0, space)).replace(/[\s.]+$/, '');
  }
  if (name === '' || (name === DEFAULT_ROOT && !page) || RESERVED.test(name) || RESERVED.test(name.split('.')[0])) return '';
  return name;
}

/**
 * The name for [plain]: the cleaned name, with " 1", " 2", … added while [taken] says it is used (FN9; the caller
 * compares ignoring case and leaves the file itself out). '' when the title gives no name. [page]: as for cleanName.
 */
export function fileNameFor(plain: string, taken: (name: string) => boolean, page = false): string {
  const name = cleanName(plain, page);
  if (name === '') return '';
  for (let n = 0; ; n++) {
    const candidate = n === 0 ? name : `${name} ${n}`;
    if (!taken(candidate)) return candidate;
  }
}

/** Is [name] the base name of an untitled file ("Untitled", "Untitled 3")? */
export const isUntitled = (name: string): boolean => /^untitled(?: \d+)?$/i.test(name);

/**
 * Choice A: does the file called [name] follow its central Node, whose title was [before] until this change? It does
 * when it is untitled, or when its name is the one that title gives (or that name made free with a number): a name the
 * person chose is never changed. Case is not compared (FN10).
 */
export function follows(name: string, before: string): boolean {
  if (isUntitled(name)) return true;
  const mine = cleanName(before).toLowerCase();
  if (mine === '') return false;
  const low = name.toLowerCase();
  return low === mine || (low.startsWith(`${mine} `) && /^\d+$/.test(low.slice(mine.length + 1)));
}

/** Does [name] only differ from [other] in letter case, or not at all (FN10)? */
export const sameName = (name: string, other: string): boolean => name.toLowerCase() === other.toLowerCase();

/** The file names (with extension, newest first) a document remembers in its forma.json ([] for an .xmind). */
export function namesOf(doc: XmindDoc): string[] {
  const raw = doc.entries['forma.json'];
  if (!raw) return [];
  try {
    const names = (JSON.parse(strFromU8(raw)) as { names?: unknown }).names;
    return Array.isArray(names) ? names.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Sets the remembered names of [doc] (a .forma only); every other field of forma.json stays. Newest first, no repeats. */
export function setNames(doc: XmindDoc, names: string[]): void {
  const raw = doc.entries['forma.json'];
  if (!raw) return;
  let info: Record<string, unknown>;
  try {
    info = JSON.parse(strFromU8(raw)) as Record<string, unknown>;
  } catch {
    return;
  }
  const next = [...new Set(names)].slice(0, NAMES);
  if (JSON.stringify(info.names ?? []) === JSON.stringify(next)) return; // unchanged: the bytes stay as they were
  info.names = next;
  doc.entries['forma.json'] = strToU8(JSON.stringify(info));
}

/** [name] put in front of [names] (it moves up when it was there already). */
export const withName = (names: string[], name: string): string[] => [name, ...names.filter((n) => n !== name)].slice(0, NAMES);

/** Both lists in one, newest first from each in turn (a merge of two devices' lists). */
export function joinNames(a: string[], b: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) for (const x of [a[i], b[i]]) if (x !== undefined && !out.includes(x)) out.push(x);
  return out.slice(0, NAMES);
}

/**
 * Two .forma files in one folder whose central Node is the same Node (FN11). [yNames]/[yFile]: the remembered names and
 * the file name of the map kept here; [xFile]/[xNames]: those of the other file (for a Syncthing conflict copy, the file
 * it is a copy of). 'old': the other file is the map under a name it had before (it was renamed here or on the device
 * that renamed it, and the other device changed it under the old name): it is merged into this one. 'race': both were
 * renamed from a name they shared (or each was renamed from the other): the one saved later keeps its name, the other is
 * merged into it (raceWinner). null: not the same map under another name (a copy made on purpose, a map that once had the
 * name), or this file is not settled under its own name yet (renamed or copied and not saved since): left alone.
 */
export function olderName(yNames: string[], yFile: string, xFile: string, xNames: string[]): 'old' | 'race' | null {
  if (yFile === xFile || yNames[0] !== yFile) return null;
  const yKnowsX = yNames.slice(1).includes(xFile);
  const xKnowsY = xNames.includes(yFile);
  if (yKnowsX && !xKnowsY) return 'old';
  if (xNames[0] !== xFile) return null; // the other file is a copy, or renamed and not saved since: no telling
  if (yKnowsX && xKnowsY) return 'race';
  if (!yKnowsX && !xKnowsY && yNames.slice(1).some((n) => xNames.slice(1).includes(n))) return 'race';
  return null;
}

/**
 * Of two files that were both renamed (FN11, 'race'): the path of the one that keeps its name, the one saved later
 * ([at]: its file's time, which Syncthing carries from the device that saved it). A tie goes to the path first in
 * order, so both devices choose the same file.
 */
export function raceWinner(a: { path: string; at: number }, b: { path: string; at: number }): string {
  if (a.at !== b.at) return a.at > b.at ? a.path : b.path;
  return a.path < b.path ? a.path : b.path;
}
