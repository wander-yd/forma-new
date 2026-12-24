// What an edit of a map leaves to put right about the .md files its note boxes show (docs/design/embedded-markdown.md §6,
// EM3), inside the same undo step (viewhost.ts):
// - one file is shown once in a map: a copy pasted beside its box is a note box of its own, with the same words;
//   So is one pasted when its file is not there any more (brought back since the copy);
// - a box that is no note box any more (it became a Node, a branch, a card) lets go of the file: its words are in the
//   map now (one whose file is not here has only its name), and the file stays in the vault as it was;
// - words that come into the map in either way are written for the map's folder: a link or picture leads where it led;
// - a link to a place of this map that was put into such a box names the map: in the .md, [[#^id]] would mean the .md.
// Only calculates.

import { type RawSheet, type RawTopic, detachedOf, findTopic } from './xmind';
import { DOC_KEY, OPEN_KEY, docOf, openOf } from './dockey';
import { centreFor, customWidthOf, type MeasureNote } from './layout';
import { positionOf } from './floating';
import { isNoteBox, noteOf, noteText, setNote, setNoteText } from './note/model';
import { type LinkRules, moveLinks } from './note/movelinks';
import { retarget } from './note/syntax/link';
import { lineIdsOf } from './note/syntax/lineid';
import { parseWiki } from './note/wikilink';
import { srcOf } from './note/source';
import { docTopics, under } from './store/fold';

/** Topic [t] shows its .md no more: what it has in the map stays. */
export function letGoOfDoc(t: RawTopic): void {
  delete t[DOC_KEY];
  delete t[OPEN_KEY];
}

/** The words of [t] and of the Nodes under it that [was] did not have, once in the .md [file], are written for the map [own] now. */
function comeHome(t: RawTopic, was: RawTopic | null, file: string, own: string, rules: LinkRules): void {
  const old = was ? idsIn(was) : null;
  const visit = (x: RawTopic): void => {
    if (x !== t && old?.has(x.id)) return;
    const title = x.title ?? '', words = noteOf(x);
    const next = moveLinks(title, file, own, own, rules), body = moveLinks(words, file, own, own, rules);
    if (next !== title) x.title = next;
    if (body !== words) setNote(x, body);
    under(x).forEach(visit);
  };
  visit(t);
}

function idsIn(root: RawTopic): Set<string> {
  const out = new Set<string>();
  const visit = (t: RawTopic): void => { out.add(t.id); under(t).forEach(visit); };
  visit(root);
  return out;
}

/** Is [id] a Node, note box or line of the map [root]? (An .md has ids that only Obsidian reads, like one alone on a line.) */
function place(root: RawTopic, id: string): boolean {
  if (findTopic(root, id)) return true;
  const visit = (t: RawTopic): boolean => srcOf(t)?.lid === id || lineIdsOf(noteText(t)).includes(id) || under(t).some(visit);
  return visit(root);
}

/** The ids the links of [text] name with no file, that are none of its own lines. */
function here(text: string): Set<string> {
  const lines = new Set(lineIdsOf(text));
  const out = new Set<string>();
  retarget(text, (t) => { const p = parseWiki(t); if (p.file === '' && p.id !== null && !lines.has(p.id)) out.add(p.id); return null; });
  return out;
}

/**
 * Puts [after] (the sheet just edited; [before]: as it was) right. [own]: the open map's path (null: none yet); [plain]:
 * a note box's size as plain text, which says where one with no file is placed (layout.ts); [rules]: how the app finds a
 * file by a link's words (none: links stay as written). Returns the files that
 * boxes let go of because they are no note boxes any more.
 */
export function settleDocs(before: RawSheet, after: RawSheet, own: string | null, plain: MeasureNote, rules?: LinkRules): string[] {
  const docs = docTopics([after]);
  const old = new Map(docTopics([before]).map((t) => [t.id, t]));
  if (docs.length === 0 && old.size === 0) return [];
  const floating = new Set(detachedOf(after.rootTopic));
  // (Some edits make a Node of a box by taking everything of the box off it.)
  const still = new Set(docs.map((t) => t.id));
  const home = (t: RawTopic, file: string): void => { if (own !== null && rules) comeHome(t, before.rootTopic, file, own, rules); };
  const left: string[] = [];
  const there = (t: RawTopic, file: string): boolean => !openOf(t) || rules?.exists?.(file) !== false || findTopic(before.rootTopic, t.id) !== null;
  for (const t of old.values()) {
    const now = openOf(t) && !still.has(t.id) ? findTopic(after.rootTopic, t.id) : null;
    if (!now) continue;
    left.push(docOf(t)!.file);
    home(now, docOf(t)!.file);
  }
  const shown = new Map<string, RawTopic>();
  for (const t of docs) {
    const file = docOf(t)!.file, there = shown.get(file);
    if (!there || (docOf(old.get(there.id))?.file !== file && docOf(old.get(t.id))?.file === file)) shown.set(file, t);
  }
  for (const t of docs) {
    const { file, view } = docOf(t)!;
    if (shown.get(file) !== t || !there(t, file)) {
      const corner = positionOf(t);
      const placed = view === 'note' && floating.has(t) && corner;
      const words = openOf(t);
      letGoOfDoc(t);
      if (words) home(t, file);
      if (placed) t.position = centreFor(plain(noteText(t), customWidthOf(t)), corner);
      continue;
    }
    if (view !== 'note') continue;
    const words = openOf(t);
    if (!isNoteBox(t, floating.has(t))) {
      letGoOfDoc(t);
      if (words) home(t, file);
      left.push(file);
      continue;
    }
    if (!words || own === null) continue;
    const text = noteText(t);
    if (!text.includes('[[#^')) continue;
    const was = old.get(t.id);
    const had = was ? here(noteText(was)) : new Set<string>(), now = here(text);
    for (const id of now) if ((had.has(id) && docOf(was)?.file === file) || !place(after.rootTopic, id)) now.delete(id);
    if (now.size === 0) continue;
    const next = retarget(text, (target) => {
      const p = parseWiki(target);
      return p.file === '' && p.id !== null && now.has(p.id) ? own + target.slice(target.indexOf('#')) : null;
    });
    if (next !== text) setNoteText(t, next);
  }
  return left;
}
