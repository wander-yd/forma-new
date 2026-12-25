// Note boxes, Nodes and boards that show an .md of the vault (docs/design/embedded-markdown.md §5 and §6, EM3 to EM5):
// Turn into Markdown file and Bring back into this map, putting a note that is there already into the space, opening the
// file, choosing another when it is not there, and finding one again that was moved. As with a door's move, the words are on disk in the new place before they leave the old one, and neither way is
// an undo step (the map's undo starts again; the other menu item is the way back). Which files are made, read and taken
// to the trash is store/notefile.ts; what is typed in the box is an ordinary edit (store/mapdocs.ts writes it).

import type { BranchItem } from '../branchpick';
import { isAttachment } from '../attach/inuse';
import { OPEN_KEY, docName, docOf, openOf, setDoc } from '../dockey';
import { canAddProp, changeProps, propsOf } from '../note/props';
import type { PropsSource } from '../ui/propsdialog';
import type { Point } from './host';
import { letGoOfDoc } from '../docsettle';
import { namesIn } from '../note/filelinks';
import { addNoteAt } from '../newnote';
import type { Box } from '../layout';
import { PLACE_GAP, placeClear } from '../placement';
import { inFolder, COPY_FOLDER } from '../search/folder';
import { isNoteAt, isNoteBox, noteText } from '../note/model';
import { type LinkRules, moveLinks } from '../note/movelinks';
import { type Saves, savedOf } from '../store/doorfiles';
import { docHolders, docText, docTopics, fileWith, hasProperties, newDocText, titleFile, under } from '../store/fold';
import { canMakeDoc, fileText, makeDoc, takeDoc } from '../store/makedoc';
import { revOf, showDoc } from '../store/mapdocs';
import { type NoteFiles, sameText } from '../store/notefile';
import { conflictOriginal, syncOriginal } from '../store/saves';
import { type RawTopic, type XmindDoc, detachedOf, findTopic } from '../xmind';
import { parentOf } from '../edit';

/** What is asked before a file that something else needs goes: which file, and what needs it. */
export interface KeepQuestion { file: string; why: string[] }

export interface NoteFilesFlowDeps {
  doc(): XmindDoc | null;
  /** The open map's vault path ('' when none). */
  path(): string;
  /** One undo step (viewhost.ts change): [edit] returns the id to select, null when nothing changed. */
  /** One undo step. The selection stays, or ([select]) goes to what [edit] returns. */
  change(edit: () => string | null, select?: boolean): boolean;
  /** The same as what follows from elsewhere: saved and drawn, no undo step. */
  derive(edit: () => string | null): boolean;
  saves(): Saves | null;
  restartUndo(): void;
  files: NoteFiles;
  links: LinkRules;
  /** The .md files of the vault. */
  notes(): string[];
  /** The notes that link to the file [path]; null when the app cannot say. */
  linkedFrom(path: string): string[] | null;
  /** Whether the words of this map link to the file [path], and the other Forma files whose words do. */
  naming(path: string): Promise<{ here: boolean; spaces: string[] }>;
  /** The other Forma files that show the .md [path]. */
  showing(path: string): Promise<string[]>;
  /** Is it known that the file of [t] is not there? */
  gone(t: RawTopic): boolean;
  /** The ids of the topics whose file is known not to be there. */
  lost(): string[];
  /** Every map that shows the .md [from] shows [to] from now on: it is the same file, moved. */
  foundMoved(from: string, to: string): void;
  /** Looks at the files of the map again. */
  check(): void;
  /** Topic [id] shows no file any more: what the store knew of it goes. */
  forget(id: string): void;
  /** Opens the note [path] in a new tab. */
  openNote(path: string): void;
  /** Shows the window of a shown file's properties (ui/propsdialog.ts). */
  showProperties(source: PropsSource): void;
  /** Opens what the link [target], written in the file [from], names. */
  follow(target: string, from: string): void;
  /** Whether a file goes to the trash or stays; null: the person closed the question, and nothing is done. */
  ask(q: KeepQuestion): Promise<'keep' | 'trash' | null>;
  pick(items: BranchItem[], onPick: (item: BranchItem) => void, placeholder: string): void;
  notice(message: string): void;
  /** The map's boxes as they are drawn (map coordinates, the central Node first). */
  layout(): Box[];
  /** The bottom of the view in map units, for what is put at [at] (mapview/host.ts viewBottom). */
  viewBottom(at: Point): number | undefined;
  /** Selects Node or box [id] and brings it into view. */
  show(id: string): void;
  /** Where Add Markdown file… puts its box: the empty spot pressed last, else a place in view. */
  spot(): Point;
}

