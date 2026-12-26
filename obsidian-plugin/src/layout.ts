// Tree layout like Xmind's default "map" (MapClockWise): the root's
// branches are split between the right and the left side, and the left side
// reads bottom-to-top (clockwise). How many go right follows Xmind's own
// split (see rightCount). A root whose structureClass is logic.right or
// tree.right keeps everything on the right. Children of a folded topic are
// hidden.
//
// Floating (detached) topics: Xmind stores their `position` as the topic's
// centre, with the central topic's centre as the origin (see
// the XMind research notes (not published), "Floating (detached) topics"). Each one lays out
// its own branch, growing away from the root (left of it grows left).

import type { Crop } from './attach/crop';
import { RawTopic, attached, isFolded } from './xmind';
import { checkOf, drawnAsNote, isNoteBox, noteOf, noteText, type Check } from './note';
import { tagsOf } from './tags';
import type { TagRowBox } from './tagrow';
import { docOf, openOf } from './dockey';
import { propsOf } from './note/props';
import { doorOf } from './door';
import { pageOf } from './page';
import { floatingFallback, positionOf } from './floating';
import { isFreeFrame } from './framekey';
import { FRAME, type FrameSpec, type FrameSpecs, SUM, framesIn, headOf, roomFor } from './treeframes';
import { RIGHT_ONLY, homeSide, isBalanced, savedRightNumber, sideOfChild } from './sides';

export { savedRightNumber };

/**
 * A title the note renderer draws (note/titlehtml.ts): it has a mark, a link, a to-do's box or an attachment. What it was
 * measured with, so that it is drawn the same: [w] and [h] are the size of what is drawn (inside the Node's padding), [width]
 * the width the Node was measured at (absent: as wide as the title needs).
 */
export interface RichTitle {
  w: number;
  h: number;
  width?: number;
  check?: Check;
  /** It shows an attachment (a picture, or the card of a video, a PDF or another file). */
  files?: true;
  /** Drawn as a note box draws its text (note/model.ts drawnAsNote): typed in the note editor as a note is. */
  asNote?: true;
  /** The .md the title is unfolded from: its files are looked for from there, not from the map's folder. */
  from?: string;
}

/** A picture written among the words of a title: its file and where it sits (from the top-left corner of the words' area). */
export interface TitlePicture {
  target: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Its line has no size and the file's shape is not known yet: the size is a guess until the file has loaded. */
  guess?: true;
  /** What its line cuts away (note/syntax/crop.ts); [w] and [h] are the part shown. */
  crop?: Crop;
}

export interface Box {
  id: string;
  title: string;
  depth: number;
  x: number; // left
  y: number; // top
  w: number;
  h: number;
  parentId: string | null;
  folded: boolean;
  /**
   * Greyed by Hide Done or a Display filter (space/hide.ts): shown only for what is below it, or shown in a spot opened by
   * hand. Set on the layout by the drawing (space/render.ts layout), never by layoutTree.
   */
  dim?: true;
  /** How many Nodes Hide Done or a filter hid right under it, counting what is under them (its "✓ N"); set like [dim]. */
  hiddenHere?: number;
  /** Hidden topics under a folded topic: all descendants (Xmind's count). */
  hiddenChildren: number;
  /** Has children, so it can fold. */
  foldable: boolean;
  /** A floating topic (top of a detached branch): no line to the root. */
  floating?: boolean;
  /**
   * The Node of a summary (boundary-summary.md §4), the top of a branch of its own at depth 1: a bracket joins it to the
   * Nodes it is about, not a line to a parent ([parentId] is null). [key]: its bracket (treeframes.ts); [of]: the Node
   * whose children [ids] it is about.
   */
  sum?: { key: string; of: string; ids: string[] };
  /** An embedded view occupies the whole branch. */
  panel?: boolean;
  /** A picture child (F3): it takes no children, so nothing is dropped into it. */
  leaf?: boolean;
  /** The title as drawn, already wrapped (see wrap.ts); of a [rich] title, the words it shows, a line for each it was written in. */
  lines: string[];
  /** The title has formatting or an attachment to draw: the note renderer draws it. */
  rich?: RichTitle;
  /** Pictures written among the words of a [rich] title, where they are drawn (numbered as note/titletext.ts titlePictureCount). */
  pictures?: TitlePicture[];
  /** A formatted table title still behaves as a topic, never as a note box. */
  tableTitle?: boolean;
  /** The topic's customWidth (Xmind: whole box width), if set. */
  customWidth?: number;
  /** Which way its branch grows: 1 right, -1 left (the root: 1). */
  side: 1 | -1;
  /**
   * A floating note (see isNoteBox, like a OneNote box): all its text, title
   * first, already wrapped. It is drawn as plain text without a box.
   */
  noteLines?: string[];
  /** A note's text (title first), as stored; drawn with its formatting (mapview/noterender.ts). */
  noteText?: string;
  /**
   * A note's position is the centre of this size, not of the drawn box: the size its text takes as plain text
   * (what the editor shows). So a note's top-left corner stays put whatever its formatting makes the drawn box
   * (like OneNote, whose note containers keep their top-left and grow down), and notes saved before formatting was
   * drawn keep their place. See cornerOf / centreFor.
   */
  anchor?: { w: number; h: number };
  /** The note box shows an .md of the vault (docs/design/embedded-markdown.md, EM3): its file, and how it is drawn. */
  doc?: DocBox;
  /** The chips of the Node's tags (tagrow.ts): a row under the title, or at the foot of a note box; the box is as tall as it needs them. */
  tags?: TagRowBox;
  /** The Node has a note: the page icon sits at the end of its title, inside the box, in the width NOTE_MARK.reserve gave it (space/notemark.ts). */
  noteMark?: true;
  /** The Node is a door to another file (door.ts): its mark sits at the very end of its title, in DOOR_MARK.reserve (space/doormark.ts). */
  doorMark?: true;
  /**
   * The Node or board shows an .md (docs/design/embedded-markdown.md, EM4): its mark, at the end of the title in the width
   * DOC_PILL.reserve gave it, or beside the corner of a board (space/docmark.ts); the file, and whether its words are here.
   */
  docMark?: DocPill;
  /**
   * The title of a page (src/page.ts): the root of a page, drawn at the top left as words, a line and the date it was
   * made, with no box ([depth] is PAGE_DEPTH). [textH]: how tall its words are; the line and the date are below them.
   */
  page?: { created: string; textH: number };
  /** The number of a numbered list (note/numbers.ts), drawn before the title; [w] is the room it takes, part of the box. */
  num?: TitleNumber;
  /** The label of the Node's time (A2), at the end of its title's first line before the marks; [w] is its width (space/whenmark.ts). */
  when?: TimeLabel;
  /** A floating Node whose branches are split on both sides by themselves (src/sides.ts): a drop reorders, as on the central Node. */
  balanced?: true;
}

