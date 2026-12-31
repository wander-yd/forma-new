// One host per view of a file, shared by its presentation modes. No SVG, hit testing or viewport state here.
// The document, its undo and its saving belong to the file's MapStore (src/store/mapstore.ts), shared by every view
// of the same file; this host keeps what is the view's own: the selection, the multi-select mode, the typing.
import { type TimeOffer, type WrittenTime, offerAt } from './whentake';
import type { Clock, Words } from './whenwords';
import type { Crop } from './attach/crop';
import { type XmindDoc, type RawSheet, type RawTopic, type TopicIndex, MANY_IDS, detachedOf, findTopic, indexTopics } from './xmind';
import { isFreeFrame, sizeOf } from './frame';
import { type MeasureNote, preserveFloatingPositions } from './layout';
import { deleteTopics } from './edit';
import { removeNote } from './newnote';
import { speed } from './core/speedlog';
import { duplicate, type PasteMode, type TextPasteMode } from './paste';
import { canShowNumbers, foldedIds, isNoteAt, setNote, setNoteText, setNumbers, type NoteAction } from './note';
import { topLevel } from './selection';
import { type ViewLook, setViewDaywheelLook, setViewDaywheelSize, settleViews } from './board/branchview';
import { isBranchView } from './viewkey';
import { type Status, isLeafDoor, isLeafTask, setLane, setManual, setReference, settleTasks, today } from './board/model';
import { type Picked, applyPicked, canSetLane, laneRuleAll } from './viewmenu';
import { canMarkReference, takesStatus } from './takes';
import type { Priority } from './board/priority';
import { type NewSprint, type AddResult, type Sprint, addSprint, canPin, setSprint } from './sprint/model';
import { type BoxDisplayChange, type LaneStyle, addSprintBox, boxInfo, setBoxDisplay, setBoxFoldedRows, setBoxLaneCards, setBoxLanes, setBoxOpen, setBoxSize, setBoxStyle } from './sprint/box';
import { type DaywheelLook, addDaywheelBox, setDaywheelBoxLook, setDaywheelBoxSize } from './planner/box';
import { type EndInput, type EndResult, endSprint } from './sprint/end';
import { canBeLane } from './sprint/cards';
import { dropOnSprint } from './sprint/drop';
import { Bus } from './core/bus';
import { pinOn, priorityOn, statusOn, tagOn, timesOn } from './cardedits';
import type { When } from './when';
import { ViewClipboard } from './viewclipboard';
import { settleDocs } from './docsettle';
import { type LinkRules, moveLinks } from './note/movelinks';
import { wordsHere } from './dockey';
import { MapStore, OUTSIDE, type StoreView } from './store/mapstore';
import { looksOnly } from './viewonly';
import { type Sheets, reading } from './store/livesnap';
import { settleSpans } from './spans';
import { type Arrows, dropLines, linesOf, settleLines } from './connectors';
import { relinkAll } from './note/keep';

