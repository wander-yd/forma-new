// A map whose Nodes, note boxes or boards show .md files (docs/design/embedded-markdown.md §7.2, EM2): in memory the
// text of each file is unfolded into its topic, so typing, dragging, search and boards work on it as on any other; on
// disk it is folded: the words go to the .md, and only the place, the look and what Markdown cannot write stay in the
// .forma. expandDoc and foldSheets are each other's opposite: a text that was not touched comes back byte for byte.
// Nothing here reads or writes a file (store/mapdocs.ts does). A pure calculation.

import type { RawSheet, RawTopic } from '../xmind';
import { giveSpans, takeSpans } from '../spans';
import { attached } from '../xmind';
import { newId, parentOf } from '../edit';
import { NOTE_FLAG, noteOf, noteText, setNote, setNoteText } from '../note/model';
import { leadEnd, textToTree } from '../note/parse';
import { NUMBERS_KEY, SRC_KEY, type LineSrc, srcOf } from '../note/source';
import { branchLines, lead, plainTitle } from '../note/write';
import { foldKept, keptOf, keptRecords, relink, settleFolded, unfoldKept, type wholeTitles } from '../note/keep';
import { boxOf, readBoxes } from '../note/checkbox';
import { markNumbered } from '../note/numbers';
import { displayOf } from '../board/display';
import { TASK_KEY, taskOf } from '../board/model';
import { type DocOpen, DOC_KEY, OPEN_KEY, docName, docOf, openOf, setDoc } from '../dockey';
import { mergeLines } from './linemerge';

// ------------------------------------------------------------------ the text of a file

/** A file's text in parts: what is in front of the words, the words, and the line breaks at the end. */
interface Parts { head: string; body: string; tail: string; eol?: '\r\n' }

const PROPERTIES = /^\uFEFF?---[ \t]*\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/;

/** [text] in parts. The properties block and blank lines at the very start and end are no words: they never reach a Node or an editor. */
export function splitDoc(text: string): Parts {
  // Only a file whose every line break is "\r\n" is turned into "\n" here; a mixed one keeps its own (see raw below).
  const windows = text.includes('\r\n') && !/\r(?!\n)|(?:^|[^\r])\n/.test(text);
  const s = windows ? text.replace(/\r\n/g, '\n') : text;
  let at = PROPERTIES.exec(s)?.[0].length ?? (s.startsWith('\uFEFF') ? 1 : 0);
  at += /^(?:[ \t]*\n)*/.exec(s.slice(at))![0].length;
  const rest = s.slice(at);
  const body = rest.replace(/(?:\n[ \t]*)+$/, '');
  return { head: s.slice(0, at), body, tail: rest.slice(body.length), ...(windows ? { eol: '\r\n' as const } : {}) };
}

const joinDoc = (p: Parts): string => {
  // (Words that would read as a properties block get a blank line in front.)
  if (/^\uFEFF?$/.test(p.head) && PROPERTIES.test(`${p.body}${p.tail}`)) return joinDoc({ ...p, head: `${p.head}\n` });
  // (Words typed below a properties block that was the whole file start on a line of their own.)
  const gap = p.body !== '' && p.head !== '' && p.head !== '\uFEFF' && !p.head.endsWith('\n') ? '\n' : '';
  const s = p.head + gap + p.body + p.tail;
  return p.eol ? s.replace(/\n/g, p.eol) : s;
};

/** The text of a new file with the words [body] (words that would read as a properties block get a blank line in front). */
export const newDocText = (body: string): string => {
  const words = body.replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '');
  return joinDoc({ head: '', body: words, tail: words === '' ? '' : '\n' });
};

/** Has the file with the text [text] a properties block? */
export const hasProperties = (text: string): boolean => PROPERTIES.test(text.replace(/\r\n/g, '\n'));

