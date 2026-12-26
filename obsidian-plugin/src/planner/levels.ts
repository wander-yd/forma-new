// What the levels above the day show (docs/design/planner-levels.md §4, step B2): the columns of a year, a quarter, a
// month or a week with the cards that stand in each, and the tasks of one day beside its wheel. The cards are the Nodes
// that have a time of their own, and in a week also the cards of the Sprint that runs then. Reads the map and writes
// nothing: which page is shown is asked, not kept. Only calculates.

import { type RawSheet, type RawTopic, attached, detachedOf, findTopic, indexTopics } from '../xmind';
import { keptOf } from '../note/keep';
import { type TimeMark, takesWhen, timeMarks } from '../whenmarks';
import { type Span, type When, DATE_KEY, LEVELS, childrenOf, columnOf, daysLabel, daysOf, holds, isOver, levelOf, oneDay, parentOf, pathLabel, periodAt, periodLabel, spanOf, whenLabel, whenOf } from '../when';
import { type CandidateFilter, type SprintCard, cardsOf, cardsToAdd, pinnedCards } from '../sprint/cards';
import { openSprints, pinMap } from '../sprint/model';
import { isLeafTask } from '../board/model';
import { takesStatus } from '../takes';
import { monthShort } from '../core/days';

/** A card where it stands on a page. */
export interface LevelCard {
  card: SprintCard;
  /** Its time in the words this column needs ("W2", "to 20 Aug"); null when the column says it all. */
  time: TimeMark | null;
  /** It is in a Sprint that runs: it wears the pin. */
  pinned: boolean;
  /** It takes a tick (no tasks of its own, and a Node that has a status). */
  ticks: boolean;
  /** Exact days that go on from an earlier column: a pale copy, the card itself stands in the first of them. */
  shadow: boolean;
}

export interface LevelColumn {
  /** The period of the column; the page's own for "Any time in …". */
  key: string;
  any: boolean;
  /** Its name and the smaller words after it: "Q3" and "Jul – Sep", "Mon" and "9". */
  name: string;
  sub: string;
  /** Today is in it (never "Any time in …"). */
  current: boolean;
  cards: LevelCard[];
}

// ------------------------------------------------------------------ the rules of a day, shared with the Tasks tab (src/tasks/today.ts)

/** The list of day [day] that time [when] stands in: the day's own (a time that is it, or days that go over it), "any day" of its week, or none. */
export function dayList(when: When, day: string): 'own' | 'week' | null {
  if ('in' in when) return when.in === periodAt('week', day) ? 'week' : null;
  return when.start <= day && day <= when.end ? 'own' : null;
}

/** Was time [when] over before page [page], which holds [today], began? */
export const missed = (when: When, page: string, today: string): boolean => isOver(when, today) && daysOf(when).end < spanOf(page).start;

/** Does a Sprint of the days [s] run in [week]? */
export const runsIn = (s: Span, week: string): boolean => s.start <= spanOf(week).end && s.end >= spanOf(week).start;

/** Can a Sprint's card with time [when] be done any day of [week]: it has no time, or one so large that it does not say which week ("August"). */
export const anyDayIn = (when: When | null, week: string): boolean => !when || ('in' in when && holds(daysOf(when), spanOf(week)));

/** How a card is found again when the tree is walked once for a page. */
export interface Entry { at: LevelCard; when: When | null; order: number }

/**
 * The Nodes of the branch of Node [id], by id: itself, everything under it, and the cards its notes keep (Add view >
 * Daywheel shows only these). Null for the central Node: its branch is the whole map.
 */
export function branchIds(root: RawTopic, id: string): ReadonlySet<string> | null {
  if (id === root.id) return null;
  const out = new Set<string>();
  const walk = (t: RawTopic): void => {
    out.add(t.id);
    for (const line of keptOf(t)?.lines ?? []) out.add(line.id);
    for (const c of [...attached(t), ...detachedOf(t)]) walk(c);
  };
  const top = findTopic(root, id);
  if (top) walk(top);
  return out;
}

/** What a page reads of the map: every card with a time, and what the marks and pins of the Nodes are. */
export class Reading {
  private readonly root: RawTopic;
  private readonly marks: Map<string, TimeMark>;
  /** The open Sprints with their cards. */
  readonly sprints: { start: string; end: string; cards: SprintCard[] }[];
  private readonly pins: ReadonlySet<string>;
  readonly timed: SprintCard[];

