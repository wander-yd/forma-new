// What becomes of the links when files move (docs/design/standalone-app.md §13, A3b). One rule: after the move every link
// leads to the file it led to before, and only a link that would lead somewhere else is written anew. All moves of one go
// are looked at together, so each file is written once.
//
// A link says where it leads by a name or a path, and what that means depends on which other files there are. So there are
// two lists of files (Paths): the one before the move and the one after. How a link is read is Obsidian's way; how a new
// one is written is its setting "New link format". Only calculates.

import { linkPath } from '../attach/inuse';
import { DOC_KEY, OPEN_KEY } from '../dockey';
import { SRC_KEY } from '../note/source';
import { retarget } from '../note/syntax/link';
import { type Move, dirOf, joined, movedBy, nameOf } from './plan';

/** Obsidian's "New link format": only the name where that is enough, from the file the link is in, or from the top. */
export type LinkFormat = 'shortest' | 'relative' | 'absolute';

const low = (s: string): string => s.normalize('NFC').toLowerCase();
/** What a link may leave out, in the order they are tried. */
const ENDINGS = ['', '.md', '.forma'];

/** All files of the vault, as a link finds them. */
export class Paths {
  private readonly byName = new Map<string, string[]>();

  constructor(files: Iterable<string>) {
    for (const path of files) {
      const name = low(nameOf(path)), list = this.byName.get(name);
      if (list) list.push(path); else this.byName.set(name, [path]);
    }
  }

  private at(path: string): string | null {
    const all = this.byName.get(low(nameOf(path))) ?? [];
    return all.find((p) => p === path) ?? all.find((p) => low(p) === low(path)) ?? null;
  }

  /** The file that a link's words [name] (a name or a path, without what follows a #) lead to from the file [from]; null: none. */
  find(name: string, from: string): string | null {
    const words = name.trim();
    if (words === '') return null;
    for (const end of ENDINGS) {
      const path = words + end;
      if (/^\.{0,2}\//.test(path)) {
        const there = this.at(linkPath(path, from));
        if (there !== null) return there;
        continue;
      }
      // The path from the top; else a file of that name (or whose path ends so), one beside the link before the others, then the one nearest the top.
      const exact = path.includes('/') ? this.at(path) : null;
      if (exact !== null) return exact;
      const all = (this.byName.get(low(nameOf(path))) ?? []).filter((p) => low(p) === low(path) || low(p).endsWith(`/${low(path)}`));
      if (all.length === 0) continue;
      const beside = joined(dirOf(from), path);
      return all.find((p) => low(p) === low(beside)) ?? [...all].sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length || (a < b ? -1 : 1))[0];
    }
    return null;
  }

  /** Is [path] the only file of its name? */
  only(path: string): boolean { return (this.byName.get(low(nameOf(path))) ?? []).length === 1; }
}

/** [path] as seen from the folder of [from]: "../Trips/Plan.md", "Plan.md". */
function relative(path: string, from: string): string {
  const to = path.split('/'), at = dirOf(from) === '' ? [] : dirOf(from).split('/');
  let same = 0;
  while (same < at.length && same < to.length - 1 && at[same] === to[same]) same++;
  return [...at.slice(same).map(() => '..'), ...to.slice(same)].join('/');
}

/** The moves of one go, and what is needed to follow them. */
export interface Relink {
  before: Paths;
  after: Paths;
  moves: readonly Move[];
  format: LinkFormat;
  /** Words of links that were written for these moves already: they lead where they should, whatever they led to before. */
  written?: ReadonlySet<string>;
  /** Takes the words of every link that is looked at. */
  seen?: Set<string>;
}

/** What was changed in the links of one file: the words of a link before, and now. To be taken back, and only that. */
export type Changed = [was: string, now: string][];