/** A fingerprint of a file's text: its length and two hashes (enough to know a moved file again among a vault's). */
export function seenOf(text: string): string {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = (Math.imul(b, 33) + c) | 0;
  }
  return `${text.length.toString(36)}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** [seen] on a Node whose [kept] lines two devices both changed: they are not for that very text. A device that has it still must not take them for its own. */
export const seenButFor = (seen: string | undefined, kept: string): string => `${textSeen(seen ?? '')}~${seenOf(kept)}`;
/** The fingerprint of a text in [seen], also of one that is marked so. */
export const textSeen = (seen: string): string => seen.split('~')[0];

// ------------------------------------------------------------------ walking a map

/** The topics right under [t], in every list it has. */
export function under(t: RawTopic): RawTopic[] {
  const out: RawTopic[] = [];
  for (const list of Object.values(t.children ?? {})) {
    if (Array.isArray(list)) for (const c of list as unknown[]) if (c && typeof c === 'object' && typeof (c as RawTopic).id === 'string') out.push(c as RawTopic);
  }
  return out;
}

/** Every topic that shows an .md, the one higher up first. */
export function docTopics(sheets: readonly RawSheet[]): RawTopic[] {
  const out: RawTopic[] = [];
  const walk = (t: RawTopic): void => {
    if (t[DOC_KEY] !== undefined && docOf(t)) out.push(t);
    under(t).forEach(walk);
  };
  for (const s of sheets) if (s.rootTopic) walk(s.rootTopic);
  return out;
}

/**
 * What says "shows an .md" in the folded [sheets], with the id of the topic it is about: a topic, or the record of one in
 * what is kept for the lines of the file it is in (a file in a file).
 */
export function docHolders(sheets: readonly RawSheet[]): { id: string; holder: RawTopic }[] {
  const out: { id: string; holder: RawTopic }[] = [];
  const inKept = (t: RawTopic): void => {
    for (const r of keptRecords(t)) {
      const more = r.more as RawTopic | undefined;
      if (!more || typeof r.id !== 'string') continue;
      if (docOf(more)) out.push({ id: r.id, holder: more });
      inKept(more);
    }
  };
  const walk = (t: RawTopic): void => {
    if (docOf(t)) out.push({ id: t.id, holder: t });
    inKept(t);
    under(t).forEach(walk);
  };
  for (const s of sheets) if (s.rootTopic) walk(s.rootTopic);
  return out;
}

/** The ids of everything under [t] (not its own). */
export function idsUnder(t: RawTopic, out = new Set<string>()): Set<string> {
  for (const c of under(t)) { out.add(c.id); idsUnder(c, out); }
  return out;
}

/** The Nodes in the folded [sheets] whose note is not in the .md they are in, or show: Markdown has no place for it there. */
export function silentIn(sheets: readonly RawSheet[]): Set<string> {
  const out = new Set<string>();
  for (const { id, holder } of docHolders(sheets)) {
    if (docOf(holder)!.view !== 'note' && noteOf(holder) !== '') out.add(id);
    for (const r of keptRecords(holder)) if (r.nt !== undefined && typeof r.id === 'string') out.add(r.id);
  }
  return out;
}

/**
 * The .md that holds the words of Node [id] of the map [root]: the one it shows (its own note and all under it), else the
 * one it is unfolded from; null for the .forma. A Node or board that shows one has its title in the map; what is asked
 * is where its links and pictures lead from, and those are in its note far more often.
 */
export function fileWith(root: RawTopic, id: string): string | null {
  const visit = (t: RawTopic, file: string | null): string | null | undefined => {
    const here = docOf(t)?.file ?? file;
    if (t.id === id) return here;
    for (const c of under(t)) { const found = visit(c, here); if (found !== undefined) return found; }
    return undefined;
  };
  return visit(root, null) ?? null;
}

/** The .md that holds the title of Node [id]: the one it is unfolded from, not the one it shows itself; null for the .forma. */
export function titleFile(root: RawTopic, id: string): string | null {
  const at = parentOf(root, id);
  return at && fileWith(root, at.parent.id);
}

/** The title of every topic, by its id. */
export function titlesOf(sheets: readonly RawSheet[]): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (t: RawTopic): void => { out.set(t.id, t.title ?? ''); under(t).forEach(walk); };
  for (const s of sheets) if (s.rootTopic) walk(s.rootTopic);
  return out;
}

/** Which file holds the words of each topic: the path of the .md it is unfolded from, '' for the .forma itself. */
export function placesOf(sheets: readonly RawSheet[]): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (t: RawTopic, file: string): void => {
    const here = openOf(t) ? docOf(t)!.file : file;
    out.set(t.id, here);
    for (const c of under(t)) walk(c, here);
  };
  for (const s of sheets) if (s.rootTopic) walk(s.rootTopic, '');
  return out;
}

// ------------------------------------------------------------------ unfold

/** How a text is read as Nodes: [split], every line a card (a board split by line); [lead], the lines before the first heading or list item are the note of the Node that shows it. */
interface Reading { split: boolean; lead: boolean; whole?: Whole }
/** The titles of several lines that the text is known to have, by the line they start on (note/keep.ts wholeTitles). */
type Whole = ReturnType<typeof wholeTitles>;

/** The Nodes a text gives, all of them right under the Node that shows it (its title is no line of the text), and that Node's own note. */
function readNodes(text: string, how: Reading): { lead: string; parts: RawTopic[] } {
  const end = how.lead ? leadEnd(text) : 0;
  if (end === 0) return { lead: '', parts: partsOf(text, how.split, how.whole) };
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  // (Its lines stay as blank ones, so that every line keeps its number.)
  const parts = partsOf(lines.map((l, i) => (i < end ? '' : l)).join('\n'), how.split, how.whole);
  const first = parts[0] && srcOf(parts[0]);
  if (first) delete first.gap;
  return { lead: lines.slice(0, end).join('\n').replace(/\s+$/, ''), parts };
}

function partsOf(body: string, split: boolean, whole: Whole = []): RawTopic[] {
  const parts = textToTree(body, true, split, split ? [] : whole);
  const plain = (t: RawTopic): void => {
    const s = srcOf(t);
    if (s) t.title = s.title = plainTitle(t.title ?? '', s.head);
    attached(t).forEach(plain);
  };
  parts.forEach(plain);
  // One paragraph alone is read without its lines (parse.ts): it gets them here, so what is kept for it finds it again.
  if (parts.length === 1 && !srcOf(parts[0])) {
    const [line, ...rest] = body.replace(/\r\n?/g, '\n').split('\n');
    parts[0][SRC_KEY] = {
      n: 0, up: -1, k: 0, line, title: parts[0].title ?? '', indent: /^[\s　]*/.exec(line)![0], head: '',
      ...(rest.length ? { note: noteOf(parts[0]), notes: rest.map((l) => ({ line: l })) } : {}),
    } satisfies LineSrc;
  }
  return parts;
}

/** An id made of [words]: the same one wherever and whenever it is made. */
function idOf(words: string): string {
  const parts = [0x811c9dc5, 0x9e3779b9, 0x243f6a88, 0xb7e15162].map((seed, k) => {
    let h = seed;
    for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words.charCodeAt(i), 0x01000193 + 2 * k);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0).toString(16).padStart(8, '0');
  });
  return parts.join('');
}

/** The id of a line with the title [words] that nobody has a record of, the [n]th such one, in the file that Node [on] shows. */
const lineId = (on: string, n: number, words: string): string => idOf(`${on}\n${n}\n${words}`);
/** Was [id] given to a line [title] of that file only because nobody had a record of it? (The first ones: more of the same words are not looked for.) */
export const isLineId = (id: string, on: string, title: string): boolean => {
  const words = title.split('\n')[0].trim();
  return [0, 1, 2, 3, 4, 5, 6, 7].some((n) => lineId(on, n, words) === id);
};

/**
 * Gives the Nodes [parts], just read from the file that [t] of [sheet] shows, ids that come from their words, not from chance: a line
 * nobody has a record of yet (written in the file outside Forma) is the same Node each time the file is read, here or on
 * another device, so a card seen in a Sprint box or a day is the one its map has when it is opened. A Node with a
 * record gets its own id back after this (note/keep.ts). An id that is in the map already, or kept for a line, is not given again.
 */
function steadyIds(sheet: RawSheet, t: RawTopic, parts: RawTopic[]): void {
  if (parts.length === 0) return;
  const used = new Set<string>(), next = new Map<string, number>();
  const taken = (x: RawTopic): void => {
    used.add(x.id);
    for (const r of keptRecords(x)) { used.add(r.id as string); if (r.more) taken({ ...(r.more as RawTopic), id: r.id as string }); }
    under(x).forEach(taken);
  };
  if (sheet.rootTopic) taken(sheet.rootTopic);
  const give = (x: RawTopic): void => {
    const words = (x.title ?? '').trim();
    let n = next.get(words) ?? 0, id: string;
    do id = lineId(t.id, n++, words); while (used.has(id));
    next.set(words, n);
    used.add(id);
    x.id = id;
    attached(x).forEach(give);
  };
  parts.forEach(give);
}

/** Reads [t]'s file as lanes of single lines (a board split by line). */
const splits = (t: RawTopic): boolean => docOf(t)!.view === 'board' && displayOf(t).split;

interface Lines { text: string; at: Map<string, number>; /** The Nodes whose note the text cannot hold. */ silent: ReadonlySet<string>; how: Reading }

/** [t]'s own note as it stands at the top of its file; '' when it has none. */
const ownNote = (t: RawTopic): string => noteOf(t).replace(/^(?:[^\S\n]*\n)+/, '').trimEnd();

/** Is the note [own] read back as the note of the Node itself? One with a list or a heading in it, or a code block that does not end, is not: it stays in the .forma. */
function leads(own: string): boolean {
  return ['', '\n```', '\n~~~'].every((end) => {
    const { lead, parts } = readNodes(`${own}\n\n- x${end}`, { split: false, lead: true });
    return lead === own && parts.length === 1;
  });
}