/** Something a person asked for, from a menu, a button or a key. Plain data, so a menu can be checked in a test. */
export type Command =
  | { do: 'toggle-kanban'; id: string }
  /** Turn into Gantt, and back (mapview/gantts.ts). */
  | { do: 'toggle-gantt'; id: string }
  | { do: 'board-open'; id: string }
  /** Another look at the branch of Node [id], in a box beside it (docs/design/add-view.md). */
  | { do: 'add-view'; id: string; as: ViewLook }
  /** A phone: open the note of Node or card [id] in the note page (read only; NP3). */
  | { do: 'show-note'; id: string }
  /** Types in the note of Node [id], which may have none yet (Add note, F4). */
  | { do: 'write-note'; id: string }
  /** Split by line on a board that came from a note, on or off (Kanban 6c, note/convert.ts splitBoard). */
  | { do: 'split-lines'; id: string; on: boolean }
  | { do: 'numbers'; on: boolean }
  | { do: 'cut' | 'copy' | 'duplicate' | 'delete' | 'fold' | 'edit' | 'reset-width' | 'multi-select' }
  /** Move the selection to a branch picked by typing (src/branchpick.ts). */
  | { do: 'move-to' }
  /** Open the tag box for the selection (src/tagpick.ts): add and take away tags (design 2026-12-15, tags T2). */
  | { do: 'tags' }
  | { do: 'undo' | 'redo' | 'add-child' | 'add-sibling' | 'copy-outline' | 'paste-separate' }
  /** Copy a link to the selected note or node (src/note/linkcopy.ts), and go back to where the map was before a link was followed. */
  | { do: 'copy-link' | 'link-back' }
  /** Add link… on the selected Node: its title opens for typing with the link box (A3, design node-title-editing.md). */
  | { do: 'add-link' }
  /** The phone's typing bar, for a title in the text box: B or I around the picked words, or 🔗 the link box (A3). */
  | { do: 'title-mark'; mark: 'bold' | 'italic' }
  | { do: 'title-link' }
  /** Open the search box (the button at the top right; Ctrl+F does the same). */
  | { do: 'search' }
  /** Show only the branch of Node [id] (null: all branches again), as the tabs at the top do (space/focus.ts). */
  | { do: 'focus-branch'; id: string | null }
  /**
   * A door to another Forma file (door.ts, mapview/doors.ts): open it, make Node [id] one, make it a plain Node again, go
   * up to the file with a door here, move Node [id]'s branches to a file of their own ('out'), or bring its file back ('back').
   */
  | { do: 'door'; act: 'open' | 'make' | 'remove' | 'up' | 'out' | 'back'; id?: string }
  /** A boundary round the selected Nodes, or on the selected boundary: type its name, take it away (space/boundaries.ts). */
  /** [ids]: what to put it round, when that is not just what is selected. */
  | { do: 'boundary'; act: 'make' | 'name' | 'remove' | 'fit' | 'here'; ids?: string[] }
  /** A free frame folded or opened; the selected ones in a colour (null: grey). */
  | { do: 'boundary-fold'; id: string; on: boolean }
  | { do: 'boundary-colour'; colour: number | null }
  /**
   * Connects the two things [ids] (left out: the two selected), or with one waits for a press on what to connect it to
   * (space/connectors.ts); and what is done to the selected connector.
   */
  | { do: 'connect'; ids?: readonly string[] }
  | { do: 'connector'; act: 'text' | 'other-end' | 'remove' | 'reshape' }
  | { do: 'connector-arrows'; arrows: Arrows }
  /** [colour]: the number of a branch colour; null: grey. */
  | { do: 'connector-colour'; colour: number | null }
  /** A phone's Arrow or Colour of the selected connector: its menu, at [event]. */
  | { do: 'connector-menu'; of: 'arrows' | 'colours'; event: MouseEvent }
  /** A summary of the selected Nodes: a bracket with a Node of its own (space/boundaries.ts). */
  | { do: 'summary' }
  /** Fold every Node under [id] at [level] (1 = its children) and open the ones above; Unfold all opens the whole branch. */
  | { do: 'fold-level'; id: string; level: 1 | 2 | 3 }
  | { do: 'unfold-all'; id: string }
  /** Split the children of floating Node [id] on both sides by themselves, or put each back on the side it was put (src/sides.ts). */
  | { do: 'balance'; id: string; on: boolean }
  /** Go to the central Node and its first branches and fit them to the view (the button beside Search, the right-click menu, the command). */
  | { do: 'recentre' }
  /** The selected boxes brought into view, as Shift+2 does (a box's Fit button on the top bar). */
  | { do: 'fit-selection' }
  /** One of a box's own switches, pressed on the top bar (space/objects/object.ts BoxSwitch). */
  | { do: 'box-switch'; id: string; key: string }
  /** The "Keys" window: every key and mouse action of a space (src/keysheet.ts). */
  | { do: 'keys' }
  /** Pitch (src/pitch/): full screen, part by part. [id]: from this Node or boundary; left out: the whole space, or the branch that is looked at alone. */
  | { do: 'pitch'; id?: string }
  /** The Share window (src/sharing/window.ts). */
  | { do: 'share' }
  /** Turn the mind map into a page, or the page made from one back into a mind map (src/centre.ts, the right-click menu and the commands). */
  | { do: 'turn'; to: 'page' | 'map' }
  /** Copy a link to block [index] of note [id] (its line gets an id the first time; note/lines.ts). */
  | { do: 'copy-line-link'; id: string; index: number }
  | { do: 'copy-picture'; target: string; /** What of the picture is shown, when it is cropped. */ crop?: Crop; /** The .md the picture is named in, when it is not the map (a note box that shows one). */ from?: string }
  /** The list of who links to the note box, Node or card [id] (note/backlinks.ts). */
  | { do: 'backlinks'; id: string }
  /** [fromBlank]: the phone's Paste on empty space, which then hides itself. */
  /** [copied]: what a paste event held, used instead of reading the clipboard again. */
  | { do: 'paste'; fromBlank?: boolean; copied?: { text: string; html: string } }
  /** The typing bar: keep what was typed, then add a topic. */
  | { do: 'add-from-editor'; child: boolean }
  | { do: 'done-editing' }
  /** The phone's ⋮ button, opening its menu at [event]. */
  | { do: 'more'; event: MouseEvent }
  | { do: 'select'; ids: string[] }
  /** Set the status of the selected topics that can have one (leaves; src/board/model.ts). */
  | { do: 'status'; status: Status }
  | { do: 'auto' }
  | { do: 'reference'; on: boolean }
  /** Show the Node as a lane or as a card in the board above it (display only; formaTask.lane). [view]: the box it was picked in. */
  | { do: 'lane'; on: boolean; view?: string }
  /** Set the priority (0 = none) of the selected topics that can have one (src/board/priority.ts). */
  | { do: 'priority'; priority: Priority }
  /** Give the selected Nodes that take a time (whenmarks.ts) this time, or take it away (null). */
  | { do: 'when'; when: When | null }
  /** The window (desktop) or sheet (phone) that picks any time for the selected Nodes. */
  | { do: 'when-pick' }
  /** Pin the selected Nodes that can be pinned to Sprint [sprint], or take their pin off (null). */
  | { do: 'sprint-pin'; sprint: string | null }
  /**
   * Open the New Sprint window; [pin]: pin the selection to the new Sprint (from a menu with no Sprint yet). Its box goes
   * where the right-click was with [here] (New Sprint here…), else beside the other Sprint boxes.
   */
  | { do: 'sprint-new'; pin: boolean; here?: boolean }
  /** A Daywheel box where the right-click was (planner B1). */
  | { do: 'daywheel-new' }
  /** Add Markdown file…: pick an .md of the vault and show it in a note box, where the space was last pressed (EM5). */
  | { do: 'add-note' }
  /** Add files…: the system's picker; what is chosen goes on the space where it was last pressed (a phone). */
  | { do: 'add-files' }
  /** New note on empty space: an empty note box where the space was last pressed, typed in at once. */
  | { do: 'new-note' }
  /** New Node on empty space: a floating Node where the space was last pressed, typed in at once. */
  | { do: 'new-node' }
  /** New flowchart: a note box with a flowchart of one step, where the space was last pressed, its words typed at once. */
  | { do: 'new-flowchart' }
  /** Fit whole map: every Node and object in view. */
  | { do: 'fit-all' }
  /** Show the box of Sprint [id] (the one that runs when left out): the view moves to it, or it is put where the right-click was ([here]) or beside the others. */
  | { do: 'sprint-show'; id?: string; here?: boolean }
  /** The End Sprint window for Sprint [id] (from its box). */
  | { do: 'sprint-end'; id: string }
  /** Draw cards [ids] of Sprint box [box] as lanes ([on]) or as cards again (SL1). Only the box changes. */
  | { do: 'sprint-lane'; box: string; ids: string[]; on: boolean }
  | { do: 'note'; key: NoteAction['key']; id: string }
  /** Note box [id] and the .md it shows (mapview/notefiles.ts): make one of its words, bring them back, open it, choose another for one that is gone. */
  | { do: 'doc'; act: 'make' | 'back' | 'open' | 'choose' | 'props'; id: string }
  /**
   * A free picture's own items (right-click): open its file in Obsidian, give it its default size again, or make it a note
   * box that holds only it (to-note); and a note box that is only one picture, made a free picture (take-out).
   */
  | { do: 'file'; key: 'open' | 'reset-size' | 'to-note' | 'take-out' | 'crop' | 'copy-file' | 'show-folder' | 'open-default' | 'share' | 'show-pages' | 'show-card' | 'start-page' | 'show-cover' | 'show-sheet'; id: string }
  /** A PDF written in note or Node [id] (the [nth] of [file]'s there; screen/pdfnotes.ts). [of]: the note box or title, or the Node's note. */
  | { do: 'pdf-line'; act: 'show-pages' | 'show-card' | 'start-page' | 'open'; id: string; of: 'box' | 'note'; file: string; nth: number }
  /** The paste options chip: paste the same text again another way, or make [mode] the default. */
  | { do: 'paste-as'; mode: PasteMode }
  | { do: 'paste-default'; mode: TextPasteMode };

