// The map's bars, laid out like Xmind's app (XMind screenshots (not published)): undo / redo at the top left (hidden when
// there is nothing to undo or redo), add buttons at the bottom for a finger (centre on phones, right on wide screens; not
// drawn for a mouse), a
// dark menu above the selected topic and a Paste menu on tapped empty space (phones), and add / done buttons
// above the keyboard while typing. Buttons send commands on the bus; update() shows, hides and places it all.

import { placeMenu } from '../menu';
import { keepIn } from '../ui/popup';
import type { Command, MenuItem } from '../viewhost';
import {
  ADD_CHILD, ADD_FILES, ADD_NOTE, ADD_SIBLING, BOUNDARY_HERE, COPY, CUT, DELETE, EDIT, NEW_FLOWCHART, NEW_NODE, NEW_NOTE, PASTE, RECENTRE, REDO_BUTTON, RENAME, SEARCH_BUTTON, UNDO_BUTTON, SHARE, pitchItem } from '../menuitems';
import { makesFlowcharts } from '../note/diagram';
import type { MapHost } from './host';
import { fingerUsed, iconButton, pill, recentreLook, stopMapEvents } from './ui';
import { isPage } from '../page';

export class Toolbar {
  private undoBox: HTMLDivElement;
  private undoBtn: HTMLButtonElement;
  private redoBtn: HTMLButtonElement;
  /** Under undo / redo: back to where the map was before a link to a note was followed. */
  private backBox: HTMLDivElement;
  /** Top right: the search button, always there (a phone has no Ctrl+F). */
  private searchBox: HTMLDivElement;
  private centreBtn: HTMLButtonElement;
  private bottomBar: HTMLDivElement;
  private childBtn: HTMLButtonElement;
  private siblingBtn: HTMLButtonElement;
  /** The dark menu above the selected topic (phones). */
  private menu: HTMLDivElement;
  private menuDelete: HTMLButtonElement;
  private menuCut: HTMLButtonElement;
  /** Edit, or Open on a note box (a phone opens its page, P1). */
  private menuEdit: HTMLButtonElement;
  /** Xmind's multi-select bar (phone): Cut, Copy, Paste, Delete, ⋮, Done; open while the mode is on. */
  private selBar: HTMLDivElement;
  private selCut: HTMLButtonElement;
  private selDelete: HTMLButtonElement;
  /** Menu shown where empty space was tapped (Xmind: OnTapBlankArea). */
  private blankMenu: HTMLDivElement;
  /** Its Sprint button: the view goes to the Sprint box (the master map, a Sprint that runs). */
  private sprintBtn: HTMLButtonElement;
  private chartBtn: HTMLButtonElement;
  private shareBtn: HTMLButtonElement;
  private pitchBtn: HTMLButtonElement;
  private typingBar: HTMLDivElement;
  /** B, I and the link button on the typing bar: for a title typed there (a desktop's note editor has the top bar). */
  private marksGroup: HTMLDivElement;
  /** Obsidian mobile's keyboard is up (its keyboardDidShow / keyboardDidHide events). */
  keyboardOpen = false;

