// The Calendar look of a month (docs/design/google-calendar.md §3, step C1): one row for each week that has a day of the
// calendar month, a cell for each day, a task with exact days that go on as a bar across them, and above the rows what
// was only given the month or one of its weeks. The cards are those of the month's columns (levels.ts). Reads the map
// and writes nothing. Only calculates.

import type { RawSheet } from '../xmind';
import { periodAt, periodLabel, parentOf } from '../when';
import { addDays, daysBetween, mondayOf, monthShort } from '../core/days';
import { type Entry, type LevelCard, Reading, inOrder } from './levels';

/** So many lines a cell has, for bars, cards and "+ N more". */
export const SLOTS = 3;

export interface CalendarDay {
  day: string;
  /** Its number; the first of a month says which ("1 Aug"). */
  name: string;
  /** Not of the calendar month: paler. */
  out: boolean;
  current: boolean;
  /** Lines its bars take, over its cards. */
  lines: number;
  /** The tasks of this one day that there is room for. */
  cards: LevelCard[];
  /** How many of the day are not shown ("+ N more"). */
  more: number;
}

/** A task's days within one week: from column [from] to column [to] (0 is Monday). */
export interface CalendarBar {
  card: LevelCard;
  from: number;
  to: number;
  /** 0 is the upper of the two lines bars have. */
  line: number;
  /** It began before this week, or goes on after it. */
  before: boolean;
  after: boolean;
}

export interface CalendarWeek {
  key: string;
  /** "W2"; a week that is another month's says which ("Jul W5"). */
  name: string;
  out: boolean;
  days: CalendarDay[];
  bars: CalendarBar[];
}

/** What has no day: "Any time in August", or "Any day in W2". */
export interface CalendarGroup { key: string; name: string; cards: LevelCard[] }

export interface CalendarPage { groups: CalendarGroup[]; weeks: CalendarWeek[] }

/** The weeks that have a day of the calendar month [month] ("2027-08"), by their Mondays: 4 to 6. */
export function weeksOf(month: string): string[] {
  const out: string[] = [];
  for (let monday = mondayOf(`${month}-01`); monday.slice(0, 7) <= month; monday = addDays(monday, 7)) out.push(monday);
  return out;
}

/** The calendar of month [month] as [sheet] has it, on day [today]. [only]: the Nodes of one branch; null: all. */
export function calendarPage(sheet: RawSheet, month: string, today: string, only: ReadonlySet<string> | null = null): CalendarPage {
  const r = new Reading(sheet, today, only);
  const mondays = weeksOf(month);
  const first = mondays[0], last = addDays(mondays[mondays.length - 1], 6);
  const weeks = mondays.map((monday) => periodAt('week', monday));
  const groups = new Map<string, Entry[]>([month, ...weeks].map((k) => [k, []]));
  const days = new Map<string, Entry[]>();
  const spans: (Entry & { start: string; end: string })[] = [];
  r.timed.forEach((card, order) => {
    const when = r.whenOf(card);
    if (!when) return;
    const entry = r.entry(card, when, null, order);
    if ('in' in when) groups.get(when.in)?.push(entry);
    else if (when.end < first || when.start > last) return;
    else if (when.start === when.end) days.set(when.start, [...(days.get(when.start) ?? []), entry]);
    else spans.push({ ...entry, start: when.start, end: when.end });
  });
  // (The order of the columns: not done first, then what starts first and lasts longest, so that long bars are on top.)
  const byCard = new Map(spans.map((s) => [s.at, s]));
  const bars = inOrder(spans).map((at) => byCard.get(at)!);

  return {
    groups: [month, ...weeks].map((key, i): CalendarGroup => ({
      key,
      name: i === 0 ? `Any time in ${periodLabel(key)}` : `Any day in ${weekName(key, month)}`,
      cards: inOrder(groups.get(key)!),
    })).filter((g, i) => i === 0 || g.cards.length > 0),
    weeks: weeks.map((key, w): CalendarWeek => {
      const monday = mondays[w], sunday = addDays(monday, 6);
      const ends: number[] = []; // the last column taken in each line
      const lines: CalendarBar[] = [];
      // Line by line, from the left: a bar takes the first line free where it starts.
      const here = bars.filter((b) => b.start <= sunday && b.end >= monday)
        .map((b) => ({ b, from: Math.max(0, daysBetween(monday, b.start)), to: Math.min(6, daysBetween(monday, b.end)) }));
      for (const { b, from, to } of here.sort((x, y) => x.from - y.from)) {
        let line = 0;
        while (ends[line] !== undefined && ends[line] >= from) line++;
        ends[line] = to;
        lines.push({ card: b.at, from, to, line, before: b.start < monday, after: b.end > sunday });
      }
      const shown = SLOTS - 1; // bars have two lines at most: one is left for the day's own
      return {
        key, name: weekName(key, month), out: parentOf(key) !== month,
        bars: lines.filter((b) => b.line < shown),
        days: Array.from({ length: 7 }, (_, i): CalendarDay => {
          const day = addDays(monday, i);
          const over = lines.filter((b) => b.from <= i && i <= b.to);
          const hidden = over.filter((b) => b.line >= shown).length;
          const taken = Math.max(0, ...over.filter((b) => b.line < shown).map((b) => b.line + 1));
          const cards = inOrder(days.get(day) ?? []);
          const free = SLOTS - taken;
          const fit = hidden === 0 && cards.length <= free ? cards.length : Math.min(cards.length, free - 1);
          const d = +day.slice(8);
          return {
            day, name: d === 1 ? `1 ${monthShort(+day.slice(5, 7))}` : String(d),
            out: day.slice(0, 7) !== month, current: day === today,
            lines: taken, cards: cards.slice(0, fit), more: cards.length - fit + hidden,
          };
        }),
      };
    }),
  };
}

const weekName = (week: string, month: string): string => {
  const of = parentOf(week)!;
  return of === month ? periodLabel(week) : `${monthShort(+of.slice(5))} ${periodLabel(week)}`;
};
