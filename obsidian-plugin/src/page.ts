// A Forma space as a page (docs/design/page-space.md, PG1): like a OneNote page, a title at the top left with the date
// the page was made under it, and everything else placed freely. The file keeps XMind's one root topic: on a page it is
// the page itself (its title is the page title, its floating children are what is on the page), marked with
// `formaPage: { created }`. A map without the mark (every file made before PG1, every .xmind) is a mind map with a
// central Node and is opened, drawn and saved as it always was. Only calculates.

import type { RawTopic } from './xmind';

/** The field on the root topic that makes the space a page. */
export const PAGE_KEY = 'formaPage';

/** What the page mark holds: when the page was made (an ISO time; '' when the file has none that can be read). */
export interface PageMark { created: string }

/** The page mark of [root], or null for a mind map (no mark, or one that is not an object). */
export function pageOf(root: RawTopic | null | undefined): PageMark | null {
  const p = root?.[PAGE_KEY];
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const c = (p as { created?: unknown }).created;
  return { created: typeof c === 'string' ? c : '' };
}

/** Is the space of [root] a page (and not a mind map with a central Node)? */
export function isPage(root: RawTopic | null | undefined): boolean {
  return pageOf(root) !== null;
}

/** The mark a new page is made with: made now. */
export function newPageMark(now: Date): PageMark {
  return { created: now.toISOString() };
}

/**
 * The line under the title: the date and time the page was made, in the words of the app's language ([locale]; the
 * system's when left out), as OneNote writes it ("Friday, 18 December 2026 21:15"). Empty when [created] is no time.
 */
export function createdLabel(created: string, locale?: string, timeZone?: string): string {
  if (!created) return '';
  const at = new Date(created);
  if (Number.isNaN(at.getTime())) return '';
  try {
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'full', ...(timeZone ? { timeZone } : {}) }).format(at);
    const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short', ...(timeZone ? { timeZone } : {}) }).format(at);
    return `${date}   ${time}`;
  } catch {
    return at.toISOString().slice(0, 16).replace('T', ' ');
  }
}

/** What an empty page title shows in grey: the file's name without its folder and extension ("Untitled 3"). */
export function pageHint(path: string | null | undefined): string {
  const name = (path ?? '').split('/').pop() ?? '';
  const bare = name.replace(/\.[^.]+$/, '');
  return bare || 'Untitled';
}
