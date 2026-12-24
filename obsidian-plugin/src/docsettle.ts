// What an edit of a map leaves to put right about the .md files its note boxes show (docs/design/embedded-markdown.md §6,
// EM3), inside the same undo step (viewhost.ts):
// - one file is shown once in a map: a copy pasted beside its box is a note box of its own, with the same words;
//   So is one pasted when its file is not there any more (brought back since the copy);
// - a box that is no note box any more (it became a Node, a branch, a card) lets go of the file: its words are in the
//   map now (one whose file is not here has only its name), and the file stays in the vault as it was;
// - words that come into the map in either way are written for the map's folder: a link or picture leads where it led;
// - a link to a place of this map that was put into such a box names the map: in the .md, [[#^id]] would mean the .md.
// And about Nodes and boards that show one (EM4): the way it is shown is written down with the file; the words of a Node
// that went into such a file, out of it or from one to another are written for where they are now.
// Only calculates.

import { type RawSheet, type RawTopic, detachedOf, findTopic } from './xmind';
import { clone } from './core/ids';
import { DOC_KEY, OPEN_KEY, docOf, openOf, setDoc } from './dockey';
import { centreFor, customWidthOf, type MeasureNote } from './layout';
import { positionOf } from './floating';
import { isNoteBox, noteOf, noteText, setNote, setNoteText } from './note/model';
import { type LinkRules, moveLinks } from './note/movelinks';
import { retarget } from './note/syntax/link';
import { lineIdsOf } from './note/syntax/lineid';
import { parseWiki } from './note/wikilink';
import { srcOf } from './note/source';
import { docTopics, under } from './store/fold';
import { treeView } from './store/makedoc';

/** Topic [t] shows its .md no more: what it has in the map stays. */
export function letGoOfDoc(t: RawTopic): void {
  delete t[DOC_KEY];
  delete t[OPEN_KEY];
}

/**
 * [t], which showed its .md [file] as a note box ([was]) and does so no more, gets back what the Node was called when it
 * became one: as its first line. The name is the map's, so it is written as if it were in the file, for [comeHome] to bring back.
 */
function nameBack(t: RawTopic, was: RawTopic, own: string | null, rules: LinkRules | undefined): void {
  const { file, title, view } = docOf(was)!;
  if (view !== 'note' || title === undefined || title.trim() === '') return;
  if (!openOf(was)) { t.title = title; return; }
  const name = own !== null && rules ? moveLinks(title, own, file, own, rules) : title;
  setNoteText(t, noteText(t).trim() === '' ? name : `${name}\n${noteText(t)}`);
}

/** The words of [t] and of the Nodes under it that [was] did not have, once in the .md [file], are written for the map [own] now ([homed]: the ids of those). */
function comeHome(t: RawTopic, was: RawTopic | null, file: string, own: string, rules: LinkRules, homed: Set<string>): void {
  const old = was ? idsIn(was) : null;
  const visit = (x: RawTopic): void => {
    if (x !== t && old?.has(x.id)) return;
    homed.add(x.id);
    const title = x.title ?? '', words = noteOf(x);
    const next = moveLinks(title, file, own, own, rules), body = moveLinks(words, file, own, own, rules);
    if (next !== title) x.title = next;
    if (body !== words) setNote(x, body);
    under(x).forEach(visit);
  };
  visit(t);
}

/**
 * [change] for every text under [t] that is in the same file as its Nodes: its own note, and the words of the Nodes under
 * it. The words of a file inside belong to that file.
 */
function wordsUnder(t: RawTopic, change: (text: string, was: RawTopic, title: boolean) => string): void {
  const note = (x: RawTopic): void => { const was = noteOf(x), next = was === '' ? was : change(was, x, false); if (next !== was) setNote(x, next); };
  const visit = (x: RawTopic): void => {
    const was = x.title ?? '', next = was === '' ? was : change(was, x, true);
    if (next !== was) x.title = next;
    if (openOf(x)) return;
    note(x);
    under(x).forEach(visit);
  };
  note(t);
  under(t).forEach(visit);
}

/** [change] for every text of the copied [topics] that is not in a file one of them shows itself (its title is not). */
export function wordsOfCopies(topics: RawTopic[], change: (text: string) => string): void {
  const visit = (x: RawTopic): void => {
    const view = docOf(x)?.view;
    if (view === 'note') return;
    const title = x.title ?? '', next = title === '' ? '' : change(title);
    if (next !== title) x.title = next;
    if (view !== undefined) return;
    const was = noteOf(x), note = was === '' ? '' : change(was);
    if (note !== was) setNote(x, note);
    under(x).forEach(visit);
  };
  topics.forEach(visit);
}

/** The lines of [t]'s .md that have an id, as a text (see moveLinks [along]). */
function linesUnder(t: RawTopic): string {
  const out: string[] = [];
  wordsUnder(t, (text, x, title) => { const id = title ? srcOf(x)?.lid : null; out.push(id ? `x ^${id}` : text); return text; });
  return out.join('\n');
}

/** Where the title and the note of a Node are: the .md, '' for the map. */
interface Places { title: string; note: string; t: RawTopic }
function placesIn(root: RawTopic): Map<string, Places> {
  const out = new Map<string, Places>();
  const visit = (t: RawTopic, file: string): void => {
    const own = openOf(t) ? docOf(t)! : null, note = own?.file ?? file;
    out.set(t.id, { title: own?.view === 'note' ? note : file, note, t });
    for (const c of under(t)) visit(c, note);
  };
  visit(root, '');
  return out;
}

