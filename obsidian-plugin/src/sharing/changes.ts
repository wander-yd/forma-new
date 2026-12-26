// What of a shared space friends have not seen yet (docs/design/share-link.md §9.5). For the copy that was sent last this
// device keeps a short print of every Node, no words: comparing it with the copy as it would be made now says how many
// are new, changed or gone, without asking the server. Only calculates.
//
// Folding a branch is no change to tell of (it goes along with the next Update). Nor is another number of a picture's
// name: the pictures are numbered in the order they come, so a new one would change the words of those after it.

import type { RawTopic } from '../xmind';
import { childrenIn, CHILD_LISTS } from '../xmind';
import type { CleanCopy } from '../share/copy';
import { hashKey } from '../store/devicesizes';

export interface Print {
  /** Of the whole copy. */
  all: string;
  /** Of every Node, one after the other: [ID] letters for its id, [OWN] for what it holds and where it hangs. */
  nodes: string;
  /**
   * Of the pictures of every Node that has some, as [nodes]: which ones they are. In the copy they have a number for a
   * name, so another picture of the same size looks the same there. Left out: not known (it was read back from the server).
   */
  pics?: string;
  /** [ID] letters for each thing that this space shows and the device did not have. Left out: not known. */
  missing?: string;
}

export interface Changes { added: number; changed: number; removed: number; /** Something that is no Node: the order, a line, a boundary's look. */ other: boolean }

const ID = 7, OWN = 6;
const short = (text: string, n: number): string => hashKey(text).padStart(n, '0').slice(-n);
/** Keys sorted, so that the same thing has the same text whichever way it was made. */
const textOf = (v: unknown): string => JSON.stringify(v, (k, x: unknown) => (
  k === 'branch' ? undefined : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x
)).replace(/\[\d+\.(jpg|png)/g, '[.$1');

/** The print of [copy]. [known]: what only the device that makes the copy knows: which picture each name in it stands for, and what was missing. */
export function printOf(copy: CleanCopy, known?: { pictures: ReadonlyMap<string, string>; absent: readonly string[] }): Print {
  const out: string[] = [], pics: string[] = [];
  // (A Node of a space behind a door is told apart from one of the same id elsewhere: a file copied by hand.)
  const walk = (t: RawTopic, under: string, map: string): void => {
    const { children: _under, ...own } = t, id = short(map + t.id, ID);
    out.push(id + short(`${under} ${textOf(own)}`, OWN));
    const shown = known ? Array.from(JSON.stringify(own).matchAll(/\[(\d+\.(?:jpg|png))/g), (m) => known.pictures.get(m[1]) ?? '') : [];
    if (shown.length > 0) pics.push(id + short(shown.join('\n'), OWN));
    for (const list of CHILD_LISTS) for (const c of childrenIn(t, list)) walk(c, `${list}/${t.id}`, map);
  };
  walk(copy.sheet.rootTopic, '', '');
  // (By the central Node, which stays when the file is named anew; copies of one file by their order.)
  const seen = new Map<string, number>();
  for (const b of copy.behind ?? []) {
    const root = b.sheet.rootTopic.id, n = seen.get(root) ?? 0;
    seen.set(root, n + 1);
    walk(b.sheet.rootTopic, '', `${root}\n${n}\n`);
  }
  // (Which files go is said beside them: a copy with none is told as a Forma before S6 told it.)
  const files = copy.files.map(({ name, size }) => ({ name, size })), going = copy.files.filter((f) => !f.off).map((f) => f.name);
  return { all: hashKey(textOf({ sheet: copy.sheet, files, going: going.length > 0 ? going : undefined, behind: copy.behind })), nodes: out.join(''), ...(known ? { pics: pics.join(''), missing: known.absent.map((a) => short(a, ID)).join('') } : {}) };
}

function byNode(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i + ID + OWN <= text.length; i += ID + OWN) out.set(text.slice(i, i + ID), text.slice(i + ID, i + ID + OWN));
  return out;
}

/** From what was [sent] to what is there [now]. */
export function changesOf(sent: Print, now: Print): Changes {
  const none: Changes = { added: 0, changed: 0, removed: 0, other: false };
  const known = sent.pics !== undefined && now.pics !== undefined;
  if (sent.all === now.all && (!known || sent.pics === now.pics)) return none;
  const was = byNode(sent.nodes), is = byNode(now.nodes), had = byNode(sent.pics ?? ''), has = byNode(now.pics ?? '');
  for (const [id, own] of is) if (!was.has(id)) none.added++; else if (was.get(id) !== own || (known && had.get(id) !== has.get(id))) none.changed++;
  for (const id of was.keys()) if (!is.has(id)) none.removed++;
  return { ...none, other: none.added + none.changed + none.removed === 0 };
}

/** Is something missing here [now] that was there when it was [sent], so that friends would lose it? Not known: yes, when anything is missing. */
export function lacksOf(sent: Print | null, now: Print): boolean {
  const each = (p: Print | null): string[] => p?.missing?.match(new RegExp(`.{${ID}}`, 'g')) ?? [], had = new Set(each(sent));
  return each(now).some((a) => !had.has(a));
}

export const countOf = (c: Changes): number => c.added + c.changed + c.removed + (c.other ? 1 : 0);

/** Is [v] (read from this device's storage) a print? */
export const isPrint = (v: unknown): v is Print => !!v && typeof v === 'object' && typeof (v as Print).all === 'string' && typeof (v as Print).nodes === 'string';
