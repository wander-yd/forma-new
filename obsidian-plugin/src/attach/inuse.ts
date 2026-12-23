// Which attachments a Forma file uses, and which file in the vault's trash is the one that was deleted. Obsidian
// cannot see links inside a .forma file, so it may delete a picture Forma still shows (attach/putback.ts). Only
// calculates: no page, no Obsidian.

import { noteOf } from '../note/model';
import { fileKind } from './embed';
import { embedsIn } from '../note/syntax/embed';
import { linkAt } from '../note/syntax/link';
import { RawTopic, attached, detachedOf } from '../xmind';

/**
 * Endings of attachments besides the pictures, video, sound and PDF that attach/embed.ts knows. A list, because a link to
 * a note with a dot in its name ([[Dr. Smith]], [[v1.2 release]]) has no ending at all.
 */
const OTHER = new Set(['7z', 'apk', 'canvas', 'csv', 'doc', 'docx', 'epub', 'gz', 'heic', 'html', 'json', 'key', 'odt', 'pages', 'ppt', 'pptx', 'rar', 'rtf', 'tif', 'tiff', 'txt', 'xls', 'xlsx', 'zip']);

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const extensionOf = (path: string): string => { const name = baseName(path), dot = name.lastIndexOf('.'); return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''; };

export function isAttachment(path: string): boolean {
  const kind = fileKind(path);
  return kind === 'file' ? OTHER.has(extensionOf(path)) : kind !== 'note';
}

/** The vault path a link written in the file [from] points to, when it says where (else the link as it is). */
export function linkPath(target: string, from: string): string {
  if (!target.startsWith('./') && !target.startsWith('../')) return target.replace(/^\//, '');
  const parts = from.split('/').slice(0, -1);
  for (const p of target.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.') parts.push(p);
  }
  return parts.join('/');
}

/**
 * Every attachment [text] (a title, a note, the text of a Markdown file) links or embeds, as written, once each: [[file]],
 * ![[file]] and ![alt](file), anywhere in its lines.
 */
export function attachmentsOf(text: string): string[] {
  const out = new Set<string>();
  const add = (target: string): void => {
    const file = target.split('#')[0].trim();
    if (isAttachment(file)) out.add(file);
  };
  for (let i = text.indexOf('[['); i >= 0; i = text.indexOf('[[', i)) {
    const link = linkAt(text, i);
    if (!link) { i++; continue; }
    add(link.target);
    i = link.end;
  }
  if (text.includes('](')) for (const line of text.split('\n')) for (const e of embedsIn(line)) add(e.embed.target);
  return [...out];
}

/** Every attachment the sheets [roots] link or embed, in titles and notes, as written (once each). */
export function attachmentsIn(roots: RawTopic[]): string[] {
  const out = new Set<string>();
  const scan = (text: string): void => { for (const file of attachmentsOf(text)) out.add(file); };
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
  const t = target.toLowerCase(), p = path.toLowerCase();
  return p === t || p.endsWith(`/${t}`);
}

export interface FileStamp { size: number; mtime: number }

/** A file in the trash. */
export interface TrashFile extends FileStamp { path: string }

/** The name of [trashPath] against that of [path]: the same, the same with a number added, or another file. */
function copyName(trashPath: string, path: string): 'same' | 'numbered' | null {
  const name = baseName(path).toLowerCase(), n = baseName(trashPath).toLowerCase();
  if (n === name) return 'same';
  const dot = name.lastIndexOf('.');
  const stem = `${name.slice(0, dot)} `, end = name.slice(dot);
  return n.startsWith(stem) && n.endsWith(end) && /^\d+$/.test(n.slice(stem.length, -end.length)) ? 'numbered' : null;
}

/** Can the file [trashPath] in the trash be a copy of [path]? (Only those are looked at closely.) */
export function couldBeCopyOf(trashPath: string, path: string): boolean {
  return copyName(trashPath, path) !== null;
}

/**
 * Which of [files] (in the trash) is the deleted file [path]? The trash keeps the name, with a number added when it was
 * taken ("cat.png", "cat 2.png"). With [stamp] (the deleted file's size and time, which a move to the trash keeps) only
 * a file with the same two is it. Without (the delete was not seen) only one file that could be it is: with more, none
 * says which was deleted last. Null when it cannot be told.
 */
export function trashCopy(files: TrashFile[], path: string, stamp: FileStamp | null): string | null {
  const copies = files.filter((f) => couldBeCopyOf(f.path, path));
  if (stamp) {
    const same = copies.filter((f) => f.size === stamp.size && f.mtime === stamp.mtime);
    return (same.find((f) => copyName(f.path, path) === 'same') ?? same[0])?.path ?? null;
  }
  return copies.length === 1 ? copies[0].path : null;
}
