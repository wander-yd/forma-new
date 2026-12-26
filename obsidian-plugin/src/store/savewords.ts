// What the person is told about saving: which side of a merge was kept and where the other one is, and an .md that could
// not be written. Words only: when they are said is decided by store/incoming.ts and store/docsaver.ts.

import { nameOf } from './mapcopy';
import { type CopyMerged, said } from './mdcopy';
import type { NotWritten } from './mapdocs';
import { ofOneSide, type Clash, type Side } from './merge';

/** The .md [f] could not be written: its text is kept in the map file [map]. */
export const notWritten = (f: NotWritten, map: string): string => (f.why === 'missing'
  ? `${nameOf(f.doc.file)} is not there, so what was changed in it is kept in ${map} until it is back.`
  : `${nameOf(f.doc.file)} could not be written. What was changed in it is kept in ${map} and written when it can be.`);

/** The notes of the Nodes [titles] have no place in the .md [file]: they stay in the map file [map]. */
export function onlyInMap(titles: string[], file: string, map: string): string {
  const named = [...new Set(titles.map((t) => t.split('\n')[0].trim()).filter((t) => t))], one = titles.length === 1;
  const whose = named.length === 0 ? '' : ` of ${someTitles(named)}`;
  return `Markdown has no place for the ${one ? 'note' : 'notes'}${whose} in ${nameOf(file)}, so ${one ? 'it stays' : 'they stay'} in ${nameOf(map)}.`;
}

/** The copies a merge kept, by side: the vault path of each. */
export type Copies = { mine?: string; theirs?: string };

/** Up to three titles in quotes ("A", "B", "C" and 2 more). */
const someTitles = (named: string[]): string =>
  `${named.slice(0, 3).map((t) => `"${t}"`).join(', ')}${named.length > 3 ? ` and ${named.length - 3} more` : ''}`;

/**
 * The end of a merge message: which Nodes both sides changed, which side was kept there, where the other one is; and
 * which changes were left out because their Nodes are in a door's file now (X3), or were taken out of an .md, and where
 * that side is kept; which .md files are not shown any more.
 */
export function clashNote(clashes: Clash[], copies: Copies, later: Side): string {
  let out = '';
  const both = clashes.filter((c) => !ofOneSide(c));
  const loser = copies[later === 'mine' ? 'theirs' : 'mine'];
  if (both.length && loser) {
    const named = [...new Set(both.map((c) => c.title).filter((t) => t))];
    const what = named.length ? `Both changed ${someTitles(named)}` : 'Some things were changed on both';
    out += ` ${what}: the ${later === 'mine' ? 'version from here' : 'other version'} is kept (it was changed last); the other is in ${nameOf(loser)}.`;
  }
  for (const side of ['mine', 'theirs'] as const) {
    const moved = clashes.filter((c) => c.what === 'moved' && c.side === side);
    const copy = copies[side];
    if (!moved.length || !copy) continue;
    const named = [...new Set(moved.map((c) => c.title).filter((t) => t))];
    const files = [...new Set(moved.map((c) => c.file).filter((f): f is string => !!f))];
    const where = files.length === 1 ? ` now in ${nameOf(files[0])}` : ' now in their own files';
    const what = named.length ? `${someTitles(named)} ${named.length === 1 ? 'is' : 'are'}${where}` : `Some Nodes are${where}`;
    out += ` ${what} (moved out of this map), so the change ${side === 'mine' ? 'made here' : 'from the other version'} is not merged in; that version is in ${nameOf(copy)}.`;
  }
  for (const c of clashes) {
    if (c.what === 'shown' && copies[c.side!]) {
      out += ` ${nameOf(c.file!)} is shown another way on the two, so what was changed on ${c.title ? `"${c.title}"` : 'it'} ${c.side === 'mine' ? 'here' : 'in the other version'} is not merged in; that version is in ${nameOf(copies[c.side!]!)}.`;
    }
    if (c.what === 'taken' && copies[c.side!]) {
      out += ` ${c.title ? `"${c.title}"` : 'A card'} was moved out of ${nameOf(c.file!)} on one of the devices, so what was changed on it ${c.side === 'mine' ? 'here' : 'in the other version'} is not merged in; that version is in ${nameOf(copies[c.side!]!)}.`;
    }
    if (c.what !== 'unfiled') continue;
    const copy = copies[c.side!];
    out += ` ${nameOf(c.file!)} is not shown any more: its words are Nodes of the map now, on one of the devices.${copy ? ` The version with the file is in ${nameOf(copy)}.` : ''}`;
  }
  return out;
}

/**
 * Syncthing's conflict copy [copy] of the .md [file] was merged into it: what came of it ([r]), where a text that is not
 * whole in it is kept ([kept]), and whether the copy went to the trash ([gone]).
 */
export function copyNote(copy: string, file: string, r: CopyMerged, kept: Copies, gone: boolean): string {
  const first = `${copy} (Syncthing's conflict copy of ${file}) is merged in${gone ? ' and moved to the trash' : '; it can be deleted'}.`;
  const lost = [...new Set([...r.lost.copy, ...r.lost.file].map(said))];
  const texts = [kept.theirs, kept.mine].filter((p) => p !== undefined).map(nameOf);
  const what = r.clash ? ' Both devices changed the same lines, and the later version is there.' : '';
  const not = lost.length > 0 ? ` Not in it, since the other device changed or deleted it: ${someTitles(lost)}.` : '';
  const stays = r.stays.length > 0 ? ` Only one of the two still had ${someTitles(r.stays)}: that stays, so delete it again if it was deleted.` : '';
  return `${first}${what}${not}${texts.length > 0 ? ` The other text is kept in ${texts.join(' and ')}.` : ''}${stays}`;
}

/** The conflict copy [copy] of Syncthing waits, since [file] cannot be written. */
export const copyWaits = (copy: string, file: string): string => `${copy} (Syncthing's conflict copy of ${file}) is not merged in yet, since ${file} could not be written. It is tried again.`;
