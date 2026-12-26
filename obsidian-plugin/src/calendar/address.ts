// The secret address of a calendar (docs/design/google-calendar.md, C4), and the text that carries every one of them to
// another device. Whoever has an address sees that calendar: neither of them may get into a message, a log or a file.

/** The only place Forma reads a calendar from. */
const HOST = 'https://calendar.google.com', FOLDER = '/calendar/ical/';

/** The address in what was pasted; null when it is not one of a Google calendar in iCal format. */
export function readAddress(text: string): string | null {
  try {
    const u = new URL(text.replace(/\s+/g, ''));
    if (u.origin !== HOST || u.username || u.password || !u.pathname.startsWith(FOLDER) || !/\.ics$/i.test(u.pathname)) return null;
    // (Written one way: some apps show the "%40" of a mail address as "@".)
    return HOST + u.pathname.split('/').map((part) => encodeURIComponent(decodeURIComponent(part))).join('/');
  } catch { return null; }
}

/** Which calendar an address is of: the same after Google gave it a new secret. (Often a mail address, so it stays on the device too.) */
export const calendarOf = (address: string): string => new URL(address).pathname.slice(FOLDER.length).split('/')[0].toLowerCase();

/** The address without a secret: of a calendar that everybody may see, or its free and busy times only. */
export const isPublic = (address: string): boolean => /^[^/]*\/public\//.test(address.slice((HOST + FOLDER).length));

/** The colours calendars get, in this order. */
export const CALENDAR_COLOURS: readonly string[] = ['#4a80d9', '#2f9e77', '#b0852f', '#9b5fc0', '#c9584c', '#6b7685'];
/** The first colour that none of [used] has (all taken: from the start again). */
export const nextColour = (used: readonly string[]): string => CALENDAR_COLOURS.find((c) => !used.includes(c)) ?? CALENDAR_COLOURS[used.length % CALENDAR_COLOURS.length];

export interface Carried { address: string; name: string; colour: string; on: boolean }

/** Before the text for another device, so that it is not taken for something else. */
const CODE = 'forma-calendars-';
export const isCode = (text: string): boolean => text.trimStart().startsWith(CODE);

/** One word without marks that a chat or a password manager would change. */
export function writeCode(calendars: readonly Carried[]): string {
  const bytes = new TextEncoder().encode(JSON.stringify(calendars.map((c) => [c.address, c.name, c.colour, c.on ? 1 : 0])));
  return CODE + btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The calendars in it; null when it is not all there. */
export function readCode(text: string): Carried[] | null {
  const t = text.replace(/\s+/g, '');
  if (!t.startsWith(CODE)) return null;
  try {
    const bytes = Uint8Array.from(atob(t.slice(CODE.length).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const list: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(list)) return null;
    const out = list.map((one: unknown): Carried | null => {
      if (!Array.isArray(one)) return null;
      const [a, name, colour, on] = one as unknown[], address = typeof a === 'string' ? readAddress(a) : null;
      return address === null ? null : { address, name: typeof name === 'string' ? name : '', colour: isColour(colour) ? colour : '', on: on !== 0 };
    });
    return out.length && out.every((c) => c !== null) ? out : null;
  } catch { return null; }
}

export const isColour = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
