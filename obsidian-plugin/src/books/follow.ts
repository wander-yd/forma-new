// Which place a book opens at, and what is only offered (docs/design/read-books.md §5, "兩邊照同一套規則"): the newest
// reading counts, not the furthest one, and a book that is open never moves by itself. Only calculates.

import { dayOf, daysBetween } from '../core/days';
import { type Chapter, type Place, lastChapter, percentAt, readTo } from './percent';
import { type Progress, placeOf } from './progressfile';

/** Where this device was in a book when a page was last turned here ([at], ms; 0: not known, the clock was wrong), and whether that was its last page (missing: kept by a Forma that did not ask). Kept on the device; what others see of it is ownprogress.ts. */
export interface OwnPlace { href: string; spine: number; progression: number; at: number; finished?: boolean }
/** Where the device keeps it: this, then the book's md5. */
export const PLACE_KEY = 'forma-book:';

/** A clock that was set right by a little is no wrong clock (ms). */
export const CLOCK_SLACK = 5 * 60 * 1000;

/** The place as the device kept it; null when it kept none, or not one that can be read. */
export function parseOwn(kept: string | null | undefined, now: number): OwnPlace | null {
  try {
    const v = JSON.parse(kept ?? '') as Partial<OwnPlace>;
    return typeof v.href === 'string' && typeof v.spine === 'number' && typeof v.progression === 'number' && typeof v.at === 'number'
      // (Read in a time to come: the clock was wrong. Any other device then counts as later, and Back leads here.)
      ? trusted({ href: v.href, spine: v.spine, progression: v.progression, at: v.at, ...(typeof v.finished === 'boolean' ? { finished: v.finished } : {}) }, now) : null;
  } catch { return null; }
}

/** [own] as far as its time can be true: one of a time to come is of a clock that was wrong. */
export const trusted = (own: OwnPlace, now: number): OwnPlace => (own.at > now + CLOCK_SLACK ? { ...own, at: 0 } : own);

/** A reading of another device, as a place in this copy of the book. */
export interface Offer {
  place: Place;
  /** As that device says it: 0 to 100. */
  percent: number;
  /** When a page was last turned there (ms). */
  at: number;
  /** It was read to the end there, and that is where it is now (a phone also lets a person say so, wherever the book is). */
  finished: boolean;
  /** What it calls itself, or what its file is from. */
  from: string;
  /** Which reading this is: the same one is offered once while a book is open. */
  key: string;
}

export interface Opening {
  place: Place;
  /** The book was opened at another device's place: [back] is where this one was. */
  went: { offer: Offer; back: Place } | null;
  /** Not gone to, only offered. */
  ask: Offer | null;
}

/** Characters that two places may be apart and still count as the same one (a page or so). */
const SAME = 400;

const firstOf = (chapters: Chapter[]): number => Math.max(0, chapters.findIndex((c) => c.linear));

export const startOf = (chapters: Chapter[]): Place => ({ chapter: firstOf(chapters), at: 0 });

export const samePlace = (chapters: Chapter[], a: Place, b: Place): boolean => {
  const chars = chapters[a.chapter]?.chars ?? 0, apart = Math.abs(a.at - b.at);
  // (Pictures have no characters to be apart.)
  return a.chapter === b.chapter && (chars === 0 ? apart < 0.02 : apart * chars < SAME);
};

const isForma = (p: Progress): boolean => /^progress-forma-/i.test(p.file);

/** Whether [place], where [p] says the book is finished, can be its last page, or comes after it. */
function atItsEnd(chapters: Chapter[], place: Place, p: Progress): boolean {
  const last = lastChapter(chapters), read = chapters[place.chapter]?.chars ? readTo(chapters, place) ?? place.at : place.at;
  // (Forma says it on the last page only. A short page after what others take for the last chapter does not make it unread.)
  return place.chapter > last || (place.chapter === last && isForma(p)) || (read >= 0.95 && (place.chapter === last || chapters[place.chapter].chars > 0));
}

/** The place [own] means, in this copy of the book. */
export function ownPlace(chapters: Chapter[], own: OwnPlace): Place {
  return placeOf(chapters, { md5: '', title: '', author: null, percent: 0, fraction: null, at: own.at, finished: false, href: own.href, spine: own.spine, progression: own.progression, file: '', device: null });
}

export const ownAt = (chapters: Chapter[], place: Place, at: number): OwnPlace =>
  ({ href: chapters[place.chapter]?.path ?? '', spine: chapters[place.chapter]?.spine ?? 1, progression: place.at, at });

const fromOf = (p: Progress): string => p.device ?? (isForma(p) ? 'another computer' : 'the phone');

export function offerOf(chapters: Chapter[], p: Progress): Offer {
  const place = placeOf(chapters, p);
  return { place, percent: p.percent, at: p.at, finished: p.finished && atItsEnd(chapters, place, p), from: fromOf(p), key: [p.file, p.href, p.spine, p.progression, p.percent].join('|') };
}

/** What to open at. [others]: the readings of this book, the newest first (progressfile.ts). */
export function onOpen(chapters: Chapter[], own: OwnPlace | null, others: Progress[]): Opening {
  const mine = own ? ownPlace(chapters, own) : startOf(chapters);
  const stay: Opening = { place: mine, went: null, ask: null };
  const newest = others[0];
  if (!newest || (own && newest.at <= own.at)) return stay;
  const offer = offerOf(chapters, newest);
  if (samePlace(chapters, offer.place, mine)) return stay;
  // (The Reading app saves the first page with the time of now when a book is opened there for the first time: a place
  // at the very start is only offered, so that a look on the phone does not take the computer back to page one.)
  if (offer.place.chapter === firstOf(chapters) && offer.place.at < 0.01) return { place: mine, went: null, ask: offer };
  return { place: offer.place, went: { offer, back: mine }, ask: null };
}

/** A book that is open at [here]: a reading of another device to offer, or null. [told]: the keys already offered or gone to. */
export function whileOpen(chapters: Chapter[], own: OwnPlace | null, here: Place, others: Progress[], told: ReadonlySet<string>): Offer | null {
  const newest = others[0];
  if (!newest || (own && newest.at <= own.at)) return null;
  const offer = offerOf(chapters, newest);
  return told.has(offer.key) || samePlace(chapters, offer.place, here) ? null : offer;
}

/** Whether another device read the book to its end since, on the page that is shown [here]: then there is nothing to go to, but it is read. */
export function finishedThere(chapters: Chapter[], own: OwnPlace | null, here: Place, others: Progress[]): boolean {
  const newest = others[0], offer = newest && newest.at > (own?.at ?? -Infinity) ? offerOf(chapters, newest) : null;
  return !!offer?.finished && samePlace(chapters, offer.place, here);
}

/** The percent of [place] as words; '' for a book with nothing to count. */
export function percentWords(chapters: Chapter[], place: Place): string {
  const p = percentAt(chapters, place);
  return p === null ? '' : `${p}%`;
}

export const canCount = (chapters: Chapter[]): boolean => readTo(chapters, startOf(chapters)) !== null;

/** How long ago [at] was, in words. */
export function ago(at: number, now: number): string {
  const min = Math.floor((now - at) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const days = daysBetween(dayOf(new Date(at)), dayOf(new Date(now)));
  if (days === 0 || min < 6 * 60) return `${Math.floor(min / 60)} h ago`;
  if (days === 1) return 'yesterday';
  return days < 30 ? `${days} days ago` : dayOf(new Date(at));
}
