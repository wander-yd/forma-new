// The commands on the bus that the screen runs itself: a new kind of command gets its case here, unless a space object
// runs it (space/objects/registry.ts). Part of the map screen (src/mapscreen.ts).
import { setBalanced } from '../sides';
import { type RawTopic, type RawSheet, MANY_IDS, detachedOf, findTopic, indexTopics } from '../xmind';
import { NOTE_ACTIONS, type NoteAction } from '../note/actions';
import { takesNodeNote } from '../note/model';
import { placeClear } from '../placement';
import { addChild, addSibling, toggleFold, resetWidth } from '../edit';
import type { Command } from '../viewhost';
import { foldToLevel, unfoldAll } from '../space/focus';
import { isPage } from '../page';
import { docOf } from '../dockey';
import { showAs } from '../store/makedoc';
import type { ScreenParts } from './parts';

/** What a picked menu item, a button or a key does to the map (the bus's commands, viewhost.ts Command). */
export class ScreenCommands {
  constructor(private readonly s: Pick<ScreenParts, 'backlinks' | 'bars' | 'boundaries' | 'boxes' | 'connectors' | 'doors' | 'editing' | 'filing' | 'fitting' | 'freeFiles' | 'freeFrames' | 'gestures' | 'host' | 'keepCorner' | 'links' | 'mapLayout' | 'menus' | 'noteFiles' | 'notePages' | 'notePictures' | 'objects' | 'pdfNotes' | 'pageTurn' | 'pins' | 'pitch' | 'places' | 'preview' | 'render' | 'sharing' | 'shell' | 'where' | 'viewport'>) {}

  run(c: Command): void {
    // A space object's own command (Turn into Kanban, Show Sprint, End Sprint, a picture's items) is the object's.
    if (this.s.objects.run(c)) return;
    switch (c.do) {
      case 'boundary': this.boundary(c); break;
      case 'boundary-fold': this.s.boundaries.fold(c.id, c.on); break;
      case 'boundary-colour': this.s.boundaries.colour(c.colour); break;
      case 'summary': this.s.boundaries.makeSummary(); break;
      case 'connect': this.s.connectors.start(c.ids); break;
      case 'connector':
        if (c.act === 'text') this.s.connectors.rename(); else if (c.act === 'remove') this.s.connectors.remove();
        else if (c.act === 'reshape') this.s.connectors.reshape(); else this.s.connectors.goOther();
        break;
      case 'connector-arrows': this.s.connectors.arrows(c.arrows); break;
      case 'connector-colour': this.s.connectors.colour(c.colour); break;
      case 'connector-menu': this.s.menus.ofConnector(c.of, c.event); break;
      case 'board-open': this.s.places.show(c.id); break;
      case 'show-note': this.s.notePages.open(c.id); break;
      case 'write-note': this.writeNote(c.id); break;
      case 'pdf-line': this.s.pdfNotes.run(c); break;
      case 'link-back': this.s.links.goBack(); break;
      case 'add-link': {
        const box = this.s.host.selectedIds.length === 1 ? this.s.boxes.find((b) => b.id === this.s.host.selected) : undefined;
        if (box) this.s.editing.addLink(box);
        break;
      }
      case 'title-mark': this.s.editing.markTitle(c.mark); break;
      case 'title-link': this.s.editing.linkTitle(); break;
      case 'search': this.s.places.search(); break;
      case 'recentre': this.s.fitting.recentre(); break;
      case 'fit-all': this.s.fitting.all(); break;
      case 'new-note': {
        const at = this.s.gestures.floatingPoint;
        if (at) this.s.editing.newNoteAt(this.s.viewport.toScreen(at));
        break;
      }
      case 'new-node': {
        const at = this.s.gestures.floatingPoint;
        if (at) this.s.editing.newNodeAt(this.s.viewport.toScreen(at));
        break;
      }
      case 'new-flowchart': {
        const at = this.s.gestures.floatingPoint;
        if (at) this.s.notePages.askFlowchartAt(at);
        break;
      }
      case 'fit-selection': this.s.fitting.selection(); break;
      case 'keys': this.s.menus.keys(); break;
      case 'share': this.s.sharing.open(); break;
      case 'pitch': this.s.pitch.open(c.id); break;
      case 'turn': if (c.to === 'page') this.s.pageTurn.turnIntoPage(); else this.s.pageTurn.turnBack(); break;
      case 'backlinks': this.s.backlinks.show(c.id); break;
      case 'door': this.door(c.act, c.id ?? this.s.host.selected); break;
      case 'add-child': this.addChild(); break;
      case 'add-sibling': this.addSibling(false); break;
      case 'add-from-editor': this.s.editing.handOver(() => (c.child ? this.addChild() : this.addSibling(false))); break;
      case 'fold': this.toggleFold(); break;
      case 'focus-branch': this.s.where.go(c.id); break;
      case 'fold-level': this.foldBranch(c.id, c.level); break;
      case 'unfold-all': this.foldBranch(c.id, null); break;
      case 'balance': this.balance(c.id, c.on); break;
      case 'reset-width': this.resetWidth(); break;
      case 'add-note': this.s.noteFiles.pickAdd(); break;
      case 'add-files': this.s.bars.attachTool?.pick(); break;
      case 'move-to': this.s.filing.moveTo(); break;
      case 'tags': this.s.filing.openTags(); break;
      case 'when-pick': this.s.filing.openWhen(); break;
      case 'more': this.s.menus.more(c.event); break;
      case 'doc': this.noteFile(c.act, c.id); break;
      case 'note': {
        const a = NOTE_ACTIONS.find((x) => x.key === c.key);
        if (!a || !this.s.host.doc) break;
        if (a.key === 'note' && this.s.noteFiles.holdsFiles(this.s.host.selectedIds.includes(c.id) ? this.s.host.selectedIds : [c.id], c.id)) break;
        if (docOf(findTopic(this.s.host.doc.sheets[0].rootTopic, c.id))) {
          // (The other two make something else of the words than the file says.)
          if (a.key === 'note' || a.key === 'map') this.showFile(c.id, a.key === 'note' ? 'note' : 'branch');
          break;
        }
        // A note that is only a picture turned into one node is a picture Node, drawn where it was (a plain Node would show the raw ![[…]] line).
        if (a.key === 'topic' && this.s.notePictures.takeOut(c.id)) break;
        // A board folded back into a note keeps its top-left corner, as the note did when it became the board (6b).
        const board = a.key === 'note' ? this.s.boxes.find((b) => b.id === c.id && b.panel && b.floating) : undefined;
        const corner = board ? { x: board.x, y: board.y } : null;
        let folded = false;
        this.s.host.change(() => {
          const sheet = this.s.host.doc!.sheets[0];
          const next = this.noteAction(a, sheet, c.id, this.s.host.selectedIds);
          if (next !== null && corner) { this.s.keepCorner(sheet, c.id, corner); folded = true; }
          return next;
        });
        // Its corner is in the file now: the screen shift that held it goes (only when the board did fold).
        if (folded) { this.s.pins.drop(c.id); this.s.render(); }
        break;
      }
    }
  }