/**
 * The words of Nodes that are in another file than before, or new in one, are written for where they are ([before] and
 * [after]: see settleDocs; [homed]: the ones written for the map just now, wherever they were).
 */
function settleWords(before: RawSheet, after: RawSheet, own: string, rules: LinkRules, homed: ReadonlySet<string>): void {
  const was = placesIn(before.rootTopic), now = placesIn(after.rootTopic);
  const files = new Map<string, RawTopic>();
  for (const { t } of now.values()) { const d = openOf(t) ? docOf(t)! : null; if (d && d.view !== 'note') files.set(d.file, t); }
  const had = new Set([...was.values()].filter((p) => openOf(p.t)).map((p) => docOf(p.t)!.file));
  const lines = new Map<string, string>();
  const along = (file: string): string => {
    if (!files.has(file)) return '';
    if (!lines.has(file)) lines.set(file, linesUnder(files.get(file)!));
    return lines.get(file)!;
  };
  /** [text], in [to] now: as it was, or in [from] before. */
  const fix = (text: string, from: string | undefined, to: string, old: string | undefined): string => {
    if (text === '' || (to !== '' && !files.has(to))) return text; // (a note box: done above)
    if (from !== undefined && from !== to) return moveLinks(text, from === '' ? own : from, to === '' ? own : to, own, rules, along(to));
    if (to === '' || text === old || !text.includes('[[#^')) return text;
    const kept = here(old ?? ''), mine = new Set(lineIdsOf(along(to)));
    return named(text, own, (id) => !kept.has(id) && !mine.has(id) && place(after.rootTopic, id));
  };
  for (const [id, { title: at, note: noteAt, t }] of now) {
    const old = homed.has(id) ? { title: '', note: '', t } : was.get(id);
    // A file that is new here: whoever put its words in wrote them for it.
    if (at === '' || had.has(at)) { const text = t.title ?? '', next = fix(text, old?.title, at, old?.t.title); if (next !== text) t.title = next; }
    if ((noteAt === '' || had.has(noteAt)) && docOf(t)?.view !== 'note') { const text = noteOf(t), next = fix(text, old?.note, noteAt, old && noteOf(old.t)); if (next !== text) setNote(t, next); }
  }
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

/** [text] with each link to a place with no file that [is] picks naming the map [own]. */
function named(text: string, own: string, is: (id: string) => boolean): string {
  return retarget(text, (target) => {
    const p = parseWiki(target);
    return p.file === '' && p.id !== null && is(p.id) ? own + target.slice(target.indexOf('#')) : null;
  });
}

/** The new Node [t], made for the map [own] and put into an .md it shows: its links to places of the map name the map ("#^id" alone would mean the .md). */
export function namesMap(t: RawTopic, own: string): void {
  wordsOfCopies([t], (text) => { const ids = here(text); return ids.size === 0 ? text : named(text, own, (id) => ids.has(id)); });
}

/**
 * Puts [after] (the sheet just edited; [before]: as it was) right. [own]: the open map's path (null: none yet); [plain]:
 * a note box's size as plain text, which says where one with no file is placed (layout.ts); [rules]: how the app finds a
 * file by a link's words (none: links stay as written). Returns the files that
 * boxes let go of because they are no note boxes any more, or Nodes because they show it no more.
 */
export function settleDocs(before: RawSheet, after: RawSheet, own: string | null, plain: MeasureNote, rules?: LinkRules): string[] {
  const docs = docTopics([after]);
  const old = new Map(docTopics([before]).map((t) => [t.id, t]));
  if (docs.length === 0 && old.size === 0) return [];
  const floating = new Set(detachedOf(after.rootTopic));
  // (Some edits make a Node of a box by taking everything of the box off it.)
  const still = new Set(docs.map((t) => t.id));
  const home = (t: RawTopic, file: string): void => { if (own !== null && rules) comeHome(t, before.rootTopic, file, own, rules, homed); };
  const homed = new Set<string>();
  const left: string[] = [];
  const there = (t: RawTopic, file: string): boolean => !openOf(t) || rules?.exists?.(file) !== false || findTopic(before.rootTopic, t.id) !== null;
  for (const t of old.values()) {
    const now = openOf(t) && !still.has(t.id) ? findTopic(after.rootTopic, t.id) : null;
    if (!now) continue;
    left.push(docOf(t)!.file);
    if (docOf(t)!.view === 'note') { nameBack(now, t, own, rules); home(now, docOf(t)!.file); } // (Nodes that were in one: settleWords)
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
      const words = openOf(t), was = clone(t);
      letGoOfDoc(t);
      nameBack(t, was, own, rules);
      if (words && view === 'note') home(t, file);
      else if (words && own !== null && rules) {
        const to = placesIn(after.rootTopic).get(t.id)?.note || own, along = linesUnder(t);
        if (to !== file) wordsUnder(t, (text) => moveLinks(text, file, to, own, rules, along));
      }
      if (placed) t.position = centreFor(plain(noteText(t), customWidthOf(t)), corner);
      continue;
    }
    if (view !== 'note') {
      if (view !== treeView(t)) setDoc(t, { view: treeView(t) });
      continue;
    }
    const words = openOf(t);
    if (!isNoteBox(t, floating.has(t))) {
      const was = clone(t);
      letGoOfDoc(t);
      nameBack(t, was, own, rules);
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
    const next = named(text, own, (id) => now.has(id));
    if (next !== text) setNoteText(t, next);
  }
  const trees = [...docs, ...old.values()].some((t) => openOf(t) && docOf(t)!.view !== 'note');
  if (trees && own !== null && rules) settleWords(before, after, own, rules, homed);
  return left;
}
