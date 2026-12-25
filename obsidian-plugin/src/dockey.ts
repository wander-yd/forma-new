// The fields that make a Node, note box or board show an .md file of the vault (docs/design/embedded-markdown.md §7).
// The words live in the .md only; the place, the look and what Markdown has no way to write live on the topic. Kept
// apart with no imports but the map types, so files that only calculate (note/keep.ts, store/merge.ts) can read it.
//
// In memory the text is unfolded into the topic (its note text, or Nodes under it) and formaDocOpen says so; in the
// .forma file it is folded away again (store/fold.ts) and only formaDoc is there. formaDocOpen is never written.

import type { RawTopic } from './xmind';

export const DOC_KEY = 'formaDoc';
export const OPEN_KEY = 'formaDocOpen';

/** What the file is shown as. */
export type DocView = 'note' | 'branch' | 'board';

/** The .md could not be written: the text it should have, kept in the .forma until it can. */
export interface DocDraft {
  text: string;
  /** The file's text it was made from; left out when that is not known. */
  base?: string;
  /** When it was last changed (ms). */
  at?: number;
}

export interface DocRef {
  /** The vault path of the .md. */
  file: string;
  view: DocView;
  /** A fingerprint of the text the file had when the .forma was last written (to know the file again after a move). */
  seen?: string;
  /** While it is shown as a note box: what the Node was called, when that is not the file's name. */
  title?: string;
  /** The file was in the vault before Forma was asked to show it (Add Markdown file…, a drag from the file list): it never goes to the trash unasked. */
  added?: boolean;
  draft?: DocDraft;
}

/** What unfolding keeps about the text beside what the topic shows, to give the very same text back. */
export interface DocOpen {
  /** Another number each time the text came from outside: an undo step from before that does not touch the text. */
  rev: number;
  /** In front of the words: the properties block and blank lines. */
  head?: string;
  /** After the words: the line breaks at the end. */
  tail?: string;
  /** The file's line breaks, when they are not "\n". */
  eol?: '\r\n';
  /** Only when Forma would write the words another way: the words as they are in the file, and as Forma writes them. */
  raw?: string;
  plain?: string;
  /** The Nodes whose note is not in the text but kept in the .forma: it stays there, also once the text could hold it. */
  silent?: string[];
  /** With [raw]: the notes that the file does hold, but in a way that Forma would not write (by Node id). */
  odd?: Record<string, string>;
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The .md that [t] shows, or null when it shows none (or what is stored there is damaged, or a view this build does not know). */
export function docOf(t: RawTopic | null | undefined): DocRef | null {
  const d = t?.[DOC_KEY];
  if (!isObject(d) || typeof d.file !== 'string' || d.file === '') return null;
  if (d.view !== 'note' && d.view !== 'branch' && d.view !== 'board') return null;
  const out: DocRef = { file: d.file, view: d.view };
  if (typeof d.seen === 'string') out.seen = d.seen;
  if (typeof d.title === 'string') out.title = d.title;
  if (d.added === true) out.added = true;
  if (isObject(d.draft) && typeof d.draft.text === 'string') {
    out.draft = { text: d.draft.text };
    if (typeof d.draft.base === 'string') out.draft.base = d.draft.base;
    if (typeof d.draft.at === 'number') out.draft.at = d.draft.at;
  }
  return out;
}

/** What [t] keeps while its .md is unfolded into it; null when it is not (the file is missing, or not read yet). */
export function openOf(t: RawTopic | null | undefined): DocOpen | null {
  const o = t?.[OPEN_KEY];
  return docOf(t) && isObject(o) && typeof o.rev === 'number' ? (o as unknown as DocOpen) : null;
}

/** Changes fields of [t]'s formaDoc (undefined takes one off); what a newer Forma put there stays. */
export function setDoc(t: RawTopic, patch: Partial<DocRef>): void {
  const d: Record<string, unknown> = { ...(t[DOC_KEY] as Record<string, unknown>), ...patch };
  for (const k of Object.keys(d)) if (d[k] === undefined) delete d[k];
  t[DOC_KEY] = d;
}

/** The name of an .md without its folder and ending. */
export const docName = (file: string): string => file.slice(file.lastIndexOf('/') + 1).replace(/\.md$/i, '');

/** Does a Node under [t] show an .md? */
export function holdsDoc(t: RawTopic): boolean {
  return Object.values(t.children ?? {}).some((list) => Array.isArray(list) && (list as RawTopic[]).some((c) => docOf(c) !== null || holdsDoc(c)));
}

/** Can [t]'s words be read and changed: it shows no .md, or the .md's text is here (not missing, not still to be read)? */
export function wordsHere(t: RawTopic | null | undefined): boolean {
  return docOf(t) === null || openOf(t) !== null;
}
