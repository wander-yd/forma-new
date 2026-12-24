// Daywheel boxes in the Forma space (docs/design/planner-levels.md, B1): a floating Node of the master map drawn as a
// whole Daywheel (src/planner/app.ts), beside the map, the boards and the Sprint boxes. The Daywheel itself comes from the
// app around the map (ScreenShell.daywheel), which gives every Daywheel the same shared days (planner/shareddays.ts), so
// the tab and the boxes never save over each other. An edit of a day changes no map file and draws no map.
//
// The Daywheel of a box is made when the box is first drawn and kept, with everything open in it, while the box is in
// the file; its element is only moved into a new frame when the map draws the box again.
import type { Box, BranchPanels } from '../layout';
import type { Command, MenuEntry, ViewHost } from '../viewhost';
import type { SpaceObject } from '../space/objects/object';
import type { DaywheelMaker, DaywheelScreen } from '../planner/platform';
import { nameOf } from '../space/builtcache';
import { DELETE } from '../menuitems';
import { dragResize } from '../ui/resize-drag';
import { DAYWHEEL_BOX_KEY, type DaywheelBoxInfo, clampDaywheelSize, daywheelBoxInfo, daywheelBoxes, isWide } from '../planner/box';

export interface DaywheelBoxEffects {
  /** The space the map fills. */
  container: HTMLElement;
  desktop: boolean;
  /** Is the open file the master map? Daywheel boxes are drawn only there, as Sprint boxes are. */
  master(): boolean;
  /** Makes a Daywheel (ScreenShell.daywheel); left out in an app that has none: a box is then a plain Node. */
  make?: DaywheelMaker;
  /** Tells [f] when the map comes to the front again. Returns the way to stop. */
  onFront(f: () => void): () => void;
  /** Where the right-click on blank space was, in map units; null when none. */
  here(): { x: number; y: number } | null;
  /** Draw the map again and give it the keys. */
  redraw(): void;
  /** Text is being typed in a box: bring it on screen in a moment (a phone's keyboard covers half of it). */
  revealTyped(): void;
}

/** A box's position is its top-left corner. */
const CORNER = { w: 0, h: 0 };
/** What inside a box takes a press itself; the rest (the bar with the date, the edge) selects and moves the box. */
const CONTROLS = 'button,input,.pl-holder,.pl-list,.pl-dock,.pl-tools,.pl-viewpanel,.pl-tpl-strip';
/** The edges and the corner, too; but resizing is a step of the map, so after it the keys are the map's. */
const HANDLES = '.fdw-resize,.fdw-edge';
const OWN = `${CONTROLS},${HANDLES}`;
/** What scrolls by itself inside a box. */
const SCROLLS = '.pl-list,.pl-viewpanel,.pl-tpl-strip';

/** What an event is on, as a part of the page (null: the page itself). */
const partOf = (t: EventTarget | null): Element | null => ((t as Node | null)?.instanceOf?.(Element) ? (t as Element) : null);

/** A box on the map with its Daywheel. */
interface Shown {
  el: HTMLElement;
  app: DaywheelScreen;
  /** How far its list was scrolled when last on the page (a box out of sight is taken off it). */
  top: number;
  stop(): void;
}

export class DaywheelBoxes implements SpaceObject {
  readonly kind = 'daywheel';
  readonly field = DAYWHEEL_BOX_KEY;
  readonly placement = 'floating';

  /** The boxes of the file as last laid out. */
  private boxes = new Map<string, DaywheelBoxInfo>();
  /** The Daywheels made for them. */
  private readonly shown = new Map<string, Shown>();
  /** The box being worked in: pressed or typed in last, and nothing else since. Keys are its own, not the map's. */
  private inUse: string | null = null;
  /**
   * The last press in a box, read before the Daywheel hears it: where it was (a phone's tap on the wheel needs the point),
   * and whose it is. The wheel is drawn again at a press, so by the time the map asks, the part pressed is off the page.
   */
  private pressed: { x: number; y: number; target: EventTarget | null; own: boolean } = { x: 0, y: 0, target: null, own: false };
  private stopResize: (() => void) | null = null;