/** Conflict copies the person was told about (by any tab). */
const told = new Set<string>();

const RESTART_NOTE = 'Undo starts again here';
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const list = (paths: string[]): string => (paths.length <= 3 ? paths.map(nameOf).join(', ') : `${paths.slice(0, 2).map(nameOf).join(', ')} and ${paths.length - 2} more`);

export class NoteFilesFlow {
  /** The file work asked for, one job after another. */
  private work: Promise<void> = Promise.resolve();
  /** The missing files looked for already (topic and path): once each, until an .md came or moved. */
  private looked = new Set<string>();
  /** A box is letting go of its file because it is brought back: that is said here. */
  private bringing = false;

  constructor(private readonly d: NoteFilesFlowDeps) {}

  private queue(job: () => Promise<void>): Promise<void> {
    const run = this.work.then(job).catch((e: unknown) => { this.d.notice(`Forma: ${e instanceof Error ? e.message : String(e)}`); });
    this.work = run;
    return run;
  }

  /** Resolves once the file work asked for so far is done. */
  idle(): Promise<void> { return this.work; }

  private topic(id: string): RawTopic | null {
    const doc = this.d.doc();
    return doc ? findTopic(doc.sheets[0].rootTopic, id) : null;
  }

  /** The .md that has the words of [id], null when the map has them: what a link or a picture in them is relative to. */
  fileOf(id: string | null | undefined): string | null {
    const doc = id ? this.d.doc() : null;
    return doc ? fileWith(doc.sheets[0].rootTopic, id!) : null;
  }

  /** The same for what is drawn of [id] on the map: the text of a note box, the title of a Node (which is not in the file it shows itself). */
  drawnFile(id: string | null): string | null {
    const root = this.d.doc()?.sheets[0].rootTopic;
    return !root || id === null ? null : isNoteAt(root, id) ? fileWith(root, id) : titleFile(root, id);
  }

  /**
   * [drawnFile] for every Node that has one, from one walk of the map: a layout asks for each title that names a picture
   * (space/measure.ts).
   */
  drawnFiles(): ReadonlyMap<string, string> {
    const root = this.d.doc()?.sheets[0].rootTopic, out = new Map<string, string>();
    if (!root) return out;
    const floating = new Set(detachedOf(root));
    const walk = (t: RawTopic, from: string | null): void => {
      const here = docOf(t)?.file ?? from;
      const file = t !== root && isNoteBox(t, floating.has(t)) ? here : from;
      if (file !== null) out.set(t.id, file);
      for (const c of under(t)) walk(c, here);
    };
    walk(root, null);
    return out;
  }

  /** Says it when Nodes under [ids] (and those themselves, but not [id]) show files of their own, whose words cannot become text of a note box; returns whether. */
  holdsFiles(ids: readonly string[], id: string): boolean {
    const files = [...new Set(ids)].flatMap((i) => { const t = this.topic(i); return t ? docTopics([{ id: '', rootTopic: t } as never]).filter((x) => x.id !== id).map((x) => docOf(x)!.file) : []; });
    if (files.length > 0) this.d.notice(`Forma: ${list(files)} ${files.length === 1 ? 'is' : 'are'} shown there. Bring ${files.length === 1 ? 'it' : 'them'} back into this map first`);
    return files.length > 0;
  }

