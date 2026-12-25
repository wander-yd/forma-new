// What the friend's page says (docs/design/share-link.md §9.4): why a link shows no space, the date in its head, the
// name its map goes by. No page here, so a test can check it.

import { readLink } from '../../src/share/seal';
import type { Why } from '../../src/share/wire';

/** Why there is nothing to show. 'cut': a part of the link is missing. 'nothing': this is not a link to a space. */
export type Trouble = Why | 'cut' | 'nothing';
export interface Message { head: string; words: string; button: 'Try again' | 'Reload' | null }

const message = (head: string, words: string, button: Message['button'] = null): Message => ({ head, words, button });

export function messageOf(why: Trouble): Message {
  switch (why) {
    case 'gone': case 'empty': return message('This link has stopped', 'Ask the person who sent it for a new one.');
    case 'broken': return message('This link does not open', 'It may have been changed on the way. Ask the person who sent it to send it again.');
    case 'cut': return message('This link is not complete', 'A part of it was cut off. Copy the whole link and open it in your browser.');
    case 'nothing': return message('Nothing to see here', 'Open the whole link that was sent to you.');
    case 'offline': return message('No connection', 'Check the network, then try again.', 'Try again');
    case 'quota': return message('Too many visits today', 'This free server takes no more today. Try again tomorrow.', 'Try again');
    case 'old-forma': return message('This page is out of date', 'Reload to get the new one.', 'Reload');
    default: return message('Could not open this', 'Try again in a moment.', 'Try again');
  }
}

/** "24 Dec 2026", by this device's own clock; '' for what is no date. */
export function dayOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** What the address of this page says: the share and its key, or why there is none. */
export function linkIn(href: string): ReturnType<typeof readLink> | 'cut' | 'nothing' {
  return readLink(href) ?? (/^https?:\/\/[^/?#]+\/s\/[^/?#]/.test(href) ? 'cut' : 'nothing');
}

/** The file name the map goes by on this page: a page space shows it as its title. */
export function mapName(title: string): string {
  const name = title.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120).trim();
  return `${name || 'Shared'}.forma`;
}
