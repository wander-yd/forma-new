// Note text into a tree (smart paste, Turn into mind map).
//
// Levels are relative, never fixed. Each line goes under the closest line
// above it that ranks higher:
// - Headings (#, ##, ...) rank by the heading sizes the text actually uses,
//   so a note with only ## has them at the top, and # then ### has no gap.
// - A plain line right before a list is that list's parent (a "lead").
// - List items (-, *, •, 1., a., i., A., I., (1), [ ] ...) nest under the
//   nearest heading or lead, and under each other by indent, measured
//   against the other items, not in spaces. Where the indent was lost, a
//   change of numbering style (1. → a. → i.) or bullet (• → o → §) goes one step down, and going
//   back to a style used above goes back up to it.
// - Other lines are notes: of the list item or heading they follow. After
//   a list, a blank line and a line back at the margin, of the heading.
// - Text indented with no markers at all (Forma's and Xmind's own copy)
//   nests by indent, one topic per line.
//
// - Levels numbered 1.1 / 1.1.1 nest under the item they continue (1. or 1.1), counting 1.1, 1.2, 1.3. A
//   decimal at the start of an ordinary line ("1.5 litres") is text, because 1.4 is not open above it.
//
// Text with no structure at all is one topic: first line the title, the
// rest its note. Every topic made here keeps the line it came from
// (source.ts), so write.ts can give the text back as it was.

import { RawTopic, attached } from '../xmind';
import { newId } from '../edit';
import { noteOf, setNote, textToNote } from './model';
import { LineSrc, ROOT_TITLE, SRC_KEY, Style, ordinalOf, srcOf } from './source';
import { CHECKBOX, EMPTY_ITEM, HEADING, indentOf, itemMarker } from './markers';
import { picturesOnly } from './syntax/embed';
import { splitLineId } from './syntax/lineid';
import { diagramName, wholeDiagram } from './diagram';

interface Line {
  kind: 'blank' | 'heading' | 'item' | 'text';
  /** The line as typed. */
  raw: string;
  indent: number; // columns, a tab is 4
  indentStr: string; // the indent as typed
  head: string; // the marker as typed, with its spacing
  text: string; // without indent and marker
  level?: number; // heading size (1 for #)
  style?: Style;
  marker?: string; // the item's letter(s), for telling a. b. ... i. from i. ii.
  path?: string; // for a level written 1.1 / 1.1.1: its whole number
  /** A line of a table, of a code block or with only pictures: never a topic of its own (blocks). */
  block?: boolean;
  /** Its line id (" ^k3x9ab" at the end of [raw]), which [text] does not have (note conversions only). */
  lid?: string;
}

