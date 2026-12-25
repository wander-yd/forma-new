// Day Planner data model (docs/architecture.md §10). Colour first: an hour is a category (colour) plus optional activity text.
// An hour's colour comes from, in order: its own record → the day's Quarter colour → the template → none (grey).
// Quarters are clock-aligned 3h blocks (00/03/…/21); their hours are computed.
// Setting a Quarter's colour clears its hours' own colours, so the whole block takes it; activities stay.
// A Quarter Checkpoint holds the Quarter's deliverable and whether it is done; it never changes any hour.

import { weekday } from '../core/days';

export const CATEGORIES = ['sleep', 'personal', 'routine', 'work', 'relax'] as const;
export type Category = (typeof CATEGORIES)[number];

/** The task an hour was given (planner B5): Node [id] of the Forma file [file] (where it was then). */
export interface HourLink { file: string; id: string }
/**
 * An hour's own colour (`null` = use the Quarter's) and its activity. A record with neither is not kept. [node]: the
 * task it was given; it stays while the hour has an activity.
 */
export interface Hour { hour: number; category: Category | null; label: string; done?: boolean; node?: HourLink }
/** The day's colour for a Quarter, replacing the template; `null` = explicitly none (grey) that day. */
export interface Quarter { start_hour: number; category: Category | null }
export interface Checkpoint { start_hour: number; deliverable: string; done: boolean }

/** Default colour per Quarter, indexed by start_hour / 3 (8 entries: 00, 03, …, 21). */
export type Template = (Category | null)[];
export const EMPTY_TEMPLATE: Template = [null, null, null, null, null, null, null, null];

export interface Day {
  date: string; // YYYY-MM-DD
  hours: Hour[]; // sorted by hour, at most one per hour
  quarters: Quarter[]; // sorted by start_hour
  checkpoints: Checkpoint[]; // sorted by start_hour
  /** Id of the template this day uses instead of its weekday's; unset = the weekday's. */
  template?: string;
  /** Only on a joined day (joinDays): the next day's `template`, so splitDays can give it back. */
  nextTemplate?: string;
  /** Free text for the day ("Today: …"); unset = none. */
  note?: string;
  /** Only on a joined day: the next day's `note`. */
  nextNote?: string;
}

/** A named Quarter template. `id` is stable (days and weekdays refer to it); `name` can change. */
export interface NamedTemplate { id: string; name: string; quarters: Template; folder?: string }
/** Template id per weekday, index 0 = Sunday (as Date.getDay()). */
export type Weekdays = string[];

/** Folder names in first-seen order (no-folder templates excluded). */
export function foldersOf(ts: NamedTemplate[]): string[] {
  return [...new Set(ts.map((t) => t.folder).filter((f): f is string => !!f))];
}


/** Parse stored templates; empty or invalid → one "Default" template from the old single `legacy` template. */
export function parseTemplates(raw: unknown, legacy: unknown): NamedTemplate[] {
  const out: NamedTemplate[] = [];
  for (const t of Array.isArray(raw) ? raw : []) {
    if (!t || typeof t.id !== 'string' || !t.id || out.some((o) => o.id === t.id)) continue;
    out.push({ id: t.id, name: typeof t.name === 'string' && t.name.trim() ? t.name.trim() : 'Untitled', quarters: parseTemplate(t.quarters),
      ...(typeof t.folder === 'string' && t.folder.trim() ? { folder: t.folder.trim() } : {}) });
  }
  return out.length ? out : [{ id: 'default', name: 'Default', quarters: parseTemplate(legacy) }];
}

/** Parse stored weekdays: 7 ids, each one of `templates` (else the first template). */
export function parseWeekdays(raw: unknown, templates: NamedTemplate[]): Weekdays {
  const a = Array.isArray(raw) ? raw : [];
  return Array.from({ length: 7 }, (_, i) => (templates.some((t) => t.id === a[i]) ? (a[i] as string) : templates[0].id));
}

/** Weekday (0 = Sunday) of a YYYY-MM-DD date. */
export function weekdayOf(date: string): number {
  return (weekday(date) + 1) % 7;
}

/** The template a day uses: its own choice if that template still exists, else its weekday's. */
export function templateOf(templates: NamedTemplate[], weekdays: Weekdays, date: string, own?: string): NamedTemplate {
  const find = (id?: string) => templates.find((t) => t.id === id);
  return find(own) ?? find(weekdays[weekdayOf(date)]) ?? templates[0];
}

/** The day's note; empty = none. */
export function setNote(day: Day, note: string): Day {
  const { note: _, ...rest } = day;
  return note.trim() ? { ...rest, note: note.trim() } : rest;
}

