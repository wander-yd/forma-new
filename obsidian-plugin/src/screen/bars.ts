// The round buttons, the format bar, the path and level row, Display, the hint of what is hidden, the minimap, the
// scroll bars and the page list (each a module in mapview/). A new bar is made in build() and updated in update(). Part
// of the map screen (src/mapscreen.ts).
import { plainTitle } from '../note/words';
import { MAP_EXTENSIONS, newFormaPage } from '../forma';
import type { MapHost, MapPlatform } from '../mapview/host';
import { contextItems, frameSwitches } from '../mapview/menus';
import type { ContextItem } from '../mapview/host';
import { Toolbar } from '../mapview/toolbar';
import { NoteDrop } from '../mapview/notedrop';
import { QuoteDrop } from '../mapview/quotedrop';
import { TopBar } from '../mapview/topbar';
import { BranchTabs, type PathBar } from '../mapview/branchtabs';
import { dropItems, insideCount, sameLevel } from '../space/pathbar';
import { PathMenu } from '../mapview/pathmenu';
import { PathSheet } from '../mapview/pathsheet';
import { Minimap } from '../mapview/minimap';
import { DisplayPanel } from '../mapview/displaypanel';
import { ConnectStrip, ConnectorMenu } from '../mapview/connectormenu';
import { BoundaryMenu } from '../mapview/boundarymenu';
import { CornerHint, hintCorner } from '../mapview/hiddenhint';
import { Scrollbars } from '../mapview/scrollbars';
import { PageList } from '../mapview/pagelist';
import { PasteTool } from '../mapview/clipboard';
import { LinkTitles } from '../mapview/linktitles';
import { AttachTool } from '../mapview/attachtool';
import { saverFor } from '../vault/attachhost';
import { askLargeFiles } from '../ui/largefiles';
import type { PagesMove } from '../store/pagemarks';
import { TREE_KEY } from '../pagetree';
import { branchLabel } from '../space/tabname';
import { allTags } from '../tags';
import { NO_LOOK, lookCount } from '../space/hide';
import { hintText } from '../space/hidemark';
import type { ScreenParts } from './parts';

/** The bars and panels around the map, and the paste and attach tools: made when the screen opens, updated after every draw. */
export class ScreenBars {
  constructor(private readonly s: Pick<ScreenParts, 'boundaries' | 'boxes' | 'connectors' | 'contentEl' | 'dialogs' | 'display' | 'doorFiles' | 'drawing' | 'editing' | 'freeFiles' | 'freeFrames' | 'gantts' | 'gestures' | 'host' | 'kept' | 'linkFiles' | 'links' | 'look' | 'mapLayout' | 'menus' | 'noteFiles' | 'notePages' | 'objects' | 'outline' | 'pageEdge' | 'pageMarks' | 'pictures' | 'pitch' | 'resized' | 'revealSoon' | 'scale' | 'sharing' | 'shell' | 'sprintBoxes' | 'stage' | 'store' | 'svg' | 'vaultPlatform' | 'viewSize' | 'viewport' | 'where'>) {}

  toolbar: Toolbar | null = null;

  /** The format bar fixed at the top of the space (desktop, tablet). */
  private topBar: TopBar | null = null;

  /** The main-branch tabs and the path at the top of the space (mapview/branchtabs.ts). */
  branchTabs: BranchTabs | null = null;

  /** The Display panel under the top bar's Display button (mapview/displaypanel.ts). */
  displayPanel: DisplayPanel | null = null;

  /** The hint at the bottom left while Hide Done or a filter hides something (mapview/hiddenhint.ts). */
  private hiddenHint: CornerHint | null = null;

  /** The one above it in a space that is shared; a click opens the Share window. */
  private sharedHint: CornerHint | null = null;

  /** A phone's menu over the selected boundary (mapview/boundarymenu.ts). */
  private boundaryMenu: BoundaryMenu | null = null;

  /** A phone's menu at the selected connector, and the strip while Connect to… waits (mapview/connectormenu.ts). */
  private connectorMenu: ConnectorMenu | null = null;
  private connectStrip: ConnectStrip | null = null;