  /** [only]: the Nodes whose cards are read (one branch); null: all of the map. */
  constructor(sheet: RawSheet, today: string, only: ReadonlySet<string> | null = null) {
    this.root = sheet.rootTopic;
    this.marks = timeMarks(this.root, today);
    this.sprints = openSprints(sheet).map((s) => ({ start: s.start, end: s.end, cards: pinnedCards(sheet, s.id) }));
    // (The cards too: one folded into a note is no Node of the map.)
    this.pins = new Set([...pinMap(sheet).keys(), ...this.sprints.flatMap((s) => s.cards.map((c) => c.topic.id))]);
    this.timed = cardsOf(sheet, (t) => this.marks.has(t.id), (line) => whenOf({ id: line.id, [DATE_KEY]: line.more?.[DATE_KEY] }) !== null);
    if (only) {
      this.timed = this.timed.filter((c) => only.has(c.topic.id));
      for (const s of this.sprints) s.cards = s.cards.filter((c) => only.has(c.topic.id));
    }
  }

  /** The time of [card], when it counts (a note box in a Sprint takes none, whatever its file says). */
  whenOf(card: SprintCard): When | null { return card.folded || this.marks.has(card.topic.id) ? whenOf(card.topic) : null; }

  /** [card] with the time words [text]. A time outside that of the Node above is always said, in red. */
  entry(card: SprintCard, when: When | null, text: string | null, order: number, shadow = false): Entry {
    const late = this.marks.get(card.topic.id)?.late ?? false;
    const said = text ?? (late ? this.marks.get(card.topic.id)!.text : null);
    const t = card.topic;
    return {
      when, order,
      at: {
        card, shadow, pinned: this.pins.has(t.id),
        time: said === null ? null : { text: said, late },
        ticks: !card.folded && !shadow && isLeafTask(t) && takesStatus(this.root, t),
      },
    };
  }
}

/** Not done first; then what starts first, what lasts longest, the priority, the order of the map. One with no time after those with one. */
export const inOrder = (list: Entry[]): LevelCard[] => list
  .sort((a, b) => {
    const done = Number(a.at.card.status === 'done') - Number(b.at.card.status === 'done');
    if (done) return done;
    const x = a.when && daysOf(a.when), y = b.when && daysOf(b.when);
    if (!x !== !y) return x ? -1 : 1;
    if (x && y && x.start !== y.start) return x.start < y.start ? -1 : 1;
    if (x && y && x.end !== y.end) return x.end > y.end ? -1 : 1;
    return (a.at.card.priority || 4) - (b.at.card.priority || 4) || a.order - b.order;
  })
  .map((e) => e.at);

/** "20 Aug", the last day of a time in short. */
const lastDay = (end: string): string => daysLabel(end);

/**
 * What a card says of its time in column [col] of page [page]: nothing when the column is its time; else only what the
 * column does not say already ("W2" in August, "to 20 Aug" in the week it starts in).
 */
export function timeIn(when: When, col: string, page: string): string | null {
  // The year is said only when it is not the page's.
  const inPage = `${page.slice(0, 4)}-06-15`;
  const level = levelOf(col)!;
  if ('in' in when) {
    if (when.in === col) return null;
    return level === 'month' && levelOf(when.in) === 'week' ? periodLabel(when.in) : whenLabel(when, inPage);
  }
  const { start, end } = when;
  if (start === end) {
    if (start === col) return null;
    // A month of whole weeks may hold a day of the month before or after: that one says its month.
    const own = level === 'week' || (level === 'month' && start.slice(0, 7) === col);
    return own ? periodLabel(start) : whenLabel(when, inPage);
  }
  return (level === 'day' || level === 'week') && start <= spanOf(col).start ? `to ${lastDay(end)}` : whenLabel(when, inPage);
}

