// When a Node is to be done (docs/design/planner-levels.md §3, §10, step A1). A Node has one time, written one of two
// ways: some time in a period ("in Q3", "in August week 2"), or exact days from a start to an end, where the end is the
// deadline. Kept on the topic in `formaDate`; everything else (which period holds which, the time of a branch, what is
// over) is worked out here and never stored. No page, no Obsidian.
//
// Periods nest: year, quarter, month, week, day. Weeks start on Monday and are never cut: a week belongs to the month of
// its Thursday, and quarters and years are made of those whole weeks. So August 2027 is 2 to 29 August, and a day is in
// exactly one period of each level.
//
// A period is named by its text: "2027", "2027-Q3", "2027-08", "2027-W32" (the ISO week number, which stays right whatever
// rule puts weeks into months), "2027-08-09". This is how a file has it.

import { type RawTopic, attached } from './xmind';
import { MONTHS, WEEKDAYS, addDays, daysBetween, isDay, mondayOf, monthShort, weekday } from './core/days';

/** The topic field that holds a Node's time. forma.json stays at version 1: the field is only ever added. */
export const DATE_KEY = 'formaDate';

export const LEVELS = ['year', 'quarter', 'month', 'week', 'day'] as const;
export type Level = (typeof LEVELS)[number];

/** Days from [start] to [end], both included. */
export interface Span { start: string; end: string }

/** A Node's time: some time in a period (never a single day: that is a [Span] of one day), or these days. */
export type When = { in: string } | Span;

// ------------------------------------------------------------------ periods

const pad = (n: number, to = 2): string => String(n).padStart(to, '0');

/** The first day of month [m] (13 is January of the next year) as weeks make it: the week with the 4th in it has its Thursday on the 1st to 7th. */
const monthStart = (y: number, m: number): string => (m > 12 ? monthStart(y + 1, m - 12) : mondayOf(`${pad(y, 4)}-${pad(m)}-04`));
/** The last day of month [m]. */
const monthEnd = (y: number, m: number): string => (y === 9999 && m === 12 ? '9999-12-31' : addDays(monthStart(y, m + 1), -1));

/** The level of period [key], or null when it is no period (a week 53 in a year of 52 is none). */
export function levelOf(key: unknown): Level | null {
  if (typeof key !== 'string') return null;
  if (isDay(key)) return 'day';
  const m = /^(\d{4})(?:-(?:Q([1-4])|(0[1-9]|1[0-2])|W(\d{2})))?$/.exec(key);
  if (!m || +m[1] < 100) return null;
  if (m[2]) return 'quarter';
  if (m[3]) return 'month';
  if (!m[4]) return 'year';
  const start = addDays(monthStart(+m[1], 1), (+m[4] - 1) * 7);
  return +m[4] >= 1 && start <= monthEnd(+m[1], 12) ? 'week' : null;
}

/** The days of period [key]. */
export function spanOf(key: string): Span {
  const y = +key.slice(0, 4), n = +key.slice(-1);
  switch (levelOf(key)) {
    case 'year': return { start: monthStart(y, 1), end: monthEnd(y, 12) };
    case 'quarter': return { start: monthStart(y, n * 3 - 2), end: monthEnd(y, n * 3) };
    case 'month': return { start: monthStart(y, +key.slice(5)), end: monthEnd(y, +key.slice(5)) };
    case 'week': {
      const start = addDays(monthStart(y, 1), (+key.slice(6) - 1) * 7);
      return { start, end: addDays(start, 6) };
    }
    case 'day': return { start: key, end: key };
    case null: throw new RangeError(`no period: ${key}`);
  }
}

/** The period of [level] that day [day] is in. */
export function periodAt(level: Level, day: string): string {
  if (level === 'day') return day;
  const monday = mondayOf(day), thursday = addDays(monday, 3);
  const year = thursday.slice(0, 4), month = +thursday.slice(5, 7);
  switch (level) {
    case 'year': return year;
    case 'quarter': return `${year}-Q${Math.ceil(month / 3)}`;
    case 'month': return `${year}-${pad(month)}`;
    case 'week': return `${year}-W${pad(daysBetween(monthStart(+year, 1), monday) / 7 + 1)}`;
  }
}

/** The period one level up that holds [key]; null for a year. */
export function parentOf(key: string): string | null {
  const at = LEVELS.indexOf(levelOf(key)!);
  return at <= 0 ? null : periodAt(LEVELS[at - 1], spanOf(key).start);
}

/** The periods one level down in [key], first to last: a year's 4 quarters, a month's 4 or 5 weeks; none for a day. */
export function childrenOf(key: string): string[] {
  const level = LEVELS[LEVELS.indexOf(levelOf(key)!) + 1];
  if (!level) return [];
  const { start, end } = spanOf(key);
  const out: string[] = [];
  for (let day = start, last = ''; last < end; day = addDays(last, 1)) {
    out.push(periodAt(level, day));
    last = spanOf(out[out.length - 1]).end;
  }
  return out;
}