/** The file a Node or board shows; the state and the properties are as for a note box (DocBox). */
export type DocPill = Pick<DocBox, 'file' | 'state' | 'props'>;

/** Is the .md that [b] shows, as a note box, as Nodes or as a board, known not to be there? */
export const fileGone = (b: Pick<Box, 'doc' | 'docMark'> | undefined): boolean => (b?.doc ?? b?.docMark)?.state === 'gone';

/** The Node box [b] belongs to in the tree: its parent, or for a summary the one whose children it is about. */
export const hangsFrom = (b: Pick<Box, 'parentId' | 'sum'>): string | null => b.parentId ?? b.sum?.of ?? null;

/** How a note box that shows an .md is drawn. */
export interface DocBox {
  file: string;
  /** 'open': its text is there; 'wait': not read yet; 'gone': there is no such file (a grey box). */
  state: 'open' | 'wait' | 'gone';
  /** The row under its text: 'more' (cut off, the rest is behind Show all), 'less' (all of it is shown) or 'choose' (another file for one that is gone). */
  row?: 'more' | 'less' | 'choose';
  /** How tall the text above that row is drawn. */
  textH?: number;
  /** How many properties the file has, when it has any: a row "Properties (n)" at the foot of the box (EM6, space/propsrow.ts). */
  props?: number;
}

/** A note box that shows an .md: how tall it is drawn before the rest is behind Show all, the row at its foot, and its width while its text is not there. */
export const DOC = { maxH: 600, row: 28, emptyW: 240, emptyMinW: 160 };

/** The row "Properties (n)" at the foot of a box that shows an .md with properties: its height, and the width the box or Node has at least for it. */
export const PROPS_ROW = { h: 24, minW: 104 };

/** How many properties the file [t] shows has, as unfolded into it. */
const propCount = (t: RawTopic): number => propsOf(openOf(t)?.head).length;

/** A note box that shows an .md is placed by its top-left corner (its words, and so its size, change without the map being open). */
const DOC_ANCHOR = { w: 0, h: 0 };

export interface TitleNumber { text: string; w: number }

export interface TimeLabel { text: string; late: boolean; w: number }

/** Where the words of a title start in box [b]: after its padding and its number. */
export const textLeft = (b: Pick<Box, 'x' | 'num'>, padX: number): number => b.x + padX + (b.num?.w ?? 0);

/**
 * [measure] with room for the numbers of [labels] (by Node id): the words of a numbered Node with a set width wrap
 * that much earlier, so the width holds. [widthOf]: the room number [text] takes at [depth]. A table title shows none.
 */
export function withNumbers(measure: Measure, labels: ReadonlyMap<string, string>, widthOf: (depth: number, text: string) => number): Measure {
  return (text, depth, customWidth, id, check) => {
    const label = id === undefined ? undefined : labels.get(id);
    if (label === undefined) return measure(text, depth, customWidth, id, check);
    const room = widthOf(depth, label);
    const m = measure(text, depth, customWidth === undefined ? undefined : Math.max(1, customWidth - room), id, check);
    if (m.tableTitle) return measure(text, depth, customWidth, id, check);
    // (A Node drawn as a note grows past its set width for a wider picture.)
    const w = m.rich?.asNote ? Math.max(customWidth ?? 0, m.w + room) : customWidth ?? m.w + room;
    return { ...m, w, num: { text: label, w: room } };
  };
}

/** The label of a Node's time: a small pill [h] px high, its words at [size] px with [padX] on each side, [gap] px after the title. */
export const WHEN_MARK = { h: 16, size: 11, padX: 6, gap: 6 };

/** The room box [b]'s time label takes from the width of its words. */
export const whenRoom = (b: Pick<Box, 'when'>): number => (b.when ? b.when.w + WHEN_MARK.gap : 0);

/** The least width a set width leaves for the words beside a time label: a Node set narrower grows. */
const TIMED_WORDS = 48;

/**
 * [measure] with room for the time labels of [marks] (by Node id), as [withNumbers] does for numbers: the words of a
 * Node with a set width wrap that much earlier, but never into less than [TIMED_WORDS]: a Node set narrower than that
 * grows, so its label stays inside. [widthOf]: the pill's width for its words. A table title shows none.
 */
export function withTimes(measure: Measure, marks: ReadonlyMap<string, { text: string; late: boolean }>, widthOf: (text: string) => number): Measure {
  return (text, depth, customWidth, id, check, asNote) => {
    const mark = id === undefined ? undefined : marks.get(id);
    if (!mark) return measure(text, depth, customWidth, id, check, asNote);
    const w = widthOf(mark.text), room = w + WHEN_MARK.gap;
    const words = customWidth === undefined ? undefined : Math.max(TIMED_WORDS, customWidth - room);
    const m = measure(text, depth, words, id, check, asNote);
    if (m.tableTitle) return measure(text, depth, customWidth, id, check, asNote);
    // (A Node drawn as a note grows past its set width for a wider picture.)
    const wide = words === undefined ? m.w + room : m.rich?.asNote ? Math.max(customWidth!, m.w + room) : Math.max(customWidth!, words + room);
    return { ...m, w: wide, when: { text: mark.text, late: mark.late, w } };
  };
}

/** The depth a page's title is measured and drawn at (space/font.ts): not a Node of the map, so below the central Node's 0. */
export const PAGE_DEPTH = -1;