  /** Can [id] get Nodes under it: not a note box that shows a file, nor a Node whose file is not here. */
  takesNodes(id: string): boolean {
    const t = this.topic(id), ref = docOf(t);
    return ref === null || (ref.view !== 'note' && openOf(t) !== null);
  }

  /** Can a Node be put beside [id] (Enter)? Not beside a note box that shows a file, which Enter would make a Node of; a floating Node gets it under it. */
  takesSibling(id: string): boolean {
    const doc = this.d.doc();
    return docOf(this.topic(id))?.view !== 'note' && (!doc || parentOf(doc.sheets[0].rootTopic, id)?.list !== 'detached' || this.takesNodes(id));
  }

  /** The boxes whose long text is shown whole (this tab only, till another map is opened). */
  private readonly whole = new Set<string>();

  /** What the drawing asks about box [id]: its file is known not to be there; all of a long text is shown. */
  box(id: string): { gone: boolean; all: boolean } {
    const t = this.topic(id);
    return { gone: !!t && this.d.gone(t), all: this.whole.has(id) };
  }

  /** Show all, or Show less, of the long text of box [id]. */
  showAll(id: string, on: boolean): void {
    if (on) this.whole.add(id);
    else this.whole.delete(id);
  }

  private readOnly(): boolean {
    if (!this.d.saves()?.readOnly) return false;
    this.d.notice('Forma: this is a read-only copy; nothing was changed');
    return true;
  }

  /** Turn into Markdown file: the words of note box, Node or board [id] go into a new .md beside this map, and it shows that file from then on. */
  toFile(id: string): Promise<void> { return this.queue(() => this.doToFile(id)); }

  private async doToFile(id: string): Promise<void> {
    const doc = this.d.doc(), here = this.d.path(), t = this.topic(id);
    if (!doc || here === '' || !t || !canMakeDoc(doc.sheets[0].rootTopic, id) || this.readOnly()) return;
    const note = isNoteAt(doc.sheets[0].rootTopic, id);
    const path = await this.d.files.freePath(here, note ? noteText(t) : t.title ?? '');
    /** The words of now as the file has them, and what puts the file in their place; null when there is nothing to do any more. */
    const plan = (): { body: string; take: () => void } | null => {
      const sheet = this.d.path() === here && this.d.doc() === doc ? doc.sheets[0] : null, at = sheet && findTopic(sheet.rootTopic, id);
      if (!at || !canMakeDoc(sheet.rootTopic, id) || isNoteAt(sheet.rootTopic, id) !== note) return null;
      if (note) {
        const body = newDocText(moveLinks(noteText(at), here, path, here, this.d.links));
        return { body, take: () => showDoc(sheet, at, path, 'note', body) };
      }
      // (A Node inside another file: its words are written for that one.)
      const made = makeDoc(sheet, id, path, this.fileOf(id) ?? here, here, this.d.links, revOf);
      return made && { body: made.text, take: () => takeDoc(sheet, made.sheet, id) };
    };
    const body = plan()?.body;
    if (body === undefined) return;
    try { await this.d.files.create(path, body); } catch (e) { this.d.notice(`Forma: ${e instanceof Error ? e.message : String(e)}; nothing was changed`); return; }
    const saves = this.d.saves(), failedBefore = saves?.failures ?? 0;
    // Only now do the words leave this map; changed meanwhile (typed, another tab): nothing is done.
    const ok = this.d.path() === here && this.d.doc() === doc && this.d.change(() => {
      let now: ReturnType<typeof plan> = null;
      try { now = plan(); } catch { /* it cannot be written any more: the file made for it is not needed */ }
      if (now?.body !== body) return null;
      now.take();
      return id;
    });
    if (!ok) {
      const kept = this.holds(body, path);
      if (!kept) await this.d.files.discard(path, body);
      this.d.notice(`Forma: ${note ? 'the note box' : 'it'} changed meanwhile${note ? '; it' : ' and'} stays as it was${kept ? `. ${nameOf(path)} was made: delete it if you do not need it` : ''}`);
      return;
    }
    this.d.restartUndo();
    if (!(await savedOf(saves, failedBefore))) { this.d.notice(`Forma: ${nameOf(path)} was made, but this map could not be saved yet`); return; }
    this.d.notice(`Forma: its words are in ${nameOf(path)} now. ${RESTART_NOTE}; Bring back into this map undoes it`);
  }