  constructor(private readonly host: ViewHost, private readonly fx: DaywheelBoxEffects) {}

  /** Can a box be put here: the master map, on a desktop, in an app that has the Daywheel. */
  get canAdd(): boolean { return this.fx.desktop && !!this.fx.make && this.fx.master(); }

  // ------------------------------------------------------------ the layout and the drawing

  panels(): BranchPanels | undefined {
    this.boxes.clear();
    const sheet = this.host.doc?.sheets[0];
    if (sheet && this.fx.make && this.fx.master()) for (const t of daywheelBoxes(sheet)) this.boxes.set(t.id, daywheelBoxInfo(t)!);
    for (const id of [...this.shown.keys()]) if (!this.boxes.has(id)) this.close(id);
    if (this.boxes.size === 0) return undefined;
    return {
      right: null,
      measure: (t) => {
        const b = this.boxes.get(t.id);
        return b && { w: b.width, h: b.height, anchor: CORNER };
      },
    };
  }

  draws(b: Box): boolean { return !!b.panel && this.boxes.has(b.id); }

  /** The group holds the box's element: kept while it is still in the frame drawn around it (its size is the group's own). */
  keyOf(b: Box): string | null {
    const el = this.shown.get(b.id)?.el;
    return el && el.parentElement?.localName === 'foreignObject' ? nameOf(el) : null;
  }

  draw(group: SVGGElement, _rect: SVGRectElement, b: Box): void {
    const shown = this.shown.get(b.id) ?? this.make(b.id), { el } = shown;
    this.size(el, b.w, b.h);
    const frame = group.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    for (const [key, value] of Object.entries({ x: b.x, y: b.y, width: b.w, height: b.h })) frame.setAttribute(key, String(value));
    frame.style.overflow = 'visible';
    // Moving the element to its new frame scrolls its list to the top and takes the caret out of it: placed() puts both back.
    const typed = el.isConnected ? el.ownerDocument.activeElement : null;
    if (el.isConnected) shown.top = el.querySelector('.pl-list')?.scrollTop ?? 0;
    this.lost.set(b.id, { top: shown.top, input: typed?.instanceOf(HTMLInputElement) && el.contains(typed) ? typed : null });
    frame.appendChild(el);
    group.appendChild(frame);
  }

  /** What moving a box's element loses: how far its list was scrolled, and the text box being typed in. */
  private readonly lost = new Map<string, { top: number; input: HTMLInputElement | null }>();

  /** The map was drawn, or box [only] was added to it: a list goes back to where it was scrolled, the caret to its text. */
  placed(only?: string): void {
    for (const [id, was] of this.lost) {
      const el = this.shown.get(id)?.el;
      if (only !== undefined && id !== only) continue;
      if (!el?.isConnected) continue; // (not on the page yet)
      this.lost.delete(id);
      const list = el.querySelector<HTMLElement>('.pl-list');
      if (list) list.scrollTop = was.top;
      if (was.input?.isConnected) was.input.focus({ preventScroll: true });
    }
  }

  private size(el: HTMLElement, w: number, h: number): void {
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    el.style.setProperty('--pl-box-h', `${h}px`);
    el.classList.toggle('is-wide', isWide(w, h));
  }

  private make(id: string): Shown {
    const doc = this.fx.container.ownerDocument;
    const part = (cls: string, to: HTMLElement): HTMLElement => {
      const p = doc.createElement('div');
      p.className = cls;
      to.appendChild(p);
      return p;
    };
    const el = doc.createElement('div');
    el.className = this.fx.desktop ? 'fdw' : 'fdw fdw-phone';
    el.dataset.daywheelBox = id;
    const root = part('fdw-view', el);
    root.tabIndex = -1; // (takes the focus from the map or a text box when the wheel is pressed)
    const on = this.listen(id, el, root);
    const app = this.fx.make!(root, {
      active: () => this.inUse === id && this.visible(),
      onShow: (f) => {
        const front = this.fx.onFront(f);
        const seen = (): void => { if (doc.visibilityState === 'visible' && this.visible()) f(); };
        doc.addEventListener('visibilitychange', seen);
        return () => { front(); doc.removeEventListener('visibilitychange', seen); };
      },
    });
    if (this.fx.desktop) {
      for (const edge of ['right', 'bottom']) part('fdw-edge', el).dataset.edge = edge;
      part('fdw-resize', el);
    }
    const shown: Shown = { el, app, top: 0, stop: on };
    this.shown.set(id, shown);
    void app.open();
    return shown;
  }