/**
 * A page title's size (docs/design/page-space.md): at least [minW] wide (the line under it, as OneNote draws it), and
 * [below] px under its words for the line and the date: the line [rule] px below the words, the date's [dateSize] px
 * words with their baseline [dateBase] px below the line.
 */
export const PAGE = { minW: 320, rule: 8, dateSize: 13, dateBase: 20, below: 34 };

/** Box [b]'s top-left corner for a stored centre [p]. */
export function cornerOf(b: { w: number; h: number; anchor?: { w: number; h: number } }, p: Point): Point {
  const a = b.anchor ?? b;
  return { x: p.x - a.w / 2, y: p.y - a.h / 2 };
}

/** The centre to store so that box [b] has its top-left corner at [corner] (a tenth of a unit). */
export function centreFor(b: { w: number; h: number; anchor?: { w: number; h: number } }, corner: Point): Point {
  const a = b.anchor ?? b;
  return { x: Math.round((corner.x + a.w / 2) * 10) / 10, y: Math.round((corner.y + a.h / 2) * 10) / 10 };
}

/** A note box's text: 13 px, with its own padding. */
export const NOTE = { size: 13, lineH: 1.4, padX: 8, padY: 6, minW: 60 };

/**
 * The page icon after the title of a Node that has a note (design note-preview.md): [size] px wide, [gap] px from the
 * words. The box is [reserve] px wider than its words need (a Node with a set width keeps it: its words wrap earlier).
 */
export const NOTE_MARK = { size: 14, gap: 6, reserve: 20 };

/**
 * The mark of a door (design map-levels.md, LV2): a small pill "↘3" after the title, [w] x [h] px, [gap] px from the
 * words (or from the page icon). The box is [reserve] px wider than its words need, as for the page icon.
 */
export const DOOR_MARK = { w: 28, h: 16, gap: 6, reserve: 34 };

/** The mark of a Node or board that shows an .md: a pill "md" where a door has its own (a Node is never both), in the same way. */
export const DOC_PILL = { w: 26, h: 16, gap: 6, reserve: 32 };

/** The room at the end of a title's first line for the mark of a door or a file. */
export const endRoom = (b: Pick<Box, 'doorMark' | 'docMark'>): number => (b.doorMark ? DOOR_MARK.reserve : b.docMark ? DOC_PILL.reserve : 0);

/** The mark of the .md that [t] shows as Nodes or as a board (a box with no such file is 'wait': whoever draws knows more). */
function docPill(t: RawTopic): DocPill | null {
  const ref = docOf(t);
  if (!ref || ref.view === 'note') return null;
  const props = propCount(t);
  return { file: ref.file, state: openOf(t) ? 'open' : 'wait', ...(props ? { props } : {}) };
}

/** Tabs to spaces, to the next stop every 4 columns (the typing box uses the same tab size). */
export function expandTabs(text: string): string {
  return text.split('\n').map((line) => {
    let out = '';
    for (const ch of line) out += ch === '\t' ? ' '.repeat(4 - (out.length % 4)) : ch;
    return out;
  }).join('\n');
}

/**
 * Size and wrapped lines (as plain text) of a note's text, at its [customWidth] or as wide as the text needs.
 * [anchor]: the size its stored position is the centre of, when not the drawn size (see Box.anchor). [doc]: the .md the
 * box shows, when it shows one ([open]: its text is there).
 */
export type MeasureNote = (text: string, customWidth?: number, id?: string, doc?: { file: string; open: boolean }) => { w: number; h: number; lines: string[]; anchor?: { w: number; h: number }; doc?: DocBox };

/**
 * Size of a topic's box and its wrapped lines. [customWidth]: the box
 * width the user set (Xmind's customWidth), or undefined for the default.
 */
export type Measure = (text: string, depth: number, customWidth?: number, id?: string, check?: Check, asNote?: boolean) => {
  w: number; h: number; lines?: string[]; rich?: RichTitle; tableTitle?: boolean; pictures?: TitlePicture[];
  /** Set by the layout, not the measuring: the Node's note icon is in [w]. */
  noteMark?: true;
  /** Set by the layout, not the measuring: the Node's door mark is in [w]. */
  doorMark?: true;
  /** Set by the layout, not the measuring: the mark of the Node's .md is in [w]. */
  docMark?: DocPill;
  /** The number of a numbered list is in [w] (withNumbers). */
  num?: TitleNumber;
  /** The label of the Node's time is in [w] (withTimes). */
  when?: TimeLabel;
};

/**
 * Gives a box [size] with the chips of [names] (design 2026-12-15, T2): the box grows by the row (and, for a Node without a
 * set width, to the row's width), and the row says where it sits. [kind]: the Node's depth, or 'note' for a note box
 * (whose width stays). Null when there is nothing to show.
 */
export type MeasureTags = (names: string[], kind: number | 'note', size: { w: number; h: number }, customWidth?: number) => { w: number; h: number; row: TagRowBox } | null;

/** Xmind caps customWidth at 3000. */
export const MAX_CUSTOM_WIDTH = 3000;

export function customWidthOf(t: RawTopic): number | undefined {
  const w = t.customWidth;
  return typeof w === 'number' && w > 0 ? Math.min(w, MAX_CUSTOM_WIDTH) : undefined;
}

export const H_GAP = 36;
export const V_GAP = 10;

/** Where a floating topic goes when it has no position (Xmind's default is the origin). */
export interface Point { x: number; y: number }

export function detached(t: RawTopic): RawTopic[] {
  return (t.children?.detached as RawTopic[] | undefined) ?? [];
}

export { positionOf };

/** How many Nodes are under [t], as the number on a fold says. */
export function descendants(t: RawTopic): number {
  return attached(t).reduce((n, c) => n + 1 + descendants(c), 0);
}

/** Optional, session-only replacement for a visible subtree. */
export interface BranchPanels {
  right: number | null;
  /**
   * The panel's size, or undefined for a topic drawn as usual. [anchor]: for a floating panel, the size its stored
   * position is the centre of (see Box.anchor); { w: 0, h: 0 } makes the position its top-left corner (a Sprint box).
   */
  measure(t: RawTopic): { w: number; h: number; anchor?: { w: number; h: number }; leaf?: boolean } | undefined;
}