export type CommandName = Command['do'];

/** [hint]: what is shown at the right of the row: the key that does the same ('Mod' is Ctrl, or Cmd on a Mac), or the day a When choice gives; only the desktop menu draws it. */
export interface MenuItem { title: string; icon?: string; checked?: boolean; hint?: string; cmd: Command }
export interface SubMenu { title: string; icon?: string; sub: MenuEntry[] }
/** A menu as data: items, submenus and separators ('-'), in order. */
export type MenuEntry = MenuItem | SubMenu | '-';

export interface ViewEvents {
  command: [Command];
  /** A press on the background or an element began (not on the bars or menus). */
  press: [];
  /** An edit is about to be made (one undo step). */
  change: [];
  /** Undo or redo took a step: what was derived from other files (a door's title, X4) may be old again. */
  stepped: [];
  /** The presentation moved or was drawn again. */
  moved: [];
}

/** The file view supplies these once. Presentation callbacks use the current mode. */
export interface ViewEffects {
  /** A look-only screen (sharing, S2): change() does nothing, only fold() edits, and only commands that look are sent. */
  readonly viewOnly?: boolean;
  /** Draws the map again; [onlySelection]: only what is selected changed (the last layout may be used, I4). */
  render(onlySelection?: boolean): void;
  /** Saves the document: only for a host given a document with open() (tests); a file's MapStore saves itself. */
  save?(): void;
  cancelReveal(): void;
  /** Today and, where a typed hour can go into the Daywheel, its clock; left out: the calendar's day and no hours. */
  moment?(): { today: string; clock?: Clock };
  /** A time taken in a title or card was written on a Node of [file] (left out: the open one). */
  timeWritten?(written: WrittenTime, file?: string): void;
  edit(id: string): void;
  insertInEditor(id: string, text: string): boolean;
  /** Note [id] is being typed in: gives block [index] its id (none of [taken]) and returns it with the text so far; null when the note is not being typed in. */
  lineInEditor?(id: string, index: number, taken: Set<string>, make?: (length: number) => string): { lid: string | null; text: string } | null;
  plainNote: MeasureNote;
  /** The title of Node [id] was typed (it was [was]): saved and drawn already. */
  titled?(id: string, was: string): void;
  /** The place of [id] is in the file, or it is gone: a shift on screen that held its corner goes (space/pins.ts). */
  unpin?(id: string): void;
  /** Where a floating Node is seen when that is not its stored place (layout.ts drawnPlace): a page's moved tree. Ask before the edit; the answer is worked out once. */
  drawnPlaces?(): (t: RawTopic) => { x: number; y: number } | null;
  notice(message: string): void;
  /** The open file's path in the vault (Copy link writes it into the link); none for a file not saved yet. */
  filePath?(): string | null;
  /** The bytes and type of the picture file a link text ("pic.png") of the file at [from] means (null: the open file), for copying a picture out; null when it is not there. */
  pictureFile?(target: string, from: string | null): Promise<{ bytes: Uint8Array; type: string } | null>;
  /** Opens the New Sprint window (src/obsidian/sprintmodal.ts); [pin] pins the selection to the Sprint it makes; [here]: its box goes where the right-click was. */
  newSprint?(pin: boolean, here?: boolean): void;
  /**
   * Undo by hand meets a change made from this view in another file (doorwrite.ts undoKey): true when it took the press
   * (it showed that change's notice, with its Undo), so nothing here is undone this time.
   */
  undoElsewhere?(): boolean;
  /** The Sprints of the master map while this file is behind a door of it (sprint/outside.ts); null otherwise. A Node here can be put in them. */
  outsideSprints?(): readonly Sprint[] | null;
  /** Nodes [ids] (the top ones of the selection) are about to be deleted: what a door among them takes with it, as a notice to show once they are gone (null: nothing). */
  deleting?(ids: readonly string[]): string | null;
  /** The map was drawn after an edit, before it is saved: what grows with the edit (a free frame round a note, space/freeframes.ts) is written into the document. [edited]: did the edit change that floating Node, or anything under it? True: draw again. */
  settled?(edited: (id: string) => boolean): boolean;
  /** Copies [made] of [ids], with a free frame among them, go further down when they are on top of something: it would be in the copy. */
  placeCopies?(made: string[], ids: string[]): void;
  /** [ids] and what goes with them when they are copied, cut or duplicated: what is in a free frame among them. */
  withContents?(ids: string[]): string[];
  /** Note boxes that showed the .md files [files] became something else in the edit just made: their words are in the map now (docsettle.ts). */
  docsLeft?(files: readonly string[]): void;
  /** How the app finds a file by a link's words, for words that move between the map and an .md (none: they stay as written). */
  readonly linkRules?: LinkRules;
}

/** A note made by a double tap that nothing was typed in yet: its id, and the map and the selection from before it. */
export interface PendingNote { id: string; before: Sheets; selected: string | null; selectedIds: string[] }

export class ViewHost implements StoreView {
  /** The open file's document, undo and saving, shared with the other views of the same file. */
  private store: MapStore | null = null;
  readonly bus = new Bus<ViewEvents>();
  readonly clipboard: ViewClipboard;
  /** Selected topics in the order picked; the last is the active one (Xmind). */
  selectedIds: string[] = [];
  /** The active topic: the one edited, revealed and navigated from. Setting it selects only it. */
  get selected(): string | null {
    return this.selectedIds[this.selectedIds.length - 1] ?? null;
  }
  set selected(id: string | null) {
    this.selectedIds = id ? [id] : [];
  }
  /** Xmind's multi-select mode (phone): while on, a tap adds or removes a topic. */
  multiMode = false;
  private finish: ((save: boolean) => void) | null = null;
  /** The live editor registers its close action until it commits or cancels. */
  get finishEditing(): ((save: boolean) => void) | null { return this.finish; }
  set finishEditing(f: ((save: boolean) => void) | null) {
    const ended = this.finish !== null && f === null;
    this.finish = f;
    // A newer version of the file that waited for the typing goes in now (FS11).
    if (ended) this.store?.typingEnded();
  }