  /** [register]: cleanup to run when the view closes. [onKeyboard]: the keyboard opened or closed. */
  constructor(private host: MapHost, register: (cleanup: () => void) => void, onKeyboard: () => void, pages?: () => void) {
    const el = host.contentEl;
    const send = (c: Command) => (): void => { host.view.send(c); };
    const button = (icon: string, label: string, c: Command): HTMLButtonElement =>
      iconButton(host.platform.icon, icon, label, () => { send(c)(); this.update(); });

    // Top left: undo / redo.
    this.undoBox = pill(el, { left: '8px', top: '8px', background: 'transparent', boxShadow: 'none', padding: '0' });
    this.undoBtn = button(UNDO_BUTTON.icon, UNDO_BUTTON.label, { do: 'undo' });
    this.redoBtn = button(REDO_BUTTON.icon, REDO_BUTTON.label, { do: 'redo' });
    for (const b of [this.undoBtn, this.redoBtn]) {
      b.style.width = '44px';
      b.style.height = '44px';
    }
    this.undoBox.append(this.undoBtn, this.redoBtn);

    this.backBox = pill(el, { left: '8px', top: '56px', padding: '0', display: 'none' });
    const back = button('arrow-left', 'Back (Alt+Left)', { do: 'link-back' });
    back.style.width = '44px';
    back.dataset.fnBack = '1';
    this.backBox.append(back);

    // Top right: search (Ctrl+F on a keyboard).
    this.searchBox = pill(el, { right: '8px', top: '8px', padding: '0' });
    const find = iconButton(host.platform.icon, SEARCH_BUTTON.icon, SEARCH_BUTTON.label, () => { send({ do: 'search' })(); this.update(); }, false);
    find.style.width = '44px';
    find.dataset.fnSearch = '1';
    // Recentre: back to the central Node and its first branches, whole (also in the right-click menu and as a command).
    const centre = iconButton(host.platform.icon, RECENTRE.icon!, RECENTRE.title, () => { send(RECENTRE.cmd)(); this.update(); }, false);
    centre.style.width = '44px';
    centre.dataset.fnRecentre = '1';
    this.centreBtn = centre;
    // A phone: the page list is a sheet from the right (docs/design/page-tree.md §8, PT6), opened here.
    if (host.platform.isPhone && pages) {
      const list = iconButton(host.platform.icon, 'panel-right-open', 'Pages', () => { pages(); this.update(); }, false);
      list.style.width = '44px';
      list.dataset.fnPages = '1';
      this.searchBox.append(list);
    }
    this.searchBox.append(centre, find);

    // Bottom: add sibling / add child. On phones the view runs under
    // Obsidian's own nav bar, so lift the bar above it.
    this.bottomBar = pill(el, { bottom: host.liftBottom, padding: '6px 14px' });
    this.siblingBtn = button(ADD_SIBLING.icon!, `${ADD_SIBLING.title} (Enter)`, ADD_SIBLING.cmd);
    this.childBtn = button(ADD_CHILD.icon!, `${ADD_CHILD.title} (Tab)`, ADD_CHILD.cmd);
    this.bottomBar.append(this.siblingBtn, this.childBtn);

    // Dark menu above the selected topic.
    this.menu = pill(el, {
      background: '#222', color: '#fff', transform: 'translate(-50%, -100%)', padding: '2px 6px',
      whiteSpace: 'nowrap',
    });
    const textButton = (label: string, cmd: (e: MouseEvent) => Command): HTMLButtonElement => {
      const b = document.createElement('button');
      b.textContent = label;
      Object.assign(b.style, {
        background: 'transparent', boxShadow: 'none', color: '#fff', fontSize: '15px',
        height: '44px', minWidth: '44px', padding: '0 9px',
      } as Partial<CSSStyleDeclaration>);
      b.addEventListener('click', (e) => {
        host.view.send(cmd(e));
        this.update();
      });
      return b;
    };
    const itemButton = (i: MenuItem): HTMLButtonElement => textButton(i.title, () => i.cmd);
    this.menuCut = itemButton(CUT);
    this.menuDelete = itemButton(DELETE);
    this.menuEdit = itemButton(EDIT);
    this.menu.append(
      this.menuEdit,
      this.menuCut,
      itemButton(COPY),
      itemButton(PASTE),
      this.menuDelete,
      textButton('⋮', (event) => ({ do: 'more', event })),
    );
    this.blankMenu = pill(el, {
      background: '#222', color: '#fff', transform: 'translate(-50%, -100%)', padding: '2px 6px',
      whiteSpace: 'nowrap', display: 'none',
      // On a narrow phone the buttons take a second row rather than go off the screen.
      flexWrap: 'wrap', justifyContent: 'center', width: 'max-content', maxWidth: 'calc(100% - 16px)', boxSizing: 'border-box', borderRadius: '24px',
    });
    this.sprintBtn = textButton('Sprint', () => ({ do: 'sprint-show' }));
    const addNote = textButton(ADD_NOTE.title, () => ADD_NOTE.cmd);
    addNote.addEventListener('click', () => { host.blankTapAt = null; this.update(); }); // (the search box takes over)
    const newNote = textButton(NEW_NOTE.title, () => NEW_NOTE.cmd);
    newNote.addEventListener('click', () => { host.blankTapAt = null; this.update(); });
    const newNode = textButton(NEW_NODE.title, () => NEW_NODE.cmd);
    newNode.addEventListener('click', () => { host.blankTapAt = null; this.update(); });
    this.chartBtn = textButton(NEW_FLOWCHART.title, () => NEW_FLOWCHART.cmd);
    this.chartBtn.addEventListener('click', () => { host.blankTapAt = null; this.update(); });
    const addFiles = textButton(ADD_FILES.title, () => ADD_FILES.cmd);
    addFiles.addEventListener('click', () => { host.blankTapAt = null; this.update(); });
    const frameHere = textButton(BOUNDARY_HERE.title, () => BOUNDARY_HERE.cmd);
    frameHere.addEventListener('click', () => { host.blankTapAt = null; this.update(); });
    this.shareBtn = textButton(SHARE.title, () => SHARE.cmd);
    this.shareBtn.addEventListener('click', () => { host.blankTapAt = null; this.update(); });
    const pitch = pitchItem();
    this.pitchBtn = textButton(pitch.title, () => pitch.cmd);
    this.pitchBtn.addEventListener('click', () => { host.blankTapAt = null; this.update(); });
    this.blankMenu.append(newNote, newNode, this.chartBtn, textButton(PASTE.title, () => ({ do: 'paste', fromBlank: true })), addNote, addFiles, frameHere, this.sprintBtn, this.shareBtn, this.pitchBtn);

    // The multi-select bar takes the bottom of the screen while the mode is on; it acts on every selected topic.
    this.selBar = pill(el, {
      background: '#222', color: '#fff', padding: '2px 6px', whiteSpace: 'nowrap', display: 'none',
      bottom: host.liftBottom, left: '50%', transform: 'translateX(-50%)',
    });
    this.selBar.setAttribute('aria-label', 'Multi-select bar');
    this.selCut = itemButton(CUT);
    this.selDelete = itemButton(DELETE);
    this.selBar.append(
      this.selCut,
      itemButton(COPY),
      itemButton(PASTE),
      this.selDelete,
      textButton('⋮', (event) => ({ do: 'more', event })),
      textButton('Done', () => ({ do: 'multi-select' })),
    );
    // A look-only screen (sharing, S2): of the menu over a Node and of the multi-select bar only what looks stays.
    if (host.view.viewOnly) {
      this.menu.replaceChildren(itemButton(COPY), textButton('⋮', (event) => ({ do: 'more', event })));
      this.selBar.replaceChildren(itemButton(COPY), textButton('⋮', (event) => ({ do: 'more', event })), textButton('Done', () => ({ do: 'multi-select' })));
    }

    // While typing: add sibling / child on the left, done on the right,
    // just above the keyboard.
    this.typingBar = document.createElement('div');
    Object.assign(this.typingBar.style, {
      position: 'absolute', left: '12px', right: '12px', display: 'none',
      justifyContent: 'space-between', zIndex: '11', pointerEvents: 'none',
    } as Partial<CSSStyleDeclaration>);
    stopMapEvents(this.typingBar);
    const group = (...bs: HTMLButtonElement[]): HTMLDivElement => {
      const g = document.createElement('div');
      Object.assign(g.style, {
        display: 'flex', gap: '2px', padding: '4px 8px', borderRadius: '999px', pointerEvents: 'auto',
        background: 'var(--forma-background-secondary)', boxShadow: '0 2px 10px rgba(0,0,0,0.25)',
      } as Partial<CSSStyleDeclaration>);
      g.append(...bs);
      return g;
    };
    // B, I and a link for a title being typed (A3): in the plain text box they write the Markdown signs around the picked words.
    const mark = (icon: string, label: string, c: Command): HTMLButtonElement => {
      const b = button(icon, label, c);
      b.style.width = '44px';
      b.dataset.typing = '1';
      return b;
    };
    this.marksGroup = group(
      mark('bold', 'Bold', { do: 'title-mark', mark: 'bold' }),
      mark('italic', 'Italic', { do: 'title-mark', mark: 'italic' }),
      mark('link', 'Add link', { do: 'title-link' }),
    );
    this.typingBar.append(
      group(
        button(ADD_SIBLING.icon!, `${ADD_SIBLING.title} (Enter)`, { do: 'add-from-editor', child: false }),
        button(ADD_CHILD.icon!, `${ADD_CHILD.title} (Tab)`, { do: 'add-from-editor', child: true }),
      ),
      this.marksGroup,
      group(button('check', 'Done', { do: 'done-editing' })),
    );
    el.appendChild(this.typingBar);
    // Obsidian mobile shrinks this view to sit above the keyboard and
    // fires these events (visualViewport does not change there).
    for (const [name, open] of [['keyboardDidShow', true], ['keyboardDidHide', false]] as const) {
      const f = (): void => {
        this.keyboardOpen = open;
        this.update();
        onKeyboard();
      };
      window.addEventListener(name, f);
      register(() => window.removeEventListener(name, f));
    }
    this.update();
  }