function markPanel(box: Box): void {
  box.panel = true;
  box.foldable = box.folded = false;
  box.hiddenChildren = 0;
}

/** Does the Node hold a note with something in it (the icon, and the window of screen/notewindow.ts, both go by this)? */
export function hasNote(t: RawTopic): boolean {
  return noteOf(t).trim() !== '';
}

/**
 * A Node's size from its measured title. A Node with a note is [NOTE_MARK.reserve] wider for the page icon, a door
 * [DOOR_MARK.reserve] and one that shows an .md [DOC_PILL.reserve] wider for its mark (the words of one with a set width wrap that much earlier, so its width holds);
 * a table title and a panel show neither.
 */
function sizedTopic(t: RawTopic, title: string, depth: number, cw: number | undefined, panel: ReturnType<BranchPanels['measure']>, measure: Measure): ReturnType<Measure> {
  if (panel) return panel;
  const withNote = hasNote(t);
  const isDoor = doorOf(t) !== null, pill = isDoor ? null : docPill(t);
  const asNote = drawnAsNote(t);
  if (!withNote && !isDoor && !pill) return measure(title, depth, cw, t.id, checkOf(t), asNote);
  const reserve = (withNote ? NOTE_MARK.reserve : 0) + (isDoor ? DOOR_MARK.reserve : pill ? DOC_PILL.reserve : 0);
  const m = measure(title, depth, cw === undefined ? undefined : Math.max(1, cw - reserve), t.id, checkOf(t), asNote);
  if (m.tableTitle) return cw === undefined ? m : measure(title, depth, cw, t.id, checkOf(t), asNote);
  // A set width holds whatever the measuring made of the shorter line (a long word, a least width).
  // (A Node drawn as a note grows past its set width for a wider picture, so the mark needs its room past that.)
  // (One with a time may have been measured wider than its set width, for the label: withTimes.)
  const out: ReturnType<Measure> = { ...m, w: asNote ? Math.max(cw ?? 0, m.w + reserve) : cw === undefined ? m.w + reserve : m.when ? Math.max(cw, m.w + reserve) : cw };
  if (withNote) out.noteMark = true;
  if (isDoor) out.doorMark = true;
  if (pill) out.docMark = pill;
  return out;
}

/** What a layout reads besides the tree: how things are measured, what is drawn as something of its own, and the boundaries to leave room for (src/treeframes.ts). */
interface Laying { measure: Measure; panels?: BranchPanels; tagBlock?: MeasureTags; frames?: FrameSpecs }

/**
 * Lays out one branch growing right, with its [top] topic's left edge at x 0, from y 0 down; [height]: what it takes, the boundaries in it counted. [elsewhere]: the
 * children of [top] that are on its right when this is its left side (roomFor).
 */
function layoutBranch(top: RawTopic, topDepth: number, parentId: string | null, by: Laying, elsewhere?: ReadonlySet<string>): { boxes: Box[]; height: number } {
  const { measure, panels, tagBlock, frames } = by;
  const boxes: Box[] = [];
  let nextY = 0;

  // Returns the vertical centre of the placed subtree.
  function place(t: RawTopic, depth: number, x: number, pid: string | null): number {
    const title = t.title ?? '';
    const cw = customWidthOf(t);
    const panel = panels?.measure(t);
    const sized = sizedTopic(t, title, depth, cw, panel, measure);
    const { lines, rich, tableTitle, pictures } = sized;
    // A panel (a board, a Sprint box) and a table title show no chips.
    const tagged = panel || !tagBlock || tableTitle ? null : tagBlock(tagsOf(t), depth, sized, cw);
    const pill = sized.docMark ?? (panel ? docPill(t) : null);
    // (A file with properties has a row for them at the foot of the box.)
    const size = tagged ?? sized;
    const w = pill?.props && !panel ? Math.max(size.w, PROPS_ROW.minW) : size.w;
    const h = pill?.props ? size.h + PROPS_ROW.h : size.h;
    const kids = panel || isFolded(t) ? [] : attached(t);
    const box: Box = {
      id: t.id, title, depth, x, y: 0, w, h, parentId: pid,
      folded: isFolded(t), hiddenChildren: isFolded(t) ? descendants(t) : 0, foldable: attached(t).length > 0,
      lines: lines ?? title.split('\n'), side: 1,
    };
    if (panel) markPanel(box);
    if (panel?.anchor) box.anchor = panel.anchor;
    if (panel?.leaf) box.leaf = true;
    if (tagged) box.tags = tagged.row;
    if (rich) box.rich = rich;
    if (pictures) box.pictures = pictures;
    if (tableTitle) box.tableTitle = true;
    if (sized.noteMark) box.noteMark = true;
    if (sized.doorMark) box.doorMark = true;
    if (pill) box.docMark = pill;
    if (sized.num) box.num = sized.num;
    if (sized.when) box.when = sized.when;
    if (cw !== undefined) box.customWidth = cw;
    const first = boxes.length;
    boxes.push(box);
    const startY = nextY;
    let centre: number;
    if (kids.length === 0) {
      box.y = nextY;
      nextY += h + V_GAP;
      centre = box.y + h / 2;
    } else {
      const room = frames ? roomFor(frames.get(t.id), kids.map((k) => k.id), t === top ? elsewhere : undefined) : null;
      const sums = summariesAt(frames?.get(t.id), kids.map((k) => k.id), t === top ? elsewhere : undefined);
      const starts: { box: number; y: number }[] = [];
      const centres = kids.map((k, i) => {
        starts.push({ box: boxes.length, y: nextY });
        if (room) nextY += room.above[i];
        const at = place(k, depth + 1, x + w + H_GAP, t.id);
        if (room) nextY += room.below[i];
        if (sums) nextY = placeSummaries(sums, i, box, boxes, starts, nextY, by);
        return at;
      });
      if (sums) kids.forEach((_, i) => { const b = boxes[starts[i].box]; centres[i] = b.y + b.h / 2; }); // (a tall summary moved some down)
      centre = (centres[0] + centres[centres.length - 1]) / 2;
      box.y = centre - h / 2;
      // A tall parent (a table) with short children is centred on them, so its top can rise above where this branch
      // starts and land on the Node before it: move the parent and its whole subtree down together.
      if (box.y < startY) {
        const dy = startY - box.y;
        for (let i = first; i < boxes.length; i++) boxes[i].y += dy;
        nextY += dy;
        centre += dy;
      }
      // A tall parent must not overlap what comes after it.
      nextY = Math.max(nextY, box.y + h + V_GAP);
    }
    return centre;
  }

  place(top, topDepth, 0, parentId);
  return { boxes, height: nextY - V_GAP };
}

