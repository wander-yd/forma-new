// The file list of the app's window (docs/design/standalone-app.md section 13, step A2): what kind each file is, which
// lines the list has with some folders open and some kinds hidden, and what is selected. Every file is shown unless the
// person hides its kind, and what is hidden is always said. No page here: web/desk/filelist.ts draws it.

import { MAP_EXTENSIONS } from '../../src/forma';
import { syncOriginal } from '../../src/store/saves';

/** One file or folder of the open folder, by its path from the top. */
export interface Item {
  path: string;
  dir: boolean;
  mtime: number;
  size: number;
}

export interface Kind {
  /** 'forma', 'md', 'base', 'pictures', 'pdf', 'video', 'audio', another extension, or 'other' (no extension). */
  key: string;
  /** What Display calls it. */
  label: string;
}

const PICTURES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif', 'heic'];
const VIDEO = ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'ogv'];
const AUDIO = ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', '3gp', 'opus'];
const NAMED: Record<string, string> = { forma: 'Forma spaces', md: 'Notes', base: 'Bases', pictures: 'Pictures', pdf: 'PDF', video: 'Video', audio: 'Audio', other: 'Other files' };
/** The order of the kinds Forma knows in Display; the rest follow by name. */
const FIRST = ['forma', 'md', 'base', 'pictures', 'pdf', 'video', 'audio'];

