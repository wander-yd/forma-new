// Undo and redo in a map that shows .md files (docs/design/embedded-markdown.md §7.4, EM2). Typing in such a file and
// dragging its cards are ordinary undo steps, and the file is written after them. But a step from before the file was
// changed elsewhere never touches its text again: what the file holds now stays, and only the rest of the map goes
// back. A pure calculation.

import type { RawSheet, RawTopic } from '../xmind';
import { clone } from '../core/ids';
import { KEEP_KEY, keptOf } from '../note/keep';
import { DOC_KEY, OPEN_KEY, docName, docOf, openOf, setDoc } from '../dockey';
import { docTopics, under } from './fold';
import { showAs, treeView } from './makedoc';
import { endsAlong } from '../connectors';
import { forgetGone, keepAllSpans, settleSpans, spansOfNow } from '../spans';

/** What of a topic is its file's text (and what is kept for the lines of it). */
const TEXT = [DOC_KEY, OPEN_KEY, KEEP_KEY, 'branch', 'summaries', 'boundaries'];

const all = (sheets: readonly RawSheet[]): Map<string, RawTopic> => {
  const out = new Map<string, RawTopic>();
  const walk = (t: RawTopic): void => { out.set(t.id, t); under(t).forEach(walk); };
  for (const s of sheets) if (s.rootTopic) walk(s.rootTopic);
  return out;
};

/**
 * Topic [l] of the map till now, shown the way the step shows it (as a note box, or as Nodes): the same words. Without
 * its text here there is nothing to show another way but the name.
 */
function likeStep(now: readonly RawSheet[], l: RawTopic, t: RawTopic): RawTopic {
  const view = docOf(t)!.view, note = view === 'note';
  if ((docOf(l)!.view === 'note') === note) return l;
  const sheet = clone(now.find((s) => s.rootTopic && all([s]).has(l.id))!);
  const x = all([sheet]).get(l.id)!;
  if (!openOf(x) || !showAs(sheet, x, view)) { setDoc(x, { view }); if (note) x.title = docName(docOf(x)!.file); }
  return x;
}

/** Takes every topic whose id is in [ids] out from under [t]; never inside a topic in [but]. */
function takeOut(t: RawTopic, ids: ReadonlySet<string>, but: ReadonlySet<string>): void {
  for (const [list, kids] of Object.entries(t.children ?? {})) {
    if (!Array.isArray(kids)) continue;
    const text = but.has(t.id) && (list === 'attached' || list === 'summary');
    if (!text && (kids as RawTopic[]).some((c) => ids.has(c.id))) t.children![list] = (kids as RawTopic[]).filter((c) => !ids.has(c.id));
    if (!text) for (const c of t.children![list] as RawTopic[]) takeOut(c, ids, but);
  }
}

/**
 * [back]: the map an undo or redo puts back (changed in place); [now]: the map as it was till now. For each file whose
 * text came from elsewhere between the two, the text of now goes into [back]. A Node that moved between the map and
 * such a file in one of the steps taken back is in the text as it is now or in the map, never in both and never in none.
 */