/** On a joined day: the next day's note (its Today field); empty = none. */
export function setNextNote(day: Day, note: string): Day {
  const { nextNote: _, ...rest } = day;
  return note.trim() ? { ...rest, nextNote: note.trim() } : rest;
}

/** Use template `id` for this day; `undefined` = back to its weekday's. Painted hours and Quarters stay. */
export function setDayTemplate(day: Day, id: string | undefined): Day {
  const { template: _, ...rest } = day;
  return id === undefined ? rest : { ...rest, template: id };
}

export const QUARTER_STARTS = [0, 3, 6, 9, 12, 15, 18, 21] as const;

export const emptyDay = (date: string): Day => ({ date, hours: [], quarters: [], checkpoints: [] });

const isHour = (h: unknown): h is number => Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23;
/** Hours while editing: 24–47 are the next day's 00–23 (a night past midnight, see joinDays). Files only hold 0–23. */
const isSlot = (h: unknown): h is number => Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 47;

/** Start hour (00/03/…/21) of the Quarter containing `hour`. */
export function quarterOf(hour: number): number {
  if (!isSlot(hour)) throw new RangeError(`bad hour ${hour}`);
  return hour - (hour % 3);
}

/** The three hours of the Quarter starting at `start`. */
export function quarterHours(start: number): number[] {
  if (quarterOf(start) !== start) throw new RangeError(`bad quarter start ${start}`);
  return [start, start + 1, start + 2];
}

export const hourAt = (day: Day, hour: number): Hour | undefined => day.hours.find((h) => h.hour === hour);
export const quarterAt = (day: Day, start: number): Quarter | undefined => day.quarters.find((q) => q.start_hour === start);
export const checkpointAt = (day: Day, start: number): Checkpoint | undefined =>
  day.checkpoints.find((c) => c.start_hour === start);

const byHour = (a: { hour: number }, b: { hour: number }) => a.hour - b.hour;
const byStart = (a: { start_hour: number }, b: { start_hour: number }) => a.start_hour - b.start_hour;

const span = (from: number, to: number): [number, number] => {
  if (!isSlot(from) || !isSlot(to)) throw new RangeError(`bad range ${from}-${to}`);
  return from <= to ? [from, to] : [to, from];
};

/** Apply `edit` to each hour `from`..`to` (inclusive), dropping records left with no colour and no activity. */
function editHours(day: Day, from: number, to: number, edit: (h: Hour) => Hour): Day {
  const [lo, hi] = span(from, to);
  const out: Hour[] = day.hours.filter((h) => h.hour < lo || h.hour > hi);
  for (let h = lo; h <= hi; h++) {
    const next = edit(hourAt(day, h) ?? { hour: h, category: null, label: '' });
    if (next.category !== null || next.label !== '' || next.done) out.push(next);
  }
  return { ...day, hours: out.sort(byHour) };
}

/** Colour hours `from`..`to` (inclusive, may cross Quarters); their activities stay. */
export const setRange = (day: Day, from: number, to: number, category: Category): Day =>
  editHours(day, from, to, (h) => ({ ...h, category }));

export const setHour = (day: Day, hour: number, category: Category): Day => setRange(day, hour, hour, category);

const tickHours = (day: Day, from: number, to: number, done: boolean): Day =>
  editHours(day, from, to, (h) => { const { done: _, ...rest } = h; return done ? { ...rest, done: true } : rest; });
/** Write a Quarter's done flag only (its hours stay). */
function writeQuarterDone(day: Day, start: number, done: boolean): Day {
  const now = checkpointAt(day, start);
  if ((now?.done ?? false) === done) return day;
  const rest = day.checkpoints.filter((c) => c.start_hour !== start), text = now?.deliverable ?? '';
  return { ...day, checkpoints: text !== '' || done ? [...rest, { deliverable: text, done, start_hour: start }].sort(byStart) : rest };
}
/** Tick (or untick) an hour as done; its colour and activity stay. Linked with its Quarter: all three ticked = Quarter ticked, any unticked = Quarter unticked. */
export const setHourDone = (day: Day, hour: number, done: boolean): Day => {
  const next = tickHours(day, hour, hour, done), q = quarterOf(hour);
  return writeQuarterDone(next, q, quarterHours(q).every((h) => hourAt(next, h)?.done === true));
};

/** Set the activity of hours `from`..`to`; their colours stay. An emptied one lets go of its task. */
export const setLabel = (day: Day, from: number, to: number, label: string): Day =>
  editHours(day, from, to, (h) => {
    const { node, ...rest } = h, text = label.trim();
    return { ...rest, label: text, ...(node && text ? { node } : {}) };
  });

