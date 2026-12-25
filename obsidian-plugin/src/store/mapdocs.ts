// The .md files one open map shows (docs/design/embedded-markdown.md §7.2, EM2): between the map in memory (their text
// unfolded into it, store/fold.ts), the files (store/mdfile.ts) and the .forma, which FileSaver writes. For each file it
// remembers the text the map and the file last agreed on, so a change on either side can be told from one on the other.
// It changes the live map only in fill() and adopt(), which wait for nothing: FileSaver calls them where the map may
// change (never under typing). No page, no Obsidian.

import type { RawSheet, RawTopic } from '../xmind';
import { align } from '../core/align';
import { clone } from '../core/ids';
import { KEEP_KEY, type Kept, type KeptLine, keptOf, keptRecords } from '../note/keep';
import { NOTE_FLAG, setNoteText } from '../note/model';
import { today } from '../board/model';
import { DOC_KEY, type DocRef, docName, docOf, openOf, setDoc } from '../dockey';
import { type FoldedDoc, docHolders, docTopics, expandDoc, foldDoc, foldSheets, idsUnder, relinkDocs, seenOf, textSeen } from './fold';
import { mergeLines } from './linemerge';
import type { MdFile, MdFiles, MdUser } from './mdfile';
import { canon } from './merge';
import { idsKept, linksIn, mergeKept, seenFor, withShown } from './mergekeep';

/** What the map knows of one file it shows. */
interface Entry {
  md: MdFile;
  /** The rev of the text in the map now (dockey.ts DocOpen). */
  rev: number;
  /** The text the map's was last the same as the file's at; null when that is not known. */
  base: string | null;
  /** [base] has been set (from the file, or from what the .forma kept). */
  known: boolean;
  /** When a text the .forma kept for the file was changed (ms). */
  at: number;
  /** The person was told that the file is missing or cannot be written. */
  told: boolean;
  /** The map shows that there is no such file (docGone). */
  gone: boolean;
  /** What the .forma keeps is for a text that is not here (yet). */
  ahead?: Ahead;
  /** How many conflict copies had been merged into the file when the map last looked at it (MdFile.met). */
  met: number;
  /** The texts it had since the map was opened (dockey.ts `seen`), the last one last. */
  past?: Set<string>;
  /** The text that came from the file as a whole last (dockey.ts `seen`): it has all that was typed here till then. */
  came?: string;
  /** The lines nothing was kept for when they were read here: who they are is known from their words alone. */
  read?: Set<string>;
}

/**
 * The .forma of another device came before the .md it was written with. Read with the text that is still here, a card moved
 * or renamed there cannot be found, and what waits or is given to the line in its place is wrong for good once that is
 * kept for the lines again. So it is kept as it came, till its text is here.
 */
interface Ahead {
  /** The text it is for (dockey.ts `seen`). */
  seen: string;
  kept: Kept | undefined;
  /** What was kept for the lines of the text here then: what is another now was changed here since. */
  start?: { kept: unknown };
}

/** A whole text that is to be kept in a copy. */
interface Lost {
  md: MdFile;
  text: string;
  /** Its Node (which shows the other text now), and what it was made from: the .forma has it while no copy can be written. */
  id: string;
  base: string | null;
  /** When it was changed (ms); 0: it lost against a text the file has now or gets, so it loses again. */
  at: number;
  gone?: boolean;
  /** It could not be written: it waits for the next look at the files. */
  tried?: boolean;
}

/** The day an .md was last changed: when a box in it that is new here was ticked, as far as anyone can know (each device says the same). */
const dayOf = (md: MdFile): string | undefined => (md.at > 0 ? today(new Date(md.at)) : undefined);

/** More lines than a text has: one more that is the same counts for more than any order of them. */
const MANY = 1e6;

/** A .md that could not be written, and why. */
export interface NotWritten { doc: FoldedDoc; why: 'missing' | 'failed'; /** The person is to be told: not told yet, and not tried again in a moment. */ first: boolean }

/**
 * Every text that comes into a map gets its own number, in any map: a branch moved to another map is never mistaken, nor
 * one copied before Forma was started again (each start counts from another place).
 */
let revs = Math.floor(Math.random() * 2 ** 30) * 2 ** 20;
/** The file's text each of them was made from, for a Node that comes with its text from another place (a paste). The last ones only. */
const bases = new Map<number, string | null>();
const BASES = 500;
function newRev(base: string | null): number {
  bases.set(++revs, base);
  bases.delete(revs - BASES);
  return revs;
}

/** The number of a text that was just written to its .md (dockey.ts DocOpen): the changes made after it start from it. */
export const revOf = (text: string): number => newRev(text);

