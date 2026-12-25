// A time typed in a Node's title or a card and taken with Tab (docs/design/todoist-style.md section 3, TD3): what the
// words just typed say, the writing of it on the Node, and its taking back. The words are read as quick capture reads
// them (src/whenwords.ts). Only calculates: no page, no Obsidian.

import { type When, sameWhen, setWhen, whenLabel, whenOf } from './when';
import { type Clock, type Words, cutOf, readWhen } from './whenwords';
import type { RawTopic } from './xmind';

/** A day (or week, or month) typed in words, and the hour typed with it for the Daywheel. */
export interface TypedTime { when: When; hour: { hour: number; minute: number } | null }

/** The time the words just typed say: what the list under the caret offers. */
export interface TimeOffer extends TypedTime {
  /** The words, [start, end) of the line. */
  start: number;
  end: number;
  /** What leaves the line when it is taken; null: the words stay ("周五前": a deadline). */
  cut: Words | null;
  label: string;
  /** The words are an hour and name no day ("3pm"): [when] is today, or tomorrow when that hour has passed. */
  alone: boolean;
  today: string;
}

/** A time taken while a text was open; written with the text. */
export interface TakenTime extends TypedTime {
  /** The words that left the text ('' when they stayed). */
  words: string;
  label: string;
}

/** A time as it was written on a Node: enough to put its hour into the Daywheel and to take both back. */
export interface WrittenTime extends TypedTime {
  id: string;
  /** The Node's title as written. */
  title: string;
  before: When | null;
  words: string;
}

const two = (n: number): string => String(n).padStart(2, '0');

/** "Fri 25 Dec", "Fri 25 Dec, 15:30". */
export const timeLabel = (time: TypedTime, today: string): string =>
  `${whenLabel(time.when, today)}${time.hour ? `, ${two(time.hour.hour)}:${two(time.hour.minute)}` : ''}`;

/**
 * The time the words ending at [caret] of [line] (a title's first line) say, on day [today]; null when the words just
 * typed say none. [clock]: the Daywheel's, where a typed hour can go into it; without it words with an hour are not
 * offered. [plain]: stretches not to read (code, a link's words).
 */
export function offerAt(line: string, caret: number, today: string, clock?: Clock, plain: readonly Words[] = []): TimeOffer | null {
  const found = readWhen(line, today, plain, clock);
  if (!found || found.words.to !== caret || (found.hour && !clock)) return null;
  const { when, hour, words } = found;
  // Without a clock an hour with no day says nothing. (The "x" is a name: words with none are no task.)
  const alone = !!hour && !readWhen(`x ${line.slice(words.from, words.to)}`, today);
  return { when, hour, start: words.from, end: words.to, cut: found.keep ? null : cutOf(line, words), label: timeLabel({ when, hour }, today), alone, today };
}

/** [offer] on top of the time taken before in the same text: an hour alone is on that day, a day alone keeps that hour. */
export function over(offer: TimeOffer, earlier: TakenTime | undefined): TimeOffer {
  if (!earlier) return offer;
  const when = offer.alone && 'start' in earlier.when ? earlier.when : offer.when;
  const hour = 'start' in when ? offer.hour ?? earlier.hour : null;
  return { ...offer, when, hour, label: timeLabel({ when, hour }, offer.today) };
}

/** [offer], an [over] one, as taken from [line]; the words of an [earlier] one are kept with its own. */
export function takeTime(offer: TimeOffer, line: string, earlier: TakenTime | undefined): TakenTime {
  const words = [earlier?.words, offer.cut ? line.slice(offer.start, offer.end) : ''].filter(Boolean).join(' ');
  return { when: offer.when, hour: offer.hour, label: offer.label, words };
}

/** [title] with [words] put back at the end of its first line. */
function withWords(title: string, words: string): string {
  if (!words) return title;
  const [first, ...rest] = title.split('\n');
  return [first ? `${first} ${words}` : words, ...rest].join('\n');
}

/**
 * Gives Node [t] the time [time] taken while its text was typed. Null when it can take no time ([takes] false: under a
 * Reference Node; whenmarks.ts takesWhen): the words go back into the title, so nothing typed is lost.
 */
export function writeTime(t: RawTopic, time: TakenTime, takes: boolean): WrittenTime | null {
  if (!takes) {
    if (time.words) t.title = withWords(t.title ?? '', time.words);
    return null;
  }
  const before = whenOf(t);
  setWhen(t, time.when);
  return { id: t.id, title: t.title ?? '', when: time.when, hour: time.hour, before, words: time.words };
}

/** Takes [written] back off Node [t] (the notice's Undo): its time of before, the words in its title. False, and nothing changes, when it was changed since. */
export function takeBackTime(t: RawTopic, written: WrittenTime): boolean {
  if ((t.title ?? '') !== written.title || !sameWhen(whenOf(t), written.when)) return false;
  setWhen(t, written.before);
  t.title = withWords(written.title, written.words);
  return true;
}
