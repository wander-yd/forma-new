// Sprints, part S1 (docs/design/sprint-view.md): a Sprint is an object with a name and start and end dates, kept in the
// file's first sheet as `formaSprints` next to the tree, and a Node is in a Sprint when its `formaTask.sprint` holds
// that Sprint's id (the pin). No view in here: the menus, the New Sprint window and the markers use these.
//
// Rules from the design: one Sprint runs at a time and the next can be made ahead (so two are open at most); a card is
// in one Sprint; any Node can be pinned except the central Node and Reference material; the pin stays when the Node
// gets subtasks. Ending a Sprint lives in end.ts (S3), the Sprint box in mapview/sprintboxes.ts.

import { randomId } from '../core/ids';
import { RawSheet, RawTopic, attached, detachedOf } from '../xmind';
import { TASK_KEY, TaskInfo, isReference, taskOf, underReference } from '../board/model';
import { isSprintBox } from '../sprintboxkey';
import { hasFileKey } from '../filekey';

/** The sheet field that holds the Sprint list. forma.json stays at version 1: the field is only ever added. */
export const SPRINTS_KEY = 'formaSprints';

/** How many Sprints are open (not ended) at once: the current one and the one made ahead. */
export const MAX_OPEN = 2;

export interface Sprint {
  /** Unique across files, so a Node in another file can point to this Sprint later. */
  id: string;
  name: string;
  /** YYYY-MM-DD, local days. */
  start: string;
  end: string;
  goal?: string;
  /** The day End Sprint was pressed (S3). Missing: the Sprint is open. */
  ended?: string;
  /** The note written when it ended (S3). */
  note?: string;
  /**
   * What it held when it ended (S3), as the titles and details they had then, so the record does not change when a Node
   * is edited, deleted or pinned again later: the cards done, the ones kept here (with status, Progress, carried), and the
   * ones that left and where they went.
   */
  done?: string[];
  kept?: string[];
  moved?: { title: string; to: 'next' | 'backlog' }[];
}

// ------------------------------------------------------------------ days

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The calendar day of [s] (YYYY-MM-DD) as a UTC date, or null when it is not a real day. */
function parseDay(s: unknown): Date | null {
  const m = typeof s === 'string' ? DAY_RE.exec(s) : null;
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}

const dayText = (d: Date): string => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number): Date => new Date(d.getTime() + n * 86_400_000);

/** The Monday to Sunday week that contains [day]: what a new Sprint starts with (decided 2026-12-09 and 2026-12-14). */
export function weekOf(day: string): { start: string; end: string } {
  const d = parseDay(day) ?? new Date();
  const monday = addDays(d, -((d.getUTCDay() + 6) % 7));
  return { start: dayText(monday), end: dayText(addDays(monday, 6)) };
}

// ------------------------------------------------------------------ the list

const isSprint = (v: unknown): v is Sprint => {
  if (v === null || typeof v !== 'object') return false;
  const s = v as Record<string, unknown>;
  return typeof s.id === 'string' && s.id !== '' && typeof s.name === 'string' && parseDay(s.start) !== null && parseDay(s.end) !== null;
};

/** The Sprints a sheet has, in the order they were made. Damaged entries are left out: a hand-edited file must never break the map. */
export function sprintsOf(sheet: RawSheet): Sprint[] {
  const list = sheet[SPRINTS_KEY];
  return Array.isArray(list) ? list.filter(isSprint) : [];
}

/** The Sprints not ended, by start date (then the order made): the current one first, then the one made ahead. */
export function openSprints(sheet: RawSheet): Sprint[] {
  return sprintsOf(sheet)
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !s.ended)
    .sort((a, b) => (a.s.start < b.s.start ? -1 : a.s.start > b.s.start ? 1 : a.i - b.i))
    .map(({ s }) => s);
}

/** The Sprint that is running: the earliest open one. */
export const currentSprint = (sheet: RawSheet): Sprint | null => openSprints(sheet)[0] ?? null;

/** The Sprint made ahead, which starts when the current one ends. */
export const nextSprint = (sheet: RawSheet): Sprint | null => openSprints(sheet)[1] ?? null;