/**
 * [t] (a note box, a Node or a board of [sheet]) shows the file [file], which was just written with [text], from now on
 * (EM3, Turn into Markdown file): its own words go and the file's are unfolded into it.
 */
export function showDoc(sheet: RawSheet, t: RawTopic, file: string, view: DocRef['view'], text: string): void {
  setDoc(t, { file, view, seen: undefined, draft: undefined });
  if (view === 'note') { const flag = t[NOTE_FLAG]; setNoteText(t, ''); if (flag !== undefined) t[NOTE_FLAG] = flag; }
  expandDoc(sheet, t, text, newRev(text));
}

/** Are the lines [p] keeps something for all still there, in the same order, in [t] ([p] unfolded)? */
function keptFits(t: RawTopic, p: RawTopic): boolean {
  const lines = (keptOf(p)?.lines ?? []).map((r) => r.id).filter((id) => id !== p.id);
  const known = new Set(lines);
  const there = [...idsUnder(t)].filter((id) => known.has(id));
  return there.length === lines.length && there.every((id, i) => id === lines[i]);
}

export class MapDocs implements MdUser {
  private readonly entries = new Map<string, Entry>();
  /** Whole texts to be kept in copies: they lost a line in adopt() or fill(), or their Node went ([gone]) and no file has them. */
  private copies: Lost[] = [];
  /** The map has a text that its file does not have, and no save is under way for it (kept by the .forma, or a write that failed). */
  private owing = false;
  /** The .forma holds the text of one of [copies]: it is to be written again once the copy is there. */
  private lent = false;

  /**
   * [sheets]: the map as it is in memory. [ask]: a file has another text: look at the files soon (FileSaver.check).
   * [moved]: a file was renamed and the map says so now: draw and save it.
   */
  constructor(private readonly mds: MdFiles, private readonly host: { sheets(): RawSheet[]; ask(): void; moved(): void }) {}

  mdChanged(): void { this.host.ask(); }

  mdMoved(from: MdFile, to: MdFile, old: string): void {
    let any = false;
    for (const e of this.entries.values()) {
      if (e.md !== from) continue;
      if (to !== from) { this.mds.close(from, this); e.md = this.mds.open(to.path, this); e.met = e.md.met.length; }
      any = true;
    }
    if (!any) return;
    for (const t of docTopics(this.host.sheets())) if (docOf(t)!.file === old) this.rename(t, to.path);
    this.host.moved();
  }

  /** The topic follows its file; a title that was the file's name follows too (a note box's own text does not). */
  private rename(t: RawTopic, path: string): void {
    const ref = docOf(t)!;
    if ((ref.view !== 'note' || !openOf(t)) && t.title === docName(ref.file)) t.title = docName(path);
    setDoc(t, { file: path });
  }

  /** The map is closed. */
  close(): void {
    for (const e of this.entries.values()) this.mds.close(e.md, this);
    this.entries.clear();
  }

  /** Was a conflict copy merged into the file since this was asked last? */
  private metCopy(e: Entry): boolean {
    const is = e.met !== e.md.met.length;
    e.met = e.md.met.length;
    return is;
  }

  private entryOf(t: RawTopic): Entry {
    let e = this.entries.get(t.id);
    // An undo step from before a rename has the old name: the file is the same one.
    const file = docOf(t)!.file, now = this.mds.now(file);
    if (now !== file) this.rename(t, now);
    if (e && e.md.path !== now) { // another file was chosen for it
      const md = e.md;
      this.entries.delete(t.id);
      if (![...this.entries.values()].some((x) => x.md === md)) this.mds.close(md, this);
      e = undefined;
    }
    if (!e) {
      const md = this.mds.open(now, this);
      this.entries.set(t.id, (e = { md, rev: 0, base: null, known: false, at: 0, told: false, gone: false, met: md.met.length }));
    }
    return e;
  }

  /** The topics of [sheets] that show a file, each file once: the topic that has shown it, else the first. */
  private shown(sheets: RawSheet[]): RawTopic[] {
    const all = docTopics(sheets);
    const by = new Map<string, RawTopic>();
    for (const t of all) {
      const file = docOf(t)!.file, there = by.get(file);
      if (!there || (!this.entries.has(there.id) && this.entries.has(t.id))) by.set(file, t);
    }
    return all.filter((t) => by.get(docOf(t)!.file) === t);
  }

  /** Is it known that the file [t] shows is not there? */
  docGone(t: RawTopic): boolean {
    const ref = docOf(t), e = ref && !openOf(t) ? this.entryFor(t.id, ref.file) : undefined;
    return !!e?.gone && e.md.text === null;
  }

