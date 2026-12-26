// What the Share window and Settings say (docs/design/share-link.md §9.5): what goes along and what stays, how much was
// changed since, when it was sent, and why something did not work. Only calculates.

import { formatSize } from '../attach/store';
import { addDays, dayOf, monthShort } from '../core/days';
import { foldedOf } from '../frame';
import type { ShareCopy } from '../share/copy';
import { LIMITS, type Why } from '../share/wire';
import { CHILD_LISTS, type RawTopic, childrenIn } from '../xmind';
import type { Changes } from './changes';
import { type Choice, type Made, tooLarge } from './make';

export interface Line { name: string; detail: string }
export interface Told { goes: Line[]; stays: Line[]; /** Goes along, and is not in sight here; '' when there is none. */ hidden: string }

const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;

/** What only the screen knows of the space: [hidden]: the Nodes that Hide Done and the filters hide in this tab; [elsewhere]: the Sprint cards that live in files behind doors. */
export interface Seen { hidden: ReadonlySet<string>; elsewhere: number }

/** A row of the window with a box to tick. [can]: it can be changed. */
export interface Ticked extends Choice { name: string; detail: string; on: boolean; can: boolean }

/** The files and the files behind doors of [made], each with whether it goes; [over]: said when together they are too much. */
export function ticksOf(made: Pick<Made, 'files' | 'picks'>): { rows: Ticked[]; over: string } {
  const files = new Map<string, Ticked>();
  let sum = 0;
  // Named as the owner knows them (in the copy a name may be made up); by the whole path where two are called the same.
  const named = (paths: readonly string[]): ((path: string) => string) => {
    const base = (p: string): string => p.slice(p.lastIndexOf('/') + 1), all = [...new Set(paths)].map(base);
    return (p) => (all.indexOf(base(p)) === all.lastIndexOf(base(p)) ? base(p) : p);
  };
  const fileName = named(made.files.map((f) => f.path));
  for (const f of made.files) {
    if (files.has(f.path)) continue;
    const can = !tooLarge(f.size), on = !f.off;
    if (on) sum += f.size;
    files.set(f.path, { kind: 'file', key: f.path, size: f.size, name: fileName(f.path), on, can, detail: can ? formatSize(f.size) : `${formatSize(f.size)}, too big to send (${mb(LIMITS.file)} at most): only its name and size go` });
  }
  const titles = made.picks.map((d) => d.title);
  const doors = made.picks.map((d): Ticked => ({
    kind: 'door', key: d.id, file: d.file, gone: d.gone, name: titles.indexOf(d.title) === titles.lastIndexOf(d.title) ? d.title : `${d.title} (${d.file})`, on: d.on, can: d.found,
    detail: !d.found ? 'its file is not found: only its name goes' : d.on ? 'the file behind this door goes, all of it' : 'a door: only its name goes',
  }));
  return { rows: [...files.values(), ...doors], over: sum > LIMITS.space ? `The files are more than ${mb(LIMITS.space)} together, which is too much to share. Untick some.` : '' };
}

