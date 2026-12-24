import type { Status } from './model';
import { longPress } from '../ui/long-press';
import { NEST_MS } from './rest';

export interface Destination { lane: string; status: Status; before: string | null }

/** How one kind of board names its parts, so the file Board and a board inside the map share the gesture. */
export interface DragMarks {
  /** Data attributes holding a card's topic id and its row's id. */
  card: string;
  row: string;
  /** Data attribute of an item drawn inside a card (a subtask) that can be carried as a card is. */
  sub?: string;
  /** Data attribute of a lane's name that can be carried as a card is (a Sprint box's lanes, SL2). */
  lane?: string;
  /** Class prefix of the preview and of the marks on the source, the target cell and the card after the slot. */
  prefix: string;
  /** Inside a card: its title, shown in the preview. */
  title: string;
  /** Inside a cell: the control below the last card. */
  add: string;
  /** Cards keep the order they are dropped in; false: the board sorts them itself, so a drop marks no slot. */
  ordered?: boolean;
  /** What scrolls while the pointer, now at client point ([x], [y]), is near its left or right edge; left out: nothing does. */
  scroller?(x: number, y: number): HTMLElement | null;
  /** What scrolls up and down while the pointer is near its top or bottom (a Daywheel's list of hours). */
  list?(x: number, y: number): HTMLElement | null;
  /**
   * The cell a drop over [hit] goes to, or null when [source] cannot go there. Every cell is open by default. [at] is
   * the element right under the pointer, inside [hit].
   */
  cell?(source: HTMLElement, hit: HTMLElement, at: Element): HTMLElement | null;
  /** A press became a drag: the preview is up. */
  started?(): void;
  /** A drag ended, dropped or not. The click that follows belongs to it. */
  ended?(): void;
  /**
   * A card let go on no cell over [hit], at client point ([x], [y]): true when it leaves the board there (the map
   * around an in-place board). While that holds the preview wears the "-ghost-out" mark; on release [out] is called.
   */
  outside?(hit: Element, x: number, y: number): boolean;
  out?(id: string, x: number, y: number): void;
  /**
   * A card over no cell of its board, at client point ([x], [y]): true when something there takes card [id] without
   * moving it (a Sprint box pins it), which marks the spot itself. Asked on every move, so it clears its old marks. On
   * release there [take] is called, not [out].
   */
  takes?(id: string, x: number, y: number): boolean;
  take?(id: string, x: number, y: number): void;
  /**
   * The card that [source] would become a subtask of with the pointer over [at] at client height [y], or null (B2).
   * Only after the pointer rests on that card for NEST_MS does it light up (the "-onto" mark and a "Make subtask of …"
   * label in data-nest); let go then, [nest] is called, not [drop].
   */
  nestTarget?(source: HTMLElement, at: Element, y: number): HTMLElement | null;
  nest?(id: string, onto: string): void;
}

export { NEST_MS };
/** How long a pointer rests at the top or bottom of a list before it scrolls. */
const EDGE_REST_MS = 250;

interface Press {
  id: number;
  card: HTMLElement | null;
  x: number; y: number;
  left: number; top: number;
}

/** Mouse gestures stay in the scroll pane. Only a valid drop reaches the document. */
export class BoardDrag {
  private press?: Press;
  private ghost?: HTMLElement;
  private frame = 0;
  /** The top or bottom edge of a list the pointer is at (its scroll step; 0: none), and since when. */
  private edge = 0;
  private edgeSince = 0;
  // B2: the card the pointer rests on, its timer, and the card that lit up (a drop there nests).
  private resting: HTMLElement | null = null;
  private restTimer = 0;
  private restX = 0;
  private restY = 0;
  private armed: HTMLElement | null = null;
  private x = 0;
  private y = 0;

