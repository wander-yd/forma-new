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
}

export interface Changes { added: number; changed: number; removed: number; /** Something that is no Node: the order, a line, a boundary's look. */ other: boolean }

const ID = 7, OWN = 6;
const short = (text: string, n: number): string => hashKey(text).padStart(n, '0').slice(-n);
/** Keys sorted, so that the same thing has the same text whichever way it was made. */
const textOf = (v: unknown): string => JSON.stringify(v, (k, x: unknown) => (
  k === 'branch' ? undefined : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x
)).replace(/\[\d+\.(jpg|png)/g, '[.$1');

/** The print of [copy]. */
export function printOf(copy: CleanCopy): Print {
  const out: string[] = [];
  const walk = (t: RawTopic, under: string): void => {
    const { children: _under, ...own } = t;
    out.push(short(t.id, ID) + short(`${under} ${textOf(own)}`, OWN));
    for (const list of CHILD_LISTS) for (const c of childrenIn(t, list)) walk(c, `${list}/${t.id}`);
  };
  walk(copy.sheet.rootTopic, '');
  return { all: hashKey(textOf({ sheet: copy.sheet, files: copy.files })), nodes: out.join('') };
}

function nodesOf(p: Print): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i + ID + OWN <= p.nodes.length; i += ID + OWN) out.set(p.nodes.slice(i, i + ID), p.nodes.slice(i + ID, i + ID + OWN));
  return out;
}

/** From what was [sent] to what is there [now]. */
export function changesOf(sent: Print, now: Print): Changes {
  const none: Changes = { added: 0, changed: 0, removed: 0, other: false };
  if (sent.all === now.all) return none;
  const was = nodesOf(sent), is = nodesOf(now);
  for (const [id, own] of is) if (!was.has(id)) none.added++; else if (was.get(id) !== own) none.changed++;
  for (const id of was.keys()) if (!is.has(id)) none.removed++;
  return { ...none, other: none.added + none.changed + none.removed === 0 };
}

export const countOf = (c: Changes): number => c.added + c.changed + c.removed + (c.other ? 1 : 0);

/** Is [v] (read from this device's storage) a print? */
export const isPrint = (v: unknown): v is Print => !!v && typeof v === 'object' && typeof (v as Print).all === 'string' && typeof (v as Print).nodes === 'string';