  constructor(private readonly effects: ViewEffects) {
    this.bus.on('command', (c) => this.run(c));
    this.clipboard = new ViewClipboard(this, effects.notice, () => effects.filePath?.() ?? null, (t, from) => effects.pictureFile?.(t, from) ?? Promise.resolve(null));
  }

  /** The open file's path in the vault, or null for a file not saved yet. */
  get ownPath(): string | null { return this.effects.filePath?.() ?? null; }

  /** [text] of the file [from] (an .md or another map; null: this map) as it is to be written in the file [to]: its links and pictures lead where they led. [along]: other text of [from] that goes there too. */
  movedText(text: string, from: string | null, to: string | null, along?: string): string {
    const own = this.ownPath, rules = this.effects.linkRules;
    if (own === null || !rules || (from ?? own) === (to ?? own)) return text;
    const map = from !== null && !/\.md$/i.test(from) ? from : own; // (copied from another map: its places are there)
    return moveLinks(text, from ?? own, to ?? own, map, rules, along);
  }

  get doc(): XmindDoc | null { return this.store?.doc ?? null; }
  /** Moves with every change of the document (see MapStore.revision). */
  get revision(): number { return this.store?.revision ?? 0; }
  get canUndo(): boolean { return !!this.store?.history.canUndo; }
  get canRedo(): boolean { return !!this.store?.history.canRedo; }
  get typing(): boolean { return this.finishEditing !== null; }
  /** Is this file being typed in, here or in another view of it? */
  get fileTyping(): boolean { return this.typing || !!this.store?.typing; }

  /**
   * Shows the file of [store] (a file load; switching presentations keeps this same host). Nothing is selected. Undo is
   * the file's: what was done in another view of it can be undone here.
   */
  attach(store: MapStore): void {
    this.detach();
    this.store = store;
    this.selected = null;
    store.attach(this);
  }

  /** The file closed in this view. */
  detach(): void {
    this.store?.detach(this);
    this.store = null;
  }

  /** Shows [doc] on its own, with its own undo, saved through the save effect (tests, and a view with nothing open: null). */
  open(doc: XmindDoc | null): void {
    if (!doc) { this.detach(); return; }
    this.attach(new MapStore(doc, { save: () => this.effects.save?.(), idle: () => Promise.resolve(), pending: 0, failures: 0 }));
  }

  /** StoreView: another view of the file is about to edit; what is typed here goes in first. */
  settle(): void { this.finishEditing?.(true); }

  /** StoreView: the document changed in another view (or quick capture): a Node deleted there is no longer selected here. */
  changed(before?: Sheets): boolean {
    if (!this.doc) return false;
    const root = this.doc.sheets[0].rootTopic;
    const index = this.selectedIds.length > MANY_IDS ? indexTopics(root) : undefined;
    const kept = this.selectedIds.filter((id) => (index ? index.topics.has(id) : findTopic(root, id)));
    if (kept.length !== this.selectedIds.length) this.selectedIds = kept;
    this.effects.cancelReveal();
    // As for an edit made here: what listens (the paste options chip) lets go of what it held.
    this.bus.emit('change');
    this.effects.render();
    if (before) this.settleDrawn(before);
    return !!before;
  }

  insertInEditor(id: string, text: string): boolean {
    return this.effects.insertInEditor(id, text);
  }

  lineInEditor(id: string, index: number, taken: Set<string>, make?: (length: number) => string): { lid: string | null; text: string } | null {
    return this.effects.lineInEditor?.(id, index, taken, make) ?? null;
  }

  /** Stable callback for drawMenu, buttons and keyboard commands. A look-only screen drops what would change something. */
  readonly send = (command: Command): void => { if (!this.viewOnly || looksOnly(command)) this.bus.emit('command', command); };

  /** A look-only screen (sharing, S2): nothing is written. */
  get viewOnly(): boolean { return this.effects.viewOnly === true; }

  private run(c: Command): void {
    switch (c.do) {
      case 'undo': this.undoByHand(); break;
      case 'redo': this.redo(); break;
      case 'done-editing': this.finishEditing?.(true); break;
      case 'edit': if (this.selected) this.effects.edit(this.selected); break;
      case 'delete': this.deleteSelected(); break;
      case 'duplicate': this.duplicateSelected(); break;
      case 'multi-select':
        // Xmind: Done leaves the mode and deselects everything.
        if (this.multiMode) this.selected = null;
        this.multiMode = !this.multiMode;
        this.effects.render();
        break;
      case 'status': this.setStatusSelected(c.status); break;
      // (A door that is a leaf here: its status by hand goes too, it follows its file's tasks; its own status stays. LV4e part 2.)
      case 'auto': this.editSelected(t => (isLeafTask(t) && !isLeafDoor(t) ? false : setManual(t, null))); break;
      case 'lane': this.editSelected(t => setLane(t, c.on, laneRuleAll(this.doc!.sheets[0].rootTopic, t, c.view)), (root, t): t is RawTopic => canSetLane(root, t, c.view)); break;
      case 'reference': this.editSelected(t => setReference(t, c.on), canMarkReference); break;
      case 'numbers': this.editSelected(t => setNumbers(t, c.on), (_root, t): t is RawTopic => canShowNumbers(t)); break;
      case 'priority': this.setPrioritySelected(c.priority); break;
      case 'when': this.setWhenOf(this.selectedIds, c.when); break;
      case 'sprint-pin': this.pinSelected(c.sprint); break;
      case 'sprint-new': this.effects.newSprint?.(c.pin, c.here); break;
      case 'sprint-lane': this.setSprintBoxLaneCards(c.box, c.ids, c.on); break;
      case 'select':
        if (c.ids.length > 0) { this.selectedIds = c.ids; this.effects.render(true); }
        break;
    }
  }