export const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
export const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export const extOf = (name: string): string => (name.lastIndexOf('.') > 0 ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');

/** Does the app itself open this file (a Forma space)? Everything else goes to the program the computer has for it. */
export const opensHere = (path: string): boolean => MAP_EXTENSIONS.includes(extOf(nameOf(path)));

export function kindOf(name: string): Kind {
  const ext = extOf(name);
  const key = MAP_EXTENSIONS.includes(ext) ? 'forma'
    : PICTURES.includes(ext) ? 'pictures' : VIDEO.includes(ext) ? 'video' : AUDIO.includes(ext) ? 'audio' : ext || 'other';
  return { key, label: NAMED[key] ?? key };
}

/** A file of the system or of another program's own business: left out unless "System files" is on, and never more than looked at. */
export function isSystem(path: string): boolean {
  if (path.split('/').some((part) => part.startsWith('.'))) return true;
  const name = nameOf(path).toLowerCase();
  return name === 'desktop.ini' || name === 'thumbs.db' || /^~syncthing~.*\.tmp$/.test(name);
}

/** What a line says: the name without its extension, and the small word on the right ('' for a Forma space). */
export function lineOf(path: string, dir: boolean): { title: string; badge: string } {
  const name = nameOf(path);
  if (dir) return { title: name, badge: '' };
  const ext = extOf(name);
  const title = ext ? name.slice(0, -(ext.length + 1)) : name;
  if (syncOriginal(path) !== null) return { title, badge: 'conflict copy' };
  return { title, badge: ext === 'forma' ? '' : ext };
}

// ---------------------------------------------------------------- the lines of the list

export interface Show {
  /** The folders that are open. */
  open: ReadonlySet<string>;
  /** The kinds that are not listed. */
  hidden: ReadonlySet<string>;
  /** "System files" is on. */
  system: boolean;
  /** Folders whose hidden files were asked for with "Show" (until another folder is picked). */
  revealed: ReadonlySet<string>;
}

export type Row =
  | { kind: 'folder' | 'file'; path: string; depth: number; title: string; badge: string; open: boolean; system: boolean }
  /** "268 pictures hidden · Show", under the files of [path]. */
  | { kind: 'hidden'; path: string; depth: number; title: string };

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const inOrder = (a: Item, b: Item): number => (a.dir !== b.dir ? (a.dir ? -1 : 1) : collator.compare(nameOf(a.path), nameOf(b.path)));

/** The items by the folder they are directly in, each folder's sorted: folders first, then files by name. */
export function byFolder(items: Iterable<Item>): Map<string, Item[]> {
  const out = new Map<string, Item[]>();
  for (const item of items) {
    const at = dirOf(item.path);
    const list = out.get(at);
    if (list) list.push(item); else out.set(at, [item]);
  }
  for (const list of out.values()) list.sort(inOrder);
  return out;
}

/** "268 pictures hidden", or "270 files hidden" when they are of several kinds. */
function hiddenWords(files: Item[]): string {
  const kinds = new Set(files.map((f) => kindOf(nameOf(f.path)).key));
  const one = files.length === 1;
  const key = kinds.size === 1 ? [...kinds][0] : '';
  const words: Record<string, [string, string]> = {
    forma: ['Forma space', 'Forma spaces'], md: ['note', 'notes'], base: ['base', 'bases'], pictures: ['picture', 'pictures'],
    pdf: ['PDF', 'PDFs'], video: ['video', 'videos'], audio: ['audio file', 'audio files'],
  };
  const [single, many] = words[key] ?? (key && key !== 'other' ? [`${key} file`, `${key} files`] : ['file', 'files']);
  return `${files.length} ${one ? single : many} hidden`;
}

/** The lines of the list: what is in the top folder, and in every open folder under it, in order. */
export function rowsOf(folders: ReadonlyMap<string, Item[]>, show: Show): Row[] {
  const out: Row[] = [];
  const add = (folder: string, depth: number): void => {
    const left: Item[] = [];
    for (const item of folders.get(folder) ?? []) {
      const system = isSystem(item.path);
      if (system && !show.system) continue;
      if (!item.dir && !system && show.hidden.has(kindOf(nameOf(item.path)).key) && !show.revealed.has(folder)) { left.push(item); continue; }
      const open = item.dir && show.open.has(item.path);
      out.push({ kind: item.dir ? 'folder' : 'file', path: item.path, depth, ...lineOf(item.path, item.dir), open, system });
      if (open) add(item.path, depth + 1);
    }
    if (left.length > 0) out.push({ kind: 'hidden', path: folder, depth, title: hiddenWords(left) });
  };
  add('', 0);
  return out;
}

/** The kinds of files there are (system files not counted), with how many of each: what Display lists. */
export function kindsIn(items: Iterable<Item>): (Kind & { count: number })[] {
  const found = new Map<string, Kind & { count: number }>();
  for (const item of items) {
    if (item.dir || isSystem(item.path)) continue;
    const kind = kindOf(nameOf(item.path));
    const had = found.get(kind.key);
    if (had) had.count++; else found.set(kind.key, { ...kind, count: 1 });
  }
  const rank = (k: Kind): number => (FIRST.includes(k.key) ? FIRST.indexOf(k.key) : k.key === 'other' ? FIRST.length + 1 : FIRST.length);
  return [...found.values()].sort((a, b) => rank(a) - rank(b) || collator.compare(a.label, b.label));
}

// ---------------------------------------------------------------- what is selected

export interface Selection {
  /** The paths selected, in no order. */
  readonly picked: ReadonlySet<string>;
  /** Where a Shift+click or Shift+arrow starts from. */
  readonly anchor: string | null;
  /** The line the keys are on. */
  readonly cursor: string | null;
}

export const NOTHING: Selection = { picked: new Set(), anchor: null, cursor: null };

type Line = Extract<Row, { kind: 'folder' | 'file' }>;
const lines = (rows: readonly Row[]): Line[] => rows.filter((r): r is Line => r.kind !== 'hidden');

const one = (path: string): Selection => ({ picked: new Set([path]), anchor: path, cursor: path });

/** The lines from [from] to [to], both included. */
function between(rows: readonly Row[], from: string, to: string): string[] {
  const all = lines(rows).map((r) => r.path);
  const a = all.indexOf(from), b = all.indexOf(to);
  if (a < 0 || b < 0) return [to];
  return all.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/** A press on the line [path]: alone, with Ctrl (one more, or one less) or with Shift (all from the anchor to here). */
export function pressed(sel: Selection, rows: readonly Row[], path: string, keys: { ctrl?: boolean; shift?: boolean }): Selection {
  if (keys.shift && sel.anchor !== null) {
    const range = between(rows, sel.anchor, path);
    return { picked: new Set(keys.ctrl ? [...sel.picked, ...range] : range), anchor: sel.anchor, cursor: path };
  }
  if (keys.ctrl) {
    const picked = new Set(sel.picked);
    if (picked.has(path)) picked.delete(path); else picked.add(path);
    return { picked, anchor: path, cursor: path };
  }
  return one(path);
}

/** An arrow key: to the line above or below; with Shift the selection stretches from the anchor. */
export function stepped(sel: Selection, rows: readonly Row[], by: 1 | -1, shift: boolean): Selection {
  const all = lines(rows).map((r) => r.path);
  if (all.length === 0) return NOTHING;
  const at = sel.cursor === null ? -1 : all.indexOf(sel.cursor);
  const to = all[at < 0 ? (by > 0 ? 0 : all.length - 1) : Math.max(0, Math.min(all.length - 1, at + by))];
  if (!shift || sel.anchor === null) return one(to);
  return { picked: new Set(between(rows, sel.anchor, to)), anchor: sel.anchor, cursor: to };
}

/** Ctrl+A: every line of the folder the cursor is in (the top folder when it is nowhere). */
export function wholeFolder(sel: Selection, rows: readonly Row[]): Selection {
  const folder = sel.cursor === null ? '' : dirOf(sel.cursor);
  const there = lines(rows).filter((r) => dirOf(r.path) === folder).map((r) => r.path);
  if (there.length === 0) return sel;
  return { picked: new Set(there), anchor: there[0], cursor: sel.cursor ?? there[0] };
}

/** What is no longer listed is no longer selected. */
export function stillThere(sel: Selection, rows: readonly Row[]): Selection {
  const listed = new Set(lines(rows).map((r) => r.path));
  const keep = (p: string | null): string | null => (p !== null && listed.has(p) ? p : null);
  return { picked: new Set([...sel.picked].filter((p) => listed.has(p))), anchor: keep(sel.anchor), cursor: keep(sel.cursor) };
}
