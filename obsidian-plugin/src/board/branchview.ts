// A view box (docs/design/add-view.md, V3 to V5): a branch shown a second time, beside it, as a Kanban board, a Gantt or a Daywheel. The box is a
// floating Node of the central Node with one field, formaView { of, as, width?, height?, display? }. It holds no tasks:
// it lists the Nodes of the branch [of] names, the very same ones. What is its own is its place, its size and its Display
// choices (the names of formaKanban, only what differs from the default; a Gantt's is its scale, a Daywheel's its look). Deleting it leaves the
// branch as it is.
//
// The box's position is its top-left corner, as a Sprint box's is: it grows down and to the right, and never moves.
// Its title ("Thesis · Kanban view") is for a Forma that does not know the field, which shows it as an empty Node; it
// follows the branch's name (settleViews), so it also says which branch it was once that is deleted. Only calculates.

import { type Box, hangsFrom } from '../layout';
import { type RawSheet, type RawTopic, detachedOf, findTopic } from '../xmind';
import { newId } from '../edit';
import { isNoteAt } from '../note/model';
import { plainTitle } from '../note/words';
import { docName, docOf, openOf } from '../dockey';
import { keptOf } from '../note/keep';
import { VIEW_KEY, isBranchView, isViewFrame } from '../viewkey';
import { type Scale, SCALES } from '../ganttkey';
import { doorOf } from '../doorkey';
import { isPage } from '../page';
import { BOARD_WIDTH, type Display, readDisplay, writeDisplay } from './display';
import { type DaywheelBoxInfo, type DaywheelLook, boxInfo, clampDaywheelSize } from '../planner/box';
import { canBeBoard, isReference } from './model';

/** The looks a box can have. The file may name one a newer Forma has. */
export type ViewLook = 'kanban' | 'gantt' | 'daywheel';

/** The words of each look: the grey ones after the branch's name, and the menu's. */
export const LOOK_WORDS: Record<ViewLook, { menu: string; box: string }> = {
  kanban: { menu: 'Kanban', box: 'Kanban view' }, gantt: { menu: 'Gantt', box: 'Gantt view' }, daywheel: { menu: 'Daywheel', box: 'Daywheel view' },
};
const LOOKS = Object.keys(LOOK_WORDS) as ViewLook[];

const SEP = ' · ';

const fieldOf = (t: RawTopic): Record<string, unknown> => t[VIEW_KEY] as Record<string, unknown>;

/** The id of the Node whose branch view box [t] shows ('' when its field names none); null when [t] is no view box. */
export function viewSource(t: RawTopic): string | null {
  if (!isBranchView(t)) return null;
  const of = fieldOf(t).of;
  return typeof of === 'string' ? of : '';
}

/** The look view box [t] has; null for one a newer Forma wrote. */
export const viewLook = (t: RawTopic): ViewLook | null => LOOKS.find((look) => look === fieldOf(t).as) ?? null;

/** Can Node [t] be shown with [look]? What can be a board, and is no note box; a page's title has no Gantt. */
function shows(root: RawTopic, t: RawTopic, look: ViewLook): boolean {
  return canBeBoard(root, t) && !isNoteAt(root, t.id) && !(look === 'gantt' && t === root && isPage(root));
}

/** Why a view box has nothing to show. */
export type ViewProblem =
  /** The branch is not in this file (deleted, or moved to another file). */
  | 'gone'
  /** The branch is in an .md that is not here, or not read yet. */
  | 'away'
  /** The branch is there but holds no tasks now: it is a note box, a picture, or Reference material. */
  | 'empty'
  /** The field names another file: a later Forma may write that. */
  | 'elsewhere'
  /** A look this Forma does not have. */
  | 'newer';

/** What keeps view box [t] of the map under [root] from showing its branch, or null when it can. */
export function viewProblem(root: RawTopic, t: RawTopic): ViewProblem | null {
  const v = fieldOf(t);
  if (v.file !== undefined && v.file !== null) return 'elsewhere';
  const look = viewLook(t);
  if (!look) return 'newer';
  const source = findTopic(root, viewSource(t) ?? '');
  if (awayIn(root, t)) return 'away';
  if (!source) return 'gone';
  return shows(root, source, look) ? null : 'empty';
}

/** The .md that has the branch of view box [t] while its words are not here; null when they are, or it is in none. */
function awayIn(root: RawTopic, t: RawTopic): string | null {
  const id = viewSource(t);
  const visit = (x: RawTopic): string | null => {
    const file = docOf(x) && !openOf(x) ? docOf(x)!.file : null;
    if (file !== null && (x.id === id || (keptOf(x)?.lines ?? []).some((r) => r.id === id))) return file;
    for (const list of Object.values(x.children ?? {})) {
      if (!Array.isArray(list)) continue;
      for (const c of list as RawTopic[]) { const found = visit(c); if (found !== null) return found; }
    }
    return null;
  };
  return visit(root);
}