  duplicateSelected(): void {
    const id = this.selected;
    if (!id || !this.doc) return;
    const ids = this.withContents(this.selectedIds), drawn = this.drawnPlaces();
    this.change(() => {
      const root = this.doc!.sheets[0].rootTopic, made = duplicate(this.doc!.sheets[0], ids, drawn);
      // With a free frame its copy is what is selected (the largest one), not the last thing in it.
      const frames = made.flatMap((x) => findTopic(root, x) ?? []).filter(isFreeFrame).sort((a, b) => sizeOf(b) - sizeOf(a));
      if (frames.length > 0) this.effects.placeCopies?.(made, ids);
      return frames[0]?.id ?? made.pop() ?? null;
    });
  }

  /** [ids] and what is in the free frames among them (space/freeframes.ts). */
  withContents(ids: string[]): string[] { return this.effects.withContents?.(ids) ?? ids; }

  /** [ids] were cut out of the map: a shift on screen that held the corner of one goes, or it would be there again where it is pasted (it was copied from where it was seen). */
  cutOut(ids: readonly string[]): void { for (const id of ids) this.effects.unpin?.(id); }

  /** Where floating Nodes are seen, for a copy of them; asked before the edit that copies. */
  drawnPlaces(): (t: RawTopic) => { x: number; y: number } | null { return this.effects.drawnPlaces?.() ?? (() => null); }

  /** After the draw that follows an edit: what the edit made grow is written too, and drawn. */
  private settleDrawn(before: Sheets): void {
    // (Twice: a board first goes back to its corner, then the frame round it grows.)
    for (let n = 0; n < 2 && this.effects.settled?.(this.editedSince(before)); n++) this.effects.render();
  }

  /** Which floating Nodes the edit made since [before] changed: a snapshot shares every part that did not change. */
  private editedSince(before: Sheets): (id: string) => boolean {
    const tops = (s: Sheets): Map<string, RawTopic> => new Map(detachedOf(reading(s)[0].rootTopic).map((t) => [t.id, t]));
    let was: Map<string, RawTopic> | null = null, now: Map<string, RawTopic> | null = null;
    return (id) => (was ??= tops(before)).get(id) !== (now ??= tops(this.store!.snapshot())).get(id);
  }

  /** Applies [edit] to each selected topic that can take it, as one undo step. The selection stays as it is. */
  private editSelected(edit: (t: RawTopic) => boolean, can: (root: RawTopic, t: RawTopic | null, index?: TopicIndex) => t is RawTopic = takesStatus): void {
    if (!this.doc) return;
    const ids = this.selectedIds;
    this.change(() => {
      const root = this.doc!.sheets[0].rootTopic;
      const index = ids.length > MANY_IDS ? indexTopics(root) : undefined; // one walk, not one per selected Node
      let any = false;
      for (const id of ids) {
        const t = index ? index.topics.get(id) : findTopic(root, id);
        if (can(root, t ?? null, index) && edit(t!)) any = true;
      }
      return any ? this.selected : null;
    }, false, true);
  }

  /** Status ▸ on the selection: every selected Node that can take one gets [status], as one undo step. */
  private setStatusSelected(status: Status): void {
    this.setStatusOf(this.selectedIds, status);
  }

  /**
   * Gives [status] to the Nodes [ids] that can take one (a leaf takes it as its own, a Node with child tasks by hand; not
   * the central Node, a note box or Reference), as one undo step. The selection stays as it is. Returns whether anything
   * changed. The Sprint box's drag uses this too.
   */
  setStatusOf(ids: string[], status: Status): boolean {
    if (!this.doc) return false;
    let any = false;
    this.change(() => {
      any = statusOn(this.doc!.sheets[0].rootTopic, ids, status, today());
      return any ? this.selected ?? '' : null;
    }, false, true);
    return any;
  }

  /**
   * Priority ▸ on the selection: every selected topic (not the central topic, not a note box) takes [priority],
   * as one undo step. The selection stays as it is.
   */
  private setPrioritySelected(priority: Priority): void {
    this.setPriorityOf(this.selectedIds, priority);
  }

  /** Gives [priority] to the Nodes [ids] that can take one, as one undo step. The selection stays as it is. */
  setPriorityOf(ids: readonly string[], priority: Priority): void {
    if (!this.doc) return;
    // A Node under the mouse may be the only one touched, with nothing selected.
    this.change(() => (priorityOn(this.doc!.sheets[0].rootTopic, ids, priority) ? this.selected ?? '' : null), false, true);
  }

  /** Gives the time [when] (null: takes it away) to the Nodes [ids] that take one, as one undo step. */
  setWhenOf(ids: readonly string[], when: When | null): void {
    this.setTimes(new Map(ids.map((id) => [id, when])));
  }

  /** Gives each Node of [times] its own time (cards dragged to a column of the time levels keep how long they take), as one undo step. */
  setTimes(times: ReadonlyMap<string, When | null>): void {
    if (!this.doc) return;
    this.change(() => (timesOn(this.doc!.sheets[0].rootTopic, times) ? this.selected ?? '' : null), false, true);
  }

  /**
   * Gives the tag [name] to the Nodes [ids] that take tags (or takes it from them, with [on] false), as one undo step.
   * The selection stays as it is. Returns whether anything changed.
   */
  setTagOn(ids: string[], name: string, on: boolean): boolean {
    if (!this.doc) return false;
    let any = false;
    this.change(() => {
      any = tagOn(this.doc!.sheets[0].rootTopic, ids, name, on);
      return any ? this.selected ?? '' : null;
    }, false, true);
    return any;
  }

  /** Add to Sprint ▸ on the selection (or Remove from Sprint, with null): see [pinNodes]. */
  private pinSelected(id: string | null): void {
    this.pinNodes(this.selectedIds, id);
  }

  /**
   * Pins the Nodes [ids] that can be pinned (Sprint model: any but the central Node and Reference) to Sprint [id], or takes
   * their pin off for null, as one undo step. The Sprint must be open in this file. The selection stays as it is. Returns
   * whether anything changed.
   */
  pinNodes(ids: string[], id: string | null): boolean {
    if (!this.doc) return false;
    let any = false;
    this.change(() => {
      const outside = this.effects.outsideSprints?.();
      any = pinOn(this.doc!.sheets[0], ids, id, outside ?? undefined);
      return any ? this.selected ?? '' : null;
    }, false, true);
    return any;
  }

