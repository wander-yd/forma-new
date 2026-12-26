// A tree back into note text ("Back to note", "Copy as outline").
//
// Back to note writes each topic on the line it came from (source.ts): an
// untouched topic gives back its line as typed, blank lines above it and
// note lines below it included, so note → map → note is lossless. Topics
// edited in the map keep their line's indent and marker around the new
// title; topics added in the map copy the marker of the topic next to them;
// numbers are counted again only where the order or count of a list changed.
// A branch with no source at all (an Xmind map) is written as before: a
// numbered outline, or plain lines when the children are single lines.

import { RawTopic, attached } from '../xmind';
import { noteOf } from './model';
import { LineSrc, NUMBERS_KEY, ORDERED, Style, isMadeRoot, markFor, srcOf } from './source';
import { boxOf, takesBox, withBox } from './checkbox';
import { isLeafTask, isReference, isTaskChild, rolledStatus, taskOf } from '../board/model';
import { withLineId } from './syntax/lineid';
import { titleForNote } from '../attach/free';
import { wholeDiagram } from './diagram';

/** 1. / a. / i. for the first three levels, then bullets. */
function marker(depth: number, n: number): string {
  if (depth === 0) return `${n}.`;
  if (depth === 1) return `${markFor(n, 'alpha')}.`;
  if (depth === 2) return `${markFor(n, 'roman')}.`;
  return '-';
}

const oneLine = (s: string | undefined): string => (s ?? '').replace(/\s*\n\s*/g, ' ');

/** One line of the text, with the blank lines above it. [id]: the topic whose own line it is. */
interface Out { gap: string[]; line: string; id?: string }

/**
 * A topic's one line in a note, and what goes below it: a title with several lines (a card's, or a note turned
 * into one node) keeps its first line as the line, and its other lines lead the note, so no line break is lost.
 */
export function lead(t: RawTopic): { title: string; note: string } {
  const [title, ...more] = (t.title ?? '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n');
  const note = noteOf(t);
  if (more.length === 0) return { title, note };
  const rest = more.join('\n');
  return { title, note: note === '' ? rest : `${rest}\n${note}` };
}