  /** The ids of the topics whose file is known not to be there. */
  lost(): string[] { return [...this.entries].flatMap(([id, e]) => (e.gone && e.md.text === null ? [id] : [])); }

  /** Topic [id] shows no file any more, and its words are saved in the map (Bring back into this map): what was known of the file goes. */
  forget(id: string): void {
    const e = this.entries.get(id);
    if (!e || docTopics(this.host.sheets()).some((t) => t.id === id)) return;
    this.entries.delete(id);
    if (![...this.entries.values()].some((x) => x.md === e.md)) this.mds.close(e.md, this);
  }

  // ------------------------------------------------------------ into the map

  /**
   * [sheets] were just read or merged and are about to be shown: every file whose text is known already is unfolded.
   * [live]: the texts as the map had them in memory till now (with what is not written yet). A file not read yet stays
   * folded until adopt(). [outside]: they come from elsewhere, and were changed then (ms).
   */
  fill(sheets: RawSheet[], live: ReadonlyMap<string, string> = new Map(), outside: number | null = null): void {
    this.tidy(sheets);
    let any = false;
    for (const [sheet, t] of this.each(sheets)) {
      const was = this.entries.get(t.id);
      const e = this.entryOf(t);
      let text = live.get(t.id);
      // The .forma names another file now (renamed on the other device): the text here goes on into that one.
      if (was && was !== e && text !== undefined && was.known) Object.assign(e, { base: was.base, known: true, at: was.at, past: was.past, read: was.read });
      if (docOf(t)!.draft) text = this.takeDraft(e, t, text);
      else if (text === undefined) {
        if (typeof e.md.text !== 'string') continue;
        // (What is kept is for another text: adopt() knows which of the two files is the newer one.)
        const { seen } = docOf(t)!;
        if (seen !== undefined && seen !== seenOf(e.md.text)) continue;
        text = e.base = e.md.text;
        e.known = true;
      }
      this.expect(e, t, text, outside !== null && e.md.at < outside);
      this.unfold(e, sheet, t, text, (e.rev = newRev(e.base)));
      any = true;
    }
    if (any) relinkDocs(sheets);
    this.begin(sheets);
    // The Node is gone (deleted on the other device), and its file lacks what was typed here.
    const there = new Set(docHolders(sheets).map((x) => x.id));
    for (const [id, text] of live) if (!there.has(id)) this.orphan(id, text);
  }

  /** [t] is about to show [text]: is what it keeps for one that is to come? [may]: it is not older than this one, as far as the times of the files say. */
  private expect(e: Entry, t: RawTopic, text: string, may: boolean): void {
    const { seen, view } = docOf(t)!;
    e.ahead = may && view !== 'note' && seen !== undefined && seen !== seenOf(text) && !e.md.met.includes(textSeen(seen)) ? { seen, kept: clone(t[KEEP_KEY]) as Kept | undefined } : undefined;
    if (!may && seen !== undefined) (e.past ??= new Set()).add(seen); // (that one was before)
    this.note(e, text);
  }

  private note(e: Entry, text: string | null): void {
    if (text === null) return;
    const seen = seenOf(text), past = (e.past ??= new Set());
    past.delete(seen); // (one that is back is the last one again)
    past.add(seen);
  }

  /** The texts each file of the map has had here (dockey.ts `seen`), the last one last, those that came from the file, and the lines nothing was kept for when they were read. */
  known(): { had: string[][]; came: Set<string>; read: Set<string> } {
    const all = [...this.entries.values()];
    return { had: all.map((e) => [...(e.past ?? [])]), came: new Set(all.flatMap((e) => e.came ?? [])), read: new Set(all.flatMap((e) => [...(e.read ?? [])])) };
  }

  /** The texts are in [sheets]: how those that keep something for another text start. */
  private begin(sheets: RawSheet[]): void {
    const fresh = [...this.entries].filter(([, e]) => e.ahead && !e.ahead.start);
    if (fresh.length === 0) return;
    const now = clone(sheets), there = new Set(this.foldAll(now).map((d) => d.id));
    const kept = new Map(docHolders(now).map(({ id, holder }) => [id, holder[KEEP_KEY]]));
    for (const [id, e] of fresh) if (there.has(id)) e.ahead!.start = { kept: kept.get(id) }; else e.ahead = undefined;
  }