  /** The small picture of the whole map at the bottom right (desktop, mapview/minimap.ts). */
  minimap: Minimap | null = null;

  /** The thin scroll bars of a page, right and bottom (mapview/scrollbars.ts). */
  scrollbars: Scrollbars | null = null;

  /** The page list on the right of the space (a desktop only, mapview/pagelist.ts). */
  pageList: PageList | null = null;

  /** The open file's place in the page list as last told to the list (its own saves tell it again only when this changed). */
  private listPlace: string | undefined;

  private pasteTool: PasteTool | null = null;
  attachTool: AttachTool | null = null;

  /** What the map modules use of the app (core/platform.ts): the shell's notices and icons, the screen's dialogs. */
  private readonly platform: MapPlatform = ((s: ScreenBars['s']): MapPlatform => ({
    notice: (message, ms) => { s.shell.platform.notice(message, ms); },
    icon: (el, name) => s.shell.platform.icon(el, name),
    isPhone: s.shell.platform.isPhone,
    get dialogs() { return s.dialogs; },
    fetchPage: s.shell.platform.fetchPage,
  }))(this.s);

  /** Makes them all, on the opened screen; [register] keeps what undoes each. (A Pitch has none of them.) */
  build(register: (f: () => void) => void): void {
    if (this.s.stage.on) return;
    const bars = this, s = this.s;
    const host: MapHost = {
      view: s.host,
      platform: this.platform,
      contentEl: this.s.contentEl,
      svg: this.s.svg,
      get boxes() { return s.boxes; },
      get floatingPoint() { return s.gestures.floatingPoint; },
      set floatingPoint(p) { s.gestures.floatingPoint = p; },
      get blankTapAt() { return s.gestures.blankTapAt; },
      set blankTapAt(p) { s.gestures.blankTapAt = p; },
      get lastTapPoint() { return s.gestures.lastTapPoint; },
      get tx() { return s.viewport.tx; },
      get ty() { return s.viewport.ty; },
      get scale() { return s.scale; },
      get pressing() { return s.gestures.pressing; },
      get canLinkBack() { return s.links.canGoBack; },
      get pageOpen() { return s.notePages.page.isOpen; },
      get titleTyped() { return s.editing.titleTyped; },
      get boundaryTyped() { return s.boundaries.naming !== null || s.connectors.naming; },
      get connecting() { return s.connectors.picking; },
      bracketOf: (id) => s.boundaries.bracketOf(id),
      isBox: (id) => s.objects.staysOut(id) || s.freeFrames.has(id), // (a free frame takes no child and no sibling either)
      isCropping: (id) => s.freeFiles.isCropping(id),
      get canShowSprint() { return s.sprintBoxes.canShow; },
      get canShare() { return s.sharing.can; },
      get canPitch() { return s.pitch.can; },
      get topBarShown() { return !!bars.topBar?.shown; },
      liftBottom: this.s.shell.liftBottom,
      layout: () => this.s.mapLayout(this.s.host.doc!.sheets[0].rootTopic),
      wholeLayout: () => [...this.s.drawing.everything(this.s.host.doc!.sheets[0].rootTopic).boxes],
      showSelected: () => s.revealSoon('navigate'),
      pasteFiles: () => this.attachTool?.pasteFromClipboard() ?? Promise.resolve(false),
      addPastedFiles: (files) => this.attachTool?.addPasted(files) ?? Promise.resolve(),
      pastePictures: (files, from) => this.attachTool?.pastedLines(files, from) ?? Promise.resolve([]),
    };
    // A look-only screen (sharing, S2) makes none of what brings something in (paste, drop) or changes what is selected
    // (the format bar, Display, the page list, the menus of a line and of a boundary).
    const look = this.s.host.viewOnly;
    if (!look) {
      this.pasteTool = new PasteTool(host);
      new QuoteDrop(host, (words, at) => this.pasteTool?.dropNote(words, at));
      new LinkTitles(host);
      this.attachTool = new AttachTool(host, {
        state: () => { const file = this.s.shell.file(); return !file ? 'none' : file.extension === 'xmind' ? 'xmind' : 'ok'; },
        save: saverFor(this.s.vaultPlatform, this.s.pictures),
        askLarge: (files) => askLargeFiles(this.s.dialogs, files),
      });
    }
    const dragged = this.s.shell.draggedNotes;
    if (dragged) new NoteDrop(host, () => dragged.call(this.s.shell), (paths, at) => void this.s.noteFiles.add(paths, at));
    // A phone has no bar at the top (its format bar is above the keyboard): none is made.
    if (!this.s.shell.platform.isPhone && !look) {
      this.topBar = new TopBar(host, {
        editor: () => this.s.editing.editor,
        changed: () => this.update(),
        context: () => {
          const doc = this.s.host.doc;
          return doc ? contextItems(doc.sheets[0].rootTopic, this.s.boxes, this.s.host.selectedIds, this.s.where.id, (id) => this.s.objects.staysOut(id), (id) => this.s.freeFiles.has(id), (id) => this.s.gantts.readsOnly(id), (id) => this.switches(id)) : [];
        },
        newNote: () => {
          const size = this.s.viewSize();
          if (size) this.s.editing.newNoteAt({ x: size.w / 2, y: Math.max(120, size.h / 3) });
        },
        newNode: () => {
          const size = this.s.viewSize();
          if (size) this.s.editing.newNodeAt({ x: size.w / 2, y: Math.max(120, size.h / 3) });
        },
        more: (x, y, shown) => this.s.menus.ofSelection(x, y, shown),
      });
      register(() => this.topBar?.destroy());
    }
    // The top bar (⌂ › path, the level row, Display): on a phone too (the format bar is not there, the round buttons are: it sits between them).
    this.branchTabs = new BranchTabs(host, {
      bar: (): PathBar | null => {
        const root = this.s.host.doc?.sheets[0].rootTopic;
        if (!root) return null;
        const all = this.s.where.levels(root);
        if (!all) return null;
        // What Hide Done or a filter hides is not a button (the › lists still name it, so a jump to it works).
        const hidden = this.s.display.on ? this.s.display.result?.hidden : undefined;
        const levels = hidden ? all.filter((x) => !hidden.has(x.id)) : all;
        const label = (title: string): string => branchLabel(plainTitle(title));
        const path = this.s.where.path(root).map((s) => ({ ...s, inside: insideCount(root, s) }));
        path[path.length - 1].beside = sameLevel(root, path, label).length; // (its ▾, and the phone's sheet, list them)
        return { levels, path };
      },
      go: (id) => this.s.where.go(id),
      menu: new PathMenu(host.contentEl),
      sheet: this.s.shell.platform.isPhone ? new PathSheet(host.contentEl) : undefined,
      beside: () => {
        const root = this.s.host.doc?.sheets[0].rootTopic;
        if (!root) return [];
        const label = (t: string): string => branchLabel(plainTitle(t));
        return sameLevel(root, this.s.where.path(root), label);
      },
      inside: (step) => {
        const root = this.s.host.doc?.sheets[0].rootTopic;
        if (!root) return [];
        const path = this.s.where.path(root);
        const at = path.findIndex((x) => x.kind === step.kind && x.id === step.id);
        const through = at >= 0 ? path[at + 1]?.id : undefined;
        return dropItems(root, step, (t) => branchLabel(plainTitle(t))).map((x) => ({ ...x, current: x.id === through }));
      },
      ...(look ? {} : { display: (anchor: HTMLElement, keyboard: boolean) => this.displayPanel?.toggle(anchor, keyboard) }),
      options: () => lookCount(this.s.display.options),
      changed: () => this.update(),
      place: () => (this.topBar?.shown ? { top: this.topBar.height, left: 0 } : { top: 52, left: 60 }),
    });
    register(() => this.branchTabs?.destroy());
    if (!look) this.displayPanel = new DisplayPanel(host.contentEl, this.s.shell.platform.isPhone, {
      look: () => this.s.display.options,
      set: (o) => this.s.look.set(o),
      hidden: () => this.s.look.hiddenCount,
      tags: () => { const root = this.s.host.doc?.sheets[0].rootTopic; return root ? allTags(root) : []; },
    });
    register(() => this.displayPanel?.close());
    const corner = hintCorner(host);
    register(() => corner.remove());
    this.hiddenHint = new CornerHint(corner, { text: () => hintText(this.s.display.options, this.s.look.hiddenCount), word: 'Show', tip: 'Show them again', press: () => this.s.look.set(NO_LOOK) });
    const { sharing } = this.s.shell;
    if (sharing && !look) {
      this.sharedHint = new CornerHint(corner, { text: () => this.s.sharing.text(), tip: 'Open the Share window', press: () => this.s.sharing.open() });
      register(sharing.watch(() => this.sharedHint?.update()));
    }
    this.minimap = new Minimap(host, {
      boxes: () => this.s.boxes,
      colour: (b) => this.s.drawing.colourOf(b),
      view: () => {
        const size = this.s.viewSize();
        return size ? { visible: this.s.viewport.visible(size), scale: this.s.scale } : null;
      },
      moveBy: (dx, dy) => this.s.gestures.moveMap(dx, dy),
      changed: () => this.update(),
    });
    register(() => this.minimap?.destroy());
    this.scrollbars = new Scrollbars(host, {
      edge: () => this.s.pageEdge(),
      view: () => {
        const size = this.s.viewSize();
        return size ? { visible: this.s.viewport.visible(size), scale: this.s.scale, size } : null;
      },
      topInset: () => this.topCover,
      moveBy: (dx, dy) => this.s.gestures.moveMap(dx, dy),
    });
    register(() => this.scrollbars?.destroy());
    if (!look) this.pageList = new PageList(host, {
      path: () => this.s.shell.file()?.path ?? null,
      filesNow: () => this.s.linkFiles.index.pageFilesNow(),
      files: () => this.s.linkFiles.index.pageFiles(),
      open: (path, newTab) => {
        this.s.host.finishEditing?.(true);
        this.s.vaultPlatform.links.open({ path }, newTab);
      },
      // A file coming, going or renamed, or another file saved (a sync, another window). This file's own saves only when
      // its place in the list changed (another tab's list, or a sync, wrote it: PT3); the saves of what is typed change none.
      watch: (on) => this.s.vaultPlatform.vault.watch((event, f) => {
        if (event === 'index') return;
        if (event === 'modify' && (!f || !MAP_EXTENSIONS.includes(f.name.slice(f.name.lastIndexOf('.') + 1).toLowerCase()))) return;
        if (event === 'modify' && f!.path === this.s.shell.file()?.path) {
          const place = JSON.stringify(this.s.store?.doc.sheets[0]?.rootTopic?.[TREE_KEY] ?? null);
          if (place === this.listPlace) return;
          this.listPlace = place;
        }
        on();
      }),
      memory: this.s.kept,
      top: () => this.topCover,
      changed: () => this.s.resized(),
      menu: (items, at) => this.s.shell.menu(items, at),
      write: (writes) => this.s.pageMarks.write(writes),
      create: async (path, mark) => {
        try {
          await this.s.doorFiles.create(path, newFormaPage(new Date(), mark));
          return true;
        } catch (e) {
          this.s.shell.platform.notice(`Forma: could not make the page: ${(e as Error).message}`);
          return false;
        }
      },
      ...(this.s.shell.fileOps?.rename ? {
        rename: async (from: string, to: string) => {
          try { await this.s.shell.fileOps!.rename!(from, to); return true; } catch (e) { this.s.shell.platform.notice(`Forma: could not rename: ${(e as Error).message}`); return false; }
        },
      } : {}),
      ...(this.s.shell.fileOps?.remove ? { remove: (path: string) => this.s.pageMarks.remove(path) } : {}),
      ...(this.s.shell.fileOps?.rename ? { movePages: (plan: PagesMove) => this.s.pageMarks.move(plan) } : {}),
      copyPages: (plan) => this.s.pageMarks.copy(plan),
      ...(this.s.shell.fileOps?.folders ? { folders: () => this.s.shell.fileOps!.folders!() } : {}),
      taken: (path) => this.s.doorFiles.taken(path),
      copy: async (text) => { try { await navigator.clipboard.writeText(text); } catch { /* no clipboard here */ } },
      notice: (message) => { this.s.shell.platform.notice(message); },
    });
    register(() => this.pageList?.destroy());
    this.toolbar = new Toolbar(host, register, () => {
      if (this.s.editing.input) this.s.revealSoon('keyboard');
    }, look ? undefined : () => this.pageList?.toggleSheet(true));
    if (look) return;
    this.connectStrip = new ConnectStrip(host, () => this.s.connectors.picking, () => this.topCover, () => this.s.connectors.stop());
    register(() => this.connectStrip?.destroy());
    if (this.s.shell.platform.isPhone) {
      this.connectorMenu = new ConnectorMenu(host, () => this.s.connectors.spot(), () => this.s.connectors.count);
      register(() => this.connectorMenu?.destroy());
      this.boundaryMenu = new BoundaryMenu(host, () => this.s.boundaries.onScreen(this.s.viewSize()), () => this.s.boundaries.selected?.free === true, () => this.s.connectors.among() !== null);
      register(() => this.boundaryMenu?.destroy());
    }
  }

