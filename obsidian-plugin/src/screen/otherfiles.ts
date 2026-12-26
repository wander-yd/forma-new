// Doors (docs/design/map-levels.md), the files behind them as boards and Sprint boxes read and write them
// (docs/design/master-behind-doors.md), and what the page list writes. Another file is always opened through the app's
// stores (store/registry.ts), here only. Part of the map screen (src/mapscreen.ts).
import { DoorSheets, openFirst } from '../doorsheets';
import { MAP_EXTENSIONS } from '../forma';
import { later } from '../vault/linkfiles';
import { DoorWrites } from '../doorwrite';
import { DoorJoin } from '../doorjoin';
import { pickBranch } from '../mapview/branchpicker';
import { Doors } from '../mapview/doors';
import { NoteFilesFlow } from '../mapview/notefiles';
import { openProps } from '../ui/propsdialog';
import { askKeepFile } from '../ui/keepfile';
import { NoteFiles } from '../store/notefile';
import { DoorFiles, type Saves } from '../store/doorfiles';
import { PageMarks } from '../store/pagemarks';
import { isMasterMap, masterMapPath } from '../sprint/master';
import { OutsideSprints } from '../sprint/outside';
import { settleDocs } from '../docsettle';
import { today as todayDay } from '../board/model';
import type { MapStore, StoreView } from '../store/mapstore';
import { type DoorLook, type DoorRef, doorsIn, lookOf } from '../door';
import { LookMemory } from '../space/lookmemory';
import type { RawSheet } from '../xmind';
import type { ScreenParts } from './parts';
import type { PitchedDoor, TabSpace } from './shell';

/** The other Forma files this map reads and writes: through its doors, from its boards and Sprint boxes, and from the page list. */
export class ScreenOtherFiles {
  constructor(private readonly s: Pick<ScreenParts, 'boxes' | 'contentEl' | 'dialogs' | 'drawing' | 'editing' | 'gestures' | 'host' | 'kept' | 'linkFiles' | 'mapLayout' | 'openForma' | 'pitch' | 'places' | 'plainNote' | 'render' | 'revealSoon' | 'shell' | 'sprintBoxes' | 'store' | 'stores' | 'vaultPlatform' | 'viewport' | 'viewSize'>) {}

  /** How another file is opened and let go here: the one place that says it for the doors, the page list and the boards. */
  private readonly stores = {
    open: (path: string) => this.s.stores.openWhole(path),
    release: (store: MapStore) => this.s.stores.release(store),
  };

  /** The files a door's move touches (store/doorfiles.ts): the new map file, the trash, the Nodes in another file. */
  readonly doorFiles = new DoorFiles({
    files: this.s.vaultPlatform.files,
    stores: this.stores,
    exists: (path) => !!this.s.vaultPlatform.vault.get(path),
    known: () => this.s.linkFiles.index.knownFiles().map((f) => f.path),
    notice: (message) => { this.s.shell.platform.notice(message); },
  });

  /** What the page list writes (store/pagemarks.ts, page-tree.md PT3): pages' places, a page deleted. */
  readonly pageMarks = new PageMarks({
    stores: this.stores,
    files: this.s.shell.fileOps,
    made: { create: (path, bytes) => this.doorFiles.create(path, bytes), discard: (path) => this.doorFiles.discard(path) },
    settled: () => this.s.stores.settled(),
    notice: (message) => { this.s.shell.platform.notice(message); },
  });

  /** How the open file's saves are going. */
  private saves(): Saves | null {
    const store = this.s.store;
    return store ? { get failures() { return store.saver.failures; }, readOnly: store.readOnly, idle: () => store.idle(), asFile: (sheets) => store.saver.asFile?.(sheets) ?? sheets } : null;
  }

  /** Doors to other Forma files (map-levels.md, LV2): how they look, opening one in this tab, the way back up. */
  readonly doors = new Doors({
    doc: () => this.s.host.doc,
    path: () => this.s.shell.file()?.path ?? '',
    index: () => this.s.linkFiles.index,
    exists: (path) => !!this.s.vaultPlatform.vault.get(path),
    open: (path, anchor) => this.s.openForma(path, anchor, false),
    change: (edit) => this.s.host.change(edit, false, true),
    derive: (edit) => this.s.host.change(edit, false, true, true, true),
    render: () => this.redraw(),
    drawnDoors: () => this.s.boxes.filter((b) => b.doorMark).map((b) => b.id),
    notice: (message) => { this.s.shell.platform.notice(message); },
    shut: () => !!this.s.host.viewOnly,
    pick: (items, onPick, placeholder) => { void pickBranch(this.s.dialogs, 'forma-doors', items, onPick, placeholder); },
    files: this.doorFiles,
    stores: this.stores,
    saves: () => this.saves(),
    restartUndo: () => this.s.store?.restartUndo(),
    removing: (id) => this.s.sprintBoxes.doorsGoing([id]),
    named: (name) => this.s.linkFiles.named(name),
    typedIn: () => this.s.editing.preview?.id ?? null,
    revealTyping: () => this.s.revealSoon('editor'),
    layout: (root) => [...this.s.drawing.everything(root).boxes], // (what a look at one branch hides too)
    sizes: (root) => {
      const laid = this.s.drawing.everything(root);
      return new Map(laid.boxes.map((b) => [b.id, { own: b, at: laid.reach.get(b.id) ?? b }]));
    },
  });