  constructor(private pane: HTMLElement, private drop: (id: string, to: Destination) => void, private marks: DragMarks) {
    pane.addEventListener('pointermove', e => this.move(e));
    pane.addEventListener('pointerup', e => {
      const p = this.press;
      if (!p || p.id !== e.pointerId) return;
      // A lit card takes the drop only if the pointer is still on it when it lets go (a finger may skid off as it lifts).
      const lit = this.ghost && this.armed && this.onArmed(e.clientX, e.clientY);
      const onto = lit ? this.idOf(this.armed) : undefined;
      const dest = this.ghost && !onto && this.target(e.clientX, e.clientY);
      const taken = !!this.ghost && this.taken(e.clientX, e.clientY, !dest);
      const leaves = !!this.ghost && !dest && !taken && this.leaves(e.clientX, e.clientY);
      this.cancel();
      const id = this.idOf(p.card);
      if (id && onto) this.marks.nest?.(id, onto);
      else if (id && dest) this.drop(id, dest);
      else if (id && taken) this.marks.take?.(id, e.clientX, e.clientY);
      else if (id && leaves) this.marks.out?.(id, e.clientX, e.clientY);
    });
    for (const name of ['pointercancel', 'lostpointercapture'] as const) {
      pane.addEventListener(name, e => { if (this.press?.id === e.pointerId) this.cancel(); });
    }
  }

  start(e: PointerEvent, card: HTMLElement | null): void {
    if (this.press || (card ? e.button !== 0 : e.button !== 2)) return;
    this.press = { id: e.pointerId, card, x: e.clientX, y: e.clientY,
      left: this.pane.scrollLeft, top: this.pane.scrollTop };
    // Capture on the card so two ordinary clicks can still become a double-click.
    (card ?? this.pane).setPointerCapture(e.pointerId);
  }

  /** The topic id of a carried card, or of a subtask carried as one. */
  private idOf(el: HTMLElement | null | undefined): string | undefined {
    return el?.dataset[this.marks.card] ?? (this.marks.sub ? el?.dataset[this.marks.sub] : undefined)
      ?? (this.marks.lane ? el?.dataset[this.marks.lane] : undefined);
  }

  /** True while a card is being carried, not for a press that has not moved yet. */
  get dragging(): boolean { return !!this.ghost; }

  /** True from the press that may carry a card (after the hold, for a finger) until it lets go. */
  get holding(): boolean { return !!this.press; }

  cancel(): void {
    const p = this.press;
    this.press = undefined;
    this.edge = 0;
    if (!p) return;
    const owner = p.card ?? this.pane;
    if (owner.hasPointerCapture(p.id)) owner.releasePointerCapture(p.id);
    p.card?.classList.remove(this.marks.prefix + '-dragging');
    if (this.ghost) this.marks.ended?.();
    this.ghost?.remove();
    this.ghost = undefined;
    this.rest(null);
    window.cancelAnimationFrame(this.frame);
    this.clearTarget();
  }

  private move(e: PointerEvent): void {
    const p = this.press;
    if (!p || p.id !== e.pointerId) return;
    this.x = e.clientX;
    this.y = e.clientY;
    const dx = this.x - p.x, dy = this.y - p.y;
    if (!p.card) {
      this.pane.scrollTo(p.left - dx, p.top - dy);
      return;
    }
    if (!this.ghost) {
      if (Math.hypot(dx, dy) < 5) return;
      const ghost = this.pane.ownerDocument.createElement('div');
      ghost.className = this.marks.prefix + '-ghost';
      // A picture card has no title: its file's name stands for it.
      ghost.textContent = p.card.querySelector(this.marks.title)?.textContent ?? p.card.querySelector('img')?.alt ?? p.card.querySelector<HTMLElement>('[title]')?.title ?? '';
      this.ghost = this.pane.appendChild(ghost);
      p.card.classList.add(this.marks.prefix + '-dragging');
      if (this.marks.scroller || this.marks.list) this.frame = window.requestAnimationFrame(() => this.scroll());
      this.marks.started?.();
    }
    this.ghost.style.transform = 'translate(' + (this.x + 12) + 'px,' + (this.y + 12) + 'px)';
    this.rest(this.under(this.x, this.y));
    if (this.armed) {
      this.ghost.classList.remove(this.marks.prefix + '-ghost-out');
      return;
    }
    const dest = this.target(this.x, this.y);
    const taken = this.taken(this.x, this.y, !dest);
    this.ghost.classList.toggle(this.marks.prefix + '-ghost-out', !dest && !taken && this.leaves(this.x, this.y));
  }

