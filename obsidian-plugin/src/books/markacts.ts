// What the person does to highlights in the reader, each with its way back (Ctrl+Z), and what the Highlights list says of
// them (docs/design/read-highlights.md §2, §10). Only calculates; the page is marktools.ts.

import { dayOf, daysBetween } from '../core/days';
import type { MarkColour, MarkPlace, ShownMark } from './marks';
import { type Passage, compareSpots } from './markplace';
import type { BookMarks } from './ownmarks';

export type Shown = ShownMark<Passage>;
interface Look { colour?: MarkColour; note?: string }
/** A highlight that was made (its id), or one as it was before and what to put back of it ('all': it was deleted). */
type Done = { made: string } | { was: Shown; back: Look | 'all' };

export class MarkActs {
  private readonly done: Done[] = [];

  constructor(private readonly marks: BookMarks) {}

  /** The highlight that has [id], however many devices marked its words. */
  byId(id: string): Shown | undefined {
    return this.marks.list().find((s) => s.marks.some((m) => m.id === id));
  }

  /** The highlight on exactly the words of [at]. */
  atPlace(at: Passage): Shown | undefined {
    return this.marks.list().find((s) => s.place && s.place.chapter === at.chapter && compareSpots(s.place.from, at.from) === 0 && compareSpots(s.place.to, at.to) === 0);
  }

  /** Marks words; where they are marked already, that highlight gets the colour (and the note, when there is one). The id of the highlight on them now. */
  mark(place: MarkPlace, colour: MarkColour, note: string, chapter: string | null): string {
    const was = this.marks.add(place, { colour, note, chapter });
    if (typeof was === 'string') { this.done.push({ made: was }); return was; }
    const back: Look = {};
    if (was.colour !== colour) back.colour = was.colour;
    if (note !== '' && was.note !== note) back.note = was.note;
    if (Object.keys(back).length > 0) this.done.push({ was, back });
    return was.mark.id;
  }

  change(shown: Shown, to: Look): void {
    const back: Look = {}, differs: Look = {};
    if (to.colour !== undefined && to.colour !== shown.colour) { differs.colour = to.colour; back.colour = shown.colour; }
    if (to.note !== undefined && to.note !== shown.note) { differs.note = to.note; back.note = shown.note; }
    if (Object.keys(differs).length === 0) return;
    this.marks.change(shown, differs);
    this.done.push({ was: shown, back });
  }

  remove(shown: Shown): void {
    this.marks.change(shown, { deleted: true });
    this.done.push({ was: shown, back: 'all' });
  }

  /** Takes back the last of these. False when there is nothing. */
  undo(): boolean {
    const last = this.done.pop();
    if (!last) return false;
    if ('made' in last) {
      const now = this.byId(last.made);
      if (now) this.marks.change(now, { deleted: true });
    } else if (last.back === 'all') this.marks.putBack(last.was);
    // (Not the whole old version: what another device wrote since stays.)
    else this.marks.change(last.was, last.back);
    return true;
  }
}

/** When a highlight was made: "today", "yesterday", "Dec 24", "Dec 24, 2025". */
export function madeOn(at: number, now: number): string {
  const then = new Date(at), days = daysBetween(dayOf(then), dayOf(new Date(now)));
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  const day = `${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[then.getMonth()]} ${then.getDate()}`;
  return then.getFullYear() === new Date(now).getFullYear() ? day : `${day}, ${then.getFullYear()}`;
}

/** The line under a highlight in the list. [here]: what this device calls itself, which is not said. */
export function madeWords(shown: Pick<Shown, 'device' | 'made'>, here: string | null, now: number): string {
  return [shown.device === here ? null : shown.device, madeOn(shown.made, now)].filter(Boolean).join(' · ');
}

export const NOT_FOUND = 'Not found in this book';

/** The highlights of [list] (in the order of the book) under the names of their chapters; those that are not found, together at the end. */
export function byChapter(list: Shown[], nameOf: (chapter: number) => string): { name: string; found: boolean; marks: Shown[] }[] {
  const out: { name: string; found: boolean; marks: Shown[] }[] = [];
  for (const s of list) {
    const found = s.place !== null, name = s.place ? nameOf(s.place.chapter) : NOT_FOUND;
    const last = out[out.length - 1];
    if (last && last.name === name && last.found === found) last.marks.push(s);
    else out.push({ name, found, marks: [s] });
  }
  return out;
}
