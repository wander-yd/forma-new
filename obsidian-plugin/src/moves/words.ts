// What the app says about files that moved (docs/design/standalone-app.md §13, A3b). Only calculates.

import type { Ask, Done } from './mover';
import type { Deleted, DeletePlan } from './bin';
import { type Found, type Move, dirOf, nameOf } from './plan';

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const placeName = (dir: string): string => (dir === '' ? 'the top folder' : nameOf(dir));

/** "Trip.forma", "3 files", "2 files and 1 folder". */
const things = (moves: readonly Move[]): string => named(moves.map((m) => ({ path: m.from, dir: m.dir })));

function named(all: readonly Found[]): string {
  if (all.length === 1) return nameOf(all[0].path);
  const folders = all.filter((m) => m.dir).length, files = all.length - folders;
  return [files > 0 ? count(files, 'file') : '', folders > 0 ? count(folders, 'folder') : ''].filter(Boolean).join(' and ');
}

/** One line for what was done; '' when nothing moved. [back]: it was taken back. */
export function doneWords(done: Done, back = false): string {
  const { moved } = done;
  if (moved.length === 0) return '';
  const renamed = moved.every((m) => dirOf(m.from) === dirOf(m.to));
  const into = new Set(moved.map((m) => dirOf(m.to)));
  const what = back ? backWords(moved.map((m) => ({ path: m.from, dir: m.dir })))
    : renamed ? `Renamed to ${nameOf(moved[0].to)}` : `Moved ${things(moved)}${into.size === 1 ? ` to ${placeName([...into][0])}` : ''}`;
  return done.links > 0 ? `${what} · links changed in ${count(done.links, 'file')}` : what;
}

/** What did not go as asked, line by line; none when all did. */
export function leftWords(done: Pick<Done, 'left' | 'failed' | 'unchanged' | 'later'>, off = false): string[] {
  return [
    ...done.left.map((l) => `${nameOf(l.path)} stayed where it was: ${l.why}.`),
    ...done.failed.map((p) => `The links in ${nameOf(p)} could not be changed.`),
    ...(done.later !== undefined ? [`The links could not be changed yet: ${done.later}. Forma does that before the next move, or when it is opened again.`] : []),
    ...(off && done.unchanged > 0 ? [`Links in ${count(done.unchanged, 'file')} still have the old name: Obsidian's setting "Automatically update internal links" is off here.`] : []),
  ];
}

/** What the person is asked before files move. */
export function askWords(q: Ask, renaming = false): string[] {
  const called = (path: string): string => (path === '.obsidian/bookmarks.json' ? "Obsidian's bookmarks" : nameOf(path));
  const some = (paths: readonly string[]): string => paths.slice(0, 5).map(called).join(', ') + (paths.length > 5 ? ` and ${paths.length - 5} more` : '');
  return [
    ...(q.links > 0 ? [`Links in ${count(q.links, 'file')} lead to what is ${renaming ? 'renamed' : 'moved'}. They can be changed so that they still do.`] : []),
    ...(q.links > 0 && q.off ? [`Obsidian's setting "Automatically update internal links" is off here, so Forma does not change them unasked.`] : []),
    ...(q.others.length > 0 ? [`${some(q.others)} ${q.others.length > 1 || q.others[0].startsWith('.') ? 'name' : 'names'} files by where they are now. Forma does not change that, so what is there will no longer lead to them.`] : []),
  ];
}

/** What the person is asked before files are deleted: the title, and the lines under it. [bin]: where they go. */
export function askDelete(plan: DeletePlan, bin: 'system' | 'trash' | 'instead'): { title: string; lines: string[] } {
  const { goes, inside, hidden, subpages } = plan, one = goes.length === 1;
  const title = one && goes[0].dir ? `Delete the folder ${nameOf(goes[0].path)}?` : `Delete ${named(goes)}?`;
  const it = one ? 'It goes' : 'They go';
  return {
    title,
    lines: [
      ...(goes.some((g) => g.dir) ? [inside === 0 ? `There is nothing in ${one ? 'it' : goes.filter((g) => g.dir).length === 1 ? 'the folder' : 'the folders'}.` : `With ${count(inside, 'file')} in ${goes.filter((g) => g.dir).length === 1 ? 'the folder' : 'the folders'}${hidden > 0 ? `, ${hidden} of them hidden in this list` : ''}.`] : []),
      ...(subpages > 0 ? [`${count(subpages, 'subpage')} ${subpages === 1 ? 'stays' : 'stay'}, one level up.`] : []),
      bin === 'system' ? `${it} to the recycle bin of this computer.`
        : `${it} to the folder .trash in this folder, and Undo brings ${one ? 'it' : 'them'} back.${bin === 'instead' ? " (Obsidian is set to delete for good. Forma does not do that.)" : ''}`,
    ],
  };
}

/** One line for what was deleted; '' when nothing was. */
export function deletedWords(d: Deleted): string {
  if (d.gone.length === 0) return '';
  return `Deleted ${named(d.gone)}${d.instead ? ' · in .trash, as the recycle bin does not take files from here' : ''}`;
}

export const backWords = (back: readonly Found[]): string => (back.length === 0 ? '' : `${named(back)} ${back.length === 1 ? 'is' : 'are'} back`);

/** One line for what was copied; '' when nothing was. */
export const copiedWords = (made: readonly Found[], into: string): string => (made.length === 0 ? '' : `Copied to ${placeName(into)}: ${named(made)}`);

/** One line for what was brought in from elsewhere on the computer; '' when nothing was. */
export const broughtWords = (made: readonly Found[], into: string): string => (made.length === 0 ? '' : `Copied ${named(made)} to ${placeName(into)}`);

/** What did not go as asked, for files that were deleted or copied. */
export const stayedWords = (left: readonly { path: string; why: string }[], what: string): string[] => left.map((l) => `${nameOf(l.path)} ${what}: ${l.why}.`);