/**
 * The note of [t] and the Nodes under it as text, which reads back as the same tree: Nodes that were dragged about keep the markers they had,
 * and where those would be read as another tree (a bullet beside a number at the same indent) the ones around get plain
 * bullets. A note that would be read as Nodes is left out, and kept in the .forma. [known]: a text that is known to read
 * as [t] does. [box]: it is to be shown as a note box, whose text holds every note as it is.
 */
function linesOf(t: RawTopic, known?: string, box = false): Lines {
  const kids = attached(t);
  const even = new Set<string>(), silent = new Set<string>();
  const split = splits(t), own = ownNote(t);
  const lead = !split && (own === '' || leads(own));
  if (own !== '' && !lead) silent.add(t.id);
  for (const id of openOf(t)?.silent ?? []) silent.add(id);
  const board = docOf(t)!.view !== 'board' ? undefined : displayOf(t).grouping === 'all' ? 'lanes' : 'cards';
  const written = (left: ReadonlySet<string>): Lines => {
    const made = branchLines(kids, true, { even, silent: left, board, numbered: t[NUMBERS_KEY] !== undefined });
    return { ...(own !== '' && !left.has(t.id) ? below(own, made) : made), silent: left, how: { split, lead } };
  };
  for (;;) {
    const out = written(silent);
    if (out.text === known) return out;
    const wrong = misread(kids, out, lead ? own : '', even);
    if (wrong.ids.length === 0) return box && silent.size > 0 ? written(new Set()) : out;
    for (const id of wrong.ids) (wrong.note ? silent : even).add(id);
  }
}