/** The name a new Sprint gets when none is typed: Sprint N, with N after the Sprints there, and not one already taken. */
export function nextSprintName(sheet: RawSheet): string {
  const all = sprintsOf(sheet);
  const taken = new Set(all.map((s) => s.name));
  let n = all.length + 1;
  while (taken.has(`Sprint ${n}`)) n++;
  return `Sprint ${n}`;
}

/** What the New Sprint window asks for. Every field is optional: it has a default, or none. */
export interface NewSprint { name?: string; start?: string; end?: string; goal?: string }

export type AddResult = { sprint: Sprint } | { error: 'dates' | 'full' };

/** A random id long enough to stay unique when Sprints from other files meet one day. */
const newId = (): string => randomId(16);

/**
 * Adds a Sprint to [sheet]. Defaults: the name Sprint N (N after the ones there), this week Monday to Sunday ([today]
 * is YYYY-MM-DD), a week from a start alone, no goal. Refused, with nothing written, when two Sprints are open already
 * ('full') or the dates are not real days with the end on or after the start ('dates').
 */
export function addSprint(sheet: RawSheet, input: NewSprint, today: string, id: string = newId()): AddResult {
  if (openSprints(sheet).length >= MAX_OPEN) return { error: 'full' };
  const start = input.start?.trim() || weekOf(today).start;
  const startDay = parseDay(start);
  const end = input.end?.trim() || (input.start?.trim() && startDay ? dayText(addDays(startDay, 6)) : weekOf(today).end);
  const endDay = parseDay(end);
  if (!startDay || !endDay || endDay < startDay) return { error: 'dates' };
  const sprint: Sprint = { id, name: input.name?.trim() || nextSprintName(sheet), start, end };
  const goal = input.goal?.trim();
  if (goal) sprint.goal = goal;
  const list = Array.isArray(sheet[SPRINTS_KEY]) ? (sheet[SPRINTS_KEY] as unknown[]) : [];
  sheet[SPRINTS_KEY] = [...list, sprint];
  return { sprint };
}

// ------------------------------------------------------------------ the pin

/** The id of the Sprint a Node is pinned to, or null. */
export function sprintOf(t: RawTopic): string | null {
  const s = taskOf(t).sprint;
  return typeof s === 'string' && s !== '' ? s : null;
}

/**
 * Can [t] be pinned to a Sprint? Any Node at any level, a note box and a floating Node too. Not the central Node,
 * not Reference material (or anything under it) and not a Sprint box: those are no tasks.
 */
export function canPin(root: RawTopic, t: RawTopic | null): t is RawTopic {
  return !!t && t.id !== root.id && !isReference(t) && !isSprintBox(t) && !hasFileKey(t) && !underReference(root, t.id);
}

/** Pins [t] to Sprint [id], or takes the pin off with null. A Node is in one Sprint, so a new pin replaces the old. Returns whether anything changed. */
export function setSprint(t: RawTopic, id: string | null): boolean {
  if (sprintOf(t) === id) return false;
  const info: TaskInfo = { ...taskOf(t) };
  if (id === null) delete info.sprint;
  else info.sprint = id;
  if (Object.keys(info).length === 0) delete t[TASK_KEY];
  else t[TASK_KEY] = info;
  return true;
}

/**
 * Every Node under the sheet's central Node (floating ones too) that is pinned to a Sprint that is open in this
 * sheet: topic id to Sprint id. What the markers draw. A Sprint that ended (its cards are a record now) or that
 * this file does not have shows no pin, and neither does Reference material or anything under it (a pin there, from
 * before the branch became Reference, waits quietly and shows again if it becomes a task again).
 */
export function pinMap(sheet: RawSheet, sprints: readonly Sprint[] = openSprints(sheet)): Map<string, string> {
  const open = new Set(sprints.map((s) => s.id));
  const out = new Map<string, string>();
  if (open.size === 0) return out;
  const walk = (t: RawTopic): void => {
    if (isReference(t)) return;
    const id = sprintOf(t);
    if (id && open.has(id)) out.set(t.id, id);
    for (const c of attached(t)) walk(c);
    for (const f of detachedOf(t)) walk(f);
  };
  walk(sheet.rootTopic);
  return out;
}