/** What the box says in place of its board. */
export function problemWords(root: RawTopic, t: RawTopic, why: ViewProblem): string {
  switch (why) {
    case 'gone': return `${sourceName(root, t)} was deleted`;
    case 'away': return `${docName(awayIn(root, t)!)}.md is not here now`;
    case 'elsewhere': return 'This view is in another Forma space';
    case 'newer': return 'Update Forma to see this view';
    case 'empty': {
      const source = findTopic(root, viewSource(t) ?? '');
      return source && isReference(source) ? `${sourceName(root, t)} is Reference: no tasks here` : 'No tasks here';
    }
  }
}

const words = (title: string): string => plainTitle(title).split('\n')[0].trim() || 'Untitled';

/** The name of the branch that view box [t] shows; once it is gone, the name it had. */
export function sourceName(root: RawTopic, t: RawTopic): string {
  const source = findTopic(root, viewSource(t) ?? '');
  if (source) return words(source.title ?? '');
  const title = t.title ?? '', at = title.lastIndexOf(SEP);
  return words(at < 0 ? title : title.slice(0, at));
}

/** The view boxes of the map under [root]: only a Node floating on the central Node, with nothing under it, is drawn as one. */
export function viewBoxes(root: RawTopic): RawTopic[] {
  return detachedOf(root).filter(isViewFrame);
}

const titleOf = (name: string, look: ViewLook): string => `${name}${SEP}${LOOK_WORDS[look].box}`;

/** The view boxes of the map under [root] that show their branch with [look]: each box's id with the id of the Node it shows. */
export function viewFrames(root: RawTopic, look: ViewLook): [string, string][] {
  return viewBoxes(root).filter((t) => viewLook(t) === look && viewProblem(root, t) === null).map((t) => [t.id, viewSource(t)!]);
}

/** After an edit: each view box is named after its branch as it is called now. One whose branch is gone keeps its name. */
export function settleViews(root: RawTopic): void {
  for (const t of viewBoxes(root)) {
    const look = viewLook(t);
    if (['gone', 'away'].includes(viewProblem(root, t) ?? '') || !look || fieldOf(t).file) continue;
    const title = titleOf(sourceName(root, t), look);
    if (t.title !== title) t.title = title;
  }
}

/**
 * Can Node [id] of the map under [root] have a view with [look] beside it? What can be a board, and is no note box; a
 * Gantt only lists, so it is offered where there is something to list, as Turn into Gantt is.
 */
export function canAddView(root: RawTopic, id: string, look: ViewLook = 'kanban'): boolean {
  const t = findTopic(root, id);
  return !!t && shows(root, t, look) && (look !== 'gantt' || (t.children?.attached?.length ?? 0) > 0 || doorOf(t) !== null);
}

/**
 * Puts a view box of Node [of] in [sheet] with its top-left corner at [corner]. A new Kanban starts as a new board does:
 * Lanes All, Top bar; a new Gantt by months. Null, and nothing written, when that Node can have none.
 */
export function addView(sheet: RawSheet, of: string, look: ViewLook, corner: { x: number; y: number }, id: string = newId()): RawTopic | null {
  const root = sheet.rootTopic;
  if (!canAddView(root, of, look)) return null;
  const t: RawTopic = {
    id, title: titleOf(words(findTopic(root, of)!.title ?? ''), look),
    position: tenths(corner),
    [VIEW_KEY]: { of, as: look, ...(look === 'kanban' ? { display: { grouping: 'all', style: 'top' } } : {}) },
  };
  (root.children ??= {}).detached = [...detachedOf(root), t];
  return t;
}

const tenths = (p: { x: number; y: number }): { x: number; y: number } => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });

/** Moves view box [t] to [corner] (its top left). */
export function placeView(t: RawTopic, corner: { x: number; y: number }): void {
  t.position = tenths(corner);
}

/** The Display choices of view box [t]; its size is beside them in the field. */
export function viewDisplay(t: RawTopic): Display {
  const v = fieldOf(t);
  const own = ownDisplay(v);
  // The board is always open: the box is there to show it. (Split reads a note's text, which is the branch's own.)
  return { ...readDisplay({ ...own, width: v.width, height: v.height }), open: true, split: false };
}

/** Writes [change] over the Display choices and the size of view box [t]. Returns whether the file's data changed. */
export function setViewDisplay(t: RawTopic, change: Partial<Display>): boolean {
  const v = fieldOf(t), before = JSON.stringify(v);
  const own = ownDisplay(v);
  const { width, height, ...display } = writeDisplay(own, { ...viewDisplay(t), ...change, open: false, split: false });
  const next: Record<string, unknown> = { ...v };
  for (const [k, value] of [['width', width], ['height', height]] as const) if (value === undefined) delete next[k]; else next[k] = value;
  if (Object.keys(display).length > 0) next.display = display; else delete next.display;
  if (JSON.stringify(next) === before) return false;
  t[VIEW_KEY] = next;
  return true;
}

