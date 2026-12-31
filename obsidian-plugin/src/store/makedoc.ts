// A Node or a board becomes an .md file that it shows (docs/design/embedded-markdown.md §5, EM4), and what is shown as a
// note box, as Nodes or as a board becomes another of these with the same file. The words get the lines they would have
// if a person had written the file; everything else on the Nodes (ids, status, time, frames) goes through what is kept
// for the lines (note/keep.ts), as at every later save. A pure calculation: mapview/notefiles.ts writes the files.

import { type RawSheet, type RawTopic, attached, findTopic, inSummary } from '../xmind';
import { clone } from '../core/ids';
import { isLane, isLeafTask, isReference, isTaskChild, taskOf } from '../board/model';
import { KANBAN_KEY, closeBoard, displayOf, openBoard, setDisplay } from '../board/display';
import { setGantt } from '../ganttkey';
import { DOC_KEY, type DocView, OPEN_KEY, docName, docOf, openOf, setDoc } from '../dockey';
import { NOTE_FLAG, isNoteBox, noteOf, noteText, setNote } from '../note/model';
import { parentOf } from '../edit';
import { doorOf } from '../door';
import { isViewBox } from '../viewbox';
import { hasFileKey } from '../filekey';
import { childPicture } from '../attach/free';
import { splitLineId } from '../note/syntax/lineid';
import { holdNumbersOff, markNumbered } from '../note/numbers';
import { wholeTitles } from '../note/keep';
import { type LinkRules, moveLinks } from '../note/movelinks';
import { NUMBERS_KEY, SRC_KEY, type LineSrc, type Style, srcOf } from '../note/source';
import { docText, docTopics, expandDoc, foldDoc, newDocText, readsAsNodes, relinkDocs, under, wordsOf } from './fold';
import { canon } from './merge';

/** What a Node or board [t] that shows an .md is shown as: its file has nothing to say of that. */
export const treeView = (t: RawTopic): DocView => (displayOf(t).open ? 'board' : 'branch');

/**
 * Can Node, card, board or note box [id] of the map [root] become an .md: it shows none, has words, and is none of the
 * things that stand for something else (the central Node, a door, a box beside a branch, a picture or file, a summary's Node or one under it)?
 */
export function canMakeDoc(root: RawTopic, id: string): boolean {
  const at = id === root.id ? null : parentOf(root, id);
  if (!at || (at.list !== 'attached' && at.list !== 'detached') || inSummary(root, id)) return false;
  const t = findTopic(root, id)!;
  if (docOf(t) || doorOf(t) || isViewBox(t) || hasFileKey(t) || childPicture(t) !== null) return false;
  return at.list === 'detached' && at.parent === root && isNoteBox(t, true) ? noteText(t).trim() !== '' : (t.title ?? '').trim() !== '' || attached(t).length > 0;
}

/** The .md files inside [t] (not its own) folded away: how each is put back. */
function hideInner(sheet: RawSheet, t: RawTopic): Map<string, { text: string; rev: number }> {
  const inside = new Map<string, { text: string; rev: number }>();
  const top = { id: '', rootTopic: t } as RawSheet;
  for (const x of docTopics([top]).filter((y) => y !== t && openOf(y)).reverse()) {
    const { rev } = openOf(x)!;
    inside.set(x.id, { text: foldDoc(sheet, x).text, rev });
  }
  return inside;
}

/** The whole text of the .md that Node [id] of [sheet] shows, as the map has it now; the words of files inside it are not its own ([sheet] is not changed). */
export function fileText(sheet: RawSheet, id: string): string {
  const copy = clone(sheet), t = findTopic(copy.rootTopic, id)!;
  hideInner(copy, t);
  return docText(t);
}

/** And back, from the outside in. */
function showInner(sheet: RawSheet, t: RawTopic, inside: Map<string, { text: string; rev: number }>): void {
  const top = { id: '', rootTopic: t } as RawSheet;
  for (;;) {
    const x = docTopics([top]).find((y) => inside.has(y.id) && !openOf(y));
    if (!x) return;
    const { text, rev } = inside.get(x.id)!;
    inside.delete(x.id);
    expandDoc(sheet, x, text, rev);
  }
}

/** A title no line has: the line is written from the Node's own. */
const NONE = '\u0000';
const fresh = (x: RawTopic, k: number, head: string, indent: string, gap = false): void => {
  const lid = srcOf(x)?.lid;
  x[SRC_KEY] = { n: -2, up: -1, k, line: '', title: NONE, indent, head, ...(head.startsWith('#') ? {} : { style: 'bullet' as Style }), ...(gap ? { gap: [''] } : {}), ...(lid ? { lid } : {}) } satisfies LineSrc;
};