  /** Bring back into this map: the box or Node keeps its words in the map again, and its file goes to the trash unless something else needs it. */
  bringBack(id: string): Promise<void> { return this.queue(() => this.doBringBack(id)); }

  private async doBringBack(id: string): Promise<void> {
    const doc = this.d.doc(), here = this.d.path();
    if (!doc || here === '' || this.readOnly()) return;
    const saves = this.d.saves(), failedBefore = saves?.failures ?? 0;
    await saves?.idle(); // what was typed last goes into the file first
    let t = this.topic(id);
    const file = docOf(t)?.file;
    if (!t || !file || this.d.doc() !== doc) return;
    if (!openOf(t)) { this.d.notice(`Forma: cannot find ${nameOf(file)}; its words are not here`); return; }
    const text = fileText(doc.sheets[0], id);
    const disk = await this.d.files.read(file);
    if (disk === null ? await this.d.files.there(file) : !sameText(disk, text)) { this.d.check(); this.d.notice(`Forma: ${nameOf(file)} is not saved yet, or cannot be read now; try again in a moment`); return; }
    // Obsidian can delete the attachments of a note that goes to the trash: one that has some always stays.
    const files = this.holds(text, file);
    const added = docOf(t)!.added === true;
    let trash = disk !== null && !files;
    if (trash) {
      const why = await this.needs(file, text);
      if (added) why.unshift('It was in your vault before you put it into a space.');
      if (why.length > 0) {
        const answer = await this.d.ask({ file, why });
        if (answer === null) return;
        trash = answer === 'trash';
      }
    }
    this.bringing = true;
    let ok = false;
    try {
      ok = this.d.path() === here && this.d.doc() === doc && this.d.change(() => {
        const at = findTopic(doc.sheets[0].rootTopic, id);
        if (!at || docOf(at)?.file !== file || !openOf(at) || fileText(doc.sheets[0], id) !== text) return null;
        letGoOfDoc(at); // (docsettle.ts writes its links for this map)
        return id;
      });
    } finally { this.bringing = false; }
    if (!ok) { this.d.notice(`Forma: ${nameOf(file)} changed meanwhile; nothing was brought back`); return; }
    this.d.restartUndo();
    // The file goes only once this map has its words on disk, and only while the box still has them itself.
    if (!(await savedOf(saves, failedBefore))) { this.d.notice(`Forma: this map could not be saved; ${nameOf(file)} is kept`); return; }
    t = this.d.doc() === doc ? this.topic(id) : null;
    if (t && docOf(t)) return;
    if (t) this.d.forget(id);
    if (disk === null) { this.d.notice(`Forma: brought back. ${RESTART_NOTE}`); return; }
    const kept = files ? ' (deleting it could delete its attachments)' : '';
    if (!trash) { this.d.notice(`Forma: brought back; ${nameOf(file)} is still in the vault${kept}. ${RESTART_NOTE}`); return; }
    const went = await this.d.files.discard(file, text);
    if (went === 'gone') this.d.notice(`Forma: brought back; ${nameOf(file)} is in the trash. ${RESTART_NOTE}`);
    else if (went === 'other') this.d.notice(`Forma: brought back; ${nameOf(file)} was changed meanwhile and is kept`);
    else this.d.notice(`Forma: brought back; ${nameOf(file)} is not needed any more, delete it yourself`);
  }

  /** Does [text], in the .md [file], show or link a file that is no note and no map? */
  private holds(text: string, file: string): boolean {
    return [...namesIn(text)].some((name) => isAttachment(name) || !/\.(md|forma|xmind)$/i.test(this.d.links.resolve(name, file) ?? '.md'));
  }