/** What the window lists for [made], beside the boxes to tick. */
export function toldOf(made: Pick<ShareCopy, 'copy' | 'pictures' | 'report'>, seen: Seen): Told {
  const r = made.report, out = new Set<string>();
  let nodes = 0;
  const walk = (t: RawTopic, away: boolean, shut: ReadonlySet<string>): void => {
    nodes++;
    if (away || seen.hidden.has(t.id)) out.add(t.id);
    for (const list of CHILD_LISTS) for (const c of childrenIn(t, list)) walk(c, away || t.branch === 'folded' || shut.has(c.id), shut);
  };
  const { rootTopic } = made.copy.sheet;
  // (A folded boundary puts away floating things only: they hang from the central Node.)
  for (const root of [rootTopic, ...(made.copy.behind ?? []).map((b) => b.sheet.rootTopic)]) walk(root, false, new Set(childrenIn(root, 'detached').flatMap((t) => foldedOf(t) ?? [])));
  const goes: Line[] = [{ name: 'Nodes and notes', detail: String(nodes) }];
  if (made.pictures.length > 0) goes.push({ name: 'Pictures', detail: `${made.pictures.length}, without the place they were taken` });
  if (r.notes.length > 0) goes.push({ name: 'Markdown files shown here', detail: r.notes.join(', ') });
  const stays: Line[] = [];
  const say = (n: number, name: string, detail: string): void => { if (n > 0) stays.push({ name, detail: n === 1 ? detail : `${n}, ${detail}` }); };
  say(seen.elsewhere, 'Sprint cards from other files', 'not shown');
  say(r.daywheels, 'Daywheel', 'a grey box is shown');
  say(r.links, 'Links to your notes and files', 'only their words go');
  say(r.lines, 'Connectors to what stays', 'not shown');
  say(r.endedSprints, 'Ended Sprints', 'not shown');
  say(r.views, 'Views of what stays', 'not shown');
  say(r.missing, 'Files that are missing here', 'only their names go');
  say(r.otherSheets, 'Other sheets from XMind', 'not shown');
  const n = out.size + r.hiddenReference;
  return { goes, stays, hidden: n === 0 ? '' : `Friends will also see ${many(n, 'Node')} that you have folded or hidden.` };
}

/** "1 new Node, 2 changed"; '' for none. */
export function changeWords(c: Changes): string {
  if (c.other) return 'the order, a line or a file';
  const out: string[] = [];
  if (c.added > 0) out.push(`${c.added} new`);
  if (c.changed > 0) out.push(`${c.changed} changed`);
  if (c.removed > 0) out.push(`${c.removed} deleted`);
  if (out.length > 0) out[0] = out[0].replace(/^(\S+ \S+)/, `$1 ${/^1 /.test(out[0]) ? 'Node' : 'Nodes'}`);
  return out.join(', ');
}

/** "today, 21:40", by this device's clock; '' for what is no time. */
export function whenWords(iso: string, now: Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = dayOf(d), today = dayOf(now), [y, m, n] = day.split('-').map(Number);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${day === today ? 'today' : day === addDays(today, -1) ? 'yesterday' : `${n} ${monthShort(m)} ${y}`}, ${time}`;
}

const mb = (n: number): string => (n >= 1e9 ? `${n / 1e9} GB` : `${n / 1e6} MB`);

/** One sentence on why it did not work. [doing]: what was tried; a stop that failed has to say that friends can still look. */
export function troubleWords(why: Why, doing: 'look' | 'send' | 'stop'): string {
  const words = ((): string => {
    switch (why) {
      case 'offline': return 'No connection to the server.';
      case 'quota': return 'The free server takes no more today. Try again tomorrow.';
      case 'full': return `There is no room left for it (${mb(LIMITS.all)} for all shared spaces). Stop sharing one first.`;
      case 'too-big': return `It is too big to share: ${mb(LIMITS.file)} for one picture or file, ${mb(LIMITS.space)} for a space. Untick a file.`;
      case 'denied': return 'The server belongs to another setup code. Check the address and the code in Settings.';
      case 'not-set-up': return 'There is no share server at this address, or it does not know your server lock yet. Check Settings.';
      case 'old-page': return 'The page your friends open is still an older Forma. It is renewed a few minutes after each release: try again then.';
      case 'old-forma': return 'This Forma is older than what is on the server. Update Forma first.';
      case 'changed': case 'newer': return 'Another device sent this space just now. Try again.';
      case 'gone': return 'It is not shared any more: another device stopped it.';
      case 'empty': case 'broken': return 'What is on the server cannot be read with this setup code.';
      case 'server': return 'The server gave an answer nobody expected. Try again in a moment.';
    }
  })();
  return doing === 'stop' ? `Not stopped: friends can still look. ${words}` : doing === 'send' && why === 'offline' ? `${words} Friends see what they saw before.` : words;
}