/** The words over a column: a quarter says its months, a month how many weeks, a week and a day their dates. */
function headOf(key: string): { name: string; sub: string } {
  const name = periodLabel(key);
  switch (levelOf(key)) {
    case 'quarter': return { name, sub: pathLabel(key).slice(name.length + 1) };
    case 'month': return { name, sub: `${childrenOf(key).length} weeks` };
    case 'week': {
      const { start, end } = spanOf(key);
      // The month is said above; a week that goes over into another says both.
      return { name, sub: start.slice(0, 7) === end.slice(0, 7) ? `${+start.slice(8)} – ${+end.slice(8)}` : daysLabel(key) };
    }
    default: { const [day, n] = name.split(' '); return { name: day, sub: n ?? '' }; }
  }
}

/** The page of period [page] (a year, quarter, month or week): "Any time in …" first, then its parts in order. */
export function levelPage(sheet: RawSheet, page: string, today: string, only: ReadonlySet<string> | null = null): LevelColumn[] {
  const r = new Reading(sheet, today, only);
  const week = levelOf(page) === 'week';
  const parts = childrenOf(page);
  const lists = new Map<string, Entry[]>([page, ...parts].map((k) => [k, []]));
  let order = 0;
  const here = new Set<string>();
  for (const card of r.timed) {
    const when = r.whenOf(card);
    const col = when && columnOf(when, page);
    if (!when || !col) continue;
    here.add(card.topic.id);
    lists.get(col)!.push(r.entry(card, when, timeIn(when, col, page), order++));
    if ('in' in when || col === page) continue;
    for (const next of parts.slice(parts.indexOf(col) + 1)) {
      if (spanOf(next).start > when.end) break;
      lists.get(next)!.push(r.entry(card, when, `to ${lastDay(when.end)}`, order++, true));
    }
  }
  if (week) for (const e of sprintAnyDay(r, page, here)) lists.get(page)!.push(e);
  return [page, ...parts].map((key, i): LevelColumn => ({
    key, any: i === 0,
    ...(i === 0 ? { name: `${week ? 'Any day' : 'Any time'} in ${periodLabel(page)}`, sub: '' } : headOf(key)),
    current: i > 0 && holds(spanOf(key), { start: today, end: today }),
    cards: inOrder(lists.get(key)!),
  }));
}

/**
 * The cards of the Sprints that run in [week] and have no day yet (owner choice 2, anyDayIn). One planned for another time
 * is not of this week, pinned or not. [here]: what is on the page already.
 */
function sprintAnyDay(r: Reading, week: string, here: ReadonlySet<string>): Entry[] {
  const out: Entry[] = [];
  const seen = new Set(here);
  for (const s of r.sprints) {
    if (!runsIn(s, week)) continue;
    for (const card of s.cards) {
      const when = r.whenOf(card);
      if (seen.has(card.topic.id) || !anyDayIn(when, week)) continue;
      seen.add(card.topic.id);
      out.push(r.entry(card, when, when && whenLabel(when, spanOf(week).start), 1e6 + out.length));
    }
  }
  return out;
}

/** What a card on a day says of its time: when days that go on end; nothing for the day alone. */
export const dayText = (when: When): string | null => ('in' in when || when.start === when.end ? null : `to ${lastDay(when.end)}`);

/** The tasks of one day, beside its wheel. */
export interface DayTasks {
  /** On this day: a time that is this day, or days that go over it. */
  own: LevelCard[];
  /** Any day of its week: not done, and a Sprint's cards with no day. */
  week: LevelCard[];
}

export function dayTasks(sheet: RawSheet, day: string, today: string, only: ReadonlySet<string> | null = null): DayTasks {
  const r = new Reading(sheet, today, only);
  const week = periodAt('week', day);
  const own: Entry[] = [], any: Entry[] = [];
  const here = new Set<string>();
  r.timed.forEach((card, i) => {
    const when = r.whenOf(card);
    const list = when && dayList(when, day);
    if (!list) return;
    if (list === 'week') {
      any.push(r.entry(card, when, null, i));
      here.add(card.topic.id);
    } else own.push(r.entry(card, when, dayText(when), i));
  });
  any.push(...sprintAnyDay(r, week, here));
  return { own: inOrder(own), week: inOrder(any.filter((e) => e.at.card.status !== 'done')) };
}

/** What was not done in time, on the page of now (rule 5): it stays where it was until it is given another time. */
export interface LeftOver {
  cards: LevelCard[];
  /** Where it is from: "July", when all of it was planned there; else "before August". */
  from: string;
}