/** Task [node], named [title], is what [hour] is for. An hour that has it already stays as it is; a tick of what it was for before goes. */
export function setTask(day: Day, hour: number, node: HourLink, title: string): Day {
  const now = hourAt(day, hour);
  if (now?.node?.id === node.id) return day;
  return editHours(now?.done ? setHourDone(day, hour, false) : day, hour, hour, (h) => ({ ...h, label: title.trim(), node: { file: node.file, id: node.id } }));
}

/** [hour] says what [was] said again: its words, its task and its tick. Its colour stays as it is now. */
export function restoreHour(day: Day, hour: number, was: Hour | undefined): Day {
  const next = editHours(day, hour, hour, (h) => ({ hour, category: h.category, label: was?.label ?? '', ...(was?.node ? { node: was.node } : {}) }));
  return was?.done ? setHourDone(next, hour, true) : next;
}

/** The hours of [after] that were ticked just now and had their task before (a tick, not an hour moved here). */
export function tickedTasks(before: Day, after: Day): { hour: number; node: HourLink }[] {
  return after.hours.flatMap((h) => {
    const was = hourAt(before, h.hour);
    return h.done && h.node && was && !was.done && was.node?.id === h.node.id ? [{ hour: h.hour, node: h.node }] : [];
  });
}

/** Hours `from`..`to` go back to their Quarter's colour; their activities stay. */
export function clearRange(day: Day, from: number, to: number = from): Day {
  // a Quarter painted for this day: its colour moves onto its hours first, so the erased ones go back to the template
  const [lo, hi] = span(from, to);
  let out = day;
  for (const q of day.quarters.filter((q) => q.start_hour + 2 >= lo && q.start_hour <= hi)) {
    out = { ...out, quarters: out.quarters.filter((x) => x.start_hour !== q.start_hour) };
    out = editHours(out, q.start_hour, q.start_hour + 2, (h) => (h.category === null ? { ...h, category: q.category } : h));
  }
  return clearHours(out, lo, hi);
}

/** A brush stroke: each hour in `hours` painted `c`, or erased with 'clear' (the hours need not be next to each other). */
export function brushHours(day: Day, hours: number[], c: Category | 'clear'): Day {
  let out = day;
  for (const h of hours) out = c === 'clear' ? clearRange(out, h, h) : setRange(out, h, h, c);
  return out;
}

/** Hours `from`..`to` lose their own colour (their Quarter's shows); activities stay. */
const clearHours = (day: Day, from: number, to: number = from): Day =>
  editHours(day, from, to, (h) => ({ ...h, category: null }));

/**
 * Colour a whole Quarter for this day: `category` (or `null` = grey), or `undefined` = back to the template.
 * Its hours' own colours are cleared, so all three blocks take the Quarter's colour.
 */
export function setQuarter(day: Day, start: number, category: Category | null | undefined): Day {
  quarterHours(start);
  const rest = day.quarters.filter((q) => q.start_hour !== start);
  const quarters = category === undefined ? rest : [...rest, { start_hour: start, category }].sort(byStart);
  return clearHours({ ...day, quarters }, start, start + 2);
}

/** The Quarter's colour for this day: the day's choice, else the template. */
export function quarterCategory(day: Day, template: Template, start: number): Category | null {
  const q = quarterAt(day, start);
  const i = start / 3 < template.length ? start / 3 : (start % 24) / 3; // 16 entries = the day's 8 + the next day's 8
  return q ? q.category : (template[i] ?? null);
}

/** The colour an hour shows: its own, else its Quarter's, else none. */
export const hourCategory = (day: Day, template: Template, hour: number): Category | null =>
  hourAt(day, hour)?.category ?? quarterCategory(day, template, quarterOf(hour));

/** The day with the next day appended as hours 24–47, so a night can run past midnight. Keeps `day.date`. */
export function joinDays(day: Day, next: Day): Day {
  const shift = <T extends { start_hour: number }>(x: T) => ({ ...x, start_hour: x.start_hour + 24 });
  return {
    date: day.date,
    ...(day.template !== undefined ? { template: day.template } : {}),
    ...(next.template !== undefined ? { nextTemplate: next.template } : {}),
    ...(day.note !== undefined ? { note: day.note } : {}),
    ...(next.note !== undefined ? { nextNote: next.note } : {}),
    hours: [...day.hours, ...next.hours.map((h) => ({ ...h, hour: h.hour + 24 }))],
    quarters: [...day.quarters, ...next.quarters.map(shift)],
    checkpoints: [...day.checkpoints, ...next.checkpoints.map(shift)],
  };
}