  /** Note boxes that show an .md of the vault (docs/design/embedded-markdown.md, EM3). */
  readonly noteFiles: NoteFilesFlow = new NoteFilesFlow({
    doc: () => this.s.host.doc,
    path: () => this.s.shell.file()?.path ?? '',
    change: (edit, select) => this.s.host.change(edit, false, !select),
    derive: (edit) => this.s.host.change(edit, false, true, true, true),
    saves: () => this.saves(),
    restartUndo: () => this.s.store?.restartUndo(),
    files: new NoteFiles({ files: this.s.vaultPlatform.files, notes: () => this.s.vaultPlatform.vault.list(['md']) }),
    links: this.s.linkFiles.rules,
    naming: (path) => this.s.linkFiles.naming(path),
    notes: () => this.s.vaultPlatform.vault.list(['md']).map((f) => f.path),
    linkedFrom: (path) => this.s.vaultPlatform.links.linksTo?.(path) ?? null,
    showing: async (path) => {
      const { index } = this.s.linkFiles;
      await index.readAll();
      return index.showing(path, this.s.shell.file()?.path ?? '');
    },
    gone: (t) => this.s.store?.saver.docGone?.(t) ?? false,
    lost: () => this.s.store?.saver.docsLost?.() ?? [],
    foundMoved: (from, to) => this.s.stores.foundMoved(from, to),
    check: () => this.s.store?.check(),
    forget: (id) => this.s.store?.saver.forgetDoc?.(id),
    openNote: (path) => this.s.vaultPlatform.links.open({ path }, true),
    showProperties: (source) => { void openProps(this.s.dialogs, source).then(() => this.s.contentEl.focus({ preventScroll: true })); },
    follow: (target, from) => this.s.vaultPlatform.links.follow(target, from, true),
    ask: (q) => askKeepFile(this.s.dialogs, q),
    pick: (items, onPick, placeholder) => { void pickBranch(this.s.dialogs, 'forma-notes', items, onPick, placeholder); },
    notice: (message) => { this.s.shell.platform.notice(message); },
    layout: () => this.s.mapLayout(this.s.host.doc!.sheets[0].rootTopic),
    viewBottom: () => {
      const size = this.s.viewSize();
      return size ? this.s.viewport.toWorld({ x: 0, y: size.h }).y : undefined;
    },
    show: (id) => { this.s.places.show(id); },
    // The spot pressed last while it is in view; else near the top middle of the view, as New note does.
    spot: () => {
      const last = this.s.gestures.floatingPoint, size = this.s.viewSize() ?? { w: 0, h: 0 };
      const seen = this.s.viewport.visible(size);
      if (last && last.x >= seen.x && last.x < seen.x + seen.w && last.y >= seen.y && last.y < seen.y + seen.h) return last;
      return this.s.viewport.toWorld({ x: size.w / 2, y: Math.max(120, size.h / 3) });
    },
  });

  private readonly doorSource = openFirst(this.s.linkFiles.index, (path) => this.s.stores.sheetNow(path));

  /** The files behind the doors of the master map, read for the Sprint boxes (LV4b): drawn again when one comes or changes. A Pitch has the tab's. */
  readonly doorSheets = this.s.shell.staged?.sprintDoors ?? new DoorSheets(this.doorSource, () => this.redraw(), later);

  /**
   * This file's joined read, for the boards and the status marks (LV4e part 2): its doors' files hung under them. Its own
   * reads: the ones above follow the master map, and a read forgets what its map's doors do not reach.
   */
  private readonly joinSheets = new DoorSheets(this.doorSource, () => this.redraw(), later);

  // (A look-only screen reads no other file: what is behind a door, and the master map's Sprints, stay where they are. A
  // Pitch has what the tab it was started from has read.)
  readonly doorJoin = new DoorJoin(this.s.shell.staged?.doors ?? this.joinSheets, () => (this.s.host.viewOnly && !this.s.shell.staged ? null : this.s.shell.file()?.path ?? null), () => this.s.host.revision);