/**
 * The Nodes whose time was over before page [page] began, and that are not done; null when there are none, or when [page]
 * does not hold [today] (only the page of now asks). One that is over but stands on the page itself is not in it: it is
 * seen there. (One folded into a note is no Node: its time cannot be changed from here.)
 */
export function leftOver(sheet: RawSheet, page: string, today: string, only: ReadonlySet<string> | null = null): LeftOver | null {
  const here = spanOf(page);
  if (!holds(here, { start: today, end: today })) return null;
  const r = new Reading(sheet, today, only);
  const list: Entry[] = [];
  const from = new Set<string>();
  const level = levelOf(page)!;
  r.timed.forEach((card, i) => {
    const when = r.whenOf(card);
    if (!when || card.folded || card.status === 'done' || !missed(when, page, today)) return;
    list.push(r.entry(card, when, whenLabel(when, today), i));
    // The period it was planned in, as large as the page's; one planned for longer (a quarter, on the page of a week) says that.
    from.add('in' in when && LEVELS.indexOf(levelOf(when.in)!) < LEVELS.indexOf(level) ? when.in : periodAt(level, daysOf(when).end));
  });
  if (list.length === 0) return null;
  const say = (key: string): string => whenLabel(levelOf(key) === 'day' ? oneDay(key) : { in: key }, today);
  return { cards: inOrder(list), from: from.size === 1 ? say([...from][0]) : `before ${page === today ? 'today' : say(page)}` };
}

/**
 * The Nodes that have no time and could be given one, found with [filter] (the Add cards column): the cards a Sprint could
 * take, pinned or not. Not one that stands on the page already ([here]: a Sprint's card in its week), nor one under a Node
 * with a time: that Node's card holds it.
 */
export function untimedCards(sheet: RawSheet, filter: CandidateFilter, here: ReadonlySet<string>, only: ReadonlySet<string> | null = null): LevelCard[] {
  const root = sheet.rootTopic, pins = pinMap(sheet), index = indexTopics(root);
  const timed = (t: RawTopic): boolean => whenOf(t) !== null;
  // (A Node above one branch may have a time: it has no card in a view of that branch, so it holds nothing there.)
  const held = (a: RawTopic): boolean => (!only || only.has(a.id)) && timed(a);
  return cardsToAdd(sheet, filter, (t, above) => timed(t) || here.has(t.id) || (!!only && !only.has(t.id)) || !takesWhen(root, t, index) || above.some(held))
    .map((card) => ({ card, time: null, pinned: pins.has(card.topic.id), ticks: false, shadow: false }));
}

/** The periods the last step of the path lists: those beside [key] in the period above; for a year, the years around it. */
export function besides(key: string): string[] {
  const up = parentOf(key);
  if (up) return childrenOf(up);
  const y = +key;
  return [-2, -1, 0, 1, 2, 3].map((n) => String(y + n)).filter((k) => levelOf(k) === 'year');
}

/** Period [key] in a list of its likes: a week and a month with their days, since "W2" alone says little. */
export const besideLabel = (key: string): string => (levelOf(key) === 'week' ? `${periodLabel(key)}  ${daysLabel(key)}` : pathLabel(key));

/** The days of page [key], beside the path: with the years where they are not plain from it ("4 Jan 2027 – 2 Jan 2028"). */
export function rangeLabel(key: string): string {
  if (levelOf(key) === 'day') return '';
  const { start, end } = spanOf(key);
  if (levelOf(key) !== 'year') return daysLabel(key);
  const day = (d: string): string => `${+d.slice(8)} ${monthShort(+d.slice(5, 7))} ${d.slice(0, 4)}`;
  return `${day(start)} – ${day(end)}`;
}

/** The hours a task has on a day, in words: 9 and 10 are "09 – 11", with others after a comma. [hours] in order. */
export function hoursLabel(hours: readonly number[]): string {
  const two = (h: number): string => String(h % 24).padStart(2, '0');
  const runs: [number, number][] = [];
  for (const h of hours) {
    const last = runs[runs.length - 1];
    if (last && last[1] === h) last[1] = h + 1;
    else runs.push([h, h + 1]);
  }
  return runs.map(([from, to]) => `${two(from)} – ${two(to)}`).join(', ');
}