/** Undo joinDays: hours 24–47 go back to the next day (`nextDate`) as 0–23. */
export function splitDays(joined: Day, nextDate: string): [Day, Day] {
  const shift = <T extends { start_hour: number }>(x: T) => ({ ...x, start_hour: x.start_hour - 24 });
  const today = <T extends { start_hour: number }>(x: T) => x.start_hour < 24;
  return [
    { date: joined.date, hours: joined.hours.filter((h) => h.hour < 24), quarters: joined.quarters.filter(today), checkpoints: joined.checkpoints.filter(today), ...(joined.template !== undefined ? { template: joined.template } : {}), ...(joined.note !== undefined ? { note: joined.note } : {}) },
    {
      date: nextDate,
      ...(joined.nextTemplate !== undefined ? { template: joined.nextTemplate } : {}),
      ...(joined.nextNote !== undefined ? { note: joined.nextNote } : {}),
      hours: joined.hours.filter((h) => h.hour >= 24).map((h) => ({ ...h, hour: h.hour - 24 })),
      quarters: joined.quarters.filter((q) => !today(q)).map(shift),
      checkpoints: joined.checkpoints.filter((c) => !today(c)).map(shift),
    },
  ];
}

/** Parse a stored template; anything unknown becomes null. */
export function parseTemplate(raw: unknown): Template {
  const a = Array.isArray(raw) ? raw : [];
  return EMPTY_TEMPLATE.map((_, i) => (CATEGORIES.includes(a[i]) ? (a[i] as Category) : null));
}

/** Write the Quarter Checkpoint at `start`. An empty, not-done one is removed. Changing its done flag ticks or unticks its three hours too. */
export function setCheckpoint(day: Day, start: number, cp: Omit<Checkpoint, 'start_hour'>): Day {
  quarterHours(start);
  if ((checkpointAt(day, start)?.done ?? false) !== cp.done) day = tickHours(day, start, start + 2, cp.done);
  const rest = day.checkpoints.filter((c) => c.start_hour !== start);
  const keep = cp.deliverable.trim() !== '' || cp.done;
  return { ...day, checkpoints: keep ? [...rest, { deliverable: cp.deliverable.trim(), done: cp.done, start_hour: start }].sort(byStart) : rest };
}

const parseLink = (raw: unknown): HourLink | null => {
  const n = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return typeof n.id === 'string' && n.id && typeof n.file === 'string' ? { file: n.file, id: n.id } : null;
};

/** Parse untrusted JSON into a Day, dropping invalid records instead of failing. Old fields (status, note, energy) are ignored. */
export function parseDay(raw: unknown, date: string): Day {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const seen = new Set<number>();
  const hours: Hour[] = [];
  for (const h of arr(o.hours)) {
    if (!isHour(h.hour) || seen.has(h.hour as number)) continue;
    const category = CATEGORIES.includes(h.category as Category) ? (h.category as Category) : null;
    const label = typeof h.label === 'string' ? h.label.trim() : '';
    const done = h.done === true;
    if (category === null && label === '' && !done) continue;
    seen.add(h.hour as number);
    const node = label === '' ? null : parseLink(h.node);
    hours.push({ hour: h.hour as number, category, label, ...(done ? { done } : {}), ...(node ? { node } : {}) });
  }
  const isStart = (s: unknown) => isHour(s) && (s as number) % 3 === 0;
  // very old files had a text `direction` instead of `category`: those records are dropped
  const quarters = arr(o.quarters)
    .filter((q) => isStart(q.start_hour) && (q.category === null || CATEGORIES.includes(q.category as Category)))
    .map((q) => ({ start_hour: q.start_hour as number, category: q.category as Category | null }));
  const checkpoints = arr(o.checkpoints)
    .filter((c) => isStart(c.start_hour))
    .map((c) => ({ start_hour: c.start_hour as number, deliverable: typeof c.deliverable === 'string' ? c.deliverable : '', done: c.done === true }))
    .filter((c) => c.deliverable.trim() !== '' || c.done);
  const dedupe = <T extends { start_hour: number }>(xs: T[]) =>
    xs.filter((x, i) => xs.findIndex((y) => y.start_hour === x.start_hour) === i).sort(byStart);
  const day: Day = { date, hours: hours.sort(byHour), quarters: dedupe(quarters), checkpoints: dedupe(checkpoints) };
  if (typeof o.template === 'string' && o.template) day.template = o.template;
  if (typeof o.note === 'string' && o.note.trim()) day.note = o.note.trim();
  return day;
}