  /** The folded [sheets] with what is kept for a text that is not here as it came, and what was changed here since in it. */
  private keepAhead(sheets: RawSheet[]): void {
    if (![...this.entries.values()].some((e) => e.ahead)) return;
    const links = sheets.map((s) => linksIn(s)), tied = new Set(links.flatMap((s) => s.flatMap(({ list }) => list.flatMap((x) => [x.end1Id, x.end2Id]))));
    // (From the outside in: what is kept for a file in a file goes with that of the outer one.)
    for (const { id, holder: t } of docHolders(sheets)) {
      const e = this.entryFor(id, docOf(t)!.file), ahead = e?.ahead, start = ahead?.start;
      if (!ahead || !start) continue;
      const now = t[KEEP_KEY] as Record<string, unknown> | undefined;
      let kept = ahead.kept as unknown as Record<string, unknown> | undefined, { seen } = ahead;
      if (canon(now) !== canon(start.kept)) {
        // What it says of a card that cannot be told is left as it is here.
        let clear = true;
        const no = (): void => { clear = false; };
        // (The text is the same as at the start but for what was done here: a card that is gone from it was taken out here. A line that
        // came with no record, and has a connection now, keeps the id that names.)
        const both = mergeKept(id, start.kept, now ?? { v: 1 }, kept ?? { v: 1 }, 'mine', { mine: false, theirs: false, same: false }, { clash: no, leftOut: no, where: () => undefined, named: () => true, read: (card) => !!e.read?.has(card), stays: (card) => tied.has(card) });
        if (!both || !clear) continue;
        kept = both;
        seen = seenFor(both, { kept: now, seen: docOf(t)!.seen }, { kept: ahead.kept, seen }, 'theirs')!;
      }
      // (The status it shows is that of the cards here: steady.)
      const shown = now?.shown;
      if (kept === undefined && shown === undefined) delete t[KEEP_KEY];
      else t[KEEP_KEY] = withShown(clone(kept ?? { v: 1 }), shown);
      setDoc(t, { seen });
    }
    // A connection that was kept for the lines here (its card was in this file) and is not in what came: it is kept here all the same.
    sheets.forEach((s, i) => {
      const there = new Set(linksIn(s).flatMap((l) => l.list.map((x) => x.id)));
      const lost = links[i].flatMap(({ on, list }) => list.filter((x) => !there.has(x.id)).map((x) => ({ on, x })));
      for (const { on, x } of lost) {
        const t = docHolders([s]).find((h) => h.id === on)?.holder, kept = t && ((t[KEEP_KEY] as Record<string, unknown> | undefined) ?? { v: 1 });
        if (t && kept) t[KEEP_KEY] = { ...kept, links: [...((kept.links as unknown[] | undefined) ?? []), x] };
        else s.relationships = [...((s.relationships as unknown[] | undefined) ?? []), x];
      }
    });
  }

  /**
   * What is to be kept for the lines of the text [there], which came for [t]: what the .forma had [ahead] of it ([folded]:
   * the map, with that in it), or what is kept for the text here till now, whichever has more of the lines that came. (Words
   * typed after the .forma was written are in the .md alone, so it need not be the very text.)
   */
  private itsKept(t: RawTopic, there: string, ahead: Ahead, folded: RawSheet[]): Kept | undefined {
    const its = docHolders(folded).find((x) => x.id === t.id)?.holder[KEEP_KEY] as Kept | undefined, here = keptOf(t);
    if (!its || !here) return its ?? here ?? undefined;
    const probe = { id: t.id, title: '', [DOC_KEY]: { file: docOf(t)!.file, view: docOf(t)!.view } } as unknown as RawTopic;
    const sheet = { id: '', rootTopic: { id: '', children: { attached: [probe] } } } as unknown as RawSheet;
    expandDoc(sheet, probe, there, 0);
    foldDoc(sheet, probe);
    const words = (kept: Kept | null): string[] => (kept?.lines ?? []).filter((l) => l.n >= 0).map((l) => l.h);
    const now = words(keptOf(probe)), said = new Set(now);
    // A card that was taken for another line here, for want of its own, while its own came now: it is that one.
    const was = new Map((its.lines ?? []).map((l) => [l.id, l]));
    const mended: Kept = { ...here, lines: (here.lines ?? []).map((l) => { const own = was.get(l.id); return own && own.h !== l.h && said.has(own.h) ? { ...l, h: own.h, title: own.title ?? l.title } : l; }) };
    const like = (kept: Kept): number => {
      const list = words(kept), left = new Map<string, number>();
      for (const h of list) left.set(h, (left.get(h) ?? 0) + 1);
      let both = 0;
      for (const h of now) { const n = left.get(h) ?? 0; if (n > 0) { both++; left.set(h, n - 1); } }
      return both * MANY + align(list, now).pairs.length;
    };
    const more = like(its) - like(mended);
    if (more < 0 && ahead.seen !== seenOf(there)) return mended;
    // A card put in here whose line did not come stands in no other's place: it waits.
    const theirs = new Set((ahead.kept?.lines ?? []).map((l) => l.id)), out = (l: KeptLine): boolean => l.n >= 0 && !theirs.has(l.id) && !said.has(l.h);
    const lines = its.lines ?? [];
    return lines.some(out) ? { ...its, lines: lines.filter((l) => !out(l)), orphans: [...(its.orphans ?? []), ...lines.filter(out).map((l) => ({ ...l, n: -1 }))] } : its;
  }