/** The lines of a board: its lanes are headings, its cards and their subtasks a list with boxes, Reference material a plain list. */
function boardLines(t: RawTopic): void {
  const { grouping } = displayOf(t);
  const cards = (list: RawTopic[], indent: string, task: boolean): void => list.forEach((x, k) => {
    const counts = task && isTaskChild(x);
    fresh(x, k, counts ? '- [ ] ' : '- ', indent);
    cards(attached(x), `${indent}\t`, counts);
  });
  attached(t).forEach((x, k) => {
    const lane = grouping !== 'none' && isLane(x, grouping === 'all');
    if (!lane) { cards([x], '', true); srcOf(x)!.k = k; return; }
    fresh(x, k, '## ', '', k > 0);
    cards(attached(x), '', !isReference(x));
  });
  sameParents(t);
}

/** Gives the sources [boardLines] made their line numbers. */
function sameParents(t: RawTopic): void {
  let n = 0;
  const walk = (list: RawTopic[], up: number): void => list.forEach((x) => { const s = srcOf(x)!; s.n = n++; s.up = up; walk(attached(x), s.n); });
  walk(attached(t), -1);
}

/**
 * The lines of a branch: Nodes that came from a text keep the lines they had there (headings, numbers), one step further
 * out as their parent is no line any more; the others are a plain list, with boxes where one of them has a status.
 */
function branchLinesOf(t: RawTopic): void {
  const own = srcOf(t);
  const first = attached(t).map(srcOf).filter((s) => s && s.up === (own ? own.n : -1)) as LineSrc[];
  const cut = first.reduce<string | null>((least, { indent }) => (least === null || indent.length < least.length ? indent : least), null) ?? '';
  const off = (line: string): string => (line.startsWith(cut) ? line.slice(cut.length) : line);
  const walk = (parent: RawTopic, from: LineSrc | undefined, top: boolean): void => {
    const kids = attached(parent);
    const inPlace = (x: RawTopic): boolean => { const s = srcOf(x); return !!s && s.n >= 0 && s.up === (from ? from.n : -1); };
    const kept = kids.filter(inPlace);
    const boxes = kids.some((x) => isTaskChild(x) && isLeafTask(x) && taskOf(x).status !== undefined);
    kids.forEach((x, k) => {
      const s = srcOf(x);
      if (kept.includes(x)) {
        const { gap: _gap, ...rest } = s!;
        x[SRC_KEY] = {
          ...(top && k === 0 ? rest : s!), ...(top ? { up: -1 } : {}), indent: off(s!.indent), line: off(s!.line),
          ...(s!.notes ? { notes: s!.notes.map((n) => ({ ...n, line: off(n.line) })) } : {}),
        } satisfies LineSrc;
      } else if (kept.length === 0 && parent[NUMBERS_KEY] === undefined) {
        fresh(x, k, boxes && isTaskChild(x) ? '- [ ] ' : '- ', '');
        srcOf(x)!.up = top ? -1 : srcOf(parent)?.n ?? -1;
      }
      walk(x, s, false);
    });
  };
  walk(t, own, true);
}

/** What must come back from the file: [t] and every Node under it with its words, its place and all it has. */
function contents(t: RawTopic): string {
  const own = (x: RawTopic): unknown => {
    const { title, notes: _notes, children, [SRC_KEY]: _src, [NOTE_FLAG]: _flag, [KANBAN_KEY]: _board, [DOC_KEY]: doc, [OPEN_KEY]: _open, ...rest } = x;
    const { attached: _attached, ...lists } = children ?? {};
    const [line, ...more] = (title ?? '').trim().split('\n'); // (" ^k3x9ab" at the end of a line is the line's id, not words)
    return [[splitLineId(line).text.trimEnd(), ...more].join('\n') || 'Untitled', wordsOf(noteOf(x)), x === t ? null : doc ?? null, x === t ? null : _board ?? null, rest, Object.keys(lists).length ? lists : null];
  };
  const walk = (x: RawTopic): unknown => [own(x), attached(x).map(walk)];
  return canon(walk(t));
}

/** Every line id under [t], as a text (see moveLinks [along]). */
function lidsIn(t: RawTopic): string {
  const out: string[] = [];
  const walk = (x: RawTopic): void => { const s = srcOf(x); if (s?.lid) out.push(`x ^${s.lid}`); out.push(noteOf(x)); attached(x).forEach(walk); };
  walk(t);
  return out.join('\n');
}

