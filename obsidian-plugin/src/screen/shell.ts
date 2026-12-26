// What the map screen needs of the app it runs in (Obsidian: src/view.ts; the web version: web/shell.ts), the file it is
// given and the keys it takes. Types only.
import type { BookShelf } from '../books/shelf';
import type { BookSpot } from '../books/spot';
import type { FileOut, FormaPlatform, MenuItem, MenuPoint } from '../core/platform';
import type { Files } from '../core/files';
import type { PdfService } from '../attach/pdfreads';
import type { FormaIndex } from '../note/linkindex';
import type { DeviceSizes } from '../store/devicesizes';
import type { KeyValue } from '../space/viewmemory';
import type { ByHand } from '../space/display';
import type { LookOptions } from '../space/hide';
import type { DaywheelMaker } from '../planner/platform';
import type { OwnKey } from '../keysheet';
import type { Clock } from '../whenwords';
import type { WrittenTime } from '../whentake';
import type { FilterStore } from '../tasks/filters';
import type { Mark } from '../sharing/desk';
import type { Seen } from '../sharing/words';
import type { MapStore } from '../store/mapstore';
import type { RawTopic, XmindDoc } from '../xmind';
import type { DoorLook } from '../door';
import type { DoorRef } from '../doorkey';
import type { DoorSheets } from '../doorsheets';

/** The file a shell shows: its vault path, name ("Plan.forma") and extension ("forma"). */
export interface ShownFile {
  readonly path: string;
  readonly name: string;
  readonly extension: string;
}

/** A key the screen takes before the app's own keymap does: [mods] as Obsidian names them ('Mod' = Ctrl, or Cmd on a Mac). */
export interface ScreenKey {
  mods: ('Mod' | 'Ctrl' | 'Meta' | 'Shift' | 'Alt')[];
  key: string;
  /** Runs the key; false: it was used up (the app does nothing more with it). */
  run(e: KeyboardEvent): boolean | void;
}

/** A space as the tab that shows it has it now, for a Pitch of it: what is in the file, and what is not. */
export interface TabSpace {
  /** A copy of the map, saved or not; a board or Gantt that navigation closed for now is closed in it. */
  doc(): XmindDoc;
  /** Hide Done and the filters. */
  look: LookOptions;
  /** What shows there though those would hide it. */
  byHand: ByHand;
  /** What is opened, folded, found and scrolled in the boards, Gantts, Sprint boxes and Daywheels (SpaceObjects.shownAs). */
  shownAs: ReadonlyMap<string, unknown>;
  /** One branch is looked at alone: the branches have their colours among all of the file, hidden ones too. */
  alone: boolean;
  /** What is behind the doors, as the tab has read it; and how each looks, by its Node's id. */
  doors: DoorSheets;
  doorLooks(): ReadonlyMap<string, DoorLook>;
  /** The same for its Sprint boxes, which only the master map has: is it that? */
  sprintDoors: DoorSheets;
  master: boolean;
  /** What this device keeps (the page a PDF was left at, the level of a Daywheel box): read; the Pitch itself writes its one-by-one choice there. */
  kept: KeyValue;
  /** Is it known that the .md that [t] shows is not there? */
  docGone(t: RawTopic): boolean;
}

/** One file that a Pitch shows. */
export interface PitchSpace {
  /** Where the changes to the space are told. */
  store: MapStore;
  file: ShownFile;
  tab: TabSpace;
}

/** The file behind a door, for a Pitch that went through it. */
export interface PitchedDoor extends PitchSpace {
  /** The Pitch shows it no more. */
  release(): void;
}

/** What to pitch (src/pitch/screen.ts). */
export interface PitchAsk extends PitchSpace {
  /** Reads the file behind [door] of the file at [here]; null: it cannot be found or read. [stale]: what is behind its own doors changed. */
  through(door: DoorRef, here: string, stale: () => void): Promise<PitchedDoor | null>;
  /** Only this part of it; left out: all. */
  from?: string;
  /** Runs once, when it has ended by itself or was ended. */
  ended(): void;
}

/** A Pitch that runs. */
export interface PitchRun {
  /** Ends it (more than once does nothing more). */
  end(): void;
  /** Something it shows that is not in the space itself changed: what is behind a door. */
  stale(): void;
}