const BOXED = /^\\*\[[ xX/]\]\s/;
const FENCE = /^\\*(?:```|~~~)/;
const HASHED = /(^|\s)(\\*#+)\s*$/;
const isHead = (head: string): boolean => /^#{1,6}[ \t]/.test(head);

/**
 * [title] behind the marker [head] in an .md: words that would be read as a box, or as the end of a heading, get a "\";
 * with [fence] also ones that would begin or end a code block.
 */
function safeTitle(title: string, head: string, fence: boolean): string {
  const s = BOXED.test(title) || (FENCE.test(title) && (fence || title.startsWith('\\'))) ? `\\${title}` : title;
  return isHead(head) ? s.replace(HASHED, '$1\\$2') : s;
}

/** A title read from an .md without the "\" of safeTitle. */
export function plainTitle(title: string, head: string): string {
  const s = title.startsWith('\\') && (BOXED.test(title) || FENCE.test(title)) ? title.slice(1) : title;
  return isHead(head) ? s.replace(/(^|\s)\\(\\*#+)$/, '$1$2') : s;
}

/** [topics] as a numbered outline, one Out per line. [whole]: titles keep all their lines (see lead). */
function outlineLines(topics: RawTopic[], depth: number, whole: boolean, out: Out[]): void {
  topics.forEach((t, i) => {
    const pad = '\t'.repeat(depth);
    const { title, note } = whole ? lead(t) : { title: oneLine(titleForNote(t)), note: noteOf(t) }; // (copied out: a crop goes on the line)
    out.push({ gap: [], line: `${pad}${marker(depth, i + 1)} ${title}`, id: t.id });
    // ([whole]: a note or a title's other lines keep their own indents, so a nested list stays nested.)
    if (note) for (const n of note.split('\n')) out.push({ gap: [], line: n.trim() === '' ? '' : `${pad}\t${whole ? n.trimEnd() : n.trim()}` });
    outlineLines(attached(t), depth + 1, whole, out);
  });
}

/**
 * Topics as a numbered outline (Copy as outline): a tab per level,
 * 1. / a. / i. / -, each note under its topic, one tab further in.
 */
export function treeToOutline(topics: RawTopic[], depth = 0): string {
  const out: Out[] = [];
  outlineLines(topics, depth, false, out);
  return out.map((o) => o.line).join('\n');
}

/** Children that are only single lines (no note, no children of their own): numbering them would invent a list. */
function flatLines(topics: RawTopic[]): boolean {
  return topics.every((k) => attached(k).length === 0 && noteOf(k) === '' && !/\n/.test((k.title ?? '').trimEnd()));
}

/**
 * A branch with no source lines (made in the map, or from Xmind): its title, its note, then its children as an
 * outline (plain lines when they are single lines), with a blank line between the note and the children.
 */
function plainBranch(t: RawTopic): Out[] {
  // Its title's other lines lead its note (lead), with a blank line before the children, so they read back as its note.
  const { title, note } = lead(t);
  const out: Out[] = [{ gap: [], line: title, id: t.id }];
  if (note !== '') for (const line of note.split('\n')) out.push({ gap: [], line });
  const kids: Out[] = [];
  if (flatLines(attached(t))) for (const k of attached(t)) kids.push({ gap: [], line: oneLine(k.title), id: k.id });
  else outlineLines(attached(t), 0, true, kids);
  // An outline of nothing but empty titles is no text at all, as before.
  if (kids.some((k) => k.line !== '')) {
    if (note !== '') kids[0] = { ...kids[0], gap: [''] };
    out.push(...kids);
  }
  return out;
}

// ------------------------------------------------------------ lossless

/** How one topic's line starts: its indent and marker, and whether that is its own (else copied or made up). */
interface Tpl {
  indent: string;
  head: string;
  style?: Style;
  mark?: string;
  ord?: number;
  own?: LineSrc;
  /** Its box (if the head has one) follows the card's status: it was read from the text so (checkbox.ts). */
  sync?: boolean;
}

/** What is written another way than the topics say, so that the text reads back as the same tree. */
export interface ListHow {
  /** The topics whose children are written with bullets, a tab per level ('' for the ones at the top). */
  even: ReadonlySet<string>;
  /** The topics whose note (and the other lines of their title) is left out: it would be read as topics. */
  silent: ReadonlySet<string>;
  /** They are a board's: a card with no neighbour to copy gets a box, and with 'lanes' one at the top is a heading. */
  board?: 'lanes' | 'cards';
  /** The Node they are all under shows numbers, or did. */
  numbered?: boolean;
}

interface Ctx {
  /** The parent's source (its children's [up] point at its [n]), if it has one. */
  parent?: LineSrc;
  /** The parent's indent as typed, and as written now (they differ when a topic moved or became the title). */
  fromIndent: string;
  toIndent: string;
  /** Children of a list item go one tab further in; children of a heading or plain line stay at its margin. */
  parentIsItem: boolean;
  depth: number;
  /** Set where the text must read back as the same tree (an .md that is shown): how many # the parent has (0: it is no heading). */
  above?: number;
  how?: ListHow;
  /** These children are written evenly (how.even). */
  evenly?: boolean;
  /** The line ids that one topic alone has, in an .md: such a topic keeps its own wherever it is moved to. */
  lids?: ReadonlySet<string>;
  /** The parent shows numbers, or did (numbers.ts; off only hides them): a topic with no line to copy is a numbered item. */
  numbered?: boolean;
}

/** [s] with its leading [from] swapped for [to]. */
const rebase = (s: string, from: string, to: string): string => (from !== to && s.startsWith(from) ? to + s.slice(from.length) : s);

/**
 * The parts as the note wrote them: a made root (Central Node) that nobody renamed or gave a note is not a
 * line of the note, so its children stand in its place.
 */
function unrooted(parts: RawTopic[]): RawTopic[] {
  return parts.flatMap((p) => (isMadeRoot(srcOf(p)) && p.title === srcOf(p)!.title && !noteOf(p) ? attached(p) : [p]));
}

function hasSource(t: RawTopic): boolean {
  return !!srcOf(t) || attached(t).some(hasSource);
}

function templates(sibs: RawTopic[], ctx: Ctx): Tpl[] {
  const own = sibs.map((t): Tpl | undefined => {
    const s = srcOf(t);
    const inPlace = s && (ctx.parent ? s.up === ctx.parent.n : s.up === -1);
    if (!s || !inPlace) return undefined;
    return { indent: rebase(s.indent, ctx.fromIndent, ctx.toIndent), head: s.head, style: s.style, mark: s.mark, ord: s.ord, own: s, sync: s.bx };
  });
  return sibs.map((_, i): Tpl => {
    if (own[i]) return own[i]!;
    // A topic added (or moved) here: like the nearest sibling that has a line of its own.
    for (let d = 1; d < sibs.length; d++) {
      const at = own[i - d] ? i - d : i + d, near = own[at];
      if (!near) continue;
      // On a board Reference material has no box and a card has one, whatever is beside it.
      const ref = isReference(sibs[i]), boxed = boxOf(near.head) !== null;
      const other = ctx.how?.board && (ref ? boxed : !boxed && isReference(sibs[at]) && LIST_HEAD.test(near.head));
      return { ...near, own: undefined, ...(other ? { head: ref ? '- ' : '- [ ] ', style: 'bullet' as const, mark: undefined, ord: undefined } : {}) };
    }
    if (ctx.numbered) {
      const deeper = ctx.parent ? ctx.parentIsItem : ctx.depth > 0;
      return { indent: deeper ? `${ctx.toIndent}\t` : ctx.toIndent, head: '1. ', style: 'num', mark: '1', ord: 1 };
    }
    if (ctx.above !== undefined) {
      if (ctx.depth === 0 && ctx.how?.board === 'lanes') return { indent: ctx.toIndent, head: '## ' };
      return { indent: ctx.parentIsItem ? `${ctx.toIndent}\t` : ctx.toIndent, head: bullet(sibs, i, ctx), style: 'bullet' };
    }
    if (ctx.parent) {
      return { indent: ctx.parentIsItem ? `${ctx.toIndent}\t` : ctx.toIndent, head: '- ', style: 'bullet' };
    }
    // Nothing to go by: Copy as outline's 1. / a. / i. / -, a tab per level.
    const style: Style = (['num', 'alpha', 'roman'] as Style[])[ctx.depth] ?? 'bullet';
    const mark = ORDERED.has(style) ? markFor(1, style) : undefined;
    return { indent: ctx.depth === 0 ? ctx.toIndent : `${ctx.toIndent}\t`, head: mark ? `${mark}. ` : '- ', style, mark, ord: mark ? 1 : undefined };
  });
}

/**
 * Counts a numbered run again where a topic was added, removed or moved. A
 * run whose items are all still in their places keeps its numbers as typed
 * (even Markdown's lazy 1. 1. 1.).
 */
function renumber(tpls: Tpl[]): void {
  for (let i = 0; i < tpls.length;) {
    const style = tpls[i].style;
    let j = i + 1;
    while (j < tpls.length && tpls[j].style === style && tpls[j].indent === tpls[i].indent) j++;
    if (style && ORDERED.has(style)) {
      const run = tpls.slice(i, j);
      const k0 = run[0].own?.k ?? -1;
      const inPlace = run.every((t, n) => t.own && t.own.k === k0 + n)
        && (k0 === 0 || tpls[i - 1]?.own?.k === k0 - 1);
      if (!inPlace) {
        // Where the list started (5. stays 5.), else 1.
        const owned = run.filter((t) => t.own).map((t) => t.own!.ord! - t.own!.k);
        const start = Math.max(1, owned.length ? Math.min(...owned) : 1);
        run.forEach((t, n) => {
          const mark = markFor(start + n, style);
          if (t.mark !== undefined) t.head = t.head.replace(t.mark, mark);
          t.mark = mark;
          t.ord = start + n;
        });
      }
    }
    i = j;
  }
}

/**
 * A topic's note lines: as typed if its note is unchanged (moved along with
 * the topic's line, at [indent]), else its note now, lined up with its old
 * note lines, or one tab in from a list item ([deeper]).
 */
function noteLines(note: string, s: LineSrc | undefined, indent: string, deeper: boolean, out: Out[]): void {
  if (s && note === (s.note ?? '')) {
    for (const n of s.notes ?? []) out.push({ gap: n.gap ?? [], line: rebase(n.line, s.indent, indent) });
    return;
  }
  if (note === '') return;
  const first = s?.notes?.[0];
  const at = first ? /^[\s　]*/.exec(rebase(first.line, s!.indent, indent))![0] : deeper ? `${indent}\t` : indent;
  for (const n of note.split('\n')) out.push({ gap: [], line: n.trim() === '' ? '' : at + n.replace(/\s+$/, '') });
}

/** A list item's marker, a bullet or a number. */
const LIST_HEAD = /^(?:[-*+]|\d+[.)])[ \t]+$/;

/** Was list item [t] given a status of its own? In an .md it gets a box: without one the file would not say it. */
const hasStatus = (t: RawTopic): boolean => isTaskChild(t) && isLeafTask(t) && taskOf(t).status !== undefined;

/** The marker of a list item with none to copy, in an .md: with a box on a board, and beside one that has a status. */
const bullet = (sibs: RawTopic[], i: number, ctx: Ctx): string => (!isReference(sibs[i]) && (ctx.how?.board || (ctx.how && sibs.some(hasStatus))) ? '- [ ] ' : '- ');

const hashes = (t: Tpl): number => /^(#{1,6})[ \t]/.exec(t.head)?.[1].length ?? 0;

/**
 * Topics dragged about keep their marker, but a heading takes everything below it until the next one as high: a list
 * item after its brother with a heading, or a heading inside a list item, would be read as another tree. Such a topic
 * gets the marker its place needs.
 */
function placed(tpls: Tpl[], sibs: RawTopic[], ctx: Ctx): void {
  const above = ctx.above!;
  let before = 0; // how many # the brother in front has
  for (const [i, t] of tpls.entries()) {
    const now = hashes(t);
    const most = before || 6;
    // (Under six # there is no smaller heading: a list.)
    const want = ctx.parentIsItem || above >= 6 ? 0 : before && !now ? before : now ? Math.min(most, Math.max(now, above + 1)) : 0;
    if (want !== now) {
      t.mark = t.ord = t.sync = undefined;
      if (want) { t.head = `${'#'.repeat(want)} `; t.style = undefined; t.indent = ctx.toIndent; }
      else { t.head = bullet(sibs, i, ctx); t.style = 'bullet'; t.indent = ctx.parentIsItem ? `${ctx.toIndent}\t` : ctx.toIndent; }
    }
    else if (ctx.evenly && !want) {
      const box = boxOf(t.head);
      t.mark = t.ord = undefined;
      t.head = box === null ? '- ' : withBox('- [ ] ', box);
      t.style = 'bullet';
      t.indent = ctx.parentIsItem ? `${ctx.toIndent}\t` : ctx.toIndent;
    }
    // Under a list item only what is further in is its own (a heading's items stand at the margin).
    else if (ctx.parentIsItem && t.indent.length <= ctx.toIndent.length) t.indent = `${ctx.toIndent}\t`;
    before = want;
  }
}

/** The line id of a topic that was moved to another parent: links to its line still lead to it. */
function movedId(t: RawTopic, ctx: Ctx): string | undefined {
  const lid = srcOf(t)?.lid;
  return lid !== undefined && ctx.lids?.has(lid) ? lid : undefined;
}

/** The line ids that one topic of [tops] and all under them has, and no other (a copy has them too). */
function ownLids(tops: RawTopic[]): Set<string> {
  const once = new Set<string>(), twice = new Set<string>();
  const walk = (t: RawTopic): void => {
    const lid = srcOf(t)?.lid;
    if (lid !== undefined) (once.has(lid) ? twice : once).add(lid);
    attached(t).forEach(walk);
  };
  tops.forEach(walk);
  for (const lid of twice) once.delete(lid);
  return once;
}

function writeList(sibs: RawTopic[], ctx: Ctx, out: Out[]): void {
  const tpls = templates(sibs, ctx);
  const shown = ctx.above !== undefined; // (every box will be read as a status)
  if (shown) placed(tpls, sibs, ctx);
  renumber(tpls);
  sibs.forEach((t, i) => {
    const tp = tpls[i];
    const s = tp.own;
    const { note, ...own1 } = lead(t);
    // A Node with no words yet would be no line at all when the file is read, and what is under it another Node's.
    const title = shown && own1.title.trim() === '' ? 'Untitled' : own1.title;
    // A line that has a box shows its card's status (Kanban 6c, EM1): only that one character changes. In an .md so does
    // that of a card with subtasks (EM4): whoever reads only the file sees the status the card has here.
    if (shown && boxOf(tp.head) === null && LIST_HEAD.test(tp.head) && hasStatus(t)) tp.head = `${tp.head.trimEnd()} [ ] `;
    const box = boxOf(tp.head);
    if ((tp.sync || shown) && box !== null && (takesBox(t) || (shown && (!s || !isReference(t)))) && box !== rolledStatus(t)) tp.head = withBox(tp.head, rolledStatus(t));
    // (A code block of its own is a title with all its lines; one line alone is words.)
    const fence = !!ctx.evenly && FENCE.test(title) && !(t.title ?? '').trim().includes('\n');
    let line: string;
    // The name of a diagram's Node (parse.ts diagramTopic) was never a line of the text: its source has an empty one.
    const nameOnly = !!s && s.line === '' && s.n >= 0 && s.title !== '';
    if (!fence && s && !isMadeRoot(s) && !nameOnly && title === s.title && tp.indent === s.indent && tp.head === s.head) {
      line = s.line; // untouched: as typed, byte for byte
    } else if (!fence && s && !isMadeRoot(s) && !nameOnly && title === s.title && s.line.startsWith(s.indent + s.head) && (!shown || isHead(s.head) === isHead(tp.head))) {
      line = tp.indent + tp.head + s.line.slice(s.indent.length + s.head.length);
    } else {
      line = withLineId(tp.indent + tp.head + (shown ? safeTitle(title, tp.head, fence) : title), s?.lid ?? movedId(t, ctx)); // an edited title keeps the line's id
    }
    const own = srcOf(t);
    const silent = !!ctx.how?.silent.has(t.id);
    // It stays out of the text while it stands as it was made, over its diagram and nothing else: beside other Nodes or
    // over children the text would not read back without it.
    const made = nameOnly && ctx.depth === 0 && sibs.length === 1 && attached(t).length === 0 && title === s.title && tp.indent === s.indent && tp.head === s.head && !silent && wholeDiagram(note) !== null;
    const at = out.length;
    if (!made) out.push({ gap: s ? s.gap ?? [] : shown && isHead(tp.head) && out.length > 0 ? [''] : [], line, id: t.id });
    if (!silent) noteLines(note, own, tp.indent, tp.style !== undefined, out);
    if (made && out.length > at) out[at] = { ...out[at], gap: [...(s.gap ?? []), ...out[at].gap], id: t.id };
    writeList(attached(t), {
      parent: own, fromIndent: own?.indent ?? tp.indent, toIndent: tp.indent,
      parentIsItem: tp.style !== undefined, depth: ctx.depth + 1, numbered: t[NUMBERS_KEY] !== undefined,
      ...(ctx.above === undefined ? {} : { lids: ctx.lids, above: hashes(tp) || ctx.above, how: ctx.how?.board && isReference(t) ? { ...ctx.how, board: undefined } : ctx.how, evenly: ctx.how?.even.has(t.id) }),
    }, out);
  });
}

/**
 * For each child of [t], the line "Back to note" would give it: its list [style] (none: no list item), its marker,
 * and its number [n] with the list counted up from its first one, as a note box shows "1. 1. 1." (null: not numbered).
 * [numbered]: [t] shows numbers, or did (the writer's own rule).
 */
export function childLines(t: RawTopic, numbered: boolean): { style?: Style; head: string; n: number | null }[] {
  const s = srcOf(t);
  const indent = s?.indent ?? '';
  const tpls = templates(attached(t), { parent: s, fromIndent: indent, toIndent: indent, parentIsItem: s?.style !== undefined, depth: 0, numbered });
  renumber(tpls);
  let n = 0;
  return tpls.map((tp, i) => {
    const out = { style: tp.style, head: tp.head, n: null as number | null };
    if (!tp.style || !ORDERED.has(tp.style)) return out;
    const before = tpls[i - 1];
    out.n = n = before && before.style === tp.style && before.indent === tp.indent ? n + 1 : tp.ord ?? 1;
    return out;
  });
}

/**
 * The text "Back to note" makes of [parts]: one topic and its branch, or
 * the top-level parts that one note became, in order. The first line is the
 * note's title. A part keeps its marker ("1. Health"); a topic from inside a
 * list gives just its title, with its own lines moved to the margin.
 */
export function branchText(all: RawTopic[]): string {
  return branchLines(all).text;
}

/**
 * branchText, and the line of that text each topic stands on ([at], by topic id, counted from 0). A topic with
 * no line of its own (a made root that is left out) is not in [at]. [list]: the parts are what is under a Node, each
 * with its marker, also when only one is left (a Node on its own else loses its marker: it becomes the title), and
 * markers that would put a Node somewhere else when the text is read are changed. [how]: what more to change.
 */
export function branchLines(all: RawTopic[], list = false, how?: ListHow): { text: string; at: Map<string, number> } {
  const parts = list ? all : unrooted(all);
  if (parts.length === 0) return { text: '', at: new Map() };
  const t = parts[0];
  const s = srcOf(t);
  let out: Out[] = [];
  const plain = !list && parts.length === 1 && !hasSource(t);
  if (plain) {
    out = plainBranch(t);
  } else if (list || parts.length > 1 || s?.up === -1) {
    writeList(parts, { fromIndent: '', toIndent: '', parentIsItem: false, depth: 0, ...(list ? { above: 0, lids: ownLids(parts), how, evenly: how?.even.has(''), numbered: how?.numbered } : {}) }, out);
  } else {
    const { title, note } = lead(t);
    out.push({ gap: [], line: withLineId(title, s?.lid), id: t.id });
    noteLines(note, s, '', false, out);
    const kids: Out[] = [];
    writeList(attached(t), {
      parent: s, fromIndent: s?.indent ?? '', toIndent: '', parentIsItem: false, depth: 0, numbered: t[NUMBERS_KEY] !== undefined,
    }, kids);
    // A topic's own note and its children's lines: a blank line between, as an outline has.
    if (!s && out.length > 1 && kids.length && kids[0].gap.length === 0) kids[0] = { ...kids[0], gap: [''] };
    out.push(...kids);
  }
  const lines: string[] = [];
  const at = new Map<string, number>();
  out.forEach((o, i) => {
    if (i > 0) lines.push(...o.gap);
    if (o.id !== undefined) at.set(o.id, lines.length);
    lines.push(o.line);
  });
  const text = lines.join('\n');
  return { text: plain ? text : text.replace(/\s+$/, ''), at };
}