  /** The top bar's buttons for the switches of box [id]: a free frame's, or what its kind of space object has. */
  private switches(id: string): ContextItem[] {
    const free = this.s.freeFrames;
    if (free.is(id)) return frameSwitches({ id, folded: free.folded(id), colour: free.tint(id), canFit: free.canFit(id) });
    return this.s.objects.switches(id).map((s) => ({ id: `sw-${s.key}`, group: 'box', label: s.label, icon: s.icon, on: s.on, words: s.words, cmd: { do: 'box-switch', id, key: s.key } }));
  }

  /** Shows, hides, places and enables the bars for the current state. */
  update(): void {
    this.topBar?.update(); // first: the round buttons step aside when it shows
    this.branchTabs?.update(); // under it
    this.displayPanel?.refresh(); // (a command or a click on the hint may have changed the options)
    this.hiddenHint?.update();
    this.sharedHint?.update();
    this.minimap?.update();
    if (this.pageList?.place()) this.s.resized(); // it came or went, or its width changed: the map is shown in the rest
    this.toolbar?.update();
    this.boundaryMenu?.update();
    this.connectorMenu?.update();
    this.connectStrip?.update();
    this.s.connectors.refresh();
    this.s.outline.changed(); // the selected Node may have moved
  }

  /** How many px at the top of the space the bars cover (the format bar, and the branch tabs under it). */
  get topCover(): number { return Math.max(this.topBar?.height ?? 0, this.branchTabs?.bottom ?? 0); }

  /** Paste on empty space as one note per block (gaps of 2+ blank lines): the plugin's "Paste as separate notes" command (main.ts). */
  async pasteSeparateNotes(): Promise<void> {
    await this.pasteTool?.pasteSeparateNotes();
  }

  /** Whether what is put here is kept: a file that is shown and can be changed, not a conflict copy. */
  get takesWords(): boolean { return !!this.pasteTool && !!this.s.host.doc && !this.s.store?.readOnly; }

  /** A book's highlights, put on the space from its reader (view.ts). False: this space takes nothing now. */
  putWords(words: string): boolean {
    if (!this.pasteTool || !this.takesWords) return false;
    if (this.s.host.typing) this.s.host.send({ do: 'done-editing' });
    this.pasteTool.putNote(words);
    return true;
  }

  /** The command "Show / hide format toolbar". */
  toggleTopBar(): void { this.topBar?.toggle(); }

  /** The command "Show / hide branch tabs". */
  toggleBranchTabs(): void { this.branchTabs?.toggle(); }

  /** The command "Show / hide minimap". */
  toggleMinimap(): void { this.minimap?.toggle(); }
}