  /** What a box hears of the page: presses in it and beside it, text typed in it, its handles. Returns the way to stop. */
  private listen(id: string, el: HTMLElement, root: HTMLElement): () => void {
    const doc = el.ownerDocument;
    const undo: (() => void)[] = [];
    const on = <E extends Event>(t: EventTarget, type: string, f: (e: E) => void, o: AddEventListenerOptions = {}): void => {
      t.addEventListener(type, f as EventListener, o);
      undo.push(() => t.removeEventListener(type, f as EventListener, o));
    };
    on<PointerEvent>(el, 'pointerdown', (e) => {
      const own = partOf(e.target)?.closest(OWN) != null;
      this.pressed = { x: e.clientX, y: e.clientY, target: e.target, own };
      if (!own || e.button !== 0) return;
      // A title or a note being typed on the map ends, as a press anywhere else on the map ends it.
      this.host.finishEditing?.(true);
      if (partOf(e.target)?.closest(HANDLES)) this.fx.container.focus({ preventScroll: true });
      else if (!partOf(e.target)?.instanceOf(HTMLInputElement)) root.focus({ preventScroll: true });
    }, { capture: true });
    // The keys are the box's while it was the last thing used; a press or the focus anywhere else gives them back.
    const used = (e: Event): void => {
      const at = partOf(e.target);
      if (at && el.contains(at) && (e.type === 'focusin' || at.closest(CONTROLS) !== null)) this.inUse = id;
      else if (this.inUse === id) this.inUse = null;
    };
    on(doc, 'pointerdown', used, { capture: true });
    on(doc, 'focusin', used, { capture: true });
    on<KeyboardEvent>(doc, 'keydown', (e) => {
      if (e.key !== 'Escape' || e.isComposing || this.inUse !== id || !this.visible()) return;
      // Escape leaves the box: the map has the keys again. (What was typed is kept, as when it is left by a press.)
      e.preventDefault();
      e.stopPropagation();
      this.fx.container.focus({ preventScroll: true });
    }, { capture: true });
    // A paste here is not for the map (text pasted in a row stays in the row).
    for (const type of ['copy', 'cut', 'paste']) on(el, type, (e) => e.stopPropagation());
    // The wheel of the mouse over the list or a panel scrolls that (with Ctrl it zooms the map, as anywhere).
    on<WheelEvent>(el, 'wheel', (e) => {
      const list = partOf(e.target)?.closest(SCROLLS);
      if (!list || e.ctrlKey || e.metaKey) return;
      const up = Math.abs(e.deltaY) >= Math.abs(e.deltaX);
      if (up ? list.scrollHeight > list.clientHeight : list.scrollWidth > list.clientWidth) e.stopPropagation();
    }, { passive: true });
    if (!this.fx.desktop) on(el, 'focusin', () => this.fx.revealTyped());
    on(el, 'scroll', (e) => {
      const shown = this.shown.get(id), list = partOf(e.target);
      if (shown && list?.classList.contains('pl-list') && el.isConnected && !this.lost.has(id)) shown.top = list.scrollTop;
    }, { capture: true, passive: true });
    // They scroll under a finger by themselves: the map (and the app's side panels) must not hear that touch.
    for (const type of ['touchstart', 'touchmove']) on(el, type, (e) => { if (partOf(e.target)?.closest(SCROLLS)) e.stopPropagation(); }, { passive: true });
    on<PointerEvent>(el, 'pointerdown', (e) => {
      const handle = partOf(e.target)?.closest<HTMLElement>(HANDLES);
      if (handle && e.button === 0) this.resize(e, id, el, handle.dataset.edge);
    });
    on<MouseEvent>(el, 'dblclick', (e) => {
      if (partOf(e.target)?.closest(HANDLES)) this.host.setDaywheelBoxSize(id, null); // the size of a new box
    });
    return () => { for (const f of undo) f(); };
  }