  /** The Node [id] is not in the map any more, and [text] is what it had: kept in a copy when its file has not got it. */
  private orphan(id: string, text: string): void {
    const e = this.entries.get(id);
    if (!e?.known) return;
    if (text !== e.md.text && text !== e.base) this.copies.push({ md: e.md, text, id, base: e.base, at: e.at, gone: true });
    e.known = false;
  }

  /** Saves waiting with the maps [older] (in memory, oldest first) will not be written: what only they have of a file whose Node is gone now goes into a copy. */
  dropping(older: RawSheet[][]): void {
    const texts = new Map<string, string>();
    for (const sheets of older) for (const d of this.fold(sheets)) texts.set(d.id, d.text);
    const there = new Set(docHolders(this.host.sheets()).map((x) => x.id));
    for (const [id, text] of texts) if (!there.has(id)) this.orphan(id, text);
  }

  /** The .forma kept a text for [t] that its .md could not take: it goes on from there ([live]: the text as it was here), and into the file when it can. */
  private takeDraft(e: Entry, t: RawTopic, live?: string): string {
    const draft = docOf(t)!.draft!;
    setDoc(t, { draft: undefined });
    let { text } = draft;
    if (live === undefined || live === e.base) e.base = draft.base ?? null;
    else {
      const base = draft.base ?? e.base;
      const r = mergeLines(base, live, draft.text, 'mine');
      if (r.lost) this.copies.push({ md: e.md, text: draft.text, id: t.id, base, at: 0 });
      text = r.text;
    }
    e.at = draft.at ?? 0;
    e.known = true;
    this.owing = true;
    return text;
  }

  /** A map file that has texts unfolded in it (a branch was moved to a new file as it was in memory): folded, the texts kept as drafts. */
  private tidy(sheets: RawSheet[]): void {
    if (!docTopics(sheets).some((t) => openOf(t))) return;
    const texts = new Map(foldSheets(sheets).map((d) => [d.id, d.text]));
    for (const { id, holder } of docHolders(sheets)) if (texts.has(id)) setDoc(holder, { draft: { text: texts.get(id)! } });
  }

  /** The shown topics one after another, with their sheet; one that comes with the text of another is found too. */
  private *each(sheets: RawSheet[]): Generator<[RawSheet, RawTopic]> {
    const done = new Set<string>();
    for (;;) {
      const next = this.shown(sheets).find((t) => !done.has(t.id));
      if (!next) return;
      done.add(next.id);
      yield [sheets.find((s) => docTopics([s]).includes(next))!, next];
    }
  }

  /** Looks at every file the map shows. */
  async read(): Promise<void> {
    await Promise.all(this.shown(this.host.sheets()).map((t) => this.entryOf(t).md.read()));
  }