/** The period right after [key] (1) or right before it (-1), of the same level. */
export function nextTo(key: string, step: 1 | -1): string {
  const { start, end } = spanOf(key);
  return periodAt(levelOf(key)!, step === 1 ? addDays(end, 1) : addDays(start, -1));
}

/** Is all of [inner] inside [outer]? */
export const holds = (outer: Span, inner: Span): boolean => outer.start <= inner.start && inner.end <= outer.end;

// ------------------------------------------------------------------ a Node's time

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** A day as a file has it. A time of day after it ("T14:00", kept for later) is not read yet. */
const dayIn = (v: unknown): string | null => {
  const day = typeof v === 'string' ? v.replace(/T.*$/s, '') : v;
  return isDay(day) ? day : null;
};

/**
 * The time of Node [t], or null for none. Damaged data is read as well as it can be and never breaks the map: an end that
 * is missing, no day or before the start is the start's day; with a start and a period both there, the start counts.
 */
export function whenOf(t: RawTopic): When | null {
  const v = t[DATE_KEY];
  if (!isObject(v)) return null;
  const start = dayIn(v.start);
  if (start) {
    const end = dayIn(v.end);
    return { start, end: end && end > start ? end : start };
  }
  const level = levelOf(v.in);
  return level && level !== 'day' ? { in: v.in as string } : null;
}

/**
 * Gives Node [t] the time [when], or takes its time away (null). A period that is one day is written as that day. Nothing
 * is written for a time that is none (no real day, an end before the start) or that it has already. What a newer Forma
 * keeps beside the time stays when the time changes and goes with it when it is taken away. Returns whether it changed.
 */
export function setWhen(t: RawTopic, when: When | null): boolean {
  const old = whenOf(t);
  if (when === null) {
    if (!old) return false;
    delete t[DATE_KEY];
    return true;
  }
  let put: { in: string } | { start: string; end?: string };
  if ('in' in when) {
    const level = levelOf(when.in);
    if (!level) return false;
    put = level === 'day' ? { start: when.in } : { in: when.in };
  } else {
    if (!isDay(when.start) || !isDay(when.end) || when.end < when.start) return false;
    put = when.end === when.start ? { start: when.start } : { start: when.start, end: when.end };
  }
  const now = whenOf({ id: '', [DATE_KEY]: put });
  if (old && JSON.stringify(old) === JSON.stringify(now)) return false;
  const { start: _start, end: _end, in: _in, ...rest } = isObject(t[DATE_KEY]) ? t[DATE_KEY] : {};
  t[DATE_KEY] = { ...rest, ...put };
  return true;
}

/** The days [when] is about: the period's, or its own. */
export const daysOf = (when: When): Span => ('in' in when ? spanOf(when.in) : when);

/**
 * The days of the branch [t]: its own time when it has one, else from the first start to the last end of what is under it
 * (a Node there that has its own time stands for what is under it). Null when nothing has a time. Never stored. [time],
 * [under]: the time and the Nodes under it that count (a Gantt leaves out what is no task).
 */
export function branchDays(t: RawTopic, time: (t: RawTopic) => When | null = whenOf, under: (t: RawTopic) => RawTopic[] = attached): Span | null {
  const own = time(t);
  if (own) return daysOf(own);
  const days = under(t).map((c) => branchDays(c, time, under)).filter((d) => d !== null);
  if (days.length === 0) return null;
  return { start: days.map((d) => d.start).sort()[0], end: days.map((d) => d.end).sort().pop()! };
}

/** Is [when] over on day [today]? Its last day still counts. (Whether the Node is done is not asked here.) */
export const isOver = (when: When, today: string): boolean => daysOf(when).end < today;

/**
 * Where [when] stands on the page of period [page], once: in one of its [childrenOf], or [page] itself for "any time in".
 * Exact days over several columns stand where they start, or in the first column when they started before the page. Null
 * when it is not of this page: other days, or a period larger than the page (a task for the year, on the page of a month).
 */
export function columnOf(when: When, page: string): string | null {
  const here = spanOf(page), days = daysOf(when);
  if (days.end < here.start || days.start > here.end) return null;
  if ('in' in when && !holds(here, days)) return null;
  if ('in' in when && when.in === page) return page;
  const day = days.start < here.start ? here.start : days.start;
  return childrenOf(page).find((c) => holds(spanOf(c), { start: day, end: day })) ?? page;
}

// ------------------------------------------------------------------ words

