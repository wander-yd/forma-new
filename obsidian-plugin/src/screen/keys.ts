// What each key does on the map. Keys follow Xmind Android's table; the quick keys on hover are hoverkeys.ts. Part of
// the map screen (src/mapscreen.ts).
import { zoomInLevel, zoomOutLevel } from '../zoom';
import { fitKeyOf } from '../space/fitkeys';
import { type Direction, navigate } from '../edit';
import { extend, selectAll } from '../selection';
import { firstOnPage } from '../space/centre';
import { hoverChange, hoverKeyOf, targetIds } from '../hoverkeys';
import { isPage } from '../page';
import type { ScreenKey } from './shell';
import type { ScreenParts } from './parts';

/** The keys of the map: the ones taken before the app's keymap, the ones the map hears itself, and the quick keys on hover. */
export class ScreenKeys {
  constructor(private readonly s: Pick<ScreenParts, 'bars' | 'boundaries' | 'boxes' | 'commands' | 'connectors' | 'contentEl' | 'display' | 'doorJoin' | 'doors' | 'editing' | 'filing' | 'fitting' | 'freeFiles' | 'freeFrames' | 'gestures' | 'host' | 'links' | 'menus' | 'nodeDrag' | 'notePages' | 'objects' | 'pdfNotes' | 'places' | 'preview' | 'render' | 'screenPictures' | 'revealSoon' | 'scale' | 'shell' | 'where' | 'widthDrag'>) {}

  /** The mouse's place in the window while it is over the map (null: not over it, or a finger). */
  mouseAt: { x: number; y: number } | null = null;

  /** The keys taken before the app's keymap (MapScreen.keys). */
  taken(): ScreenKey[] {
    const keys: ScreenKey[] = [];
    // Obsidian's keymap takes Ctrl/Cmd+Enter before any page listener and
    // stops it; the shell offers the screen's keys first (a view Scope there, checked on the tablet).
    // Copy / cut / paste / duplicate topics. While a title is being typed
    // the text box keeps the normal text clipboard (return true = not ours).
    const topicKeys: [string, () => void][] = [
      ['C', () => this.s.host.send({ do: 'copy' })],
      ['X', () => this.s.host.send({ do: 'cut' })],
      ['V', () => this.s.host.send({ do: 'paste' })],
      ['D', () => this.s.host.duplicateSelected()],
      // Xmind's select-all and zoom keys; Obsidian would otherwise zoom the whole app.
      ['A', () => { this.selectEverything(); this.s.render(); }],
      ['=', () => this.s.fitting.zoom(zoomInLevel(this.s.scale))],
      ['-', () => this.s.fitting.zoom(zoomOutLevel(this.s.scale))],
      ['0', () => this.s.fitting.zoom(1)],
    ];
    for (const [key, run] of topicKeys) {
      keys.push({ mods: ['Mod'], key, run: (e) => {
        // A line of the page list has the focus: Cut, Copy and Paste are the list's (PT5), never the map's Nodes.
        if (['C', 'X', 'V'].includes(key) && this.s.bars.pageList?.has(this.s.contentEl.ownerDocument.activeElement)) return !this.s.bars.pageList.writeKey(e);
        if (this.s.host.finishEditing || !this.s.host.doc || this.s.objects.hasKeys() || typingIn(this.s.contentEl.ownerDocument.activeElement)) return true;
        if (key === 'C' && this.s.preview.selecting()) return true; // words selected in the note window: the browser copies them
        // An object that stays out (a Sprint box: one box per Sprint) is not copied, cut, duplicated or pasted into: the
        // rest of the selection is.
        const kept = this.s.objects.leaveOut(this.s.host.selectedIds);
        if (['C', 'X', 'D', 'V'].includes(key) && kept.length < this.s.host.selectedIds.length) {
          this.s.host.selectedIds = kept;
          if (key !== 'V' && kept.length === 0) { this.s.render(); return false; }
        }
        // Ctrl+V with the map focused is left to the browser: its paste event shows the files on the clipboard (a video
        // from Snipping Tool), which the clipboard read cannot (AttachTool.onPaste).
        if (key === 'V' && this.s.bars.attachTool && this.s.contentEl.contains(this.s.contentEl.ownerDocument.activeElement)) return true;
        run();
        return false;
      } });
    }
    for (const mods of [['Mod'], ['Ctrl']] as ScreenKey['mods'][]) {
      keys.push({ mods, key: 'Enter', run: (e) => this.s.editing.enterKey(e) });
    }
    // The page list's keys that write (PT3), while one of its lines has the focus: Obsidian's keymap would give Ctrl+N to
    // its own New note first. The list runs a key once, whichever of the two hears it first.
    const listKeys: [ScreenKey['mods'], string][] = [[['Mod'], 'N'], [['Alt', 'Shift'], 'ArrowUp'], [['Alt', 'Shift'], 'ArrowDown'], [['Alt', 'Shift'], 'ArrowRight'], [['Alt', 'Shift'], 'ArrowLeft'], [['Mod', 'Alt'], 'M']];
    for (const [mods, key] of listKeys) keys.push({ mods, key, run: (e) => !(this.s.bars.pageList?.writeKey(e) ?? false) });
    // Tab / Shift+Tab while a box is open indent its text. Another plugin's Tab hotkey (Notebook Navigator's search
    // bar) would otherwise take the key; the view scope is offered it first, like Ctrl+Enter above.
    for (const mods of [[], ['Shift']] as ScreenKey['mods'][]) {
      keys.push({ mods, key: 'Tab', run: (e) => this.s.editing.tabKey(e, mods.includes('Shift')) });
    }
    // The note editor's own keys (pm/commands.ts): Obsidian's keymap would otherwise give some of them to its own
    // commands first. The editor runs a key once, whichever of the two hears it first.
    const editorKeys: [ScreenKey['mods'], string][] = [
      [['Mod'], 'B'], [['Mod'], 'I'], [['Mod'], 'U'], [['Mod'], 'K'], [['Mod'], 'Z'], [['Mod'], 'Y'], [['Mod', 'Shift'], 'Z'],
      [['Mod'], '/'], [['Mod'], '.'], [['Mod', 'Alt'], 'H'], [['Mod', 'Alt'], '1'], [['Mod', 'Alt'], '2'], [['Mod', 'Alt'], '3'],
    ];
    for (const [mods, key] of editorKeys) {
      keys.push({ mods, key, run: (e) => this.s.editing.editorKey(e) });
    }
    // A picture full screen takes them all (ui/pictureview.ts): the app's keymap runs before the viewer hears a key, and
    // Ctrl+X must not cut what is selected under it. Over the "Keys" window they are the page's (Ctrl+C copies its words):
    // a key read there and tried must not change the map behind it.
    // So does a picture being cropped (the crop frame has the keys; Done writes it), and a phone's crop screen.
    // A flowchart, a PDF, a sheet or a Word file full screen: its box for words keeps the text clipboard (true: not ours); nothing changes the map under it.
    return keys.map((k) => ({ ...k, run: (e) => (this.s.contentEl.querySelector('.fn-flows, .fn-reader, .fn-sheet-screen, .fn-word-screen') ? typingIn(this.s.contentEl.ownerDocument.activeElement)
      : this.s.screenPictures.row.cropping || this.s.contentEl.querySelector('.fn-pview, .fn-pcrop') ? false
      : this.s.contentEl.ownerDocument.querySelector('.forma-keysheet') ? true : k.run(e)) }));
  }