  /**
   * Takes what is new in the files into the live map. [editedAt]: when the map was last changed here (ms).
   * [formaAt]: when the .forma was last changed; it is ahead of no .md that is newer, or as old (words typed here are written to
   * the .md alone, so a map opened again often has an older `seen`). Returns whether the map changed, and whether a file is
   * to be written now with what the map has: one it was merged with (or a conflict copy with it: which card each line is), and with [again] also one that could not take it
   * before (not right after such a write: that would never end).
   */
  adopt(editedAt: number, again: boolean, formaAt: number): { changed: boolean; dirty: boolean } {
    const sheets = this.host.sheets();
    const out = { changed: false, dirty: false };
    this.owing = false;
    // (Folding one text out of a copy, so that the live map is only touched where it must be.)
    const folded = clone(sheets), texts = new Map(this.fold(folded).map((d) => [d.id, d.text]));
    for (const [sheet, t] of this.each(sheets)) {
      const e = this.entryOf(t), there = e.md.text;
      if (there === undefined) { void e.md.read(); continue; } // not read yet (a file in a file, now that its line is there): it says when it is
      let mine = openOf(t) ? texts.get(t.id) : undefined;
      if (mine === undefined && docOf(t)!.draft) { // it came with the text of the file it is in
        mine = this.takeDraft(e, t);
        this.show(sheet, t, mine, texts);
        out.changed = true;
      }
      if (mine === undefined) {
        if (there === null) { // missing: it stays a name, and says so
          if (!e.gone) out.changed = e.gone = true;
          continue;
        }
        this.know(e, there);
        this.expect(e, t, there, e.md.at < formaAt);
        if (docOf(t)!.seen !== seenOf(there)) e.came = seenOf(there); // (the .forma does not have these words)
        this.show(sheet, t, there, texts);
        out.changed = true;
        if (this.metCopy(e)) { e.ahead = undefined; out.dirty = true; }
        continue;
      }
      const strange = !e.known && !this.meet(e, openOf(t)!.rev); // came with its text (from another map, or put back by an undo)
      if (there === null) {
        // Gone, and nothing here that it did not have: the name stays, until it is back. Else the words stay here.
        if (mine === e.base) {
          this.dropped(this.hide(sheet, t, texts), texts);
          const its = e.ahead && docHolders(folded).find((x) => x.id === t.id)?.holder;
          if (its) { if (its[KEEP_KEY] === undefined) delete t[KEEP_KEY]; else t[KEEP_KEY] = clone(its[KEEP_KEY]); setDoc(t, { seen: docOf(its)!.seen }); e.ahead = undefined; } // (still for a text that is to come)
          e.known = false;
          out.changed = e.gone = true;
        } else this.owing = true;
        continue;
      }
      if (mine === there) e.told = false;
      let now = mine; // what the map shows
      if (there !== e.base) {
        const later = !strange && Math.max(editedAt, e.at) >= e.md.at ? 'mine' : 'theirs';
        const r = mergeLines(e.base, mine, there, later);
        if (r.lost) this.copies.push({ md: e.md, text: r.lost === 'mine' ? mine : there, id: t.id, base: e.base, at: r.lost === 'mine' ? Math.max(editedAt, e.at) : 0 });
        e.base = there;
        this.note(e, there);
        const { ahead } = e;
        if (r.text === there && r.text !== mine) e.came = seenOf(there);
        now = r.text;
        if (r.text !== mine) {
          e.ahead = undefined;
          const its = ahead?.start !== undefined && r.text === there;
          this.show(sheet, t, r.text, texts, its ? () => this.itsKept(t, there, ahead!, folded) : undefined);
          out.changed = true;
          // (The .forma may have what was kept for the text here till now: steady tells whether it is to be written.)
          if (its) out.dirty = true;
        }
        if (r.text !== there) out.dirty = true;
      } else if (mine !== there) {
        if (again) out.dirty = true;
        else this.owing = true;
      }
      // A conflict copy was merged into the file here: which card each line is now, the .forma alone can say, and the text it may have been
      // kept for came with that copy.
      if (this.metCopy(e)) {
        const { ahead } = e;
        if (ahead) {
          e.ahead = undefined;
          this.show(sheet, t, now, texts, ahead.start === undefined ? undefined : () => this.itsKept(t, now, ahead, folded));
          out.changed = true;
        }
        out.dirty = true;
      }
    }
    if (out.changed) { relinkDocs(sheets); this.begin(sheets); }
    return out;
  }

  private know(e: Entry, base: string | null): void { e.base = base; e.known = true; }

  /** A text that came with its Node: what it was made from, as far as this session knows. Whether it does; else the file's words go first. */
  private meet(e: Entry, rev: number): boolean {
    const base = bases.get(rev) ?? null;
    this.know(e, base);
    e.rev = rev;
    return base !== null;
  }

  /** The files [inside] went from the map with the file they were in: what only the map had of them goes into copies. */
  private dropped(inside: ReadonlyMap<string, number>, texts: ReadonlyMap<string, string>): void {
    for (const id of inside.keys()) { const text = texts.get(id); if (text !== undefined) this.orphan(id, text); }
  }

  /** Folds [t], and the files inside it, away in the live map: the files inside. */
  private hide(sheet: RawSheet, t: RawTopic, texts: Map<string, string>): Map<string, number> {
    const inside = new Map<string, number>();
    const top = { id: '', rootTopic: t } as RawSheet;
    for (const x of docTopics([top]).filter((y) => openOf(y)).reverse()) {
      const { rev } = openOf(x)!;
      const { text } = foldDoc(sheet, x);
      if (x !== t) { inside.set(x.id, rev); texts.set(x.id, text); }
    }
    return inside;
  }

  /** [t], folded, gets [text]; which lines nothing was kept for is remembered. */
  private unfold(e: Entry, sheet: RawSheet, t: RawTopic, text: string, rev: number): void {
    const known = t[KEEP_KEY] === undefined ? null : idsKept(t.id, t);
    expandDoc(sheet, t, text, rev, dayOf(e.md));
    if (known) for (const id of idsUnder(t)) if (!known.has(id)) (e.read ??= new Set()).add(id);
  }