/** The summaries of some children, by the place of the last one each is about, the inner ones first. [spot]: first and last place of a frame among these children. */
interface SummariesAt { frames: readonly FrameSpec[]; ends: Map<number, { f: FrameSpec; from: number }[]>; spot: (f: FrameSpec) => [number, number] | null }

/**
 * The summaries [frames] has over the children [kids] (from top to bottom on one side). One about children on both sides
 * has its Node on the right: on the left ([elsewhere]: those on the right) it has only a bracket.
 */
function summariesAt(frames: readonly FrameSpec[] | undefined, kids: readonly string[], elsewhere?: ReadonlySet<string>): SummariesAt | null {
  if (!frames?.some((f) => f.sum)) return null;
  const at = new Map(kids.map((id, i) => [id, i])), ends = new Map<number, { f: FrameSpec; from: number }[]>();
  const spot = (f: FrameSpec): [number, number] | null => {
    const here = f.ids.flatMap((id) => at.get(id) ?? []);
    return here.length > 0 ? [Math.min(...here), Math.max(...here)] : null;
  };
  for (const f of [...frames].reverse()) {
    const s = f.sum && !f.ids.some((id) => elsewhere?.has(id)) ? spot(f) : null;
    if (s) ends.set(s[1], [...(ends.get(s[1]) ?? []), { f, from: s[0] }]);
  }
  return ends.size > 0 ? { frames, ends, spot } : null;
}

/**
 * Child [i] of [holder] was just laid out (growing right, everything down to [nextY]): the Nodes of the summaries that end
 * with it, with all under them, go beside what they are about, in the middle of its height. One that is taller makes
 * room for itself: what it is about moves down, and what comes after begins below it. [boxes]: what is laid out so far,
 * where the new boxes are added; [starts]: for each child where its boxes begin and the height it began at. Returns
 * where the next child begins.
 */
function placeSummaries(sums: SummariesAt, i: number, holder: Box, boxes: Box[], starts: { box: number; y: number }[], nextY: number, by: Laying): number {
  for (const { f, from } of sums.ends.get(i) ?? []) {
    const about = new Set(f.ids), within = (x: FrameSpec): boolean => x !== f && x.ids.every((id) => about.has(id)) && !(x.sum && x.ids.length === f.ids.length);
    const first = starts[from].box, part = [holder, ...boxes.slice(first)];
    // How far they reach with the boundaries and summaries inside: the size of a boundary round them.
    const round: FrameSpec = { ...f, sum: undefined, line: false };
    const at = framesIn(new Map([...by.frames!, [holder.id, [round, ...sums.frames.filter(within)]]]), part).frames.find((x) => x.key === f.key)!.pieces[0];
    let right = at.x + at.w - FRAME.padX;
    // (Past the Node of a summary that is about some of them and others.)
    for (let k = first, past = false; k < boxes.length; k++) {
      if (boxes[k].sum) past = boxes[k].sum!.ids.some((id) => about.has(id)); else if (boxes[k].parentId === holder.id) past = false;
      if (past) right = Math.max(right, boxes[k].x + boxes[k].w);
    }
    const { boxes: own, height } = layoutBranch(f.sum!, 1, null, by);
    own[0].sum = { key: f.key, of: holder.id, ids: f.ids };
    // The boundaries round more than this one go round its Node too: they need their room above and below it.
    const outer = sums.frames.filter((x) => !x.sum && x.ids.length > f.ids.length && f.ids.every((id) => x.ids.includes(id)));
    const above = outer.reduce((s, x) => s + (sums.spot(x)![0] === from ? headOf(x, true) : 0), 0);
    const below = outer.filter((x) => sums.spot(x)![1] === i).length * FRAME.pad;
    let y = at.y + at.h / 2 - (own[0].y + own[0].h / 2);
    const down = starts[from].y + above - y;
    if (down > 0) {
      for (let k = first; k < boxes.length; k++) boxes[k].y += down;
      for (let k = from + 1; k < starts.length; k++) starts[k].y += down;
      nextY += down;
      y += down;
    }
    shift(own, right + SUM.gap + SUM.w + SUM.stem, y);
    boxes.push(...own);
    nextY = Math.max(nextY, y + height + below + V_GAP);
  }
  return nextY;
}

/** How tall a branch laid out by [layoutBranch] would be with no boundary or summary in it (the same rules, with only the heights). */
function heightWithoutFrames(all: readonly Box[]): number {
  const out = new Set<string>(); // the Nodes of summaries and what is under them
  for (const b of all) if (b.sum || (b.parentId !== null && out.has(b.parentId))) out.add(b.id);
  const boxes = out.size > 0 ? all.filter((b) => !out.has(b.id)) : all;
  let i = 0, nextY = 0;
  const place = (): number => {
    const b = boxes[i++], start = nextY;
    let first: number | null = null, last = 0;
    while (i < boxes.length && boxes[i].parentId === b.id) { last = place(); first ??= last; }
    if (first === null) { nextY += b.h + V_GAP; return start + b.h / 2; }
    let centre = (first + last) / 2;
    const down = Math.max(0, start - (centre - b.h / 2));
    centre += down;
    nextY = Math.max(nextY + down, centre + b.h / 2 + V_GAP);
    return centre;
  };
  place();
  return nextY - V_GAP;
}

