// What Settings says of the calendars (docs/design/google-calendar.md, C4). Only calculates. No address is ever said.
import { addDays, dayOf, monthShort } from '../core/days';
import type { CalendarState, Refused } from './source';

const clock = (d: Date): string => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** "14:32", "yesterday 18:20", "3 Dec 18:20": a moment of the past, as it is said on [now]. */
export function atWords(ms: number, now: Date): string {
  const d = new Date(ms), day = dayOf(d), today = dayOf(now);
  if (day === today) return clock(d);
  return `${day === addDays(today, -1) ? 'yesterday' : `${d.getDate()} ${monthShort(d.getMonth() + 1)}${d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`}`} ${clock(d)}`;
}

/** "just now", "5 minutes ago", and after an hour when it was. */
export function agoWords(ms: number, now: Date): string {
  const minutes = Math.floor((now.getTime() - ms) / 60_000);
  if (minutes >= 0 && minutes < 1) return 'just now';
  return minutes >= 0 && minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'} ago` : `at ${atWords(ms, now)}`;
}

/** The line under a calendar's name. */
export function stateWords(c: CalendarState, now: Date): string {
  const since = c.readAt ? ` since ${atWords(c.readAt, now)}. Showing what was read then.` : '.';
  if (c.lost) return 'Its address is not on this device any more. Paste it again.';
  if (!c.on) return 'Off: not shown and not read.';
  if (c.reading && !c.readAt) return 'Reading…';
  if (c.trouble === 'unreached') return `Not reached${since}`;
  if (c.trouble === 'address') return `Google does not know this address any more. Paste the new one.${c.readAt ? ` Showing what was read ${agoWords(c.readAt, now)}.` : ''}`;
  if (c.trouble) return `What came was not a calendar.${c.readAt ? ` Showing what was read ${agoWords(c.readAt, now)}.` : ''}`;
  if (!c.readAt) return 'Not read yet.';
  return [
    c.reading ? 'Reading…' : `Read ${agoWords(c.readAt, now)}`,
    `${c.events} event${c.events === 1 ? '' : 's'}`,
    ...(c.unread ? [`${c.unread} could not be read`] : []),
    ...(c.changedAt ? [`last change seen ${atWords(c.changedAt, now)}`] : []),
  ].join(' · ');
}

export const WHERE = 'On a computer: Google Calendar, Settings, the calendar, Integrate calendar, Secret address in iCal format.';

/** Why nothing was added or changed. */
export function refusedWords(why: Refused): string {
  switch (why) {
    case 'no-address': return `This is not the address of a Google calendar. ${WHERE}`;
    case 'code': return 'Not all of the text from the other device is there. Copy it again.';
    case 'already': return 'It is here already.';
    case 'unreached': return 'Google was not reached. Try again when there is a network.';
    case 'address': return 'Google does not know this address. Copy it again, whole.';
    case 'no-calendar': return 'What came from this address is not a calendar. Copy it again.';
    case 'store': return 'Obsidian could not keep the address on this device, so nothing was changed.';
    case 'lost': return 'The addresses of these calendars are not on this device any more. Paste them again first.';
    case 'shelf': return 'What Forma keeps of your calendars on this device could not be opened. Try again, or restart Obsidian.';
  }
}