  /**
   * Nodes [ids] let go on the [status] column of Sprint [sprint]'s box (sprint/drop.ts): pinned there with that status,
   * as one undo step; nothing moves and the selection stays. Returns whether anything changed.
   */
  dropOnSprint(ids: string[], sprint: string, status: Status): boolean {
    if (!this.doc) return false;
    let any = false;
    this.change(() => {
      any = dropOnSprint(this.doc!.sheets[0], ids, sprint, status, today());
      return any ? this.selected ?? '' : null;
    }, false, true);
    return any;
  }

  /**
   * Makes a Sprint in this file (the master map) as one undo step, and pins the Nodes [pinIds] to it (the ones that
   * can be pinned; the ones the person had selected when the window opened). [day] is YYYY-MM-DD. Refused with the
   * reason, and nothing changed, when two Sprints are open or the dates are wrong. With [box] (map coordinates) the
   * Sprint's box goes there, top-left corner, in the same step.
   */
  createSprint(input: NewSprint, pinIds: string[], day: string = today(), box?: { x: number; y: number }): AddResult {
    const refused: AddResult = { error: 'full' };
    if (!this.doc) return refused;
    let result: AddResult = refused;
    this.change(() => {
      const sheet = this.doc!.sheets[0];
      result = addSprint(sheet, input, day);
      if (!('sprint' in result)) return null;
      for (const topicId of pinIds) {
        const t = findTopic(sheet.rootTopic, topicId);
        if (canPin(sheet.rootTopic, t ?? null)) setSprint(t!, result.sprint.id);
      }
      if (box) addSprintBox(sheet, result.sprint.id, box);
      // Not a topic to select: keepSelection leaves the selection as it is, and '' is only "something changed".
      return '';
    }, false, true);
    return result;
  }

  /**
   * Ends Sprint [id] (src/sprint/end.ts) as one undo step: the note, and every card that is not done to where [input]
   * says. [day] is YYYY-MM-DD. Refused, and nothing changed, when it is not the Sprint that runs.
   */
  endSprint(id: string, input: EndInput, day: string = today()): EndResult {
    let result: EndResult = { error: 'notcurrent' };
    if (!this.doc) return result;
    this.change(() => {
      result = endSprint(this.doc!.sheets[0], id, input, day);
      return 'ended' in result ? '' : null;
    }, false, true);
    return result;
  }

  /**
   * Puts the box of Sprint [id] in this file with its top-left corner at [corner], as one undo step, and selects it.
   * Returns the box's id, or null when the Sprint is not in this file or has a box already.
   */
  addSprintBox(id: string, corner: { x: number; y: number }): string | null {
    let made: string | null = null;
    this.change(() => {
      made = addSprintBox(this.doc!.sheets[0], id, corner)?.id ?? null;
      return made;
    });
    return made;
  }

  /** Puts a Daywheel box with its top-left corner at [corner], as one undo step, and selects it. Returns its id. */
  addDaywheelBox(corner: { x: number; y: number }): string | null {
    let made: string | null = null;
    this.change(() => (made = addDaywheelBox(this.doc!.sheets[0], corner).id));
    return made;
  }

  /** The size of Daywheel box [id] (null: as a new one), as one undo step. The selection stays. */
  setDaywheelBoxSize(id: string, size: { width: number; height: number } | null): boolean {
    return this.changeBox(id, (t) => (isBranchView(t) ? setViewDaywheelSize(t, size) : setDaywheelBoxSize(t, size)));
  }

  /** Daywheel box [id] shows its levels as columns or as a wheel, as one undo step. The selection stays. */
  setDaywheelBoxLook(id: string, look: DaywheelLook): boolean {
    return this.changeBox(id, (t) => (isBranchView(t) ? setViewDaywheelLook(t, look) : setDaywheelBoxLook(t, look)));
  }

  /** Runs [set] on Node [id], as one undo step when it says that it changed something. The selection stays. */
  private changeBox(id: string, set: (t: RawTopic) => boolean): boolean {
    let any = false;
    this.change(() => {
      const t = findTopic(this.doc!.sheets[0].rootTopic, id);
      any = !!t && set(t);
      return any ? '' : null;
    }, false, true);
    return any;
  }

  /** The size of Sprint box [id] set by its corner (null: automatic), as one undo step. The selection stays. */
  setSprintBoxSize(id: string, width: number | null, height: number | null): boolean {
    return this.changeBox(id, (t) => setBoxSize(t, width, height));
  }

  /** Rows by area on or off for Sprint box [id], as one undo step. The selection stays. */
  setSprintBoxLanes(id: string, on: boolean): boolean {
    let any = false;
    this.change(() => {
      const t = findTopic(this.doc!.sheets[0].rootTopic, id);
      any = !!t && setBoxLanes(t, on);
      return any ? '' : null;
    }, false, true);
    return any;
  }

  /**
   * Draws cards [ids] as lanes in Sprint box [id] ([on]) or as plain cards again, as one undo step. Only the box changes: the map,
   * the pins and the boards stay as they are. Nodes of the list that are gone are dropped as it writes. The selection stays.
   */
  setSprintBoxLaneCards(id: string, ids: string[], on: boolean): boolean {
    let any = false;
    this.change(() => {
      const root = this.doc!.sheets[0].rootTopic;
      const t = findTopic(root, id);
      const info = t ? boxInfo(t) : null;
      const gone = new Set((info?.laneCards ?? []).filter((x) => !findTopic(root, x)));
      // Only a card of the box's own Sprint can be a lane (not a task listed on a card, nor a card folded into a note).
      const fit = on && info ? ids.filter((x) => canBeLane(this.doc!.sheets[0], info.sprint, x)) : ids;
      any = !!t && setBoxLaneCards(t, fit, on, gone);
      return any ? '' : null;
    }, false, true);
    return any;
  }

  /** The lane style (Left column or Top bar) of Sprint box [id], as one undo step. The selection stays. */
  setSprintBoxStyle(id: string, style: LaneStyle): boolean {
    let any = false;
    this.change(() => {
      const t = findTopic(this.doc!.sheets[0].rootTopic, id);
      any = !!t && setBoxStyle(t, style);
      return any ? '' : null;
    }, false, true);
    return any;
  }