/** Flips a right-growing branch so it grows left from x = 0. */
function mirror(branch: Box[]): void {
  for (const b of branch) {
    b.x = -b.x - b.w;
    b.side = -1;
  }
}

function shift(branch: Box[], dx: number, dy: number): void {
  for (const b of branch) {
    b.x += dx;
    b.y += dy;
  }
}

/**
 * How many of the root's branches (with these heights) go on the right; the
 * rest go left. Xmind (viewer-kit `LS`): take branches from both ends,
 * adding each to the side that is shorter so far, the first one on the
 * right; when the first two are both short, at least two go right. A saved
 * right-number wins (`hS`).
 */
export function rightCount(heights: number[], saved: number | null = null): number {
  const n = heights.length;
  if (saved !== null) {
    if (n === 0 || saved === 0) return 0;
    for (let r = 0; r < n; r++) if (r + 1 >= saved && r + 1 < n) return r + 1;
    return Math.min(saved, n);
  }
  if (n < 1) return 0;
  if (n === 1) return 1;
  let lo = 0, hi = n, at = lo, right = 0, left = 0, count = 0;
  while (lo < hi) {
    const h = heights[at];
    if (at === hi) {
      if (left > 0) left += V_GAP;
      left += h;
    } else {
      if (right > 0) right += V_GAP;
      right += h;
      count += 1;
    }
    if (right > left) at = --hi;
    else at = ++lo;
  }
  const short = (h: number): boolean => h < 180 * (Math.log(n) + 1);
  return short(heights[0]) && short(heights[1]) ? Math.max(count, 2) : count;
}

/**
 * The title of page [root] (src/page.ts) at the top left: its top-left corner is the origin (where the page's floating
 * things are placed from). Plain words, no chips and no note icon: it is the file's name.
 */
function pageTitle(root: RawTopic, created: string, measure: Measure): Box {
  const title = root.title ?? '';
  const m = measure(title, PAGE_DEPTH, undefined, root.id);
  return {
    id: root.id, title, depth: PAGE_DEPTH, x: 0, y: 0, w: Math.max(PAGE.minW, m.w), h: m.h + PAGE.below,
    parentId: null, folded: isFolded(root), hiddenChildren: isFolded(root) ? descendants(root) : 0, foldable: attached(root).length > 0,
    lines: m.lines ?? title.split('\n'), side: 1, page: { created, textH: m.h },
  };
}

export function layoutTree(root: RawTopic, measure: Measure, measureNote?: MeasureNote, panels?: BranchPanels, tagBlock?: MeasureTags, frames?: FrameSpecs): Box[] {
  const by: Laying = { measure, panels, tagBlock, ...(frames && frames.size > 0 ? { frames } : {}) };
  const page = pageOf(root);
  if (page) return layoutWith(root, pageTitle(root, page.created, measure), true, by, measureNote);
  const { box, panel } = hubBox(root, measure, panels, tagBlock);
  return layoutWith(root, box, false, by, measureNote, panel);
}

/**
 * The box of the central Node [t] of a mind map, centred on the origin. [panel]: it is drawn as something of its own (a
 * board), with no branches.
 */
function hubBox(t: RawTopic, measure: Measure, panels?: BranchPanels, tagBlock?: MeasureTags): { box: Box; panel: boolean } {
  const rootTitle = t.title ?? '';
  const rcw = customWidthOf(t);
  const panel = panels?.measure(t);
  const rawSize: ReturnType<Measure> = sizedTopic(t, rootTitle, 0, rcw, panel, measure);
  const rootTags = panel || !tagBlock || rawSize.tableTitle ? null : tagBlock(tagsOf(t), 0, rawSize, rcw);
  const rm: ReturnType<Measure> = rootTags ? { ...rawSize, w: rootTags.w, h: rootTags.h } : rawSize;
  const rootBox: Box = {
    id: t.id, title: rootTitle, depth: 0, x: -rm.w / 2, y: -rm.h / 2, w: rm.w, h: rm.h,
    parentId: null, folded: isFolded(t), hiddenChildren: isFolded(t) ? descendants(t) : 0, foldable: attached(t).length > 0,
    lines: rm.lines ?? rootTitle.split('\n'), side: 1,
  };
  if (panel) markPanel(rootBox);
  if (rootTags) rootBox.tags = rootTags.row;
  if (rm.rich) rootBox.rich = rm.rich;
  if (rm.pictures) rootBox.pictures = rm.pictures;
  if (rm.tableTitle) rootBox.tableTitle = true;
  if (rm.noteMark) rootBox.noteMark = true;
  if (rm.doorMark) rootBox.doorMark = true;
  if (rcw !== undefined) rootBox.customWidth = rcw;
  return { box: rootBox, panel: panel !== undefined };
}

/**
 * The branches of [hub] around its box [hubBox] (the central Node, a page's title, a balanced floating Node): split on
 * both sides as Xmind does (the left side bottom to top), or all on the right for [allRight] (a page's title, a
 * right-only structure). [right]: how many go right when it was set (a saved right-number, or the session's own while
 * boards are open), else worked out from their heights. [level]: centred on the box's middle, not on y 0. [kidDepth]: the
 * level of its children (1 under the central Node and a page's title).
 */