/** [made] below the note [own], with a blank line between. */
function below(own: string, made: Pick<Lines, 'text' | 'at'>): Pick<Lines, 'text' | 'at'> {
  if (made.at.size === 0) return { text: own, at: made.at };
  const down = own.split('\n').length + 1;
  return { text: `${own}\n\n${made.text}`, at: new Map([...made.at].map(([id, n]) => [id, n + down])) };
}

/** Is [text] read as Nodes: has it a heading or a list? */
export const readsAsNodes = (text: string): boolean => readNodes(text, { split: false, lead: true }).parts.length > 0;

/** Words as a note's lines are read: without blank lines and the spaces around it all; how far a line is in from the others counts. */
export function wordsOf(note: string): string {
  const lines = note.split('\n').map((l) => l.trimEnd()).filter((l) => l);
  const inBy = (l: string): number => /^[\s\u3000]*/.exec(l)![0].length;
  const least = lines.reduce((n, l) => Math.min(n, inBy(l)), Infinity);
  return lines.map((l) => l.slice(least)).join('\n');
}

/**
 * The topics that are not read from [out] as they are: all whose line is, and whose note is not ([note]); else the first
 * from the top down whose children ('' for the top, also when [own], the note above them, is read otherwise) are not under it or have other words, or whose note is not read. None when all is well, or nothing is left to do about it ([even]: done already).
 */