function scan(line: string): Line {
  const raw = line.replace(/[​-‍⁠﻿]/g, '');
  const blank: Line = { kind: 'blank', raw: line, indent: 0, indentStr: '', head: '', text: '' };
  if (raw.trim() === '') return blank;
  const indent = indentOf(raw);
  const indentStr = /^[\s　]*/.exec(raw)![0];
  const s = raw.slice(indentStr.length).replace(/\s+$/, '');
  const base = { raw: line, indent, indentStr };
  const h = HEADING.exec(s);
  if (h && indent < 4) return { ...base, kind: 'heading', head: /^#{1,6}\s+/.exec(s)![0], text: h[2], level: h[1].length };
  if (EMPTY_ITEM.test(s)) return blank;
  const item = (style: Style, after: number, marker?: string): Line => {
    const text = s.slice(after).replace(CHECKBOX, '');
    return { ...base, kind: 'item', style, marker, head: s.slice(0, s.length - text.length), text };
  };
  const m = itemMarker(s);
  if (m) return item(m.style, m.len, m.mark);
  return { ...base, kind: 'text', head: '', text: s };
}

const LEVEL = /^(\d+(?:\.\d+)+)\.?\s+(?=\S)/;

/**
 * A line that starts with 1.1 or 1.1.1 is an item one level below the item numbered 1 or 1.1 (which must be
 * open above it), however it is indented. Its indent counts one column more for each level, so it sorts below
 * that item. Null for any other line.
 */
function numberedLevel(l: Line, open: Open[]): Line | null {
  const m = LEVEL.exec(l.text);
  if (!m) return null;
  const path = m[1];
  const dot = path.lastIndexOf('.');
  const up = path.slice(0, dot);
  const k = Number(path.slice(dot + 1));
  // 1.1 is the first level below item 1; 1.k follows 1.(k-1). "1.5 litres" under item 1 is not a level.
  if (!open.some((o) => o.kind === 'item' && o.path === up)) return null;
  if (k !== 1 && !open.some((o) => o.kind === 'item' && o.path === `${up}.${k - 1}`)) return null;
  const levels = path.split('.').length - 1;
  return { ...l, kind: 'item', style: 'plain', head: m[0], text: l.text.slice(m[0].length), indent: l.indent + levels, path };
}

/** A short line ("Groceries", "To buy:") that can name the list below it; a long sentence cannot. */
const LABEL_MAX = 60;
const isLabel = (text: string): boolean => text.endsWith(':') || (text.length <= LABEL_MAX && !/[.!?。！？]$/.test(text));

/** Nothing to nest: no heading, no list, no indent. */
function unstructured(lines: Line[]): boolean {
  if (lines.some((l) => l.kind === 'heading' || l.kind === 'item')) return false;
  return new Set(lines.filter((l) => l.kind === 'text' && !l.block).map((l) => l.indent)).size <= 1;
}

/** Is there a blank line between two lines of text (so the text is several paragraphs)? */
function hasBlankBetween(lines: Line[]): boolean {
  const first = lines.findIndex((l) => l.kind !== 'blank');
  const last = lines.length - 1 - [...lines].reverse().findIndex((l) => l.kind !== 'blank');
  return lines.slice(first, last + 1).some((l) => l.kind === 'blank');
}

/** Same structure but no markers: only indents (Forma's and Xmind's copy). */
function indentOnly(lines: Line[]): boolean {
  if (lines.some((l) => l.kind === 'heading' || l.kind === 'item')) return false;
  return new Set(lines.filter((l) => l.kind === 'text' && !l.block).map((l) => l.indent)).size > 1;
}

interface Open {
  topic: RawTopic;
  kind: 'heading' | 'lead' | 'item';
  rank: number; // headings: rank among the sizes used
  indent: number;
  style?: Style;
  ordinal?: number; // a. = 1, b. = 2 (to tell alpha i. from roman i.)
  path?: string; // the item's number as typed: "2" for 2., "1.2" for 1.2 (for the levels below it)
  note: string[];
  src: LineSrc;
}

const alphaIndex = (m: string): number => m.toLowerCase().charCodeAt(0) - 96;

/** Drops empty fields, so saved files stay small. */
function tidy(src: LineSrc): LineSrc {
  const out = { ...src };
  if (!out.gap?.length) delete out.gap;
  if (!out.notes?.length) delete out.notes;
  if (!out.note) delete out.note;
  if (out.style === undefined) delete out.style;
  if (out.mark === undefined) { delete out.mark; delete out.ord; }
  return out;
}

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const FENCE = /^\s*(```+|~~~+)/;

/**
 * A table, a code block and a line with only pictures are no outline (decision 2026-12-11, and the 6b design for
 * pictures and code): each of their lines is plain text that stays in the note of the topic above it. Inside a code
 * block nothing is a heading or a list item, and its blank lines belong to it.
 */
function blocks(lines: Line[]): Line[] {
  let fence: { mark: string; indent: number; at: number } | null = null;
  const out: Line[] = [];
  for (const l of lines) {
    const raw = l.raw.replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/\s+$/, '');
    const lead = /^[ \t]*/.exec(raw)![0].length;
    const mark = FENCE.exec(raw);
    if (fence === null && mark) {
      fence = { mark: mark[1], indent: lead, at: out.length };
      out.push(asBlock(l, raw, raw.trim()));
    } else if (fence !== null) {
      // The closing fence: the same kind, at least as long, and nothing after it.
      const closes = !!mark && mark[1][0] === fence.mark[0] && mark[1].length >= fence.mark.length && raw.trim() === mark[1];
      // Code keeps its own indent: only the fence's is taken off.
      out.push(asBlock(l, raw, closes ? raw.trim() : raw.slice(Math.min(lead, fence.indent))));
      if (closes) fence = null;
    } else if (l.kind !== 'blank' && (TABLE_ROW.test(raw) || picturesOnly(raw))) {
      out.push(asBlock(l, raw, raw.trim()));
    } else out.push(l);
  }
  // A fence that never closes is no code block: it is a line as typed, and the lines after it are read as usual.
  if (fence !== null) return [...out.slice(0, fence.at), lines[fence.at], ...blocks(lines.slice(fence.at + 1))];
  return out;
}

const asBlock = (l: Line, raw: string, text: string): Line => ({
  raw: l.raw, kind: 'text', head: '', text, indent: indentOf(raw), indentStr: /^[\s　]*/.exec(raw)![0], block: true,
});

/** A Node's title of several lines, and the line of the text it stood on when it was folded in (keep.ts). */
export interface Whole { n: number; title: string }

/**
 * The other lines of such a title stay in their Node, also when they look like a list or a heading: they are read as
 * lines of the note above (like a table's), and keep.ts gives them back to the title. Only while they still stand
 * exactly as the Node had them, all as far in and with the same blank lines: lines changed since are read like any
 * others. True when some were held.
 */
function holdWhole(lines: Line[], wholes: Whole[]): boolean {
  const taken = new Set<number>();
  const bare = (l: Line): string => l.raw.trimEnd();
  for (const w of [...wholes].sort((a, b) => a.n - b.n)) {
    const [head, ...rest] = w.title.replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n').map((l) => l.trimEnd());
    const first = head.trim();
    const at0 = rest.findIndex((l) => l !== '');
    if (!first || at0 < 0) continue;
    let best: number | null = null; // the title's first line in the text
    let indent = ''; // how far in the other lines of the title are written there
    lines.forEach((l, i) => {
      // (A title that itself starts like a list item or a heading is the whole line, its marker included.)
      if (taken.has(i) || l.kind === 'blank' || (l.text !== first && l.raw.trim() !== first)) return;
      if (best !== null && Math.abs(best - w.n) <= Math.abs(i - w.n)) return; // the one nearest to where it stood
      const there = lines[i + 1 + at0];
      if (!there || !bare(there).endsWith(rest[at0])) return;
      const pre = bare(there).slice(0, bare(there).length - rest[at0].length);
      if (/\S/.test(pre)) return;
      const same = rest.every((want, k) => {
        const x = lines[i + 1 + k];
        return !!x && !taken.has(i + 1 + k) && bare(x) === (want === '' ? '' : pre + want);
      });
      if (same) { best = i; indent = pre; }
    });
    if (best === null) continue;
    const at: number = best;
    taken.add(at);
    if (lines[at].text !== first) lines[at] = { ...lines[at], kind: 'text', head: '', style: undefined, level: undefined, text: first };
    rest.forEach((want, k) => {
      const j = at + 1 + k;
      taken.add(j);
      // (Its own indent stays in the note's words, so that the title gets it back.)
      if (want !== '') lines[j] = asBlock(lines[j], lines[j].raw, bare(lines[j]).slice(indent.length));
    });
  }
  return taken.size > 0;
}

/**
 * A note that is one diagram and nothing else becomes one topic named for it, the whole block its note. The name is no
 * line of the note (its source has an empty one), so Back to note leaves it out (write.ts).
 */
function diagramTopic(lines: Line[], code: string): RawTopic {
  const from = lines.findIndex((l) => l.kind !== 'blank');
  const last = lines.length - 1 - [...lines].reverse().findIndex((l) => l.kind !== 'blank');
  const own = lines.slice(from, last + 1).map((l) => l.raw);
  const title = diagramName(code), note = own.join('\n');
  const t: RawTopic = { id: newId(), title };
  setNote(t, note);
  t[SRC_KEY] = tidy({ n: from, up: -1, k: 0, gap: lines.slice(0, from).map((l) => l.raw), line: '', title, indent: '', head: '', note, notes: own.map((line) => ({ line })) });
  return t;
}

/**
 * Text into topics (fresh ids). Structured text gives one topic per heading
 * and list item, nested; text with no structure gives one topic with a note. [split] (Kanban 6c, "Split by line"):
 * the headings nest as before and stay the lanes, but every other line is a topic of its own, flat under the
 * heading above it (a list's indents and a paragraph's lines are no nesting); tables, code and pictures need
 * [keepBlocks] to stay in the note of the line above. [wholes]: titles of several lines that the text holds.
 */
export function textToTree(text: string, keepBlocks = false, split = false, wholes: Whole[] = []): RawTopic[] {
  // A note turned into a map or a board keeps tables, pictures and code in the note above ([keepBlocks]); pasted text
  // is read line by line as before.
  const scanned = text.replace(/\r\n?/g, '\n').split('\n').map(scan);
  const lines = keepBlocks ? blocks(scanned) : scanned;
  if (keepBlocks) for (const l of lines) if (!l.block && l.kind !== 'blank' && l.text.includes(' ^')) { const s = splitLineId(l.text); if (s.lid) { l.text = s.text; l.lid = s.lid; } }
  if (lines.every((l) => l.kind === 'blank')) return [];
  if (keepBlocks) {
    const code = wholeDiagram(text);
    if (code !== null) return [diagramTopic(lines, code)];
  }
  const held = holdWhole(lines, wholes);
  if (!split && !held && unstructured(lines) && !hasBlankBetween(lines)) {
    // One paragraph: one topic: no indent on its title, no blank lines atop its note.
    const t = textToNote(text);
    t.title = (t.title ?? '').trim();
    setNote(t, noteOf(t).replace(/^(?:[ \t\u00a0]*\n)+/, ''));
    return [t];
  }
  if (!split && indentOnly(lines)) {
    for (const l of lines) if (l.kind === 'text' && !l.block) { l.kind = 'item'; l.style = 'plain'; }
  }

  const sizes = [...new Set(lines.filter((l) => l.kind === 'heading').map((l) => l.level!))].sort((a, b) => a - b);
  const roots: RawTopic[] = [];
  const stack: Open[] = [];
  let gap: string[] = [];

  const close = (o: Open): void => {
    setNote(o.topic, o.note.join('\n'));
    o.src.note = noteOf(o.topic);
    o.src.notes = o.src.notes!.map((n) => (n.gap?.length ? n : { line: n.line }));
    o.topic[SRC_KEY] = tidy(o.src);
  };
  const pop = (): void => close(stack.pop()!);
  const top = (): Open | undefined => stack[stack.length - 1];
  const open = (kind: Open['kind'], l: Line, n: number, extra: Partial<Open> = {}): void => {
    const parent = top();
    const topic: RawTopic = { id: newId(), title: l.text };
    const src: LineSrc = {
      n, up: parent ? parent.src.n : -1, k: parent ? attached(parent.topic).length : roots.length, gap, line: l.raw, title: l.text, indent: l.indentStr, head: l.head, notes: [],
    };
    if (l.lid) src.lid = l.lid;
    if (kind === 'item') {
      src.style = extra.style;
      if (l.marker !== undefined && extra.style) { src.mark = l.marker; src.ord = ordinalOf(l.marker, extra.style); }
    }
    if (parent) {
      parent.topic.children ??= {};
      (parent.topic.children.attached ??= []).push(topic);
    } else roots.push(topic);
    stack.push({ topic, kind, rank: 0, indent: l.indent, note: [], src, ...extra });
  };

  lines.forEach((line, i) => {
    let l = line;
    if (l.kind === 'blank') {
      gap.push(l.raw);
      return;
    }
    const afterBlank = gap.length > 0;
    const level = l.kind === 'text' && !l.block && !split ? numberedLevel(l, stack) : null;
    if (level) l = level;

    if (l.kind === 'heading') {
      const rank = sizes.indexOf(l.level!);
      while (top() && (top()!.kind !== 'heading' || top()!.rank >= rank)) pop();
      open('heading', l, i, { rank, indent: 0 });
      gap = [];
      return;
    }

    // Split by line: a line is a card of its own, under the heading above (or at the top), never under another line.
    if (split && !l.block) {
      while (top() && top()!.kind !== 'heading') pop();
      if (l.kind === 'item') open('item', l, i, { style: l.style });
      else open('lead', l, i);
      gap = [];
      return;
    }

    if (l.kind === 'item') {
      let style = l.style!;
      // "i." after "h." at the same indent is a letter, else a roman numeral.
      if ((style === 'alpha' || style === 'ALPHA') && /^[ivx]$/i.test(l.marker!)) {
        const prev = stack.find((o) => o.kind === 'item' && o.indent === l.indent && o.style === style);
        if (!prev || prev.ordinal !== alphaIndex(l.marker!) - 1) style = style === 'alpha' ? 'roman' : 'ROMAN';
      }
      for (;;) {
        const t = top();
        if (!t || t.kind !== 'item') break;
        if (t.indent > l.indent) { pop(); continue; }
        if (t.indent < l.indent) break; // deeper: a child
        if (t.style === style) { pop(); break; } // same level: a sibling
        // Same indent, other style: back up to an item above with this
        // style, else one step down.
        const back = stack.findIndex((o) => o.kind === 'item' && o.indent === l.indent && o.style === style);
        if (back < 0) break;
        while (stack.length > back) pop();
        break;
      }
      const ordinal = style === 'alpha' || style === 'ALPHA' ? alphaIndex(l.marker!) : undefined;
      open('item', l, i, { style, ordinal, path: l.path ?? (style === 'num' ? l.marker : undefined) });
      gap = [];
      return;
    }

    // A plain line.
    const t = top();
    // A line of a table, a code block or pictures: in the note of the topic above, whatever it follows.
    if (l.block && t) {
      if (afterBlank && t.note.length > 0) t.note.push('');
      t.note.push(l.text);
      t.src.notes!.push({ gap, line: l.raw });
      gap = [];
      return;
    }
    const next = lines[i + 1]; // a lead sits right on top of its list
    // A short label ("Groceries", "To buy:") right above a list leads it even without a blank line before it.
    const label = isLabel(l.text);
    const startsList = next?.kind === 'item' && next.indent >= l.indent && !(t?.kind === 'item' && l.indent > t.indent);
    // The next line of a list item's text or of the paragraph above (one topic, the extra lines its note).
    const continues = !!t && !(startsList && label)
      && (t.kind === 'item' ? !(afterBlank && l.indent <= t.indent) : t.kind === 'lead' && !afterBlank);
    if (continues) {
      if (afterBlank && t.note.length > 0) t.note.push('');
      t.note.push(l.text);
      t.src.notes!.push({ gap, line: l.raw });
      gap = [];
      return;
    }
    // Otherwise a paragraph of its own: a topic under the heading above (or at the top), and a list
    // right after it nests under it.
    while (top() && top()!.kind !== 'heading') pop();
    open('lead', l, i);
    gap = [];
  });
  while (stack.length) pop();
  return roots;
}

/**
 * How many lines of [text] stand before its first heading or list item. In an .md shown as Nodes they are the note of
 * the Node that shows it (store/fold.ts). 0 when they hold no words.
 */
export function leadEnd(text: string): number {
  const lines = blocks(text.replace(/\r\n?/g, '\n').split('\n').map(scan));
  const first = lines.findIndex((l) => l.kind === 'heading' || l.kind === 'item');
  const end = first < 0 ? lines.length : first;
  return lines.slice(0, end).some((l) => l.kind === 'text') ? end : 0;
}

const isHeading = (t: RawTopic): boolean => srcOf(t)?.head.startsWith('#') ?? false;

/** [t]'s children replaced by [kids] (none: no children). */
function setKids(t: RawTopic, kids: RawTopic[]): void {
  if (kids.length) {
    t.children = { ...(t.children ?? {}), attached: kids };
  } else if (t.children) {
    delete t.children.attached;
    if (Object.keys(t.children).length === 0) delete t.children;
  }
}

/** Every topic's place among its siblings and its parent's line, as the lines of the text say after moving topics. */
function reindex(list: RawTopic[], parent?: RawTopic): void {
  list.forEach((t, k) => {
    const s = srcOf(t);
    if (s) t[SRC_KEY] = { ...s, up: parent ? srcOf(parent)?.n ?? -1 : -1, k };
    reindex(attached(t), t);
  });
}

/**
 * List items stay flat: an item is never under a paragraph or another item, but beside it,
 * in the same order as in the text. Headings keep what follows them. Indent-only outlines are left as they are.
 */
function flatItems(roots: RawTopic[]): RawTopic[] {
  const anyPlain = (l: RawTopic[]): boolean => l.some((t) => srcOf(t)?.style === 'plain' || anyPlain(attached(t)));
  if (anyPlain(roots)) return roots;
  const flat = (list: RawTopic[]): RawTopic[] => {
    const out: RawTopic[] = [];
    for (const t of list) {
      const kids = flat(attached(t));
      if (isHeading(t)) {
        setKids(t, kids);
        out.push(t);
      } else {
        setKids(t, []);
        out.push(t, ...kids);
      }
    }
    return out;
  };
  const made = flat(roots);
  reindex(made);
  return made;
}

/**
 * For "Turn each paragraph into a node": like textToTree, but text with no
 * structure gives its first line with one child per other line (blank lines
 * are kept in the children's sources, for Back to note).
 */
export function textToMap(text: string, wholes: Whole[] = []): RawTopic[] {
  const roots = textToTree(text, true, false, wholes);
  if (wholeDiagram(text) !== null) return roots; // a diagram's lines are no Nodes
  if (roots.length !== 1 || attached(roots[0]).length > 0 || noteOf(roots[0]) === '') return flatItems(roots);
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const first = lines.findIndex((l) => l.trim() !== '');
  const t = roots[0];
  delete t.notes;
  const indentStr = (s: string): string => /^[\s　]*/.exec(s)![0];
  const split = splitLineId(t.title ?? '');
  const own = { text: split.text, lid: split.lid ?? srcOf(t)?.lid };
  t.title = own.text;
  t[SRC_KEY] = tidy({ n: first, up: -1, k: 0, line: lines[first], title: own.text, indent: indentStr(lines[first]), head: '', ...(own.lid ? { lid: own.lid } : {}) });
  const kids: RawTopic[] = [];
  let gap: string[] = [];
  lines.forEach((line, i) => {
    if (i <= first) return;
    if (line.trim() === '') { gap.push(line); return; }
    const { text: title, lid } = splitLineId(line.trim());
    kids.push({ id: newId(), title, [SRC_KEY]: tidy({ n: i, up: first, k: kids.length, gap, line, title, indent: indentStr(line), head: '', style: 'plain', ...(lid ? { lid } : {}) }) });
    gap = [];
  });
  t.children = { ...(t.children ?? {}), attached: kids };
  return roots;
}

/** Does the text have a list, headings or indents to nest (so "Turn into mind map" has something to build)? */
export function hasStructure(text: string): boolean {
  const roots = textToTree(text, true);
  return roots.length > 1 || roots.some((r) => attached(r).length > 0);
}

/** A top-level part that is a list item (1. a. i. - •), as opposed to a heading, a paragraph or an indented line. */
const isListItem = (t: RawTopic): boolean => {
  const s = srcOf(t);
  return !!s && s.style !== undefined && s.style !== 'plain';
};

/**
 * The root rule, for a note that becomes one map. A map has one root:
 * - a heading, or a short line right before the list, already leads it (textToTree nests the list under it); its
 *   closing ":" is dropped, as a title does not need it;
 * - items at one level with nothing above them (a note that starts with "1. 2. 3.") would be several maps, the
 *   first one looking like the root of the others, so they become the children of a root named "Central Node".
 *   That root is no line of the note: Back to note leaves it out (write.ts), unless it was renamed or got a note.
 * [parts] is what textToTree or textToMap made; the result replaces it.
 */
export function withRoot(parts: RawTopic[]): RawTopic[] {
  let run = 0;
  while (run < parts.length && isListItem(parts[run])) run++;
  const first = parts[0];
  const lead = !!first && !isListItem(first) && !srcOf(first)?.head.startsWith('#') && attached(first).length > 0;
  // A long sentence above the list is not a name for it: it stays a node, under the made root with its list.
  const sentence = lead && !isLabel(first.title ?? '');
  if (run >= 2 || sentence) {
    const end = sentence ? 1 : run;
    const root: RawTopic = { id: newId(), title: ROOT_TITLE, children: { attached: parts.slice(0, end) } };
    root[SRC_KEY] = { n: -1, up: -1, k: 0, line: '', title: ROOT_TITLE, indent: '', head: '' } satisfies LineSrc;
    return [root, ...parts.slice(end)];
  }
  if (first && !isListItem(first) && attached(first).length > 0 && /[:：]$/.test(first.title ?? '')) {
    // The line keeps its ":" in the note (its source still says so); the map names the root without it.
    const title = (first.title ?? '').replace(/\s*[:：]$/, '');
    const s = srcOf(first);
    first.title = title;
    if (s) first[SRC_KEY] = { ...s, title };
  }
  return parts;
}

/**
 * Split by line has no list for a short first line to lead, so that line names the board (as it does without Split)
 * and every other part goes under it. A first line that is a heading, a list item or a long sentence is left as it
 * is. [parts] is what textToTree made with [split].
 */
function titleFirst(parts: RawTopic[]): RawTopic[] {
  const [first, ...rest] = parts;
  const s = first && srcOf(first);
  if (!s || rest.length === 0 || s.style !== undefined || s.head !== '' || s.n < 0 || attached(first).length > 0 || !isLabel(first.title ?? '')) return parts;
  first.children = { ...(first.children ?? {}), attached: rest };
  reindex(rest, first);
  return [first];
}

/**
 * The one tree a note gives as a board (Kanban 6b): the root rule of withRoot, and when the note still has
 * several top-level parts, all of them under one made root that is no line of the note. Null for an empty note.
 */
export function boardRoot(parts: RawTopic[], split = false): RawTopic | null {
  const tops = withRoot(split ? titleFirst(parts) : parts);
  if (tops.length <= 1) return tops[0] ?? null;
  const [first, ...rest] = tops;
  // withRoot already made a root for a list at the top: the parts after the list join it, in their order.
  if ((srcOf(first)?.n ?? 0) < 0) {
    first.children = { ...(first.children ?? {}), attached: [...attached(first), ...rest] };
    return first;
  }
  const root: RawTopic = { id: newId(), title: ROOT_TITLE, children: { attached: tops } };
  root[SRC_KEY] = { n: -1, up: -1, k: 0, line: '', title: ROOT_TITLE, indent: '', head: '' } satisfies LineSrc;
  return root;
}