  /** Keys follow Xmind Android's table (the XMind research notes (not published)). */
  press(e: KeyboardEvent): void {
    if (this.s.contentEl.querySelector('.fn-flows, .fn-reader, .fn-sheet-screen, .fn-word-screen')) return; // a flowchart, PDF, sheet or Word file full screen lies over the map (it has its own keys)
    // A picture being cropped on the map has every key (the frame hears them itself while it has the focus).
    if (this.s.screenPictures.row.cropping) { e.preventDefault(); this.s.screenPictures.row.key(e); return; }
    // Escape closes the ⋯ list over a picture first.
    if (e.key === 'Escape' && this.s.screenPictures.row.closeMenu()) { e.preventDefault(); return; }
    // A key (Esc too) closes the note window; Esc then does what it did before. A modifier alone changes nothing.
    const copying = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && this.s.preview.selecting();
    if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && !copying) this.s.preview.close('key');
    // Ctrl+F (Cmd+F) searches the space, also while a title or a note is being typed (that ends first).
    if (this.s.host.doc && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !e.isComposing && (e.key.toLowerCase() === 'f' || e.code === 'KeyF')) {
      e.preventDefault();
      e.stopPropagation();
      this.s.places.search();
      return;
    }
    if (!this.s.host.doc || typingIn(e.target) || this.s.bars.pageList?.has(e.target) || this.s.objects.hasKeys()) return; // the page list and a Daywheel box have their own keys
    if (e.code && e.key !== 'Enter' && e.key !== 'Backspace') this.s.editing.hardwareKey();
    const ctrl = e.ctrlKey || e.metaKey;
    // Ctrl+V is the browser's own paste (topicKeys above). It sends the paste event to where the caret is, and an editor
    // that closed leaves one at the end of the space: with nothing drawn there (a mouse desktop has no bottom bar) no
    // event is sent at all. Without a caret it goes to what has the keyboard.
    if (ctrl && e.key.toLowerCase() === 'v' && !this.s.preview.selecting()) this.s.contentEl.ownerDocument.getSelection()?.removeAllRanges();
    const k = e.key;
    const root = this.s.host.doc.sheets[0].rootTopic;
    let run: (() => void) | null = null;
    const hover = ctrl ? null : this.hoverAction(e);
    // Asked once: what the key does to a Node drawn inside an object (Delete and Backspace always delete).
    const objectKey = this.s.host.selected && !['Delete', 'Backspace'].includes(k) ? this.s.objects.keyOn(this.s.host.selected, k) : undefined;
    const fit = fitKeyOf(e);
    if (fit) run = this.s.menus.isOpen || this.s.host.typing || this.s.gestures.pressing || this.s.nodeDrag.active || this.s.widthDrag.active || this.s.notePages.page.isOpen ? () => {} : fit === 'all' ? () => this.s.fitting.all() : () => this.s.fitting.selection();
    else if (ctrl && k.toLowerCase() === 'z') run = e.shiftKey ? () => this.s.host.redo() : () => this.s.host.undoByHand();
    else if (ctrl && k.toLowerCase() === 'y') run = () => this.s.host.redo();
    else if (ctrl && k === '/') run = () => this.s.commands.toggleFold();
    // XMind's Show Branch Only: the selected Node's branch alone, and the same key again for all.
    else if (ctrl && k === ';' && !e.shiftKey && !e.altKey) run = () => this.s.where.toggle();
    // Xmind: Ctrl+A selects every topic; Ctrl+= / - / 0 zoom about the view's centre.
    else if (ctrl && k.toLowerCase() === 'a') run = () => { this.selectEverything(); this.s.render(true); };
    else if (ctrl && (k === '=' || k === '+')) run = () => this.s.fitting.zoom(zoomInLevel(this.s.scale));
    else if (ctrl && k === '-') run = () => this.s.fitting.zoom(zoomOutLevel(this.s.scale));
    else if (ctrl && k === '0') run = () => this.s.fitting.zoom(1);
    else if (ctrl) return;
    // Every key in one window. A Chinese input method types the full-width question mark.
    else if ((k === '?' || k === '？') && !e.altKey) run = () => this.s.host.send({ do: 'keys' });
    else if (hover) run = hover;
    // XMind's F4: type in the selected Node's note (with none yet, a new one).
    else if (k === 'F4' && !e.altKey && !e.shiftKey && this.s.host.selected && this.s.host.selectedIds.length === 1) run = () => this.s.host.send({ do: 'write-note', id: this.s.host.selected! });
    else if (e.altKey && k === 'ArrowLeft') run = () => this.s.links.goBack();
    // Levels (path-bar.md): up one level, and from the top of a file up to the file with a door to it; down through the selected door.
    else if (e.altKey && !e.shiftKey && k === 'ArrowUp') run = () => this.s.where.up();
    else if (e.altKey && !e.shiftKey && k === 'ArrowDown' && this.s.host.selected && this.s.doors.isDoor(this.s.host.selected)) run = () => { void this.s.doors.open(this.s.host.selected!); };
    else if (k === 'Escape' && [this.s.gestures.escape(), this.s.objects.cancelDrag()].includes(true)) run = () => {}; // both: a Node lifted over a board ends in each
    // Page Up / Page Down turn the PDF page that is selected.
    else if ((k === 'PageUp' || k === 'PageDown') && this.s.host.selectedIds.length === 1 && this.pages(this.s.host.selectedIds[0])) run = () => { const id = this.s.host.selectedIds[0]; this.pages(id)?.turnBy(id, k === 'PageUp' ? -1 : 1); };
    else if (this.s.connectors.keyOn(k)) run = this.s.connectors.keyOn(k);
    else if (this.s.boundaries.keyOn(k)) run = this.s.boundaries.keyOn(k);
    else if (k === 'Escape') {
      if (this.s.host.selected) run = () => { this.s.host.selected = null; this.s.host.multiMode = false; this.s.render(true); };
    } else if (!this.s.host.selected) {
      // Like the Flutter app: an arrow with nothing selected picks the root; on a page the first thing at the top left.
      if (k.startsWith('Arrow')) run = () => { this.s.host.selected = isPage(root) ? firstOnPage(this.s.boxes) ?? root.id : root.id; this.s.render(true); this.s.revealSoon('navigate'); };
    } else if (objectKey !== undefined) {
      // A Node drawn inside an object (a board's card) takes the object's keys: map structure keys mean nothing there.
      const does = objectKey;
      if (does === 'pass') return;
      run = does === 'edit' ? () => this.s.host.send({ do: 'edit' }) : does === 'subtask' && !e.shiftKey ? () => this.s.commands.addChild() : () => {};
    } else if (['Tab', 'Enter', ' ', 'F2', '/'].includes(k) && this.s.boxes.some(b => b.id === this.s.host.selected && b.panel)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    } else if (k === 'Tab') run = () => this.s.commands.addChild();
    else if (k === 'Enter') run = () => this.s.commands.addSibling(e.shiftKey);
    else if (k === 'Delete' || k === 'Backspace') run = () => this.s.host.deleteSelected();
    else if (k === '/') run = () => this.s.commands.toggleFold();
    else if (k === ' ' || k === 'F2') {
      const box = this.s.boxes.find((b) => b.id === this.s.host.selected);
      if (box) run = () => this.s.editing.start(box);
    } else if (k.startsWith('Arrow')) {
      const dir = k.slice(5).toLowerCase() as Direction;
      // With Nodes hidden by Hide Done or a filter, the keys walk the tree as laid out, so they step over what is hidden.
      const tree = this.s.display.on ? this.s.display.result?.tree ?? root : root;
      run = e.shiftKey
        ? () => { const to = this.s.objects.owners(extend(tree, this.s.host.selectedIds, dir, (id) => this.s.boxes.find((b) => b.id === id)?.side ?? 1)).filter((x) => this.drawn(x)); if (to.length > 0) this.s.host.selectedIds = to; this.s.render(true); this.s.revealSoon('navigate'); }
        : () => { const to = navigate(tree, this.s.host.selected!, dir, (id) => this.s.boxes.find((b) => b.id === id)?.side ?? 1); this.s.host.selectedIds = this.s.objects.owners([this.drawn(to) ? to : this.s.host.selected!]); this.s.render(true); this.s.revealSoon('navigate'); };
    }
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  }

  /** What Page Up and Page Down turn for Node [id]: a free PDF, a page in its note or title, or nothing. */
  private pages(id: string): { turnBy(id: string, by: 1 | -1): unknown } | undefined {
    return [this.s.freeFiles, this.s.pdfNotes].find((p) => p.pageBar(id));
  }

  /** Is Node [id] drawn (with one branch shown, or Nodes hidden by Hide Done or a filter, an arrow key must not land on one that is out of sight)? */
  private drawn(id: string): boolean { return (this.s.where.id === null && !this.s.display.on) || this.s.boxes.some((b) => b.id === id); }

  /**
   * A quick key on hover (hoverkeys.ts, design typing-tags-priority.md I1): what to do now, or null when [e] is not one, or
   * nothing under the mouse (else the selection) can take it. Desktop only; not while a title or note is typed, a menu or
   * the note page is open, or a press or drag is going on.
   */
  private hoverAction(e: KeyboardEvent): (() => void) | null {
    const key = hoverKeyOf(e);
    const root = this.s.host.doc?.sheets[0].rootTopic;
    // The mouse must be over the map: a phone or a tablet's finger has no hover, and a keyboard alone never changes Nodes.
    if (!key || !root || this.s.host.viewOnly || this.s.shell.platform.isPhone || !this.mouseAt) return null;
    if (this.s.menus.isOpen || this.s.host.typing || this.s.gestures.pressing || this.s.nodeDrag.active || this.s.widthDrag.active || this.s.notePages.page.isOpen) return null;
    const change = hoverChange(root, key, targetIds(this.hoveredId(), this.s.host.selectedIds), this.s.doorJoin.hungOf(this.s.host.doc?.sheets[0]) ?? undefined);
    if (!change) return null;
    switch (change.do) {
      case 'priority': return () => this.s.host.setPriorityOf(change.ids, change.priority);
      case 'status': return () => this.s.host.setStatusOf(change.ids, change.status);
      case 'tags': return () => this.s.filing.openTags(change.ids);
    }
  }

  /** The Node under the mouse: a card, lane title or subtask of an object, else a map Node or note box (not a whole board or Sprint box). */
  private hoveredId(): string | null {
    const m = this.mouseAt;
    if (!m) return null;
    const inside = this.s.objects.nodeAt(m.x, m.y);
    if (inside) return inside;
    const b = this.s.gestures.hit(this.s.gestures.local({ clientX: m.x, clientY: m.y }));
    return b && !b.panel ? b.id : null;
  }

  /** Select All (both Ctrl+A paths): every box, on a page not the page itself; when that leaves nothing (an empty page) the selection stays. */
  private selectEverything(): void {
    const r = this.s.host.doc?.sheets[0].rootTopic;
    const ids = selectAll(this.s.boxes, r?.id ?? '', isPage(r));
    if (ids.length > 0) this.s.host.selectedIds = [...this.s.freeFrames.ids(), ...ids];
  }
}

/** Is [t] a place where text is typed (a title's text box, the note editor or its link box)? The map leaves its keys and presses alone. */
export function typingIn(t: EventTarget | null): boolean {
  if (t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement) return true;
  return t instanceof Element && t.closest('.fn-editor, .fn-linkbox, .forma-inline-list') !== null;
}