function hubBranches(hub: RawTopic, hubBox: Box, level: boolean, allRight: boolean, right: number | null, by: Laying, panel = false, kidDepth = 1): Box[] {
  const kids = panel || isFolded(hub) ? [] : attached(hub);
  const branches = kids.map((k) => layoutBranch(k, kidDepth, hub.id, by));
  const heights = branches.map((br) => br.height);
  // The boundaries do not count for the sides: putting one round some Nodes never moves a branch across.
  const nRight = allRight || (typeof hub.structureClass === 'string' && RIGHT_ONLY.test(hub.structureClass))
    ? kids.length
    : rightCount(by.frames && right === null ? branches.map((br) => heightWithoutFrames(br.boxes)) : heights, right);
  const onRight = new Set(kids.slice(0, nRight).map((k) => k.id));

  // Right side top-to-bottom; left side bottom-to-top (clockwise, like Xmind).
  const placed = new Map<number, Box[]>();
  const stack = (idx: number[], side: 1 | -1): void => {
    if (idx.length === 0) return;
    const ids = idx.map((i) => kids[i].id), elsewhere = side < 0 ? onRight : undefined;
    const room = by.frames ? roomFor(by.frames.get(hub.id), ids, elsewhere) : null;
    const sums = summariesAt(by.frames?.get(hub.id), ids, elsewhere);
    // As a column that grows right, from y 0 down; then to its side of the box and its height.
    const column: Box[] = [], starts: { box: number; y: number }[] = [], holder: Box = { ...hubBox, x: -H_GAP - hubBox.w, y: 0 };
    let y = 0;
    idx.forEach((i, n) => {
      const br = branches[i].boxes;
      starts.push({ box: column.length, y });
      if (room) y += room.above[n];
      shift(br, 0, y);
      for (const b of br) column.push(b);
      y += heights[i] + V_GAP + (room ? room.below[n] : 0);
      if (sums) y = placeSummaries(sums, n, holder, column, starts, y, by);
    });
    if (side < 0) mirror(column);
    shift(column, side > 0 ? hubBox.x + hubBox.w + H_GAP : hubBox.x - H_GAP, (level ? hubBox.y + hubBox.h / 2 : 0) - (y - V_GAP) / 2);
    idx.forEach((i, n) => placed.set(i, column.slice(starts[n].box, starts[n + 1]?.box)));
  };
  const all = kids.map((_, i) => i);
  stack(all.slice(0, nRight), 1);
  stack(all.slice(nRight).reverse(), -1);
  return all.flatMap((i) => placed.get(i)!);
}

/**
 * Everything of [root] around its box [rootBox]: the central Node's branches on both sides and the floating things; on a
 * page ([page]), the title's branches (only an older Forma makes them) all on its right, level with it, and a floating
 * Node grows right wherever it is (there is no centre to grow away from), unless a drop saved its side. A floating Node
 * can have branches on its other side too (src/sides.ts): see floatingBranch. On a page its tree is kept off the title
 * and inside the page: see keepOnPage.
 */
function layoutWith(root: RawTopic, rootBox: Box, page: boolean, by: Laying, measureNote?: MeasureNote, panel = false): Box[] {
  const { panels, tagBlock } = by;
  const boxes: Box[] = [rootBox];
  for (const b of hubBranches(root, rootBox, page, page, panels?.right ?? savedRightNumber(root), by, panel)) boxes.push(b);

  detached(root).forEach((f, i) => {
    if (isFreeFrame(f)) return; // no box: it is drawn under them, round the ones in it (src/frame.ts)
    if (measureNote && isNoteBox(f, true)) {
      const text = noteText(f);
      const ref = docOf(f);
      const sized = measureNote(text, customWidthOf(f), f.id, ref ? { file: ref.file, open: openOf(f) !== null } : undefined);
      let m = ref ? { ...sized, anchor: DOC_ANCHOR } : sized;
      const c = cornerOf(m, positionOf(f) ?? floatingFallback(i));
      const title = f.title ?? '';
      // The chips go at the foot; the position is still the centre of the plain text's size, so the corner stays.
      const tagged = tagBlock ? tagBlock(tagsOf(f), 'note', m, customWidthOf(f)) : null;
      const props = m.doc ? propCount(f) : 0;
      // (textH: the words end where they ended before the row was under them.)
      if (props) m = { ...m, doc: { ...m.doc!, props, textH: m.doc!.textH ?? m.h - 2 * NOTE.padY } };
      boxes.push({
        id: f.id, title, depth: 1, x: c.x, y: c.y, w: Math.max(tagged?.w ?? m.w, props ? PROPS_ROW.minW : 0), h: (tagged?.h ?? m.h) + (props ? PROPS_ROW.h : 0), parentId: null,
        folded: false, hiddenChildren: 0, foldable: false, floating: true, lines: title.split('\n'), side: 1,
        noteLines: m.lines, noteText: text, ...((m.anchor ?? tagged) ? { anchor: m.anchor ?? { w: m.w, h: m.h } } : {}),
        ...(m.doc ? { doc: m.doc } : {}),
        ...(tagged ? { tags: tagged.row } : {}),
        ...(customWidthOf(f) !== undefined ? { customWidth: customWidthOf(f) } : {}),
      });
      return;
    }
    const p = positionOf(f) ?? floatingFallback(i);
    const branch = floatingBranch(f, homeSide(root, f, p), by);
    const top = branch[0];
    top.floating = true;
    const a = top.anchor ?? top;
    shift(branch, p.x - (top.x + a.w / 2), p.y - (top.y + a.h / 2));
    // A Node alone stays where it was put; one with something under it (folded too) is a tree.
    if (page && attached(f).length > 0) keepOnPage(branch, rootBox, by.frames);
    for (const b of branch) boxes.push(b);
  });
  if (panels) clearPanelOverlaps(boxes);
  return boxes;
}

/**
 * The branch of floating Node [f], its top box first and the others in the order of its children, at any place (the
 * caller moves it to the Node's position). [home]: the side it grows on (src/sides.ts homeSide). Its children are on
 * that side unless one was put on the other (by hand: each side is laid out as a branch of its own, so the home side
 * looks as if the others were not there), or the Node is balanced (split as the central Node splits its branches). A
 * board, a Sprint box, a picture (anything drawn as a panel), a folded Node or one with every child at home: as always.
 */