  /** What still needs the file [file] (with the text [text]) beside this box, in words to show. */
  private async needs(file: string, text: string): Promise<string[]> {
    const why: string[] = [];
    if (hasProperties(text)) why.push('It has properties. They have no place in the Forma space and are only in the file.');
    const notes = this.d.linkedFrom(file)?.filter((p) => p !== file) ?? [];
    if (notes.length > 0) why.push(`${notes.length === 1 ? 'A note links' : `${notes.length} notes link`} to it: ${list(notes)}.`);
    const linked = await this.d.naming(file);
    if (linked.here) why.push('Something in this map links to it.');
    if (linked.spaces.length > 0) why.push(`${linked.spaces.length === 1 ? 'A Forma space links' : `${linked.spaces.length} Forma spaces link`} to it: ${list(linked.spaces)}.`);
    const spaces = await this.d.showing(file);
    if (spaces.length > 0) why.push(`It is also shown in ${list(spaces)}.`);
    return why;
  }

  /** Opens the file box [id] shows, in a new tab. */
  open(id: string): void {
    const t = this.topic(id), file = docOf(t)?.file;
    if (!t || !file) return;
    if (this.d.gone(t)) this.d.notice(`Forma: cannot find ${nameOf(file)}`);
    else this.d.openNote(file);
  }

  /**
   * Properties…: the window that shows and changes the properties of the .md box [id] shows (EM6). A change writes into
   * the block at the top of the file only the lines of its property (note/props.ts), as an ordinary undo step.
   */
  properties(id: string): void {
    const doc = this.d.doc(), here = this.d.path(), t = this.topic(id), file = docOf(t)?.file;
    if (!doc || !t || !file) return;
    if (!openOf(t)) { this.d.notice(this.d.gone(t) ? `Forma: cannot find ${nameOf(file)}` : `Forma: ${nameOf(file)} is not read yet`); return; }
    /** The box, while this map is still the one open and its file's words are in it. */
    const at = (): RawTopic | null => {
      const now = this.d.path() === here && this.d.doc() === doc ? this.topic(id) : null;
      return openOf(now) ? now : null;
    };
    this.d.showProperties({
      read: () => {
        const now = at(), head = openOf(now)?.head ?? '';
        // (A file whose block is among its words, as one with mixed line breaks is, gets no second one.)
        return now && { file: docOf(now)!.file, props: propsOf(head), canChange: canAddProp(head) && (/^\uFEFF?---/.test(head) || !hasProperties(docText(now))) };
      },
      change: (c) => {
        if (!at() || this.readOnly()) return;
        this.d.change(() => {
          const now = at(), open = openOf(now);
          if (!now || !open) return null;
          const head = changeProps(open.head ?? '', c);
          if (head === (open.head ?? '')) return null;
          now[OPEN_KEY] = { ...open, head };
          return id;
        });
      },
      notes: () => this.pickable().map((i) => ({ name: i.title, path: i.id })),
      linkTo: (path) => this.d.links.textFor(path, docOf(at())?.file ?? file),
      follow: (target) => this.d.follow(target, docOf(at())?.file ?? file),
      openFile: () => { if (at()) this.open(id); },
    });
  }

  /** Choose file…: box [id], whose file is not there, shows the .md picked instead. */
  choose(id: string): void {
    const doc = this.d.doc(), here = this.d.path(), t = this.topic(id);
    if (!doc || !t || !docOf(t) || openOf(t) || this.readOnly()) return;
    const shown = this.shown();
    const items = this.pickable().filter((i) => !shown.has(i.id));
    if (items.length === 0) { this.d.notice('Forma: there is no other note to choose'); return; }
    this.d.pick(items, (item) => {
      if (this.d.path() !== here || this.d.doc() !== doc) return;
      const ok = this.d.derive(() => {
        const at = findTopic(doc.sheets[0].rootTopic, id);
        if (!at || !docOf(at) || openOf(at) || this.shown().has(item.id)) return null;
        // (A Node or board called after its file still is; another name of its own stays.)
        if (docOf(at)!.view === 'note' || at.title === docName(docOf(at)!.file)) at.title = docName(item.id);
        setDoc(at, { file: item.id, seen: undefined, added: true });
        return id;
      });
      if (ok) this.d.check();
    }, 'Which note does it show?');
  }