  /**
   * The card the pointer over client point ([x], [y]) rests on. A lit card stays lit anywhere on it (its label makes
   * it taller, so its middle moves); a card inside it that could take the carried card is rested on (and lights up
   * after its own rest).
   */
  private under(x: number, y: number): HTMLElement | null {
    if (!this.marks.nestTarget) return null;
    const next = this.nestAt(x, y);
    return this.armed && this.onArmed(x, y) && (next === null || next === this.armed) ? this.armed : next;
  }

  /** The lit card goes dark. */
  private disarm(): void {
    if (!this.armed) return;
    this.armed.classList.remove(this.marks.prefix + '-onto');
    delete this.armed.dataset.nest;
    this.armed = null;
  }

  /** Is client point ([x], [y]) on the lit card? */
  private onArmed(x: number, y: number): boolean {
    const at = this.pane.ownerDocument.elementFromPoint(x, y);
    return !!this.armed && !!at && this.armed.contains(at);
  }

  /** The card under client point ([x], [y]) that the carried card could go into, or null. */
  private nestAt(x: number, y: number): HTMLElement | null {
    const at = this.pane.ownerDocument.elementFromPoint(x, y);
    const source = this.press?.card;
    return at && source && this.pane.contains(at) ? this.marks.nestTarget?.(source, at, y) ?? null : null;
  }

  /**
   * The pointer is over card [card] that could take the carried card (or over none): a new card, or a move of 8 px or
   * more on the same one before it lit up, starts the rest timer again; another card puts out the old light.
   */
  private rest(card: HTMLElement | null): void {
    // The same card: the light stays; the timer starts again if the pointer moved on (a slow pass is no rest).
    const still = Math.hypot(this.x - this.restX, this.y - this.restY) < 8;
    if (card === this.resting && (this.armed === card || still)) return;
    window.clearTimeout(this.restTimer);
    this.restX = this.x;
    this.restY = this.y;
    this.resting = card;
    // A lit card keeps its light while the pointer rests on a card inside it, until that one lights up instead.
    if (this.armed !== card && !(card && this.armed?.contains(card))) this.disarm();
    if (!card || card === this.armed) return;
    this.restTimer = window.setTimeout(() => {
      // Still the card under the pointer (the board may have changed under a still pointer).
      if (this.resting !== card || !this.ghost || !card.isConnected || this.nestAt(this.x, this.y) !== card) return;
      this.disarm();
      this.armed = card;
      this.clearTarget();
      card.classList.add(this.marks.prefix + '-onto');
      const title = card.querySelector(this.marks.title)?.textContent?.trim() || 'Untitled';
      card.dataset.nest = 'Make subtask of ' + title;
      this.ghost.classList.remove(this.marks.prefix + '-ghost-out');
    }, NEST_MS);
  }

  /**
   * Would something off the board take the carried card at ([x], [y])? Asked over a cell too ([free] false), so the
   * old marks go; only off the cells ([free]) does it count.
   */
  private taken(x: number, y: number, free: boolean): boolean {
    const id = this.idOf(this.press?.card);
    return !!this.marks.takes && !!id && this.marks.takes(id, x, y) && free;
  }

  private scroll(): void {
    if (!this.ghost) return;
    const pane = this.marks.scroller?.(this.x, this.y);
    const r = pane?.getBoundingClientRect();
    const dx = !r ? 0 : this.x < r.left + 35 ? -10 : this.x > r.right - 35 ? 10 : 0;
    const was = pane?.scrollLeft;
    if (pane && dx) pane.scrollBy(dx, 0);
    const list = this.marks.list?.(this.x, this.y), at = list?.getBoundingClientRect();
    const edge = !at ? 0 : this.y < at.top + 22 ? -6 : this.y > at.bottom - 22 ? 6 : 0;
    // Only a pointer that stays there scrolls: the way into the list crosses its edge.
    if (edge !== this.edge) { this.edge = edge; this.edgeSince = performance.now(); }
    const dy = edge && performance.now() - this.edgeSince >= EDGE_REST_MS ? edge : 0;
    const top = list?.scrollTop;
    if (list && dy) list.scrollTop += dy;
    if ((pane && pane.scrollLeft !== was) || (list && list.scrollTop !== top)) {
      // The cards slide under a still pointer: what it rests on is asked again.
      this.rest(this.under(this.x, this.y));
      if (!this.armed) this.taken(this.x, this.y, !this.target(this.x, this.y));
    }
    this.frame = window.requestAnimationFrame(() => this.scroll());
  }