function misread(kids: RawTopic[], out: Lines, own: string, even: ReadonlySet<string>): { ids: string[]; note: boolean } {
  const read = new Map<number, { up: number; title: string; note: string }>();
  const look = (t: RawTopic, up: number): void => { const { n } = srcOf(t)!; read.set(n, { up, title: (t.title ?? '').trim(), note: noteOf(t) }); attached(t).forEach((c) => look(c, n)); };
  const { lead: top, parts } = readNodes(out.text, out.how);
  // (A first Node that is no list item would be a line of the note.)
  if (top !== own && !even.has('')) return { ids: [''], note: false };
  parts.forEach((t) => look(t, -1));
  const lineOf = (t: RawTopic): number => out.at.get(t.id) ?? -2;
  const other = (t: RawTopic, n: number): boolean => {
    const there = read.get(lineOf(t)), title = lead(t).title.trim();
    return there?.up !== n || (title !== '' && title !== there.title);
  };
  const badNote = (t: RawTopic): boolean => {
    const { note } = lead(t), there = read.get(lineOf(t));
    return !!there && note !== '' && !out.silent.has(t.id) && wordsOf(note) !== wordsOf(there.note);
  };
  // (All at once: a pass for each would take seconds in a file with hundreds of them.)
  const notes: string[] = [];
  const each = (list: RawTopic[], n: number): void => {
    for (const t of list) { if (!other(t, n) && badNote(t)) notes.push(t.id); each(attached(t), lineOf(t)); }
  };
  each(kids, -1);
  if (notes.length > 0) return { ids: notes, note: true };
  const walk = (list: RawTopic[], id: string, n: number): { id: string; note: boolean } | null => {
    for (const t of list) if (badNote(t)) return { id: t.id, note: true };
    if (!even.has(id) && list.some((t) => other(t, n))) return { id, note: false };
    for (const t of list) { const r = walk(attached(t), t.id, lineOf(t)); if (r) return r; }
    return null;
  };
  const first = walk(kids, '', -1);
  return { ids: first ? [first.id] : [], note: !!first?.note };
}

/**
 * Unfolds [text], what its .md holds, into [t] (a folded topic of [sheet] that shows an .md): a note box gets it as its
 * text, a Node or board as Nodes under it, each with the id, status and the rest that was kept for its line. Nodes that
 * were put under it while the text was not there stay, below the text's. [day]: when a box not known yet was ticked (left out: today).
 */
