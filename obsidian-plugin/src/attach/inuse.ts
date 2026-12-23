// Which attachments a Forma file uses, and which file in the vault's trash is the one that was deleted. Obsidian
// cannot see links inside a .forma file, so it may delete a picture Forma still shows (attach/putback.ts). Only
// calculates: no page, no Obsidian.

import { noteOf } from '../note/model';
import { linkAt } from '../note/syntax/link';
import { RawTopic, attached, detachedOf } from '../xmind';

/** A link to one of these is a link to a note or a space, not an attachment. */
const NOT_ATTACHMENTS = new Set(['md', 'forma', 'xmind']);

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const extensionOf = (path: string): string => { const name = baseName(path), dot = name.lastIndexOf('.'); return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''; };

export function isAttachment(path: string): boolean {
  const ext = extensionOf(path);
  return ext !== '' && !NOT_ATTACHMENTS.has(ext);
}

/** Every attachment the sheets [roots] link or embed, in titles and notes, as written (once each). */
export function attachmentsIn(roots: RawTopic[]): string[] {
  const out = new Set<string>();
  const scan = (text: string): void => {
    for (let i = text.indexOf('[['); i >= 0; i = text.indexOf('[[', i)) {
      const link = linkAt(text, i);
      if (!link) { i++; continue; }
      const file = link.target.split('#')[0].trim();
      if (isAttachment(file)) out.add(file);
      i = link.end;
    }
  };
  const walk = (t: RawTopic): void => {
    scan(t.title ?? '');
    scan(noteOf(t));
    for (const c of attached(t)) walk(c);
    for (const c of detachedOf(t)) walk(c);
  };
  for (const root of roots) walk(root);
  return [...out];
}

/** Can the link [target] mean the file at [path]? (By its name, or the end of its path.) */
export function means(target: string, path: string): boolean {
  const t = target.replace(/^\//, '').toLowerCase(), p = path.toLowerCase();
  return p === t || p.endsWith(`/${t}`);
}

export interface FileStamp { size: number; mtime: number }

/** A file in the trash. */
export interface TrashFile extends FileStamp { path: string }

/**
 * Which of [files] (in the trash) is the deleted file [path]? The trash keeps the name, with a number added when it was
 * taken ("cat.png", "cat 2.png"). With [stamp] (the deleted file's size and time, which a move to the trash keeps) only
 * a file with the same two is it. Without (the delete was not seen): the file of that very name, the newest when there
 * are several, else the only numbered one. Null when it cannot be told.
 */
export function trashCopy(files: TrashFile[], path: string, stamp: FileStamp | null): string | null {
  const name = baseName(path), dot = name.lastIndexOf('.');
  const stem = name.slice(0, dot), end = name.slice(dot);
  const numbered = (n: string): boolean => n.startsWith(`${stem} `) && n.endsWith(end) && /^\d+$/.test(n.slice(stem.length + 1, -end.length));
  const exact = files.filter((f) => baseName(f.path) === name);
  const others = files.filter((f) => numbered(baseName(f.path)));
  if (stamp) return [...exact, ...others].find((f) => f.size === stamp.size && f.mtime === stamp.mtime)?.path ?? null;
  if (exact.length > 0) return exact.reduce((a, b) => (b.mtime > a.mtime ? b : a)).path;
  return others.length === 1 ? others[0].path : null;
}

/** The names a copy in the trash of [path] can start with (so only those are looked at closely). */
export function couldBeCopyOf(trashPath: string, path: string): boolean {
  const name = baseName(path), dot = name.lastIndexOf('.');
  const n = baseName(trashPath);
  return n.startsWith(name.slice(0, dot)) && n.endsWith(name.slice(dot));
}
