// The time axis of a Gantt (docs/design/planner-levels.md section 7, G1): how wide a day is at each scale, the columns that a
// window of some width shows, where a bar is in it, and where the window starts and goes. The window's left edge is a number of
// days (and a part of one) since a fixed Monday, so it can be dragged smoothly to any date; a day is still counted in
// core/days.ts only. Periods are those of src/when.ts, so a week is never cut and August is 2 to 29 August in 2027. Only calculates.
import { type Level, type Span, nextTo, pathLabel, periodAt, periodLabel, spanOf, whenLabel } from '../when';
import { addDays, daysBetween, monthShort, weekday } from '../core/days';
import type { Scale } from '../ganttkey';

/** Map px for a day. */
export const DAY_WIDTH: Record<Scale, number> = { weeks: 26, months: 7, quarters: 2 };
/** The two rows of column heads. */
const HEADS: Record<Scale, { top: Level; sub: Level }> = {
  weeks: { top: 'week', sub: 'day' },
  months: { top: 'month', sub: 'week' },
  quarters: { top: 'quarter', sub: 'month' },
};

const ZERO = '2001-01-01'; // a Monday
/** The window stays within these days (a hand-edited year 9000 is not reached). */
const FIRST = daysBetween(ZERO, '1000-01-01'), LAST = daysBetween(ZERO, '8000-01-01');

/** Day [day] as the axis counts it. */
export const dayNo = (day: string): number => daysBetween(ZERO, day);
export const dayAt = (n: number): string => addDays(ZERO, Math.floor(n));
export const clampFrom = (from: number): number => Math.min(LAST, Math.max(FIRST, from));

/** A column head: its words, and its place in the window (it may begin before it or end after it). */
export interface Column { key: string; label: string; x: number; w: number; weekend?: boolean }

function columnsOf(level: Level, from: number, width: number, perDay: number, words: (key: string) => string): Column[] {
  const out: Column[] = [], end = from + width / perDay;
  for (let key = periodAt(level, dayAt(from)); ; key = nextTo(key, 1)) {
    const days = spanOf(key), start = dayNo(days.start);
    if (start >= end) return out;
    out.push({ key, label: words(key), x: (start - from) * perDay, w: (dayNo(days.end) + 1 - start) * perDay, ...(level === 'day' && weekday(key) > 4 ? { weekend: true } : {}) });
  }
}

/** The column heads of a window [width] wide that starts at [from]: the upper row and the lower one. */
export function columns(scale: Scale, from: number, width: number, today: string): { top: Column[]; sub: Column[] } {
  const { top, sub } = HEADS[scale], perDay = DAY_WIDTH[scale];
  const year = periodAt('year', today);
  return {
    // A quarter says its months, so that it is not read as the Daywheel's Q3; a year that is not this one is said.
    top: columnsOf(top, from, width, perDay, (key) => (top === 'quarter' ? `${pathLabel(key)}${key.startsWith(year) ? '' : ` ${key.slice(0, 4)}`}` : whenLabel({ in: key }, today))),
    sub: columnsOf(sub, from, width, perDay, (key) => (sub === 'day' ? String(+key.slice(8)) : sub === 'month' ? monthShort(+key.slice(5)) : periodLabel(key))),
  };
}

/** Where the days of a bar are in the window: from [x], [w] wide, cut where they go on outside it; or on which side they are out of it. */
export type Placed = { x: number; w: number; cutLeft: boolean; cutRight: boolean } | { out: 'left' | 'right' };

export function place(days: Span, scale: Scale, from: number, width: number): Placed {
  const perDay = DAY_WIDTH[scale];
  const x0 = (dayNo(days.start) - from) * perDay, x1 = (dayNo(days.end) + 1 - from) * perDay;
  if (x1 <= 0) return { out: 'left' };
  if (x0 >= width) return { out: 'right' };
  const x = Math.max(0, x0);
  return { x, w: Math.min(width, x1) - x, cutLeft: x0 < 0, cutRight: x1 > width };
}

/** The middle of day [today] in the window, or null when it is outside. */
export function todayX(today: string, scale: Scale, from: number, width: number): number | null {
  const x = (dayNo(today) + 0.5 - from) * DAY_WIDTH[scale];
  return x >= 0 && x <= width ? x : null;
}

/**
 * Where a Gantt opens. All its days ([span]) and today when they fit, from the start of a column; else today, a quarter in,
 * while it is among them; else their near end (all over: the last of them, all still to come: the first).
 */
export function openAt(span: Span | null, scale: Scale, width: number, today: string): number {
  const room = width / DAY_WIDTH[scale], now = dayNo(today);
  const atColumn = (n: number): number => dayNo(spanOf(periodAt(HEADS[scale].top, dayAt(n))).start);
  const start = span ? dayNo(span.start) : now, end = span ? dayNo(span.end) + 1 : now + 1;
  const first = Math.min(start, now), last = Math.max(end, now + 1);
  if (last - first <= room) {
    const at = atColumn(first);
    return clampFrom(last - at <= room ? at : first - (room - (last - first)) / 2);
  }
  if (now >= start && now < end) return aroundToday(scale, width, today);
  return clampFrom(end <= now ? end - room * 0.9 : start - room * 0.1);
}

/** The window with today a quarter in (the Today button). */
export const aroundToday = (scale: Scale, width: number, today: string): number => clampFrom(dayNo(today) - width / DAY_WIDTH[scale] / 4);

/** The window that starts at the next upper column (1), or at the start of this one or the one before (-1). */
export function stepFrom(from: number, scale: Scale, step: 1 | -1): number {
  const level = HEADS[scale].top;
  // (A window that starts within a day of a column counts as at its start.)
  const key = periodAt(level, dayAt(from + 0.5)), start = dayNo(spanOf(key).start);
  if (step === -1 && from - start > 0.5) return clampFrom(start);
  return clampFrom(dayNo(spanOf(nextTo(key, step)).start));
}

/** The window at scale [to] with the same day in its middle as at scale [was]. */
export const rescaled = (from: number, was: Scale, to: Scale, width: number): number => clampFrom(from + width / DAY_WIDTH[was] / 2 - width / DAY_WIDTH[to] / 2);

/** The window that shows [days] after a press on what points to them: their start a little in from the left. */
export const showing = (days: Span, scale: Scale, width: number): number => clampFrom(dayNo(days.start) - width / DAY_WIDTH[scale] * 0.1);
