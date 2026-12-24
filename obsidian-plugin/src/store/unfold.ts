// The words of the .md files that another map file shows, for whoever only reads that file (docs/design/embedded-markdown.md,
// EM7): the joined read of the master map (doorsheets.ts), links and search (note/linkindex.ts). The one way to read a
// saved map with its .md files in it: the same Nodes, with the same ids, as the map has once it is opened
// (store/mapdocs.ts), so a change made on what was read fits the map it is then made in. Nothing is written. Plain calculation; the
// texts are given.

import type { RawSheet, RawTopic } from '../xmind';
import { docOf, openOf, setDoc } from '../dockey';
import { today } from '../board/model';
import { docHolders, docTopics, expandDoc, relinkDocs } from './fold';
import { mergeLines } from './linemerge';

/** What an .md holds, and when it was last changed (ms; 0: not known). */
export interface DocText { text: string; at: number }

/** The words of the .md that [t] shows, as its map has them once it is open; null when they are nowhere. */
function wordsFor(t: RawTopic, there: DocText | null): string | null {
  const { draft } = docOf(t)!;
  // The .forma kept a text that the .md could not take yet: it goes on from there (mapdocs.ts takeDraft, then adopt).
  if (!draft) return there?.text ?? null;
  const base = draft.base ?? null;
  if (!there || there.text === base) return draft.text;
  return mergeLines(base, draft.text, there.text, (draft.at ?? 0) >= there.at ? 'mine' : 'theirs').text;
}

/**
 * Puts the words of every .md that [sheets] (as saved) show into them, those of a file in a file too. [read]: what such a
 * file holds, null when it is not there; one that is not there or cannot be read stays a name (the others are shown). A
 * file is shown once in a map, by the first topic that names it. False when a read failed: the same files may give
 * more the next time.
 */
export async function unfoldDocs(sheets: readonly RawSheet[], read: (path: string) => Promise<DocText | null>): Promise<boolean> {
  const names = new Set(docHolders(sheets).map((x) => docOf(x.holder)!.file));
  if (names.size === 0) return true;
  const texts = new Map<string, DocText | null>();
  let whole = true;
  await Promise.all([...names].map(async (file) => { try { texts.set(file, await read(file)); } catch { whole = false; } }));
  const done = new Set<string>();
  for (;;) {
    const t = docTopics(sheets).find((x) => !openOf(x) && !done.has(docOf(x)!.file));
    if (!t) break;
    const { file } = docOf(t)!, there = texts.get(file) ?? null;
    done.add(file);
    if (!texts.has(file)) continue; // (not read: what the .forma kept of it may be older, so it is said, not shown)
    const sheet = sheets.find((s) => docTopics([s]).includes(t))!, before = JSON.stringify(t);
    try {
      const text = wordsFor(t, there);
      if (text === null) continue;
      setDoc(t, { draft: undefined });
      expandDoc(sheet, t, text, 0, there && there.at > 0 ? today(new Date(there.at)) : undefined);
    } catch {
      // A text Forma cannot make Nodes of: a name only, as before.
      for (const k of Object.keys(t)) delete (t as Record<string, unknown>)[k];
      Object.assign(t, JSON.parse(before));
    }
  }
  try { relinkDocs(sheets); } catch { /* a link is drawn as it stands */ }
  return whole;
}