  /** [t] shows [text] from now on; the files inside it stay as they were. [its]: says what is to be kept for its lines, once [t] is folded. */
  private show(sheet: RawSheet, t: RawTopic, text: string, texts: Map<string, string>, its?: () => Kept | undefined): void {
    const inside = openOf(t) ? this.hide(sheet, t, texts) : new Map<string, number>();
    const kept = its?.();
    if (kept) t[KEEP_KEY] = clone(kept);
    this.unfold(this.entryOf(t), sheet, t, text, this.fresh(t));
    for (let again = true; again;) {
      again = false;
      for (const x of docTopics([{ id: '', rootTopic: t } as RawSheet])) {
        const rev = inside.get(x.id);
        if (rev === undefined || openOf(x)) continue;
        expandDoc(sheet, x, texts.get(x.id)!, rev, dayOf(this.entryOf(x).md));
        inside.delete(x.id);
        again = true;
        break;
      }
    }
    this.dropped(inside, texts);
  }

  private fresh(t: RawTopic): number {
    const e = this.entryOf(t);
    return (e.rev = newRev(e.base));
  }

  // ------------------------------------------------------------ out of the map

  /** Folds [sheets] (a copy of the map in memory) in place: what the .forma is to hold, and the texts. */
  fold(sheets: RawSheet[]): FoldedDoc[] {
    const docs = this.foldAll(sheets);
    this.keepAhead(sheets);
    return docs;
  }

  private foldAll(sheets: RawSheet[]): FoldedDoc[] {
    // A Node that an undo put back under the name its file had before: the .forma gets the name of now.
    for (const t of docTopics(sheets)) {
      const { file } = docOf(t)!, now = this.mds.now(file);
      if (now !== file) this.rename(t, now);
    }
    const owner = new Map(this.shown(sheets).map((t) => [docOf(t)!.file, t.id]));
    return foldSheets(sheets, (file) => owner.get(file));
  }

  /**
   * The folded [sheets] with what the .forma on disk ([disk]) has kept for a file's lines, where that still gives the
   * same map with the text as it is now: typing in a file then changes nothing in the .forma, so it is not written (and
   * not synced) for it. [docs]: the texts.
   */
  steady(sheets: RawSheet[], docs: FoldedDoc[], disk: RawSheet[]): RawSheet[] {
    const out = clone(sheets);
    const was = new Map(docHolders(disk).map((x) => [x.id, x.holder]));
    const texts = new Map(docs.map((d) => [d.id, d.text]));
    // From the inside out: what is kept for a file in a file is part of what is kept for the outer one.
    for (const { id, holder: t } of docHolders(out).reverse()) {
      const p = was.get(id), text = texts.get(id);
      const ref = docOf(t)!, old = p ? docOf(p)! : null;
      if (!p || !old || text === undefined || old.file !== ref.file || old.view !== ref.view || old.draft) continue;
      // (The .forma was for a text that came as a conflict copy, or for one with both devices' words: neither comes any more, and it must not be waited for.)
      const e = this.entries.get(id);
      if (e && !e.ahead && e.md.met.length > 0 && old.seen !== undefined && (old.seen !== textSeen(old.seen) || e.md.met.includes(old.seen))) continue;
      if (ref.view !== 'note' && canon(t[KEEP_KEY]) !== canon(p[KEEP_KEY])) {
        const probe: RawTopic = { ...clone(p), id };
        const sheet = { id: '', rootTopic: { id: '', children: { attached: [probe] } } } as RawSheet;
        expandDoc(sheet, probe, text, 0, e && dayOf(e.md));
        // One that is gone, or moved, would be given to a line that comes later.
        if (!keptFits(probe, p)) continue;
        foldDoc(sheet, probe);
        if (canon(probe[KEEP_KEY]) !== canon(t[KEEP_KEY])) continue;
        // A line that is new to the .forma gets its record now: the Node is known by it from here on, whatever its words become.
        const had = new Set(keptRecords(p).map((r) => r.id));
        if (keptRecords(t).some((r) => !had.has(r.id))) continue;
        // Other words, or another order: the records say so at once. Else the .forma would name an old text, and the other device, which
        // gets the .md on its own, could only guess which card a line is.
        const lines = (x: RawTopic): string => canon((keptOf(x)?.lines ?? []).map((l) => [l.id, l.h]));
        if (lines(p) !== lines(t)) continue;
        // (The status it showed goes with the one it has: another one would look like it was given by a person, store/mergekeep.ts mergeShown.)
        const shown = keptOf(t)?.shown;
        if (p[KEEP_KEY] === undefined) delete t[KEEP_KEY];
        else t[KEEP_KEY] = withShown(clone(p[KEEP_KEY]) as Record<string, unknown>, shown);
      }
      setDoc(t, { seen: old.seen });
    }
    return out;
  }