export function expandDoc(sheet: RawSheet, t: RawTopic, text: string, rev: number, day?: string, whole?: Whole): void {
  const view = docOf(t)!.view;
  const { head, body, tail, eol } = splitDoc(text);
  let silent: string[] | null = [], beside = false; // [beside]: its own note was in the .forma
  if (view === 'note') {
    const flag = t[NOTE_FLAG], more = noteOf(t);
    setNoteText(t, more === '' ? body : `${body}\n${more}`); // (words an older Forma let someone type below the name)
    if (flag !== undefined) t[NOTE_FLAG] = flag;
    if (more !== '') { t[OPEN_KEY] = openFor(rev, head, tail, eol); return; }
  } else {
    const extra = attached(t);
    // (A note that the .forma has stays there while the text cannot hold it; one that it can is written below the file's.)
    const split = splits(t), old = ownNote(t);
    const { lead, parts } = readNodes(body, { split, lead: !split && (old === '' || leads(old)), whole });
    steadyIds(sheet, t, parts);
    beside = old !== '';
    const added = old !== '' && !split && leads(old);
    if (lead !== '') setNote(t, old === '' ? lead : `${lead}\n\n${old}`);
    const own = t[SRC_KEY];
    const framed = extra.length ? takeSpans(t) : null; // the frames round those
    t.children = { ...(t.children ?? {}), attached: parts };
    // While the kept data goes back, the Node is the root that is no line of the text (note/source.ts isMadeRoot).
    t[SRC_KEY] = { n: -1, up: -1, k: 0, line: '', title: t.title ?? '', indent: '', head: '' } satisfies LineSrc;
    const kept = keptOf(t);
    const remembered = kept ? unfoldKept(sheet, t, kept, [t], true) : undefined;
    silent = besides(t, kept?.lines ?? []);
    readBoxes(parts, remembered, day);
    markNumbered(parts);
    if (own === undefined) delete t[SRC_KEY];
    else t[SRC_KEY] = own;
    if (added && !extra.length) { noKids(t); t[OPEN_KEY] = openFor(rev, head, tail, eol); return; }
    if (extra.length) {
      const used = idsUnder(t);
      const renamed = new Map<string, string>();
      for (const x of [...extra, ...framed!.topics]) if (used.has(x.id)) { const id = newId(); renamed.set(x.id, id); x.id = id; }
      t.children.attached = [...parts, ...extra];
      giveSpans(t, framed!, renamed);
      t[OPEN_KEY] = openFor(rev, head, tail, eol);
      return;
    }
    noKids(t);
  }
  const open = openFor(rev, head, tail, eol);
  if (silent?.length) open.silent = silent;
  t[OPEN_KEY] = open;
  const lines = view === 'note' ? null : linesOf(t, body), plain = lines?.text ?? noteText(t);
  // (A note of the file's words and kept ones: the file gets them all at the next save.)
  if (plain === body || !silent) return;
  open.raw = body;
  open.plain = plain;
  const odd = [...(lines?.silent ?? [])].filter((id) => !silent.includes(id) && !(id === t.id && beside));
  if (odd.length) { const notes = notesOf(t); open.odd = Object.fromEntries(odd.map((id) => [id, notes.get(id) ?? ''])); }
}

/**
 * The Nodes under [t] whose note (or the other lines of whose title) came from what is kept ([records]), not from the text; null when one has some of both.
 * What stands in the file and what stays beside it must be told apart from now on, or such a note would be in neither.
 */
function besides(t: RawTopic, records: readonly { id?: string; nt?: string }[]): string[] | null {
  const notes = new Map(records.flatMap((r) => (r.id !== undefined && r.nt !== undefined ? [[r.id, r.nt] as const] : [])));
  if (notes.size === 0) return [];
  const out: string[] = [];
  let mixed = false;
  const walk = (x: RawTopic): void => {
    const nt = notes.get(x.id);
    if (nt !== undefined) { if (wordsOf(noteOf(x)) === wordsOf(nt)) out.push(x.id); else mixed = true; }
    attached(x).forEach(walk);
  };
  attached(t).forEach(walk);
  return mixed ? null : out;
}

