// What the app says about files that moved (docs/design/standalone-app.md §13, A3b). Only calculates.

import type { Ask, Done } from './mover';
import { type Move, dirOf, nameOf } from './plan';

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const placeName = (dir: string): string => (dir === '' ? 'the top folder' : nameOf(dir));

/** "Trip.forma", "3 files", "2 files and 1 folder". */
function things(moves: readonly Move[]): string {
  if (moves.length === 1) return nameOf(moves[0].from);
  const folders = moves.filter((m) => m.dir).length, files = moves.length - folders;
  return [files > 0 ? count(files, 'file') : '', folders > 0 ? count(folders, 'folder') : ''].filter(Boolean).join(' and ');
}

/** One line for what was done; '' when nothing moved. [back]: it was taken back. */
export function doneWords(done: Done, back = false): string {
  const { moved } = done;
  if (moved.length === 0) return '';
  const renamed = moved.every((m) => dirOf(m.from) === dirOf(m.to));
  const into = new Set(moved.map((m) => dirOf(m.to)));
  const what = back ? `${things(moved)} is back`.replace(/^(\d.*) is back$/, '$1 are back')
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