/** Period [key] as a step of the path 2027 › Q3 › August › W2 › Mon 9: what is above it is said before it. */
export function periodLabel(key: string): string {
  switch (levelOf(key)) {
    case 'year': return key;
    case 'quarter': return key.slice(5);
    case 'month': return MONTHS[+key.slice(5) - 1];
    case 'week': return `W${daysBetween(spanOf(parentOf(key)!).start, spanOf(key).start) / 7 + 1}`;
    case 'day': return `${WEEKDAYS[weekday(key)]} ${+key.slice(8)}`;
    case null: throw new RangeError(`no period: ${key}`);
  }
}

/**
 * [when] by itself, on a Node or in a menu: "2027", "Q3 2027", "August", "Aug W2", "Mon 9 Aug", "9 – 20 Aug". The year is
 * said when it is not the one [today] is in, and always with a quarter, so that it is not read as the Daywheel's Q3.
 */
export function whenLabel(when: When, today: string): string {
  if ('in' in when) {
    const year = when.in.slice(0, 4), level = levelOf(when.in);
    if (level === 'year') return year;
    const words = level === 'week' ? `${monthShort(+parentOf(when.in)!.slice(5))} ${periodLabel(when.in)}` : periodLabel(when.in);
    return level === 'quarter' || year !== periodAt('year', today) ? `${words} ${year}` : words;
  }
  const { start, end } = when;
  const year = (d: string): string => d.slice(0, 4), month = (d: string): string => ` ${monthShort(+d.slice(5, 7))}`;
  const last = `${+end.slice(8)}${month(end)}${year(start) === year(end) && year(end) === year(today) ? '' : ` ${year(end)}`}`;
  if (start === end) return `${WEEKDAYS[weekday(start)]} ${last}`;
  const sameYear = year(start) === year(end);
  return `${+start.slice(8)}${sameYear && month(start) === month(end) ? '' : month(start)}${sameYear ? '' : ` ${year(start)}`} – ${last}`;
}

// ------------------------------------------------------------------ what the When menu and its picker offer (A2)

export const sameWhen = (a: When | null, b: When | null): boolean => JSON.stringify(a) === JSON.stringify(b);

/** One day, as a Node's time. */
export const oneDay = (day: string): When => ({ start: day, end: day });

/** A quick choice of the When menu (desktop) and the When sheet (phone): its words, the time it gives, and that time in short. */
export interface WhenChoice { key: 'today' | 'tomorrow' | 'week' | 'next-week' | 'month' | 'quarter' | 'year'; title: string; when: When; hint: string }

/** The quick choices on day [today], in the menu's order (the year is on the phone's sheet only). */
export function whenChoices(today: string): WhenChoice[] {
  const week = periodAt('week', today), month = periodAt('month', today), quarter = periodAt('quarter', today), year = periodAt('year', today);
  const next = nextTo(week, 1);
  // "W3" says which week only inside this month: one of the next month says the month too.
  const weekHint = (w: string): string => (parentOf(w) === month ? periodLabel(w) : `${monthShort(+parentOf(w)!.slice(5))} ${periodLabel(w)}`);
  const tomorrow = addDays(today, 1);
  return [
    { key: 'today', title: 'Today', when: oneDay(today), hint: periodLabel(today) },
    { key: 'tomorrow', title: 'Tomorrow', when: oneDay(tomorrow), hint: periodLabel(tomorrow) },
    { key: 'week', title: 'This week', when: { in: week }, hint: weekHint(week) },
    { key: 'next-week', title: 'Next week', when: { in: next }, hint: weekHint(next) },
    { key: 'month', title: 'This month', when: { in: month }, hint: monthShort(+month.slice(5)) },
    { key: 'quarter', title: 'This quarter', when: { in: quarter }, hint: whenLabel({ in: quarter }, today) },
    { key: 'year', title: 'This year', when: { in: year }, hint: year },
  ];
}

/** Period [key] as a title of the picker's path: a quarter says its months ("Q3 Jul – Sep"), so it is not the Daywheel's Q3. */
export function pathLabel(key: string): string {
  if (levelOf(key) !== 'quarter') return periodLabel(key);
  const q = +key.slice(-1);
  return `${periodLabel(key)} ${monthShort(q * 3 - 2)} – ${monthShort(q * 3)}`;
}

/** The days of period [key], short: "9 – 15", "28 Jun – 4 Jul". */
export function daysLabel(key: string): string {
  const { start, end } = spanOf(key);
  const month = (d: string): string => ` ${monthShort(+d.slice(5, 7))}`;
  if (start === end) return `${+start.slice(8)}${month(start)}`;
  return `${+start.slice(8)}${month(start) === month(end) ? '' : month(start)} – ${+end.slice(8)}${month(end)}`;
}

/** The periods above [key] and [key] itself, the year first: the picker's path. */
export function pathTo(key: string): string[] {
  const up = parentOf(key);
  return up ? [...pathTo(up), key] : [key];
}