/** The note of [t] and of each Node under it, with the other lines of its title, by id. */
function notesOf(t: RawTopic): Map<string, string> {
  const out = new Map([[t.id, noteOf(t)]]);
  const walk = (x: RawTopic): void => { out.set(x.id, lead(x).note); attached(x).forEach(walk); };
  attached(t).forEach(walk);
  return out;
}

/** Takes an empty list of Nodes off [t]. */
function noKids(t: RawTopic): void {
  if (attached(t).length > 0 || !t.children) return;
  delete t.children.attached;
  if (Object.keys(t.children).length === 0) delete t.children;
}

const openFor = (rev: number, head: string, tail: string, eol?: '\r\n'): DocOpen =>
  ({ rev, ...(head ? { head } : {}), ...(tail ? { tail } : {}), ...(eol ? { eol } : {}) });

/** Connections whose other end came with another file's text go back too. After unfolding one or more files of [sheets]. */
export function relinkDocs(sheets: readonly RawSheet[]): void {
  for (const s of sheets) for (const t of docTopics([s])) if (openOf(t)) relink(s, t);
}

// ------------------------------------------------------------------ fold

/** One .md as the map has it now. */
export interface FoldedDoc {
  /** The topic that shows it. */
  id: string;
  file: string;
  /** The whole text the file should have. */
  text: string;
  /** The number of the text it was made from (dockey.ts DocOpen). */
  rev: number;
  /** The Nodes in it whose note Markdown cannot hold there (one under a heading): it is in the .forma. */
  silent: string[];
}

/** The latest day a task under [t] was finished: a folded Node that shows Done says that day, not the day it was folded. */
function lastDone(t: RawTopic): string | undefined {
  const days: string[] = [];
  const walk = (x: RawTopic): void => { const d = taskOf(x).done; if (typeof d === 'string') days.push(d); attached(x).forEach(walk); };
  attached(t).forEach(walk);
  return days.sort().pop();
}

/** The whole text of the .md that [t] shows, as the topic has it now ([t] is unfolded). */
export function docText(t: RawTopic): string {
  const open = openOf(t)!;
  if (docOf(t)!.view === 'note') return fullText(open, noteText(t), null);
  return treeText(t, open, linesOf(t)).text;
}

/** The whole text of the .md of the Nodes [now], and the Nodes whose note is not in it. */
function treeText(t: RawTopic, open: DocOpen, now: Lines): { text: string; silent: ReadonlySet<string> } {
  if (open.odd === undefined) return { text: fullText(open, now.text, now.how), silent: now.silent };
  // Untouched, the file is as it was, with the notes that Forma would not write there; else they go to the .forma.
  const notes = notesOf(t), odd = Object.entries(open.odd);
  if (now.text !== open.plain || odd.some(([id, note]) => notes.get(id) !== note)) return { text: fullText({ ...open, raw: undefined }, now.text, now.how), silent: now.silent };
  return { text: fullText(open, now.text, now.how), silent: new Set([...now.silent].filter((id) => open.odd![id] === undefined)) };
}

/** The tree [body] is read as, to compare (a box on a line with others under it says nothing: their status does). */
function shapeOf(body: string, how: Reading): string {
  const shape = (t: RawTopic): unknown => [t.title, attached(t).length ? null : boxOf(srcOf(t)?.head ?? ''), wordsOf(noteOf(t)), attached(t).map(shape)];
  const { lead, parts } = readNodes(body, how);
  return JSON.stringify([wordsOf(lead), parts.map(shape)]);
}

/** [now]: the words as Forma writes them; [how]: how they are read as Nodes (null for a note's). */
function fullText(open: DocOpen, now: string, how: Reading | null): string {
  // Where Forma writes the words another way than the file has them, only what was changed since is changed in the file,
  // unless its lines between the file's own would be read as another tree.
  let body = now;
  if (open.raw !== undefined) {
    body = now === open.plain ? open.raw : mergeLines(open.plain ?? '', now, open.raw, 'mine').text;
    if (how !== null && body !== open.raw && body !== now && shapeOf(body, how) !== shapeOf(now, how)) body = now;
  }
  return joinDoc({ head: open.head ?? '', body, tail: open.tail ?? '', eol: open.eol });
}