const OUTSIDE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;
/** [text](address), also in < >. */
const ADDRESS = /(\]\([ \t]*)(<[^<>\n]+>|(?:[^\s()<>]|\([^\s()]*\))+)/g;
/** Text that is only shown as it is written: a fenced block, code in a line. (An open fence goes to the end.) */
const CODE = /^([ \t>]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t>]*\2[`~]*[ \t]*$|(?![\s\S]))|(`+)(?!`)[^\n]*?[^`\n]\3(?!`)/gm;
const PROPERTIES = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
const coded = (c: string): string => `%${c.charCodeAt(0).toString(16).toUpperCase()}`;
export const decoded = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

/**
 * The words that lead to the file they led to before, for a link with the words [name] in a file that was at [old] and is
 * at [own] now. null: they still do, or never led to a file. [md]: ".md" is written out (in an address it always is).
 */
function follow(name: string, old: string, own: string, r: Relink, md: boolean, back: Changed): string | null {
  r.seen?.add(name);
  if (r.written?.has(name)) return null;
  const there = r.before.find(name, old);
  if (there === null) return null;
  const to = movedBy(there, r.moves);
  // What the link was before the move that is taken back now, when that leads there.
  const was = back.find(([, now]) => now === name)?.[0];
  if (was !== undefined && r.after.find(was, own) === to) return was === name ? null : was;
  if (r.after.find(name, own) === to) return null;
  const bare = (path: string): string => (!md && !/\.md$/i.test(name) ? path.replace(/\.md$/i, '') : path);
  const relatively = /^\.{1,2}\//.test(name);
  const tries = [
    ...(relatively || r.format === 'relative' ? [bare(relatively && dirOf(to) === dirOf(own) ? `./${nameOf(to)}` : relative(to, own))] : r.format === 'shortest' && r.after.only(to) ? [bare(nameOf(to))] : []),
    bare(to), to, `/${bare(to)}`, `/${to}`,
  ];
  return tries.find((t) => r.after.find(t, own) === to) ?? null;
}

/** The rules that change nothing, and only take the words of the links into [seen]. */
export const onlySeen = (seen: Set<string>): Relink => ({ before: new Paths([]), after: new Paths([]), moves: [], format: 'shortest', seen });

/** By what a text shows whether its links were written for some moves already: words that went with that, that came, and all that were written. */
export interface Signs { gone: string[]; came: string[]; now: string[] }

/**
 * The signs of a file with the links [had], in which [changed] was written; null when a second look needs none, as no
 * link that was written can be taken for one that is still to be changed (its words led to another file before the moves).
 */
export function signsOf(changed: Changed, had: ReadonlySet<string>, old: string, own: string, r: Relink, back: Changed = []): Signs | null {
  if (!changed.some(([, now]) => [false, true].some((md) => follow(now, old, own, r, md, back) !== null))) return null;
  const now = [...new Set(changed.map(([, w]) => w))];
  return { gone: changed.map(([w]) => w).filter((w) => !now.includes(w)), came: now.filter((w) => !had.has(w)), now };
}

/** The rules for a text with the links [words] now: those that were written in it are left as they are. */
export function lookedAt(r: Relink, signs: Signs | undefined, words: ReadonlySet<string>): Relink {
  const has = (list: readonly string[]): boolean => list.some((w) => words.has(w));
  return signs && (has(signs.came) || !has(signs.gone)) ? { ...r, written: new Set(signs.now) } : r;
}

/** In '...' in the properties an apostrophe is written twice: [change] gets, and gives, the words as they are. */
const quoted = (props: string, change: (words: string) => string): string =>
  props.split(/('(?:[^'\n]|'')*')/).map((p, i) => (i % 2 === 1 ? `'${change(p.slice(1, -1).replace(/''/g, "'")).replace(/'/g, "''")}'` : change(p))).join('');

/**
 * [text], in the file that was at [old] and is at [own] now, with its links as they are to be after the moves. [changed]
 * takes what was changed; [back]: what an earlier go changed in this file, which is put back where it still stands.
 */
export function relinkText(text: string, old: string, own: string, r: Relink, changed: Changed = [], back: Changed = []): string {
  if (!text.includes('[[') && !text.includes('](')) return text;
  const next = (name: string, md: boolean): string | null => {
    const to = follow(name, old, own, r, md, back);
    if (to !== null && !changed.some(([was, now]) => was === name && now === to)) changed.push([name, to]);
    return to;
  };
  const words = (part: string): string => {
    const wiki = retarget(part, (target) => {
      const at = target.indexOf('#'), file = (at < 0 ? target : target.slice(0, at)).trim();
      const to = next(file, false);
      return to === null ? null : to + (at < 0 ? '' : target.slice(at));
    });
    if (!wiki.includes('](')) return wiki;
    return wiki.replace(ADDRESS, (whole, start: string, address: string) => {
      const angled = address.startsWith('<');
      const plain = angled ? address.slice(1, -1) : address;
      if (OUTSIDE.test(plain)) return whole;
      const at = plain.indexOf('#'), name = decoded(at < 0 ? plain : plain.slice(0, at));
      const to = next(name, true);
      if (to === null) return whole;
      const path = angled ? to.replace(/[%#?]/g, coded) : encodeURI(to).replace(/[()#?]/g, coded);
      return start + (angled ? '<' : '') + path + (at < 0 ? '' : plain.slice(at)) + (angled ? '>' : '');
    });
  };
  const outsideCode = (part: string): string => {
    let out = '', from = 0;
    for (const m of part.matchAll(CODE)) { out += words(part.slice(from, m.index)) + m[0]; from = m.index + m[0].length; }
    return out + words(part.slice(from));
  };
  const head = PROPERTIES.exec(text)?.[0] ?? '';
  return quoted(head, words) + outsideCode(text.slice(head.length));
}

/**
 * The same for the sheets of a Forma file, changed in place: every text in them that has links (titles, notes, the lines
 * and Nodes that are kept folded), and where the .md files are that it shows. The text of such an .md that is
 * unfolded into the map is the .md's own, and follows with that. Whether anything was changed.
 */
export function relinkSheets(sheets: unknown, old: string, own: string, r: Relink, changed: Changed = [], back: Changed = []): boolean {
  let any = false;
  const visit = (v: unknown): void => {
    if (v === null || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    const doc = o[DOC_KEY] as { file?: unknown; view?: unknown } | undefined;
    const open = !!doc && !!o[OPEN_KEY];
    for (const k of Object.keys(o)) {
      if (k === OPEN_KEY || (open && (k === 'children' || k === 'notes' || k === SRC_KEY || (k === 'title' && doc.view === 'note')))) continue;
      const x = o[k];
      if (k === DOC_KEY && x && typeof x === 'object') {
        const d = x as { file?: unknown; title?: unknown };
        if (typeof d.file === 'string') { const to = movedBy(d.file, r.moves); if (to !== d.file) { d.file = to; any = true; } }
        if (typeof d.title === 'string') { const t = relinkText(d.title, old, own, r, changed, back); if (t !== d.title) { d.title = t; any = true; } }
      } else if (typeof x === 'string') {
        const t = relinkText(x, old, own, r, changed, back);
        if (t !== x) { o[k] = t; any = true; }
      } else visit(x);
    }
  };
  visit(sheets);
  return any;
}

/** The words of the links in [text] that lead to files, each once, as written. */
export function linkWords(text: string, out = new Set<string>()): Set<string> {
  const head = text.includes("''") ? PROPERTIES.exec(text)?.[0] ?? '' : '';
  if (head !== '') { quoted(head, (words) => { linkWords(words, out); return words; }); return linkWords(text.slice(head.length), out); }
  if (text.includes('[[')) retarget(text, (target) => { const name = target.split('#')[0].trim(); if (name !== '') out.add(name); return null; });
  if (text.includes('](')) {
    for (const m of text.matchAll(ADDRESS)) {
      const plain = m[2].startsWith('<') ? m[2].slice(1, -1) : m[2];
      if (!OUTSIDE.test(plain)) out.add(decoded(plain.split('#')[0]));
    }
  }
  return out;
}

/** The same for the sheets of a Forma file as saved; [docs] takes the .md files it shows. */
export function sheetWords(sheets: unknown, docs: Set<string>, out = new Set<string>()): Set<string> {
  const visit = (v: unknown): void => {
    if (typeof v === 'string') { linkWords(v, out); return; }
    if (v === null || typeof v !== 'object') return;
    const file = ((v as Record<string, unknown>)[DOC_KEY] as { file?: unknown } | undefined)?.file;
    if (typeof file === 'string') docs.add(file);
    Object.values(v).forEach(visit);
  };
  visit(sheets);
  return out;
}

/** What is read of a file once, to know whether the moves touch it: its links' words, and the .md files it shows. */
export interface Said { words: readonly string[]; docs: readonly string[] }

/** Does the file that was at [old] have to be written for the moves? */
export function concerned(said: Said, old: string, r: Relink): 'links' | 'docs' | null {
  const own = movedBy(old, r.moves);
  for (const w of said.words) {
    const there = r.before.find(w, old);
    if (there !== null && r.after.find(w, own) !== movedBy(there, r.moves)) return 'links';
  }
  return said.docs.some((d) => movedBy(d, r.moves) !== d) ? 'docs' : null;
}