  /** [id], which shows an .md, shows it as a note box or as Nodes from now on: one undo step, the words and the top-left corner stay. */
  private showFile(id: string, view: 'note' | 'branch'): void {
    const box = this.s.boxes.find((b) => b.id === id);
    if (!box) return;
    this.s.host.finishEditing?.(true);
    const corner = { x: box.x, y: box.y };
    const done = this.s.host.change(() => {
      const sheet = this.s.host.doc!.sheets[0], t = findTopic(sheet.rootTopic, id);
      if (!t || (view === 'note' && !detachedOf(sheet.rootTopic).includes(t)) || !showAs(sheet, t, view)) return null; // (a Node in a tree is no note box)
      if (view === 'note') { t.position = corner; this.s.pins.drop(id); } // (such a box is placed by its corner: layout.ts DOC_ANCHOR)
      else this.s.keepCorner(sheet, id, corner);
      return id;
    });
    if (done) { this.s.pins.drop(id); this.s.render(); }
  }

  /** Runs a note action; the maps it makes keep clear of the notes and maps already on the canvas. */
  private noteAction(a: NoteAction, sheet: RawSheet, id: string, ids: string[]): string | null {
    const had = new Set((detachedOf(sheet.rootTopic)).map((t) => t.id));
    const next = a.run(sheet, id, ids);
    if (next === null || (a.key !== 'split' && a.key !== 'map' && a.key !== 'paragraphs')) return next;
    // The note's own spot first, then the parts split off after it, each below the one before.
    const made = detachedOf(sheet.rootTopic).map((t) => t.id).filter((x) => x === id || !had.has(x));
    placeClear(sheet, made.map((x) => [x]), () => this.s.mapLayout(sheet.rootTopic));
    return next;
  }

  /** A door command (menus, keys): open door [id], make Node [id] one, make it a plain Node again, or go up a file. */
  private door(act: 'open' | 'make' | 'remove' | 'up' | 'out' | 'back', id: string | null): void {
    if (act === 'up') { this.s.where.up(); return; }
    if (!id) return;
    if (act === 'open') void this.s.doors.open(id);
    else if (act === 'make') void this.s.doors.make(id);
    else if (act === 'out') void this.s.doors.moveOut(id);
    else if (act === 'back') void this.s.doors.bringBack(id);
    else this.s.doors.remove(id);
  }

  /** Note box [id] and the .md it shows (menus): what was typed is kept first. */
  private noteFile(act: 'make' | 'back' | 'open' | 'choose' | 'props', id: string): void {
    this.s.host.finishEditing?.(true);
    const files = this.s.noteFiles;
    if (act === 'make') void files.toFile(id);
    else if (act === 'back') void files.bringBack(id);
    else if (act === 'open') files.open(id);
    else if (act === 'props') files.properties(id);
    else files.choose(id);
  }