  /** What is behind the doors, for a Pitch of this space. */
  readonly tabDoors: Pick<TabSpace, 'doors' | 'doorLooks' | 'sprintDoors'> = { doors: this.joinSheets, doorLooks: () => this.doors.lookMap(), sprintDoors: this.doorSheets };

  /**
   * The file behind [door] of the file at [here], for a Pitch that goes through it: read now and followed until it is let
   * go. Null: it cannot be found or read. [stale]: what is behind its own doors changed.
   */
  async through(door: DoorRef, here: string, stale: () => void): Promise<PitchedDoor | null> {
    const path = await this.doors.whereIs(door.file, door.id, here);
    const store = path === null ? null : await this.stores.open(path).catch(() => null);
    if (path === null || !store) return null;
    const { index } = this.s.linkFiles, doors = new DoorSheets(this.doorSource, stale, later);
    let looks: ReadonlyMap<string, DoorLook> = new Map(), over = false, reads = 0;
    const look = async (): Promise<void> => {
      const read = ++reads, found = new Map<string, DoorLook>();
      for (const { id, door: d } of doorsIn(store.doc.sheets[0].rootTopic)) {
        const at = await this.doors.whereIs(d.file, d.id, path);
        found.set(id, lookOf(at ?? d.file, at === null ? null : await index.peekOf(at)));
      }
      if (read === reads) looks = found;
    };
    const looked = (): Promise<void> => look().then(() => { if (!over) stale(); });
    // (The words of the map come at once: its numbers of what is behind doors are read again after it.)
    const follow: StoreView = { settle: () => {}, typing: false, changed: () => { void looked(); } };
    store.attach(follow);
    // Files behind its own doors: another device or window may save one while this is shown.
    let soon = false;
    const unwatch = this.s.vaultPlatform.vault.watch((event, f) => {
      const at = f?.path, map = !!f && at !== path && MAP_EXTENSIONS.includes(f.name.slice(f.name.lastIndexOf('.') + 1).toLowerCase());
      if (soon || !(event === 'index' || map || (at !== undefined && index.showing(at, path).length > 0))) return;
      soon = true;
      void later(600).then(() => {
        soon = false;
        if (over) return;
        void doors.refresh({ path, sheet: store.doc.sheets[0] });
        void looked();
      });
    });
    await look();
    const name = path.slice(path.lastIndexOf('/') + 1);
    return {
      store, file: { path, name, extension: name.slice(name.lastIndexOf('.') + 1) },
      tab: {
        doc: () => ({ sheets: JSON.parse(JSON.stringify(store.doc.sheets)) as RawSheet[], entries: {} }), docGone: (t) => store.saver.docGone?.(t) ?? false,
        look: new LookMemory(this.s.kept).get(path), byHand: { opened: [], kept: [] }, shownAs: new Map(), alone: false,
        doors, doorLooks: () => looks, sprintDoors: doors, master: isMasterMap(path), kept: this.s.kept,
      },
      release: () => { if (over) return; over = true; unwatch(); doors.close(); store.detach(follow); this.stores.release(store); },
    };
  }

  /** Something behind a door changed: it shows here, and in the Pitch that runs. */
  private redraw(): void {
    this.s.render();
    this.s.pitch.stale();
  }

  /** The master map's Sprints while this file is behind one of its doors, so its Nodes can be put in them from here (LV4d). */
  readonly outside = new OutsideSprints({
    master: () => (this.s.host.viewOnly ? '' : masterMapPath()),
    own: () => this.s.shell.file()?.path ?? null,
    readMaster: async (path) => {
      try { return await this.s.linkFiles.index.sheetOf(path); } catch { return null; }
    },
    later,
    sheets: this.doorSheets,
    changed: () => this.s.render(),
  });

  /** A Sprint box's changes to cards behind doors, written to the files they live in (LV4c, src/doorwrite.ts). */
  readonly doorWrites = new DoorWrites({
    stores: this.stores,
    host: this.s.host,
    notice: (message) => { this.s.shell.platform.notice(message); },
    undoNotice: (message, undo) => {
      const p = this.s.shell.platform;
      if (p.undoNotice) p.undoNotice(message, undo);
      else p.notice(message);
    },
    settle: (before, after, path) => { settleDocs(before, after, path, this.s.plainNote, this.s.linkFiles.rules); },
    wrote: (path, sheet) => { this.doorSheets.wrote(path, sheet); this.joinSheets.wrote(path, sheet); },
    day: () => todayDay(),
    restartUndo: () => this.s.store?.restartUndo(),
  });

  /** The screen goes for good: the other files are not followed any more. */
  close(): void {
    if (!this.s.shell.staged) this.doorSheets.close();
    this.joinSheets.close();
    this.outside.reset();
  }
}