  /** Shows, hides, places and enables the bars for the current state. */
  update(): void {
    const h = this.host;
    const el = h.contentEl;
    const typing = h.view.typing;
    const root = h.view.doc?.sheets[0].rootTopic;

    this.undoBtn.disabled = !h.view.canUndo;
    this.redoBtn.disabled = !h.view.canRedo;
    // The format bar at the top (desktop, tablet) has undo, redo and search of its own: these round ones step aside.
    const bar = h.topBarShown;
    this.undoBox.style.display = !bar && (h.view.canUndo || h.view.canRedo) ? 'flex' : 'none';
    this.backBox.style.display = h.canLinkBack && !typing ? 'flex' : 'none';
    this.searchBox.style.display = bar || typing || h.pageOpen || (this.host.platform.isPhone && h.view.multiMode) ? 'none' : 'flex';
    // On a page, Recentre is Back to top (docs/design/page-space.md).
    const page = isPage(root);
    recentreLook(this.centreBtn, page, this.host.platform.icon);
    // A box (a Sprint box) is no topic: nothing is added to it, and the topic menu does not open on it (M5). Nor to a page's title.
    const onBox = h.view.selectedIds.some((id) => h.isBox(id)) || (page && h.view.selected === root?.id);
    this.childBtn.disabled = !h.view.selected || onBox;
    this.siblingBtn.disabled = !h.view.selected || onBox;
    for (const b of [this.undoBtn, this.redoBtn, this.childBtn, this.siblingBtn]) {
      b.style.opacity = b.disabled ? '0.35' : '1';
    }

    // Phones: centred. Wide screens (tablets, desktop): bottom right.
    const wide = el.clientWidth >= 700;
    Object.assign(this.bottomBar.style, wide
      ? { left: 'auto', right: 'calc(16px + var(--fn-list-w, 0px))', transform: 'none' } // clear of the page list
      : { left: '50%', right: 'auto', transform: 'translateX(-50%)' });
    const multi = this.host.platform.isPhone && h.view.multiMode && !typing;
    const finger = fingerUsed(this.host.platform);
    this.bottomBar.style.display = !finger || typing || multi || h.pageOpen || h.view.viewOnly ? 'none' : 'flex';
    this.selBar.style.display = multi ? 'flex' : 'none';
    // The central topic can't be cut or deleted: with only it selected those two go.
    const onlyRoot = h.view.selectedIds.every((id) => id === root?.id);
    for (const b of [this.selCut, this.selDelete]) b.style.display = onlyRoot ? 'none' : '';
    // Typing in the note page: the page has its own bar (format buttons above the keyboard, ✓ at the top).
    const titleTyping = typing && !h.pageOpen && !h.boundaryTyped;
    // The round buttons (+ ↳ ✓) are for a finger: a mouse desktop has Enter, Tab and Esc (UI review, owner choice 2).
    const roundBar = titleTyping && finger;
    this.typingBar.style.display = roundBar ? 'flex' : 'none';
    this.marksGroup.style.display = roundBar && h.titleTyped ? 'flex' : 'none';
    if (roundBar) this.placeTypingBar();

    const box = h.boxes.find((x) => x.id === h.view.selected);
    const blank = h.blankTapAt;
    const showBlank = this.host.platform.isPhone && !!blank && !h.view.selected && !typing && !h.pressing && !h.view.multiMode && !h.pageOpen && !h.view.viewOnly;
    this.blankMenu.style.display = showBlank ? 'flex' : 'none';
    this.sprintBtn.style.display = h.canShowSprint ? '' : 'none';
    this.chartBtn.style.display = makesFlowcharts() ? '' : 'none';
    this.shareBtn.style.display = h.canShare ? '' : 'none';
    this.pitchBtn.style.display = h.canPitch ? '' : 'none';
    if (blank && showBlank) {
      const W = el.clientWidth;
      const mw = this.blankMenu.offsetWidth;
      this.blankMenu.style.transform = 'none';
      this.blankMenu.style.left = `${keepIn(blank.x - mw / 2, mw, W, 8)}px`;
      // Above the finger; below it when there is no room, so the bar never lies over the tapped spot (a second tap
      // there is a double tap, a new note).
      const above = blank.y - 12 - this.blankMenu.offsetHeight;
      this.blankMenu.style.top = `${above >= 56 ? above : Math.max(56, blank.y + 24)}px`;
    }
    // Desktop Xmind has no selection toolbar (right-click instead). Nor for a Node that is off the screen (a tap on a card of
    // a Sprint box selects its Node, which may be far away): Cut and Delete must not sit under a finger for what is not seen.
    const seen = !!box && h.tx + box.x * h.scale < el.clientWidth && h.tx + (box.x + box.w) * h.scale > 0
      && h.ty + box.y * h.scale < el.clientHeight && h.ty + (box.y + box.h) * h.scale > 0;
    const show = this.host.platform.isPhone && !!box && seen && !(onBox && !box.page) && !typing && !h.pressing && !h.view.multiMode && !h.pageOpen && !h.connecting && !h.isCropping(box.id);
    this.menu.style.display = show ? 'flex' : 'none';
    if (box && show) {
      for (const b of [this.menuDelete, this.menuCut]) b.style.display = box.id === root?.id ? 'none' : '';
      this.menuEdit.textContent = box.noteLines ? 'Open' : box.page ? RENAME.title : EDIT.title;
      // Xmind's placement (menu.ts).
      const W = el.clientWidth, H = el.clientHeight;
      // (Of a summary it stays clear of the bracket too: its ends are there to pull.)
      const b = h.bracketOf(box.id), top0 = Math.min(box.y, b?.y ?? box.y), end = Math.max(box.y + box.h, b ? b.y + b.h : box.y);
      const r = { x: h.tx + box.x * h.scale, y: h.ty + top0 * h.scale, w: box.w * h.scale, h: (end - top0) * h.scale };
      const { left, top } = placeMenu(r, this.menu.offsetWidth, this.menu.offsetHeight, W, H, 56, 0, h.lastTapPoint);
      this.menu.style.transform = 'none';
      this.menu.style.left = `${left}px`;
      this.menu.style.top = `${top}px`;
    }
  }

  /**
   * Typing bar: right above the keyboard while it is open (the view has
   * shrunk to end there), else at the bottom bar's height.
   */
  private placeTypingBar(): void {
    this.typingBar.style.top = 'auto';
    this.typingBar.style.bottom = this.keyboardOpen ? '12px' : this.host.liftBottom;
  }
}