  private boundary(c: Extract<Command, { do: 'boundary' }>): void {
    const b = this.s.boundaries, at = this.s.gestures.floatingPoint;
    if (c.act === 'make') b.make(c.ids);
    else if (c.act === 'name') b.rename();
    else if (c.act === 'fit') b.fit();
    else if (c.act === 'here') { if (at) b.makeHere(at); }
    else b.remove();
  }

  /** Fold the branch under [id] to [level], or unfold all of it (null). One undo step; the file keeps the folds, as for any fold. */
  private foldBranch(id: string, level: 1 | 2 | 3 | null): void {
    // What the screen draws as a board is one piece, with no levels in it.
    const panels = this.s.objects.panels();
    const skip = (t: RawTopic): boolean => panels?.measure(t) !== undefined;
    this.s.host.finishEditing?.(true);
    const wrote = this.s.host.fold(() => {
      const root = this.s.host.doc!.sheets[0].rootTopic;
      const changed = level === null ? unfoldAll(root, id, skip) : foldToLevel(root, id, level, skip);
      return changed ? id : null;
    }, true);
    if (!wrote) this.s.render(); // (asking for the panels began a layout: the boards and Gantts wait for the rest of it)
  }

  /** Balance both sides of floating Node [id], or stop (one undo step; the selection stays). */
  private balance(id: string, on: boolean): void {
    this.s.host.finishEditing?.(true);
    this.s.host.change(() => {
      const t = findTopic(this.s.host.doc!.sheets[0].rootTopic, id);
      return t && setBalanced(t, on) ? id : null;
    }, false, true);
  }

  /** A page's title (src/page.ts) is selected: it takes no branch, Tab and Enter only end its typing. */
  private onPageTitle(): boolean {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    return !!root && this.s.host.selected === root.id && isPage(root);
  }

  /** Add note, Edit note and F4: a phone types in the note page, a desktop in the Node's note window. */
  private writeNote(id: string): void {
    this.s.host.finishEditing?.(true);
    const root = this.s.host.doc?.sheets[0].rootTopic;
    // The same refusals as the menus (F4 comes here with any selection): a page's title, a board or other box, a note box.
    const box = this.s.boxes.find((b) => b.id === id);
    if (!root || this.s.host.viewOnly || (id === root.id && isPage(root)) || box?.panel || box?.noteLines || !takesNodeNote(root, id)) return;
    if (this.s.shell.platform.isPhone) { this.s.notePages.write(id); return; }
    this.s.host.selected = id;
    this.s.render(true);
    this.s.preview.write(id);
  }

  addChild(): void {
    if (this.s.host.viewOnly || this.onPageTitle()) return;
    const id = this.s.host.selected;
    if (id && this.s.freeFrames.has(id)) return; // (undo can leave one selected that a look hides)
    // A card of a board: the new subtask is typed first, for one card only (the Node itself is made once it has text).
    if (id && this.s.objects.keyOn(id, 'Tab') === 'subtask') {
      if (this.s.host.selectedIds.length === 1) this.s.objects.addChild(id);
      return;
    }
    if (id && !this.s.freeFiles.has(id) && this.s.noteFiles.takesNodes(id)) this.s.host.change(() => addChild(this.s.host.doc!.sheets[0].rootTopic, id), true);
  }

  addSibling(before: boolean): void {
    if (this.s.host.viewOnly || this.onPageTitle()) return;
    const id = this.s.host.selected;
    if (id && this.s.freeFrames.has(id)) return; // (undo can leave one selected that a look hides)
    if (id && !this.s.freeFiles.floats(id) && this.s.noteFiles.takesSibling(id)) this.s.host.change(() => addSibling(this.s.host.doc!.sheets[0].rootTopic, id, before), true);
  }

  toggleFold(): void {
    const ids = this.s.host.selectedIds;
    const one = this.s.host.selected;
    if (one && this.s.freeFrames.has(one)) { this.s.boundaries.fold(one, !this.s.freeFrames.folded(one)); return; }
    // A box drawn as an object, or a Node drawn inside one (a board's card: shown by its board), does not fold.
    const chosen = new Set(ids);
    if (ids.length === 0 || this.s.boxes.some(b => b.panel && chosen.has(b.id)) || ids.some(id => this.s.objects.owners([id])[0] !== id)) return;
    const id = this.s.host.selected!;
    // Several selected: all fold if the active one would fold, else all unfold.
    this.s.host.fold(() => {
      const root = this.s.host.doc!.sheets[0].rootTopic;
      const folding = findTopic(root, id)?.branch !== 'folded';
      const index = ids.length > MANY_IDS ? indexTopics(root) : undefined; // one walk, not one per selected Node
      for (const x of ids) {
        const t = index ? index.topics.get(x) : findTopic(root, x);
        if (t && (t.branch === 'folded') !== folding) toggleFold(root, x, t);
      }
      return id;
    });
  }

  private resetWidth(): void {
    const id = this.s.host.selected;
    if (id && this.s.host.doc) this.s.host.change(() => resetWidth(this.s.host.doc!.sheets[0].rootTopic, id));
  }
}