  /** The rows of Sprint box [id] folded away in the Top bar style (row keys), as one undo step. The selection stays. */
  setSprintBoxFoldedRows(id: string, keys: string[]): boolean {
    let any = false;
    this.fold(() => {
      const t = findTopic(this.doc!.sheets[0].rootTopic, id);
      any = !!t && setBoxFoldedRows(t, keys);
      return any ? '' : null;
    }, true);
    return any;
  }

  /** Sets what the cards of Sprint box [id] show (its Display choices), as one undo step. The selection stays. */
  setSprintBoxDisplay(id: string, change: BoxDisplayChange): boolean {
    let any = false;
    // (Folding a list or a card is what a look-only screen may do; the other choices are the box's own.)
    const run = Object.keys(change).every((k) => k === 'doneOpen' || k === 'foldedCards')
      ? (edit: () => string | null) => this.fold(edit, true) : (edit: () => string | null) => this.change(edit, false, true);
    run(() => {
      const t = findTopic(this.doc!.sheets[0].rootTopic, id);
      any = !!t && setBoxDisplay(t, change);
      return any ? '' : null;
    });
    return any;
  }

  /** Opens (or folds) the record card of Sprint box [id], as one undo step. The selection stays. */
  setSprintBoxOpen(id: string, on: boolean): boolean {
    let any = false;
    this.fold(() => {
      const t = findTopic(this.doc!.sheets[0].rootTopic, id);
      any = !!t && setBoxOpen(t, on);
      return any ? '' : null;
    }, true);
    return any;
  }

  deleteSelected(): void {
    if (!this.doc || this.selectedIds.length === 0) return;
    const root = this.doc.sheets[0].rootTopic;
    const ids = topLevel(root, this.selectedIds);
    if (ids.length === 0) return; // only the root: it can't be deleted
    // Deleting only notes keeps the surviving selection, as in 0.4.1.
    const index = ids.length > MANY_IDS ? indexTopics(root) : undefined;
    const notesOnly = ids.every((id) => isNoteAt(root, id, index));
    const said = this.effects.deleting?.(ids);
    if (this.change(() => deleteTopics(root, ids), false, notesOnly) && said) this.effects.notice(said);
  }

  /** Like paste and resize, a text commit keeps the corner in change(). */
  setNoteBody(id: string, text: string, picked?: Picked): void {
    this.change(() => {
      const root = this.doc!.sheets[0].rootTopic;
      const t = findTopic(root, id);
      if (!t || !wordsHere(t)) return null;
      setNoteText(t, text);
      applyPicked(root, t, picked); // "#waiting" typed in the note tags the whole note box
      return id;
    }, false, true);
  }

  /**
   * Gives Node [id] the note [text] (the hover window and the phone page type in it, NP4): one undo step. Only the note
   * changes: the title stays, no note flag is set, and an empty text takes the note away.
   */
  setNodeNote(id: string, text: string): void {
    this.change(() => {
      const t = findTopic(this.doc!.sheets[0].rootTopic, id);
      if (!t) return null;
      setNote(t, text);
      return id;
    }, false, true);
  }

  /** The time the words ending at [caret] of a title's [line] say (src/whentake.ts); null when they say none. */
  offerTime(line: string, caret: number, plain?: readonly Words[]): TimeOffer | null {
    const at = this.effects.moment?.() ?? { today: today() };
    return offerAt(line, caret, at.today, at.clock, plain);
  }

  /** A time taken in a title or card was written on a Node of [file] (left out: the open one): its hour goes into the Daywheel. */
  timeWritten(written: WrittenTime | null, file?: string): void {
    if (written) this.effects.timeWritten?.(written, file);
  }

  /**
   * Gives Node [id] its new [title], with the tags, priority and time picked while it was typed ("#waiting", "!1", "fri" and
   * Tab) when it takes them: one undo step.
   */
  setTitle(id: string, title: string, picked?: Picked, place?: (t: RawTopic) => void): void {
    let was = '';
    let written = null as WrittenTime | null;
    const changed = this.change(() => {
      const root = this.doc!.sheets[0].rootTopic;
      const t = findTopic(root, id);
      if (!t) return null;
      was = t.title ?? '';
      t.title = title;
      written = applyPicked(root, t, picked);
      // [place]: a floating Node typed in keeps its top-left corner (space/editing.ts), worked out from the Node as it is
      // now (new title and tags), in the same undo step.
      place?.(t);
      return id;
    });
    if (changed) this.effects.titled?.(id, was);
    this.timeWritten(written); // (also when the Node had that day already: the hour typed with it is new)
  }

  /**
   * Runs one edit as an undo step, then selects what it returns, redraws
   * and saves. [edit] returns null when nothing changed. [settle] false: the edit settled the statuses of the Nodes it
   * moved itself (Split by line reads a board again, so a card that had subtasks and has none now is its own to settle).
   * [derived] true: the map follows a change made elsewhere (a door's title or path, X4): it is saved and drawn but is
   * no undo step, and the redo steps stay. Returns whether the map changed.
   */
  change(edit: () => string | null, editAfter = false, keepSelection = false, settle = true, derived = false): boolean {
    if (!this.doc || !this.store || this.viewOnly) return false;
    const started = performance.now();
    this.store.walked();
    if (!this.apply(edit, editAfter, keepSelection, settle, derived)) return false;
    speed.add('edit', performance.now() - started);
    speed.add('snapshot', this.store.walked()); // the part of the edit spent walking the map for its snapshots
    return true;
  }

  /**
   * An edit that only folds or opens something: as change(). A look-only screen makes it too, the only edit it makes: in its
   * own copy of the map, with no undo step, and that copy is never saved.
   */
  fold(edit: () => string | null, keepSelection = false): boolean {
    return this.viewOnly ? this.apply(edit, false, keepSelection, false, true) : this.change(edit, false, keepSelection);
  }

  /** The map as it is now, frozen (see MapStore.snapshot); null with no file open. */
  snapshot(): Sheets | null { return this.store ? this.store.snapshot() : null; }