  /** The notes to choose from, by name: not a search copy (Forma writes those over), nor a conflict copy. */
  private pickable(): BranchItem[] {
    return this.d.notes()
      .filter((p) => !inFolder(COPY_FOLDER, p) && conflictOriginal(p) === null)
      .map((p) => ({ id: p, title: docName(p), path: p }))
      .sort((a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path));
  }

  /** Add Markdown file…: the note picked is shown in a note box where the space was last pressed (ScreenShell's spot). */
  pickAdd(): void {
    const at = this.d.spot();
    const doc = this.d.doc(), here = this.d.path();
    if (!doc || here === '' || this.readOnly()) return;
    const items = this.pickable();
    if (items.length === 0) { this.d.notice('Forma: there is no note to add'); return; }
    this.d.pick(items, (item) => { if (this.d.path() === here && this.d.doc() === doc) void this.add([item.id], at); }, 'Which note?');
  }

  /**
   * The .md files [paths], which are there already, are shown in note boxes of this space, the first one's top-left corner
   * at [at] (Add Markdown file…, a drag from the file list; EM5). The files are only read. One that the space shows already is gone
   * to instead: a file is in a space once. One undo step for all of them.
   */
  add(paths: readonly string[], at: Point): Promise<void> { return this.queue(() => this.doAdd(paths, at)); }

  private async doAdd(paths: readonly string[], at: Point): Promise<void> {
    const doc = this.d.doc(), here = this.d.path();
    if (!doc || here === '' || this.readOnly()) return;
    const fresh: { path: string; text: string }[] = [];
    const there: string[] = [];
    for (const path of new Set(paths)) {
      if (inFolder(COPY_FOLDER, path)) { this.d.notice(`Forma: ${nameOf(path)} is a search copy, which Forma writes itself; it was not added`); continue; }
      if (this.shown().has(path)) { there.push(path); continue; }
      const text = await this.d.files.read(path);
      if (text === null) this.d.notice(`Forma: cannot read ${nameOf(path)}`);
      else fresh.push({ path, text });
    }
    if (this.d.path() !== here || this.d.doc() !== doc) return;
    if (fresh.length > 0) this.d.change(() => this.put(doc, fresh, at), true);
    if (there.length === 0) return;
    // Nothing new: go to the box that has the first one.
    const box = fresh.length > 0 ? undefined : this.shown().get(there[0]);
    if (box !== undefined) this.d.show(box);
    this.d.notice(`Forma: ${list(there)} ${there.length === 1 ? 'is' : 'are'} in this space already`);
  }

  /** A note box for each of [notes], from [at] downwards and clear of what is there. Returns the first one's id. */
  private put(doc: XmindDoc, notes: { path: string; text: string }[], at: Point): string | null {
    const sheet = doc.sheets[0], ids: string[] = [];
    let want = at; // where the next one's top-left corner goes: each is below the one before
    for (const { path, text } of notes) {
      if (this.shown().has(path)) continue;
      const id = addNoteAt(sheet, at, { w: 0, h: 0 }), t = findTopic(sheet.rootTopic, id)!;
      showDoc(sheet, t, path, 'note', text);
      setDoc(t, { added: true });
      // How big it is is known now: its top-left corner goes where it is wanted.
      const boxes = this.d.layout(), root = boxes[0], box = boxes.find((b) => b.id === id);
      if (box && root) {
        const p = t.position as Point, corner = { x: box.x - (root.x + root.w / 2), y: box.y - (root.y + root.h / 2) };
        t.position = { x: Math.round(p.x + want.x - corner.x), y: Math.round(p.y + want.y - corner.y) };
      }
      ids.push(id);
      // One at a time: where there is no room in view, it stays where it was wanted, which is below the others.
      placeClear(sheet, [[id]], () => this.d.layout(), undefined, { maxBottom: this.d.viewBottom(at) });
      const laid = this.d.layout(), placed = laid.find((b) => b.id === id);
      if (placed) want = { x: at.x, y: Math.ceil(placed.y + placed.h - (laid[0].y + laid[0].h / 2)) + PLACE_GAP };
    }
    return ids[0] ?? null;
  }

