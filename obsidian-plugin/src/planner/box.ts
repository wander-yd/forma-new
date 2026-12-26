// A Daywheel box in the Forma space (docs/design/planner-levels.md, B1): a floating Node of the master map's central
// Node with one field, formaDaywheel { width?, height?, look? }. What it shows is not in the map file: a day's hours are
// in planner/YYYY-MM-DD.json as before, shared with the Daywheel tab (shareddays.ts), and which day is shown is not
// kept at all (it opens on today). Its position is its top-left corner. Only calculates.

import { type RawSheet, type RawTopic, detachedOf } from '../xmind';
import { newId } from '../edit';
import { DAYWHEEL_BOX_KEY, isDaywheelBox } from '../daywheelboxkey';

export { DAYWHEEL_BOX_KEY, isDaywheelBox };

/** The size of a box with none set, and the least and most its handles set (the map's own px). */
export const DAYWHEEL_SIZE = { width: 720, height: 440 };
const MIN = { width: 300, height: 320 }, MAX = { width: 3000, height: 3000 };

/**
 * How the levels above the day are drawn (owner choice 1: both, with a switch on the box; each box remembers its own).
 * 'columns' is the one a new box has and is left out of the file. 'calendar' is a look of a month only (a day per cell,
 * docs/design/google-calendar.md): the other levels show columns then. A day is always the Daywheel, so it has no switch.
 */
export type DaywheelLook = 'columns' | 'wheel' | 'calendar';

export interface DaywheelBoxInfo { width: number; height: number; look: DaywheelLook }

const clamp = (n: number, axis: 'width' | 'height'): number => Math.min(MAX[axis], Math.max(MIN[axis], Math.round(n)));
const read = (v: unknown, axis: 'width' | 'height'): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? clamp(v, axis) : DAYWHEEL_SIZE[axis];

/** What the box field of [t] says, or null when [t] is no Daywheel box. A damaged value counts as not set. */
export function daywheelBoxInfo(t: RawTopic): DaywheelBoxInfo | null {
  return isDaywheelBox(t) ? boxInfo(t[DAYWHEEL_BOX_KEY] as Record<string, unknown>) : null;
}

/** The size and look that the values [v] of a box's field say (a view box keeps them too, board/branchview.ts). */
export const boxInfo = (v: { width?: unknown; height?: unknown; look?: unknown }): DaywheelBoxInfo =>
  ({ width: read(v.width, 'width'), height: read(v.height, 'height'), look: v.look === 'wheel' || v.look === 'calendar' ? v.look : 'columns' });

/** A size as the handles set it, kept in range. */
export const clampDaywheelSize = (width: number, height: number): { width: number; height: number } =>
  ({ width: clamp(width, 'width'), height: clamp(height, 'height') });

/** Is the wheel beside the list (a wide box), or above it? */
export const isWide = (width: number, height: number): boolean => width >= height * 1.15;

/** The Daywheel boxes of [sheet]: floating Nodes of the central Node with the field. More than one may stand there. */
export function daywheelBoxes(sheet: RawSheet): RawTopic[] {
  return detachedOf(sheet.rootTopic).filter(isDaywheelBox);
}

/** Puts a Daywheel box in [sheet] with its top-left corner at [corner] (map coordinates). Returns its Node. */
export function addDaywheelBox(sheet: RawSheet, corner: { x: number; y: number }, id: string = newId()): RawTopic {
  const t: RawTopic = {
    id, title: 'Daywheel',
    position: { x: Math.round(corner.x * 10) / 10, y: Math.round(corner.y * 10) / 10 },
    [DAYWHEEL_BOX_KEY]: {},
  };
  const children = (sheet.rootTopic.children ??= {});
  children.detached = [...detachedOf(sheet.rootTopic), t];
  return t;
}

/** Sets the size of box [t] (null: as a new box). Whatever else the field holds stays. Returns whether anything changed. */
export function setDaywheelBoxSize(t: RawTopic, size: { width: number; height: number } | null): boolean {
  if (!isDaywheelBox(t)) return false;
  const was = t[DAYWHEEL_BOX_KEY] as Record<string, unknown>;
  const { width: _w, height: _h, ...rest } = was;
  const now = size ? { ...clampDaywheelSize(size.width, size.height), ...rest } : rest;
  if (JSON.stringify(now) === JSON.stringify(was)) return false;
  t[DAYWHEEL_BOX_KEY] = now;
  return true;
}

/** How box [t] draws the levels above the day. Whatever else the field holds stays. Returns whether anything changed. */
export function setDaywheelBoxLook(t: RawTopic, look: DaywheelLook): boolean {
  if (daywheelBoxInfo(t)?.look === look || !isDaywheelBox(t)) return false;
  const { look: _look, ...rest } = t[DAYWHEEL_BOX_KEY] as Record<string, unknown>;
  t[DAYWHEEL_BOX_KEY] = look === 'columns' ? rest : { ...rest, look };
  return true;
}