  /** The work of change(): the edit, the undo step, the redraw and the save. False when nothing changed. */
  private apply(edit: () => string | null, editAfter: boolean, keepSelection: boolean, settle: boolean, derived: boolean): boolean {
    if (!this.doc || !this.store) return false;
    this.effects.cancelReveal();
    this.bus.emit('change');
    // Text typed in another view of this file is its own step, before this one.
    this.store.settle(this);
    // The map before the edit, as a frozen snapshot: the edit changed something when the snapshot after it is another one.
    const before = this.store.snapshot();
    const selectedBefore = this.selected;
    const idsBefore = this.selectedIds;
    const next = edit();
    if (next === null || this.store.snapshot() === before) return false;
    // What follows only reads the map from before (a write to it would throw: it is the undo step too).
    const previous = reading(before);
    // Frames and summaries stay on their Nodes, whatever the edit did with them (first: a summary's words may become a Node).
    settleSpans(this.doc.sheets[0].rootTopic, previous[0].rootTopic);
    relinkAll(this.doc.sheets[0]);
    settleLines(this.doc.sheets[0], previous[0]); // a line goes with its end (after the Boundaries: one can be an end)
    const left = settleDocs(previous[0], this.doc.sheets[0], this.ownPath, this.effects.plainNote, this.effects.linkRules);
    preserveFloatingPositions(previous[0].rootTopic, this.doc.sheets[0].rootTopic, this.effects.plainNote);
    // A Node that lost its child tasks keeps the status it showed, inside this same undo step.
    const root = this.doc.sheets[0].rootTopic;
    // A folded Node that was opened has its own child tasks and manual status back: nothing to settle there.
    const opened = foldedIds(previous[0].rootTopic);
    // A note box read into a tree in this step (a card dropped into a board, Turn into Kanban) gains no "new" tasks
    // either: its status is what the step gave it.
    const wasNote = (id: string) => isNoteAt(previous[0].rootTopic, id);
    if (settle) settleTasks(previous[0].rootTopic, root, today(), (id) => isNoteAt(root, id) || opened.has(id) || wasNote(id));
    // A box beside a branch is named after it (board/branchview.ts).
    settleViews(root);
    if (derived) this.store.derived(); else this.store.record(before, selectedBefore);
    // Which objects stay selected is independent of where the user is looking.
    if (keepSelection) {
      const after = this.doc!.sheets[0].rootTopic;
      const index = idsBefore.length > MANY_IDS ? indexTopics(after) : undefined;
      this.selectedIds = idsBefore.filter((id) => (index ? index.topics.has(id) : findTopic(after, id)));
    }
    else this.selected = next;
    this.effects.render();
    this.settleDrawn(before);
    this.store.changed(this);
    if (left.length > 0) this.effects.docsLeft?.(left);
    if (editAfter) this.effects.edit(next);
    return true;
  }

  /**
   * A double tap on empty space: [make] puts an empty note into the sheet and gives its id. The note is selected, and is
   * in no undo step yet: commitNewNote makes it one once it is typed in, dropNewNote takes it away without a trace. What is
   * kept meanwhile is the map from before the note, as a snapshot. Null with no file open.
   */
  beginNewNote(make: (sheet: RawSheet) => string): PendingNote | null {
    if (!this.doc || !this.store || this.viewOnly) return null;
    const before = this.store.snapshot();
    const id = make(this.doc.sheets[0]);
    const pending = { id, before, selected: this.selected, selectedIds: [...this.selectedIds] };
    this.selected = id;
    return pending;
  }

  /** A note from beginNewNote that was never typed in goes out of the sheet; what was selected before it is selected again. */
  dropNewNote(pending: PendingNote): void {
    if (!this.doc) return;
    const sheet = this.doc.sheets[0], none = pending.before[0].relationships === undefined;
    removeNote(sheet, pending.id);
    dropLines(sheet, new Set([pending.id])); // a line pulled to it goes too
    if (none && linesOf(sheet).length === 0) delete sheet.relationships;
    this.selectedIds = pending.selectedIds;
  }

  /** A provisional note is already in the tree. Its first edit uses the snapshot from before creation. */
  commitNewNote(pending: { id: string; before: Sheets; selected: string | null }): void {
    if (!this.store || this.viewOnly) return;
    this.store.record(pending.before, pending.selected);
    this.selected = pending.id;
    this.effects.render();
    this.settleDrawn(pending.before);
    this.store.changed(this);
  }

  /**
   * A floating Node from beginNewNote that was typed in: its title (with what was picked while typing, as [setTitle]
   * takes it) is written and it becomes one undo step back to before it existed.
   */
  commitNewNode(pending: PendingNote, title: string, picked?: Picked, place?: (t: RawTopic) => void): void {
    if (!this.doc || !this.store || this.viewOnly) return;
    const root = this.doc.sheets[0].rootTopic;
    const t = findTopic(root, pending.id);
    if (!t) return;
    t.title = title;
    const written = applyPicked(root, t, picked);
    place?.(t);
    this.commitNewNote(pending);
    this.timeWritten(written);
  }

  undo(): void { this.step(false); }

  /**
   * Undo asked for by the person (Ctrl+Z, the Undo button): when the last change was made from here in another file (a
   * card behind a door, LV4c) and nothing changed here since, this one only shows its notice again (undoElsewhere).
   */
  undoByHand(): void {
    if (this.effects.undoElsewhere?.()) return;
    this.undo();
  }
  redo(): void { this.step(true); }

  /** Is the map being drawn as an undo or redo step left it, in this view or another one of the file? */
  get stepping(): boolean { return this.store?.stepping === true; }

  /** Undo ([redo] false) or redo, for the file: the step may come from another view of it (FS3). */
  private step(redo: boolean): void {
    this.finishEditing?.(true); // a note made by a double tap is only in history once it is typed in
    if (!this.store || this.viewOnly) return;
    const started = performance.now();
    this.store.settle(this);
    const r = this.store.step(redo, this.selected);
    if (!r) return;
    this.effects.cancelReveal();
    // A step made outside any view (quick capture) keeps this view's selection, less what the step took away.
    if (r.selected === OUTSIDE) {
      const now = this.doc!.sheets[0].rootTopic;
      const index = this.selectedIds.length > MANY_IDS ? indexTopics(now) : undefined;
      this.selectedIds = this.selectedIds.filter((id) => (index ? index.topics.has(id) : findTopic(now, id)));
    }
    else this.selected = r.selected;
    const store = this.store;
    store.stepping = true;
    try { this.effects.render(); store.changed(this); } finally { store.stepping = false; }
    this.bus.emit('stepped');
    speed.add(redo ? 'redo' : 'undo', performance.now() - started);
  }
}