  /** What is known of [file] as Node [id] shows it; not of another file it showed before (an undo put this one back). */
  private entryFor(id: string, file: string): Entry | undefined {
    const e = this.entries.get(id);
    return e?.md.path === this.mds.now(file) ? e : undefined;
  }

  /** The texts in [docs] that their files do not have, as far as known. */
  changed(docs: FoldedDoc[]): FoldedDoc[] {
    return docs.filter((d) => {
      const e = this.entryFor(d.id, d.file);
      return !e?.known || (d.text !== e.md.text && d.text !== e.base);
    });
  }

  /** Writes [docs] into their files, one after another. [at]: when they were changed. Returns the ones that are not there now, and the copies made. */
  async write(docs: FoldedDoc[], at: number): Promise<{ failed: NotWritten[]; copies: string[] }> {
    const failed: NotWritten[] = [], copies: string[] = [];
    for (const d of docs) {
      const e = this.entryFor(d.id, d.file) ?? this.entryOf({ id: d.id, formaDoc: { file: d.file, view: 'note' } satisfies DocRef });
      const strange = !e.known && !this.meet(e, d.rev);
      const r = await e.md.write({ text: d.text, base: e.base, at: strange ? 0 : Math.max(at, e.at) }, this);
      copies.push(...r.copies);
      if (r.ok) { this.note(e, d.text); e.base = d.text; e.told = false; e.at = 0; continue; }
      failed.push({ doc: d, why: r.why, first: !e.told && !r.soon });
      e.told ||= !r.soon;
      this.owing = true;
    }
    return { failed, copies };
  }

  /** Puts the texts [docs] into the folded [sheets]: they are not in their files (yet). So are texts that no copy could be written of. */
  keepDrafts(sheets: RawSheet[], docs: FoldedDoc[], at: number): void {
    const by = new Map(docs.map((d) => [d.id, d]));
    for (const { id, holder } of docHolders(sheets)) {
      const d = by.get(id);
      if (!d) continue;
      const e = this.entryFor(id, d.file);
      setDoc(holder, { draft: { text: d.text, ...(typeof e?.base === 'string' ? { base: e.base } : {}), at: Math.max(at, e?.at ?? 0) } });
    }
    if (this.copies.length === 0) return;
    for (const { id, holder } of docHolders(sheets)) {
      const c = this.copies.find((x) => x.id === id && !x.gone);
      if (!c || by.has(id)) continue;
      setDoc(holder, { draft: { text: c.text, ...(c.base === null ? {} : { base: c.base }), at: c.at } });
      this.lent = true;
    }
  }

  /** Does the map show any file (or hold the place of one)? */
  any(): boolean { return this.copies.length > 0 || docTopics(this.host.sheets()).length > 0; }

  /** Is there something for adopt() to do: a file with a text the map does not show yet, or ([again]) one that lacks the map's, or a conflict copy was merged in? */
  due(again: boolean): boolean {
    return (again && this.owing) || this.copies.some((c) => again || !c.tried) || this.shown(this.host.sheets()).some((t) => {
      const e = this.entryOf(t);
      return e.md.text !== undefined && (openOf(t) ? !e.known || e.md.text !== e.base || e.met !== e.md.met.length : e.md.text !== null || !e.gone);
    });
  }

  /**
   * Writes the copies adopt() and fill() asked for (none that is there already): their paths, and whether the Node went.
   * [error]: one could not be written; it is tried again with the next look at the files, and the .forma keeps it till then
   * ([only]: not one whose Node is gone, which is nowhere else).
   * [forma]: the .forma is to be written, to keep one or to let go of it.
   */
  async writeCopies(): Promise<{ made: { path: string; gone: boolean }[]; error: Error | null; only: boolean; forma: boolean }> {
    const made: { path: string; gone: boolean }[] = [];
    let error: Error | null = null, only = false;
    for (const c of [...this.copies]) {
      try {
        const path = await c.md.keepCopy(c.text);
        this.copies.splice(this.copies.indexOf(c), 1);
        if (path !== null) made.push({ path, gone: !!c.gone });
      } catch (e) {
        c.tried = true;
        only ||= !!c.gone;
        error = e instanceof Error ? e : new Error(String(e));
        this.owing = true;
      }
    }
    const forma = error !== null || this.lent;
    this.lent = false;
    return { made, error, only, forma };
  }

  /** Is there a file the map does not show the text of yet, because it was not read? */
  unread(): boolean { return this.shown(this.host.sheets()).some((t) => this.entryOf(t).md.text === undefined) || this.due(false); }
}