// Moving what is planned between slots (the times stay put). An hour carries its own colour, activity and tick;
// a Quarter its colour choice (else the template) and Checkpoint. Hours inside a Quarter don't move with it.
export type SlotKind = 'hour' | 'quarter';
type HourContent = { category: Category | null; label: string; done: boolean; node?: HourLink };
type QuarterContent = { quarter?: Quarter; checkpoint?: Checkpoint };
type Content = HourContent | QuarterContent;

/** A slot's content. With `template`, the colour it shows (own, Quarter's or template's) travels with it. */
function getSlot(day: Day, kind: SlotKind, at: number, template?: Template): Content {
  if (kind === 'hour') { const h = hourAt(day, at); return { category: template ? hourCategory(day, template, at) : h?.category ?? null, label: h?.label ?? '', done: h?.done === true, ...(h?.node ? { node: h.node } : {}) }; }
  const shown = template ? quarterCategory(day, template, at) : null;
  return { quarter: template ? (shown ? { start_hour: at, category: shown } : undefined) : quarterAt(day, at), checkpoint: checkpointAt(day, at) };
}

function putSlot(day: Day, kind: SlotKind, at: number, c: Content): Day {
  if (kind === 'hour') {
    const h = c as HourContent;
    return editHours(day, at, at, () => ({ hour: at, category: h.category, label: h.label, ...(h.done ? { done: true } : {}), ...(h.node ? { node: h.node } : {}) }));
  }
  const q = c as QuarterContent;
  const quarters = day.quarters.filter((x) => x.start_hour !== at);
  const checkpoints = day.checkpoints.filter((x) => x.start_hour !== at);
  if (q.quarter) quarters.push({ start_hour: at, category: q.quarter.category });
  if (q.checkpoint) checkpoints.push({ ...q.checkpoint, start_hour: at });
  return { ...day, quarters: quarters.sort(byStart), checkpoints: checkpoints.sort(byStart) };
}

/** Swap what is planned in slots `a` and `b` (the clock's long-press drag). */
export function swapSlots(day: Day, kind: SlotKind, a: number, b: number, template?: Template): Day {
  if (a === b) return day;
  const ca = getSlot(day, kind, a, template), cb = getSlot(day, kind, b, template);
  return putSlot(putSlot(day, kind, a, cb), kind, b, ca);
}

/**
 * Insert and shift (the list's long-press drag): the content at `slots[from]` goes to `slots[to]`, and the ones in
 * between move one slot towards where it came from. Slots outside from..to are untouched; nothing falls off.
 */
export function moveSlot(day: Day, kind: SlotKind, slots: number[], from: number, to: number, template?: Template): Day {
  if (from === to) return day;
  const lo = Math.min(from, to), hi = Math.max(from, to);
  const cs = slots.slice(lo, hi + 1).map((at) => getSlot(day, kind, at, template));
  if (from < to) cs.push(cs.shift()!); else cs.unshift(cs.pop()!);
  return cs.reduce((d, c, i) => putSlot(d, kind, slots[lo + i], c), day);
}

/** Week plans: each plan (folder) has its own weekdays; templates with no folder are Shared by every plan. */
export type Weeks = Record<string, Weekdays>;

/** Templates a plan can use: its own and the Shared ones. */
export function usableIn(ts: NamedTemplate[], plan: string): NamedTemplate[] {
  return ts.filter((t) => !t.folder || t.folder === plan);
}

/**
 * Tidy plans: at least one plan ("My week" holds everything when there are none yet),
 * a template's folder must be a plan (else Shared), and each weekday names a template its plan can use.
 */
export function normalizeWeeks(ts: NamedTemplate[], raw: unknown, legacy: unknown): { ts: NamedTemplate[]; weeks: Weeks } {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const names = Object.keys(src).filter((k) => k.trim());
  if (!names.length) names.push(...foldersOf(ts)); // older data: folders only
  if (!names.length) {
    names.push('My week');
    ts = ts.map((t) => ({ ...t, folder: 'My week' }));
  }
  ts = ts.map((t) => { if (!t.folder || names.includes(t.folder)) return t; const { folder: _, ...rest } = t; return rest; });
  const weeks: Weeks = {};
  for (const f of names) {
    const ok = usableIn(ts, f);
    const a = Array.isArray(src[f]) ? (src[f] as unknown[]) : Array.isArray(legacy) ? legacy : [];
    weeks[f] = Array.from({ length: 7 }, (_, i) => (ok.some((t) => t.id === a[i]) ? (a[i] as string) : (ok[0] ?? ts[0]).id));
  }
  return { ts, weeks };
}

/** The words in the Daywheel's placeholders ("Tomorrow … …") until Settings → Commitment phrase says otherwise. */
export const COMMIT_PHRASE = 'I am committed to deliver';