export function keepDocs(back: RawSheet[], now: RawSheet[]): void {
  const live = new Map(docTopics(now).map((t) => [t.id, t]));
  if (live.size === 0) return;
  const had = all(back);
  const kept = new Set<string>();
  const ends = endsAlong(back.map((s) => s.rootTopic)); // what the step has that a line can end at
  const texts = new Set<string>(); // ids in the texts that stay
  const cut = new Set<unknown>(); // the connections the step kept for ends that were not there
  for (const t of docTopics(back)) {
    const was = live.get(t.id);
    if (!was || !had.has(t.id)) continue;
    // (The same text shown another way: the step says which.)
    const same = openOf(was)?.rev === openOf(t)?.rev;
    const l = same ? was : likeStep(now, was, t);
    // A board or Node called after its file still is; another name of its own goes back with the step (a note box has only the file's).
    const { view, title } = docOf(t)!;
    if (view === 'note') { if (!openOf(l)) t.title = docName(docOf(l)!.file); } else if (t.title === docName(docOf(t)!.file)) t.title = docName(docOf(l)!.file);
    if (same) { t[DOC_KEY] = clone(l[DOC_KEY]); setDoc(t, { view, title }); continue; } // (its path may be another now)
    for (const link of keptOf(t)?.links ?? []) cut.add(link.id);
    for (const k of TEXT) {
      if (l[k] === undefined) delete t[k];
      else t[k] = clone(l[k]);
    }
    if (l.notes === undefined) delete t.notes; // (of a Node: the lines above its first heading or list)
    else t.notes = clone(l.notes);
    if (view === 'note') { t.title = l.title; setDoc(t, { title }); }
    else {
      setDoc(t, { view: treeView(t) });
      const { attached: _a, summary: _s, ...rest } = t.children ?? {};
      const { attached, summary } = clone(l.children ?? {});
      const kids = { ...rest, ...(attached ? { attached } : {}), ...(summary ? { summary } : {}) };
      if (Object.keys(kids).length) t.children = kids;
      else delete t.children;
      const walk = (x: RawTopic): void => { texts.add(x.id); under(x).forEach(walk); };
      for (const x of [...((attached as RawTopic[] | undefined) ?? []), ...((summary as RawTopic[] | undefined) ?? [])]) walk(x);
    }
    kept.add(t.id);
  }
  if (kept.size === 0) return;
  for (const s of back) { keepAllSpans(s.rootTopic); forgetGone(s.rootTopic); }
  const stayed = putMoved(back, now, had, texts, kept);
  back.forEach((s, i) => {
    const live = now.find((n) => n.id === s.id) ?? now[i];
    if (live) spansOfNow(s.rootTopic, live.rootTopic, (id) => texts.has(id) || kept.has(id), stayed);
  });
  for (const s of back) settleSpans(s.rootTopic);
  putLinks(back, now, cut, ends);
}

/** Connections go with their ends: one whose end is not in the texts of now goes (what is kept for the file has it), one whose end is back stays as it is now. One that waits for an end the step did not have either ([had]; it is behind a door) stays. */
function putLinks(back: RawSheet[], now: RawSheet[], cut: ReadonlySet<unknown>, had: ReadonlySet<string>): void {
  type Link = { id?: unknown; end1Id?: string; end2Id?: string };
  back.forEach((s, i) => {
    const ids = endsAlong([s.rootTopic]);
    const ends = (l: Link): boolean => ids.has(l.end1Id ?? '') && ids.has(l.end2Id ?? '');
    const waits = (l: Link): boolean => [l.end1Id ?? '', l.end2Id ?? ''].every((id) => ids.has(id) || !had.has(id));
    const old = (s.relationships as Link[] | undefined) ?? [];
    const live = ((now.find((n) => n.id === s.id) ?? now[i])?.relationships as Link[] | undefined) ?? [];
    const links = [...old.filter(waits), ...clone(live.filter((l) => cut.has(l.id) && ends(l) && !old.some((o) => o.id === l.id)))];
    if (links.length !== old.length || !old.every(waits)) s.relationships = links;
  });
}

/** Returns the Nodes that stay where they are now, as neither the step nor the texts have them. */
function putMoved(back: RawSheet[], now: RawSheet[], had: ReadonlyMap<string, RawTopic>, texts: ReadonlySet<string>, kept: ReadonlySet<string>): ReadonlySet<string> {
  // In the text as it is now, and in the map the step puts back too: the text keeps it.
  for (const s of back) if (!texts.has(s.rootTopic.id)) takeOut(s.rootTopic, texts, kept);
  // In the step's text (which is not put back) and in the map till now, so in neither: it stays where it was till now.
  const there = all(back), was = all(now);
  const missing = new Set([...had.keys()].filter((id) => !there.has(id) && was.has(id)));
  if (missing.size === 0) return missing;
  now.forEach((s, i) => {
    const root = (back.find((b) => b.id === s.id) ?? back[i])?.rootTopic;
    if (!root) return;
    const walk = (t: RawTopic): void => {
      for (const [list, kids] of Object.entries(t.children ?? {})) {
        if (!Array.isArray(kids)) continue;
        (kids as RawTopic[]).forEach((c, at) => {
          if (!missing.has(c.id) || there.has(c.id)) { walk(c); return; }
          const copy = clone(c);
          takeOut(copy, new Set(there.keys()), new Set());
          const parent = there.get(t.id);
          const to = parent ?? root, name = parent ? list : 'detached';
          const place = ((to.children ??= {})[name] as RawTopic[] | undefined) ?? [];
          to.children[name] = parent ? [...place.slice(0, at), copy, ...place.slice(at)] : [...place, copy];
          const add = (x: RawTopic): void => { there.set(x.id, x); under(x).forEach(add); };
          add(copy);
          walk(c);
        });
      }
    };
    walk(s.rootTopic);
  });
  return missing;
}