const ownDisplay = (v: Record<string, unknown>): Record<string, unknown> =>
  (v.display !== null && typeof v.display === 'object' && !Array.isArray(v.display) ? v.display as Record<string, unknown> : {});

/** How much time the Gantt in view box [t] shows: its own, months unless it says so. */
export function viewScale(t: RawTopic): Scale {
  return SCALES.find((s) => s === ownDisplay(fieldOf(t)).scale) ?? 'months';
}

/** Writes the scale of the Gantt in view box [t]. Returns whether the file's data changed. */
export function setViewScale(t: RawTopic, scale: Scale): boolean {
  if (viewScale(t) === scale) return false;
  const v = fieldOf(t), { scale: _scale, ...rest } = ownDisplay(v);
  const display = scale === 'months' ? rest : { ...rest, scale };
  const next: Record<string, unknown> = { ...v };
  if (Object.keys(display).length > 0) next.display = display; else delete next.display;
  t[VIEW_KEY] = next;
  return true;
}

/** The size and the look of the Daywheel in view box [t] (as a Daywheel box has them, planner/box.ts). */
export function viewDaywheel(t: RawTopic): DaywheelBoxInfo {
  const v = fieldOf(t);
  return boxInfo({ width: v.width, height: v.height, look: ownDisplay(v).look });
}

/** Sets the size of the Daywheel in view box [t] (null: as a new one). Returns whether the file's data changed. */
export function setViewDaywheelSize(t: RawTopic, size: { width: number; height: number } | null): boolean {
  const v = fieldOf(t), { width: _w, height: _h, ...rest } = v;
  const next = size ? { ...rest, ...clampDaywheelSize(size.width, size.height) } : rest;
  if (JSON.stringify(next) === JSON.stringify(v)) return false;
  t[VIEW_KEY] = next;
  return true;
}

/** How the Daywheel in view box [t] draws the levels above the day: columns unless it says wheel. Returns whether the file's data changed. */
export function setViewDaywheelLook(t: RawTopic, look: DaywheelLook): boolean {
  if (viewDaywheel(t).look === look) return false;
  const v = fieldOf(t), { look: _look, ...rest } = ownDisplay(v);
  const display = look === 'columns' ? rest : { ...rest, look };
  const next: Record<string, unknown> = { ...v };
  if (Object.keys(display).length > 0) next.display = display; else delete next.display;
  t[VIEW_KEY] = next;
  return true;
}

/** Space kept between a branch and the view made beside it, and between that and what is around it (map units). */
export const VIEW_GAP = 40;

/**
 * Where a view box [size] big goes beside the branch of Node [source] in the map drawn as [boxes]: level with the top of
 * the branch, on the side it grows to, and as far out as it takes to touch nothing. On a page ([page]) always on the
 * right, since the left is the page's edge. It leaves room for what a desktop draws ([least] wide), also when made on a
 * phone, where the box is narrower: the file keeps only its corner.
 */
export function besideBranch(boxes: readonly Box[], source: string, size: { w: number; h: number }, page = false, least = BOARD_WIDTH): { x: number; y: number } {
  const own = boxes.find((b) => b.id === source), w = Math.max(size.w, least);
  if (!own) return { x: boxes.reduce((x, b) => Math.max(x, b.x + b.w + VIEW_GAP), 0), y: 0 };
  const under = new Set([source]);
  // A child comes after its parent in a layout, but not always: go on until none is added.
  for (let n = 0; n !== under.size;) { n = under.size; for (const b of boxes) { const up = hangsFrom(b); if (up && under.has(up)) under.add(b.id); } }
  const branch = boxes.filter((b) => under.has(b.id));
  const y = Math.min(...branch.map((b) => b.y));
  const left = !page && own.side === -1 && own.depth > 0;
  let x = left ? Math.min(...branch.map((b) => b.x)) - VIEW_GAP - w : Math.max(...branch.map((b) => b.x + b.w)) + VIEW_GAP;
  for (let tries = 0; tries <= boxes.length; tries++) {
    const hit = boxes.filter((b) => b.x < x + w + VIEW_GAP && x - VIEW_GAP < b.x + b.w && b.y < y + size.h + VIEW_GAP && y - VIEW_GAP < b.y + b.h);
    if (hit.length === 0) break;
    x = left ? Math.min(...hit.map((b) => b.x)) - VIEW_GAP - w : Math.max(...hit.map((b) => b.x + b.w)) + VIEW_GAP;
  }
  return { x, y };
}