  /** Is the map on screen (an app's tab behind another is not)? */
  private visible(): boolean { return this.fx.container.offsetParent !== null; }

  // The corner or an edge dragged: the box follows, the size is written once, at the drop (one undo step).
  private resize(down: PointerEvent, id: string, el: HTMLElement, edge: string | undefined): void {
    this.stopResize?.();
    const from = { width: el.offsetWidth, height: el.offsetHeight };
    let to = from;
    this.stopResize = dragResize(el.ownerDocument, down, {
      zoom: el.getBoundingClientRect().width / el.offsetWidth || 1,
      move: ({ dx, dy }) => {
        to = clampDaywheelSize(from.width + (edge === 'bottom' ? 0 : dx), from.height + (edge === 'right' ? 0 : dy));
        this.size(el, to.width, to.height);
      },
      end: ({ commit, moved }) => {
        this.stopResize = null;
        if (!moved) return;
        if (!commit || !this.host.setDaywheelBoxSize(id, to)) this.size(el, from.width, from.height);
      },
    });
  }

  private close(id: string): void {
    const s = this.shown.get(id);
    if (!s) return;
    this.shown.delete(id);
    this.lost.delete(id);
    if (this.inUse === id) this.inUse = null;
    s.app.close();
    s.stop();
    s.el.remove();
  }

  /** A new file, or the map closes: every Daywheel in it stops (what was typed is saved). */
  reset(): void {
    this.stopResize?.();
    for (const id of [...this.shown.keys()]) this.close(id);
    this.boxes.clear();
  }

  /** A box being resized is not laid out from the file meanwhile. */
  busy(): boolean { return this.stopResize !== null; }

  cancelDrag(): boolean {
    const on = this.stopResize !== null;
    this.stopResize?.();
    return on;
  }

  // ------------------------------------------------------------ presses, keys and menus

  /**
   * On a desktop the wheel, the list and the buttons take their own presses. On a phone the wheel does only while a tool
   * is picked (the colour or the text tool): without one a finger on it moves the map, or it would be a trap that fills
   * the screen, and a tap still picks an hour (tapAt).
   */
  ownsPress(target: EventTarget | null): boolean {
    return target !== null && target === this.pressed.target && this.pressed.own;
  }

  tapAt(target: EventTarget | null): (() => void) | null {
    if (this.fx.desktop || this.ownsPress(target)) return null;
    const id = partOf(target)?.closest<HTMLElement>('.fdw')?.dataset.daywheelBox;
    const app = id ? this.shown.get(id)?.app : undefined;
    const { x, y } = this.pressed;
    return app?.onWheel(x, y) ? () => app.tap(x, y) : null;
  }

  hasKeys(): boolean { return this.inUse !== null && this.visible(); }

  /** Where text is being typed in a box, on the page. */
  typedAt(): DOMRect | null {
    const a = this.fx.container.ownerDocument.activeElement;
    return a?.instanceOf(HTMLInputElement) && a.closest('.fdw') && this.fx.container.contains(a) ? a.getBoundingClientRect() : null;
  }

  alone(id: string): boolean { return this.boxes.has(id); }
  staysOut(id: string): boolean { return this.boxes.has(id); }

  /** The box's own menu: Delete takes the box away; the days stay in their files. */
  menuAt(b: Box | null): MenuEntry[] | null {
    if (!b || !this.boxes.has(b.id)) return null;
    this.host.finishEditing?.(true);
    this.host.selected = b.id;
    return [DELETE];
  }

  moreMenu(id: string): MenuEntry[] | null { return this.boxes.has(id) ? [DELETE] : null; }

  run(c: Command): boolean {
    if (c.do !== 'daywheel-new') return false;
    const at = this.fx.here();
    if (at && this.canAdd && this.host.addDaywheelBox(at)) this.fx.redraw();
    return true;
  }
}