  /** Would a card let go at ([x], [y]), on no cell, leave its board? */
  private leaves(x: number, y: number): boolean {
    if (!this.marks.outside) return false;
    const hit = this.pane.ownerDocument.elementFromPoint(x, y);
    return !!hit && this.pane.contains(hit) && this.marks.outside(hit, x, y);
  }

  private clearTarget(): void {
    clearCells(this.pane, this.marks.prefix);
  }

  private target(x: number, y: number): Destination | null {
    this.clearTarget();
    const hit = this.pane.ownerDocument.elementFromPoint(x, y);
    if (!hit || !this.pane.contains(hit)) return null;
    const { row } = this.marks;
    const header = hit.closest<HTMLElement>('[data-header]')?.dataset.header;
    const source = this.press!.card!;
    const under = header
      ? source.closest('[data-' + row + ']')?.querySelector<HTMLElement>('[data-column="' + header + '"]')
      : hit.closest<HTMLElement>('[data-column]');
    const cell = under && this.marks.cell ? this.marks.cell(source, under, hit) : under;
    if (!cell) return null;
    // Over a column title the card goes first in that column.
    const before = markCell(cell, header ? -Infinity : y, this.marks, this.idOf(source));
    return { lane: cell.closest<HTMLElement>('[data-' + row + ']')!.dataset[row]!,
      status: cell.dataset.column as Status, before };
  }
}

/**
 * Marks [cell] as where a drop at client height [y] lands, and the card the drop goes before (or the cell's add
 * control, for the end); returns that card's id, or null for the end. Cells that sort their cards themselves
 * ([ordered] false) only light up, and the answer is null. [skip] is the carried card's id, compared by id
 * because a redraw during the drag replaces its element. A card drag, a map Node dragged into a board and anything
 * dragged onto a Sprint box mark cells alike. Clear the marks with [clearCells].
 */
export function markCell(cell: HTMLElement, y: number, marks: Pick<DragMarks, 'card' | 'prefix' | 'add' | 'ordered'>, skip?: string): string | null {
  const { card, prefix } = marks;
  cell.classList.add(prefix + '-target');
  if (marks.ordered === false) return null;
  const before = Array.from(cell.querySelectorAll<HTMLElement>('[data-' + card + ']')).find(el => {
    if (skip !== undefined && el.dataset[card] === skip) return false;
    const r = el.getBoundingClientRect();
    return y < r.top + r.height / 2;
  });
  (before ?? cell.querySelector(marks.add))?.classList.add(prefix + '-before');
  return before?.dataset[card] ?? null;
}

/** The marks [markCell] left inside [scope] (selector [within] narrows it), gone. */
export function clearCells(scope: Element, prefix: string, within = ''): void {
  const target = prefix + '-target', before = prefix + '-before', onto = prefix + '-onto';
  scope.querySelectorAll([target, before, onto].map(c => within + ' .' + c).join(',')).forEach(el => el.classList.remove(target, before, onto));
}

/**
 * A finger lifts a subtask out of its card only after a hold (ui/long-press.ts: 300 ms, moving less than 8 px), as on
 * the map: a swipe over a card's list never pulls a subtask out. [lift] runs when the hold is over; the call returned
 * stops waiting (a lift, a cancel, Escape). The board's subtasks and a Sprint card's share it.
 */
export function holdToLift(down: PointerEvent, doc: Document, lift: () => void): () => void {
  const win = doc.defaultView ?? window;
  const stop = (): void => {
    hold.cancel();
    doc.removeEventListener('pointermove', move);
    doc.removeEventListener('pointerup', stop);
    doc.removeEventListener('pointercancel', stop);
  };
  const move = (e: PointerEvent): void => {
    if (e.pointerId !== down.pointerId) return;
    hold.move(e.clientX, e.clientY);
    if (!hold.active && !hold.fired) stop();
  };
  const hold = longPress({ x: down.clientX, y: down.clientY }, {
    timers: { set: (fn, ms) => win.setTimeout(fn, ms), clear: (h) => win.clearTimeout(h as number) },
    fire: () => { stop(); lift(); },
  });
  doc.addEventListener('pointermove', move);
  doc.addEventListener('pointerup', stop);
  doc.addEventListener('pointercancel', stop);
  return stop;
}