  /** The files this map shows, each with the Node that shows it. */
  private shown(): Map<string, string> {
    const doc = this.d.doc(), out = new Map<string, string>();
    for (const t of doc ? docTopics(doc.sheets) : []) {
      // (What is in a file that is not here now is shown inside it: the .forma keeps which files those were.)
      const holders = openOf(t) ? [t] : docHolders([{ id: '', rootTopic: t } as never]).map((h) => h.holder);
      for (const h of holders) if (!out.has(docOf(h)!.file)) out.set(docOf(h)!.file, t.id);
    }
    return out;
  }

  /**
   * The map was drawn: each file that is not there is looked for once by what it held last (moved while Obsidian was
   * closed); found for certain, what showed it goes on with it. Cards and Gantt rows too, which are no boxes.
   */
  missing(): void {
    const ids = this.d.lost();
    if (ids.length === 0) return;
    const due = ids.flatMap((id) => {
      const ref = docOf(this.topic(id));
      const key = ref ? `${id}\n${ref.file}` : '';
      if (!ref?.seen || this.looked.has(key)) return [];
      this.looked.add(key);
      return [{ file: ref.file, seen: ref.seen }];
    });
    if (due.length === 0 || this.d.saves()?.readOnly) return;
    void this.queue(async () => {
      for (const x of due) {
        const doc = this.d.doc();
        const to = await this.d.files.moved(x.file, x.seen, new Set(this.shown().keys()));
        if (to === null || this.d.doc() !== doc) continue;
        // (It may be back, or shown by another box, by now.)
        const still = doc ? docTopics(doc.sheets).find((t) => docOf(t)!.file === x.file) : undefined;
        if (!still || openOf(still) || !this.d.gone(still) || this.shown().has(to)) continue;
        this.d.foundMoved(x.file, to);
        this.d.notice(`Forma: ${nameOf(x.file)} was moved: it is ${to} now`);
      }
    });
  }

  /** An .md came or was renamed: the missing files may be found now. A conflict copy of a file shown here is said once. */
  noteCame(path: string): void {
    this.looked.clear();
    this.tellCopy(path);
  }

  /** The map was opened: conflict copies of the files it shows that came while it was closed are said. */
  loaded(): void {
    this.looked.clear();
    this.whole.clear();
    if (this.shown().size > 0) for (const p of this.d.notes()) this.tellCopy(p);
  }

  private tellCopy(path: string): void {
    const original = syncOriginal(path); // (one Forma made is said when it is made)
    if (original === null || told.has(path) || !this.shown().has(original)) return;
    told.add(path);
    this.d.notice(`Forma: ${nameOf(original)} was changed on two devices; the other version is in ${nameOf(path)}`);
  }

  /** The ones of [files] that are not known to be gone. */
  private inVault(files: readonly string[]): string[] { return files.filter((f) => this.d.links.exists?.(f) !== false); }

  /** Boxes with the files [all] became something else (docsettle.ts). */
  left(all: readonly string[]): void {
    const files = this.inVault(all);
    if (this.bringing || files.length === 0) return;
    this.d.notice(`Forma: ${list(files)} ${files.length === 1 ? 'is' : 'are'} still in the vault, but not shown here any more`);
  }

  /** What deleting the Nodes [ids] leaves, as a notice to show (null: they show no file that is there). */
  going(ids: readonly string[]): string | null {
    const files = this.inVault(ids.flatMap((id) => { const t = this.topic(id); return t ? docTopics([{ id: '', rootTopic: t } as never]).map((x) => docOf(x)!.file) : []; }));
    return files.length === 0 ? null : `Forma: ${list(files)} ${files.length === 1 ? 'is' : 'are'} still in the vault; only what showed ${files.length === 1 ? 'it' : 'them'} is gone`;
  }
}