/**
 * Folds the .md out of [t] (the ones under it must be folded already): the topic as the .forma keeps it. Returns the
 * text, and the Nodes whose note the text cannot hold: the .forma has it. [box]: a Node or board that is to be a note
 * box, which has no status and holds every word in its text.
 */
export function foldDoc(sheet: RawSheet, t: RawTopic, box = false): { text: string; silent: string[] } {
  const { file, view } = docOf(t)!;
  let left: string[] = [];
  let text: string;
  if (view === 'note') {
    text = docText(t);
    t.title = docName(file); // what is seen while the file is missing, and in a Forma that does not know the field
    delete t.notes;
    t[NOTE_FLAG] = true;
  } else {
    const lines = linesOf(t, undefined, box), { text: now, at } = lines;
    const made = treeText(t, openOf(t)!, lines), { silent } = made;
    text = made.text;
    left = [...silent];
    const kept = foldKept(sheet, [t], t, now, at, box, silent);
    if (!silent.has(t.id)) delete t.notes; // it is in the text
    // Its own title is no line of the text: a rename changes nothing here (else it would clash with what another device did to a card).
    for (const r of kept.lines ?? []) if (r.id === t.id) { delete r.tl; delete r.title; r.h = ''; }
    const done = lastDone(t);
    const gone = new Set<string>();
    for (const list of ['attached', 'summary']) for (const c of (t.children?.[list] as RawTopic[] | undefined) ?? []) { gone.add(c.id); idsUnder(c, gone); }
    if (t.children) {
      delete t.children.attached;
      delete t.children.summary;
      if (Object.keys(t.children).length === 0) delete t.children;
    }
    // As Back to note: these are about the Nodes that went, and are kept with them.
    delete t.branch;
    delete t.summaries;
    delete t.boundaries;
    const rels = sheet.relationships as { end1Id?: string; end2Id?: string }[] | undefined;
    if (rels?.some((r) => gone.has(r.end1Id ?? '') || gone.has(r.end2Id ?? ''))) sheet.relationships = rels.filter((r) => !gone.has(r.end1Id ?? '') && !gone.has(r.end2Id ?? ''));
    settleFolded(t, kept);
    if (taskOf(t).status === 'done' && done !== undefined) t[TASK_KEY] = { ...taskOf(t), done };
  }
  delete t[OPEN_KEY];
  setDoc(t, { seen: seenOf(text), draft: undefined });
  return { text, silent: left };
}

/**
 * Folds every .md out of [sheets] (changed in place: give it a copy of the live map) and returns their texts. One file
 * is shown once in a map: [owner] says which topic shows it (left out: the first); a second one (a copy that was
 * pasted) is written as what it is, a copy of its own with no file.
 */
export function foldSheets(sheets: RawSheet[], owner?: (file: string) => string | undefined): FoldedDoc[] {
  const open = new Map<RawSheet, RawTopic[]>();
  const first = new Map<string, string>();
  for (const s of sheets) {
    const ts = docTopics([s]).filter((t) => openOf(t));
    open.set(s, ts);
    for (const t of ts) {
      const file = docOf(t)!.file;
      if (!first.has(file) || owner?.(file) === t.id) first.set(file, t.id);
    }
  }
  const out: FoldedDoc[] = [];
  const seen = new Set<string>();
  for (const [s, ts] of open) {
    // From the inside out: a board's card that is a file of its own is folded before the board is.
    for (const t of ts.reverse()) {
      const file = docOf(t)!.file;
      if (first.get(file) !== t.id || seen.has(file)) { delete t[DOC_KEY]; delete t[OPEN_KEY]; continue; }
      seen.add(file);
      const { rev } = openOf(t)!;
      out.push({ id: t.id, file, rev, ...foldDoc(s, t) });
    }
  }
  return out;
}