/** The words under [t] (and its own note), not those of files in it, written for the file [to]. */
function rewrite(t: RawTopic, from: string, to: string, map: string, rules: LinkRules): void {
  const along = lidsIn(t);
  const move = (s: string): string => moveLinks(s, from, to, map, rules, along);
  const walk = (x: RawTopic): void => {
    if (x !== t && typeof x.title === 'string') { const next = move(x.title); if (next !== x.title) x.title = next; }
    if (x === t || !docOf(x)) { const was = noteOf(x), next = move(was); if (next !== was) setNote(x, next); }
    if (x === t || !docOf(x)) under(x).forEach(walk);
  };
  walk(t);
}

export interface MadeDoc {
  /** The sheet as it is once the Node shows the file. */
  sheet: RawSheet;
  /** What the file is to hold. */
  text: string;
  /** The Nodes whose note Markdown cannot hold there: it stays in the .forma. */
  silent: string[];
}

/**
 * Node or board [id] of [live] (which is not changed) as it is once its words are in the file [file]. [from]: the file
 * they are in now, [map]: the open .forma. Null when there is no such Node, or it shows a file; throws when something of
 * it would not come back from the text.
 */
export function makeDoc(live: RawSheet, id: string, file: string, from: string, map: string, rules: LinkRules, rev: (text: string) => number): MadeDoc | null {
  const sheet = clone(live);
  const t = findTopic(sheet.rootTopic, id);
  if (!t || docOf(t)) return null;
  const inside = hideInner(sheet, t);
  rewrite(t, from, file, map, rules);
  const view = treeView(t);
  if (view === 'board') boardLines(t);
  else branchLinesOf(t);
  holdNumbersOff([t]); // (after the lines are given: a Node moved from a numbered list is a plain one by now)
  const was = contents(t);
  if (displayOf(t).split) setDisplay(t, { split: false }); // (a card for every line would not hold subtasks)
  setDoc(t, { file, view });
  t[OPEN_KEY] = { rev: 0 };
  const { text: body, silent } = foldDoc(sheet, t);
  const text = newDocText(body); // (what is kept goes by the words of the lines, not by the line breaks at the end)
  setDoc(t, { seen: undefined }); // (the next save says it)
  expandDoc(sheet, t, text, rev(text));
  if (contents(t) !== was) throw new Error('its words cannot be written as Markdown without a change; nothing was changed');
  showInner(sheet, t, inside);
  relinkDocs([sheet]);
  return { sheet, text, silent };
}

/** [live] is as [made] from now on, for Node [id] and the connections (the rest of the two is the same). */
export function takeDoc(live: RawSheet, made: RawSheet, id: string): void {
  const t = findTopic(live.rootTopic, id)!, now = findTopic(made.rootTopic, id)!;
  for (const k of Object.keys(t)) delete t[k];
  Object.assign(t, now);
  if (made.relationships !== undefined) live.relationships = made.relationships;
}

/** Can what is typed in the note box [t], which shows an .md, be shown as Nodes: has it a heading or a list? */
export const hasNodes = (t: RawTopic): boolean => openOf(t) !== null && readsAsNodes(noteText(t));

/**
 * [t] of [sheet], whose .md is unfolded, shows it as [view] from now on: a note box, Nodes or a board of the same words.
 * What was kept for the lines comes back on them. Its place is for the caller to put right.
 */
export function showAs(sheet: RawSheet, t: RawTopic, view: 'note' | 'branch' | 'board'): boolean {
  const ref = docOf(t), open = openOf(t);
  if (!ref || !open) return false;
  if (ref.view !== 'note' && view !== 'note') { // (the same Nodes: docsettle.ts writes down which it is)
    return displayOf(t).open !== (view === 'board') && (view === 'board' ? openBoard(t) : closeBoard(t));
  }
  if (ref.view === view) return false;
  const inside = hideInner(sheet, t);
  const { rev } = open;
  if (view === 'note') {
    const { text } = foldDoc(sheet, t, true);
    if (displayOf(t).open) closeBoard(t);
    setGantt(t, { open: false });
    setDoc(t, { view, title: t.title === docName(ref.file) ? undefined : t.title });
    t.title = docName(ref.file);
    t[NOTE_FLAG] = true;
    expandDoc(sheet, t, text, rev);
  } else {
    const whole = wholeTitles(t); // (asked while its text is here)
    const { text } = foldDoc(sheet, t);
    delete t[NOTE_FLAG];
    delete t[SRC_KEY];
    if (ref.title !== undefined) t.title = ref.title;
    setDoc(t, { view, title: undefined });
    setDisplay(t, { split: false, ...(view === 'board' ? { open: true } : {}) });
    expandDoc(sheet, t, text, rev, undefined, whole);
    // A title of several lines is one Node again: the file, which would say something else, is written anew.
    if (whole.length > 0) { const o = openOf(t)!; delete o.raw; delete o.plain; delete o.odd; }
    markNumbered([t]);
  }
  showInner(sheet, t, inside);
  relinkDocs([sheet]);
  return true;
}