/** What the map screen needs from the app it runs in (Obsidian: src/view.ts). */
export interface ScreenShell {
  /**
   * The screen only looks (sharing, S2): move, zoom, fold and open, search, select and copy; no mouse, key or touch changes
   * the map, and nothing is written. It reads the file itself into a copy of its own (screen/lookshell.ts). Left out: no.
   */
  readonly viewOnly?: boolean;
  /**
   * A look-only screen's: a press asks for the file at [path], whose bytes may not be here yet. [then]: plays it once
   * they are; left out: the app offers it to be saved. False: it cannot be had (it is not shared).
   */
  take?(path: string, then?: () => void): boolean;
  /** The space itself, for a look-only screen that shows it step by step (a Pitch, screen/stage.ts): asked again when it changed. Left out: the file is read. */
  readonly staged?: TabSpace;
  /** Starts a Pitch, shown full screen part by part; null: there was nothing to show. Left out: nothing can be pitched here. */
  pitch?(ask: PitchAsk): PitchRun | null;
  /** A look-only screen's: back to the space whose door led here; false: there is none. */
  back?(): boolean;
  /** The files, the vault, links, notices, icons, phone or not (core/platform.ts). The dialogs are the screen's own (plain page, ui/dialogs.ts). */
  readonly platform: Pick<FormaPlatform, 'files' | 'vault' | 'links' | 'notice' | 'icon' | 'isPhone' | 'fetchPage'> & {
    out?: FileOut;
    /** A notice with an Undo button that runs [undo] (a change to a card behind a door, LV4c); a plain notice when not given. */
    undoNotice?(message: string, undo: () => void): void;
  };
  /** The app's one index of the vault's Forma files (links, who links here, search), the same for every screen, so a file is read once for all of them. Left out: this screen makes its own. */
  readonly index?: FormaIndex;
  /** Renaming (and moving), deleting a file the app's own way, and the vault's folders (the page list, page-tree.md §6, PT5). Left out: the list cannot rename, move or delete. */
  readonly fileOps?: Pick<Files, 'rename' | 'remove' | 'folders'>;
  /** The pages of PDFs, one for the whole app, and where a page turned is told. Left out: every PDF is a card. */
  readonly pdfs?: PdfService;
  /** Excel and CSV files can show their sheets. Left out: each is a card. */
  readonly sheets?: boolean;
  /** Opens the book or Word file at the vault path [path] in Forma's reader, a book at [spot] when a link names one. Left out: a link to one opens as any file. */
  readBook?(path: string, spot?: BookSpot): void;
  /** How far books are read and their covers, one for the whole app. Left out: a book is a card like any file. */
  readonly books?: BookShelf;
  /** The file shown now, or null. The same object while one file is shown (a load compares it). */
  file(): ShownFile | null;
  /** Shows menu [items] at a point of the page, or where mouse event [at] happened; [hidden] runs when it closes. */
  menu(items: MenuItem[], at: MenuPoint | MouseEvent, hidden?: () => void): void;
  /** How far the bars at the bottom keep above the edge of the screen (CSS length): an app's own bar may cover it. */
  readonly liftBottom: string;
  /** The .md files being dragged now from the app's own lists (a drop puts them in the space, EM5). Left out: the app has none. */
  draggedNotes?(): string[];
  /** Tells [f] when the app's look changes (theme, font): notes are measured again. Returns the way to stop. */
  onRestyle(f: () => void): () => void;
  /** Tells [f] when the screen comes to the front again (its tab is picked). Returns the way to stop. */
  onFront(f: () => void): () => void;
  /** Box sizes kept on this device, per file (store/devicesizes.ts); notes use them so a first open measures fewer. Left out: every open measures. */
  readonly sizes?: DeviceSizes;
  /** Where each file was last seen is kept here (this device, not the file). Left out: kept only while the screen lives. */
  readonly memory?: KeyValue;
  /** The Node or note box [id] of the file shown was gone to: kept among the places visited lately (Quick switch). Left out: not kept. */
  visited?(id: string, title: string): void;
  /** The Daywheel, for a time typed in a title or card (TD3). Left out: words with an hour are not offered. */
  readonly hours?: {
    /** "Today" and the clock, as the Daywheel counts them. */
    moment(): { today: string; clock: Clock };
    /** A time with an hour was written on a Node of [file]: the hour goes into the Daywheel, and a notice says so. */
    put(file: string, written: WrittenTime): void;
  };
  /** The saved filters of the Tasks tab, which the search box adds to. Left out: there is no Tasks tab. */
  readonly filters?: Pick<FilterStore, 'change'>;
  /** Sharing by a link (src/sharing/). Left out: this space cannot be shared here, and nothing says that it is. */
  readonly sharing?: {
    /** Opens the Share window of the file at [path] on [doc]; [seen]: what only this screen knows of it. */
    open(path: string, seen: Seen, doc: Document): void;
    /** The space at [path] is on the screen: what it says of itself is kept up to date. Returns the way to end it. */
    follow(path: string): () => void;
    markOf(path: string): Mark | null;
    /** Tells [f] when a mark may have changed. Returns the way to stop. */
    watch(f: () => void): () => void;
  };
  /** Makes the Daywheel of a box in the space, sharing its days with every other Daywheel of the app. Left out: there are no Daywheel boxes. */
  readonly daywheel?: DaywheelMaker;
  /** The user's own keys on Forma's commands, for the "Keys" window. Left out: there are none (the web version). */
  ownKeys?(): { forma: OwnKey[]; obsidian: OwnKey[] };
  /** A phone's note page opened or closed (the web version gives the Back gesture one step per page). Left out: nobody is told. */
  pageChanged?(open: boolean, over?: 'flow'): void;
  /**
   * This screen's tab, for an app that has tabs (Obsidian). The name the user gave it is kept by the app with the tab
   * (never in the file), and the app is told when the automatic part of the title (the branch in view) changes.
   */
  readonly tab?: {
    /** The name the user gave the tab; '' = none, the automatic one. */
    name(): string;
    /** Keeps [name] as the tab's name ('' = automatic). */
    rename(name: string): void;
    /** The branch in view changed: the title is read again. */
    changed(): void;
    /** The view was moved and came to rest: the tab's state (its place, tabView) is saved again. */
    moved?(): void;
    /** The Node whose branch alone this tab shows changed (null: all). The app keeps it with the tab, never in the file. */
    focusChanged?(id: string | null): void;
    /** The Display options of this tab changed (Hide Done, filters). The app saves the tab's state; never in the file. */
    lookChanged?(o: LookOptions): void;
  };
}