function floatingBranch(f: RawTopic, home: 1 | -1, by: Laying): Box[] {
  const kids = isFolded(f) ? [] : attached(f);
  const balanced = kids.length > 0 && isBalanced(f);
  const away = balanced ? [] : kids.filter((k) => sideOfChild(k, home) !== home);
  const oneSide = (branch: Box[]): Box[] => {
    if (home < 0 && !branch[0].anchor) mirror(branch);
    return branch;
  };
  if (!balanced && away.length === 0) return oneSide(layoutBranch(f, 1, null, by).boxes);
  // The Node alone (its own size, chips and marks), then its children around it. A panel takes no children: as always.
  const alone = (list: RawTopic[]): RawTopic => ({ ...f, children: { ...f.children, attached: list } });
  const fix = (top: Box): void => { top.foldable = true; top.hiddenChildren = 0; top.side = home; };
  if (balanced) {
    const top = layoutBranch(alone([]), 1, null, by).boxes[0];
    if (top.panel) return oneSide([top]);
    top.x = -top.w / 2; top.y = -top.h / 2;
    fix(top);
    top.balanced = true;
    // Balanced means both sides: a right-only structure written on it (XMind's, on a floating topic) is not read here.
    return [top, ...hubBranches({ ...f, structureClass: undefined }, top, false, false, savedRightNumber(f), by, false, 2)];
  }
  const homeKids = kids.filter((k) => !away.includes(k));
  // (A boundary on both sides has its name on the right one.)
  const ids = (list: RawTopic[]): Set<string> => new Set(list.map((k) => k.id));
  const near = layoutBranch(alone(homeKids), 1, null, by, home < 0 ? ids(away) : undefined).boxes;
  if (near[0].panel) return oneSide(near);
  const far = layoutBranch(alone(away), 1, null, by, home > 0 ? ids(homeKids) : undefined).boxes;
  if (home < 0) mirror(near); else mirror(far);
  const top = near[0], other = far[0];
  shift(far, top.x - other.x, top.y - other.y);
  fix(top);
  // Each child with everything under it, in the order of the children (a branch's boxes come parent first).
  const runs = new Map<string, Box[]>();
  for (const part of [near, far]) {
    let run: Box[] | null = null;
    for (const b of part.slice(1)) {
      if (b.parentId === f.id) runs.set(b.id, run = []);
      run!.push(b);
    }
  }
  return [top, ...kids.flatMap((k) => runs.get(k.id) ?? [])];
}

/**
 * Moves the drawn tree [branch] of a floating Node, as one piece, so that it stays on the page: not left of it, not above
 * it, and not over its [title], the boundaries in it ([frames]) counted. The stored place is left alone, so a tree that shrinks goes back to it.
 */
function keepOnPage(branch: Box[], title: Box, frames?: FrameSpecs): void {
  const parts = frames ? [...branch, ...framesIn(frames, branch).frames.flatMap((f) => f.pieces)] : branch;
  let left = 0;
  for (const b of parts) left = Math.max(left, -b.x);
  let down = 0;
  for (const b of parts) down = Math.max(down, (b.x + left < title.w ? title.h : 0) - b.y);
  if (left > 0 || down > 0) shift(branch, left, down);
}

/**
 * The place floating Node [t] is SEEN at in [boxes], as a stored position says it (the middle of the Node), when that can
 * differ from the stored one: it has something under it (keepOnPage). Null otherwise: the stored place holds.
 */
export function drawnPlace(boxes: readonly Box[], t: RawTopic): { x: number; y: number } | null {
  if (attached(t).length === 0) return null;
  const b = boxes.find((x) => x.id === t.id && x.floating);
  if (!b) return null;
  const a = b.anchor ?? b;
  return { x: b.x + a.w / 2, y: b.y + a.h / 2 };
}

// The branch stack already separates siblings. Detached objects have fixed anchors
// and may fall inside a newly enlarged branch. Move only the displayed panel to the
// nearest clear vertical interval, without moving any independent map or note.
function clearPanelOverlaps(boxes: Box[]): void {
  // A panel with its own anchor (a Sprint box) stays where it was put: it is an obstacle, never moved.
  const fixed = boxes.filter(b => !b.panel || b.anchor);
  for (const panel of boxes) {
    if (!panel.panel || panel.anchor) continue;
    const obstacles = fixed.filter(b => b.x < panel.x + panel.w && panel.x < b.x + b.w);
    if (obstacles.some(b => b.y < panel.y + panel.h && panel.y < b.y + b.h)) {
      let above = panel.y, below = panel.y;
      obstacles.sort((a, b) => a.y - b.y);
      for (const b of obstacles) {
        if (b.y < below + panel.h + V_GAP && below < b.y + b.h + V_GAP) below = b.y + b.h + V_GAP;
      }
      obstacles.sort((a, b) => (b.y + b.h) - (a.y + a.h));
      for (const b of obstacles) {
        if (b.y < above + panel.h + V_GAP && above < b.y + b.h + V_GAP) above = b.y - panel.h - V_GAP;
      }
      panel.y = below - panel.y < panel.y - above ? below : above;
    }
    fixed.push(panel);
  }
}

export { floatingFallback };

/**
 * Reconcile existing floating objects once per committed edit, using the undo snapshot.
 * A missing position belongs to the old list order. A changed note grows from its old
 * corner. New objects, explicit moves and ordinary branch layout keep their own rules.
 */
export function preserveFloatingPositions(before: RawTopic, after: RawTopic, plain: MeasureNote): void {
  const current = new Map(detached(after).map((t) => [t.id, t]));
  detached(before).forEach((old, index) => {
    const t = current.get(old.id);
    if (!t) return;
    const centre = positionOf(old) ?? floatingFallback(index);
    if (!positionOf(t)) t.position = centre;
    if (docOf(old) && !docOf(t) && isNoteBox(old, true) && !isNoteBox(t, true)) {
      // It became a Node (whose place is its centre) where its corner was: the Node is where the box was.
      const at = positionOf(t);
      if (at && at.x === centre.x && at.y === centre.y) t.position = centreFor(plain(noteText(old), customWidthOf(old)), centre);
      return;
    }
    if (!isNoteBox(old, true) || !isNoteBox(t, true)) return;
    const from = noteText(old), to = noteText(t);
    const oldWidth = customWidthOf(old), width = customWidthOf(t);
    const wasDoc = docOf(old) !== null, isDoc = docOf(t) !== null;
    if (wasDoc === isDoc && (isDoc || (from === to && oldWidth === width))) return;
    // (The place of one that shows an .md is its corner.)
    const corner = wasDoc ? centre : cornerOf(plain(from, oldWidth), centre);
    t.position = isDoc ? corner : centreFor(plain(to, width), corner);
  });
}
