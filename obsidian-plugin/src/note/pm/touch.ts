// A finger in the note editor on the phone's note page (P3, docs/design/phone-notes.md sections 3 and 4): the two long
// presses. Hold a picture or card 300 ms and it lifts: drag it between lines (a line shows where it will land) and let
// go to drop it; one undo step. Hold a table cell and its menu opens (colours and the table actions, the desktop's
// right-click menu). A finger that moves more than 8 px first is a scroll, and nothing lifts (ui/long-press.ts).
//
// Where a picture lands and the move itself are plain commands (pictures.ts dropSlot, moveEmbed); this file is the
// DOM: it measures the lines, draws the drop line, and keeps the page from scrolling under the finger.

import { Plugin } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { closeHistory } from 'prosemirror-history';
import { longPress, LongPress } from '../../ui/long-press';
import { Slot, dropSlot, moveEmbed } from './pictures';
import { nodes } from './schema';

export interface TouchOptions {
  /** A cell was held: open the table menu at this point (client coordinates). */
  tableMenu(clientX: number, clientY: number): void;
}

/** The page's scroller above [el]: what moves when the finger nears its top or bottom edge. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  const win = el.ownerDocument.defaultView;
  for (let p = el.parentElement; p && win; p = p.parentElement) {
    const o = win.getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/** Every top-level line as it is drawn (for dropSlot): pictures sit in rows, so only they are inline. */
function slotsOf(view: EditorView): Slot[] {
  const out: Slot[] = [];
  view.state.doc.forEach((n, pos) => {
    const dom = view.nodeDOM(pos) as HTMLElement | null;
    if (!dom || !dom.getBoundingClientRect) return;
    const r = dom.getBoundingClientRect();
    out.push({ pos, end: pos + n.nodeSize, left: r.left, top: r.top, right: r.right, bottom: r.bottom, inline: dom.classList.contains('fn-pic') });
  });
  return out;
}

/** How far from the page's top or bottom edge the finger starts to scroll it (px), and how fast (px per tick). */
const EDGE = 48;
const STEP = 10;

export function touchTools(o: TouchOptions): Plugin {
  return new Plugin({
    props: {
      handleDOMEvents: {
        pointerdown(view, e) {
          const ev = e as PointerEvent;
          if (ev.pointerType !== 'touch' || ev.isPrimary === false) return false;
          const t = ev.target as HTMLElement | null;
          if (!t?.closest) return false;
          // The attachment under the finger (a picture or a card), or a table cell.
          const line = t.closest('.fn-pic, .fn-card, .fn-missing, .fn-media, .fn-embed') as HTMLElement | null;
          const cell = line ? null : t.closest('td, th');
          if (!line && !cell) return false;
          let pos = -1;
          if (line) view.state.doc.forEach((n, p) => { if (n.type === nodes.embed && (view.nodeDOM(p) as HTMLElement | null)?.contains(line)) pos = p; });
          if (line && pos < 0) return false;
          hold(view, ev, o, line ? { line, pos } : null);
          return false; // the press goes on as it did: a tap still selects the picture or puts the caret in the cell
        },
        contextmenu(_view, e) {
          // The long press a finger just did (it lifted, or it opened the menu): no system menu on top of it.
          if (performance.now() < quietUntil) { e.preventDefault(); return true; }
          return false;
        },
      },
    },
  });
}

/**
 * While a finger that held a cell is still down (and a moment after), the page's own text selection stays off: Android
 * would otherwise begin selecting the word under the finger at about 500 ms, with its handles and toolbar over the menu.
 */
function noSelecting(view: EditorView): void {
  const doc = view.dom.ownerDocument, win = doc.defaultView!;
  const stopSelect = (e: Event): void => e.preventDefault();
  view.dom.classList.add('fn-holding');
  doc.addEventListener('selectstart', stopSelect, true);
  const off = (): void => {
    win.clearTimeout(timer);
    win.setTimeout(() => { view.dom.classList.remove('fn-holding'); doc.removeEventListener('selectstart', stopSelect, true); }, 600);
    doc.removeEventListener('pointerup', off, true);
    doc.removeEventListener('pointercancel', off, true);
  };
  const timer = win.setTimeout(off, 5000);
  doc.addEventListener('pointerup', off, true);
  doc.addEventListener('pointercancel', off, true);
}

/** Until when the system's own long-press menu (and the click that ends the press) is to be ignored. */
let quietUntil = 0;

function hold(view: EditorView, down: PointerEvent, o: TouchOptions, pic: { line: HTMLElement; pos: number } | null): void {
  const doc = view.dom.ownerDocument;
  const win = doc.defaultView!;
  let lifted: { line: HTMLElement; pos: number; mark: HTMLElement; slot: number | null; timer: number | null; scroller: HTMLElement | null; y: number; x: number } | null = null;
  let press: LongPress | null = null;

  const stop = (): void => {
    win.removeEventListener('pointermove', move, true);
    win.removeEventListener('pointerup', up, true);
    win.removeEventListener('pointercancel', cancel, true);
    win.removeEventListener('keydown', key, true);
    doc.removeEventListener('touchmove', block, true);
    press?.cancel();
    if (lifted) {
      if (lifted.timer !== null) win.clearInterval(lifted.timer);
      lifted.line.classList.remove('fn-lifted');
      lifted.mark.remove();
      lifted = null;
    }
  };
  // A finger that has lifted something must not also scroll the page under it.
  const block = (e: Event): void => { if (lifted && e.cancelable) e.preventDefault(); };

  const place = (): void => {
    if (!lifted) return;
    const blocks = slotsOf(view);
    const slot = dropSlot(blocks, lifted.x, lifted.y);
    lifted.slot = slot;
    // The line: vertical between two pictures of a row, else across the note, at the edge the picture would land on.
    const before = blocks.find((b) => b.pos === slot), after = blocks.find((b) => b.end === slot);
    const hit = before ?? after;
    const m = lifted.mark;
    if (!hit) { m.style.display = 'none'; return; }
    const r = view.dom.getBoundingClientRect();
    m.style.display = '';
    if (hit.inline) {
      const x = before ? hit.left - 3 : hit.right + 3;
      Object.assign(m.style, { left: `${x - 1.5}px`, top: `${hit.top}px`, width: '3px', height: `${hit.bottom - hit.top}px` });
    } else {
      const y = before ? hit.top - 2 : hit.bottom + 2;
      Object.assign(m.style, { left: `${r.left}px`, top: `${y - 1.5}px`, width: `${r.width}px`, height: '3px' });
    }
  };

  // The mouse events a phone makes of a finger lifting (a click on the cell: the caret, and the menu closes) are not wanted
  // after a long press: cancelling the touch end stops them.
  // (On the element the finger went down on, not the document: a picture that is moved is drawn again, and its touch end then
  // goes to an element that is no longer in the page.)
  const swallowEnd = (): void => {
    const el = down.target as HTMLElement | null;
    if (!el?.addEventListener) return;
    const h = (e: Event): void => { if (e.cancelable) e.preventDefault(); };
    el.addEventListener('touchend', h, { once: true, passive: false });
    win.setTimeout(() => el.removeEventListener('touchend', h), 10000);
  };

  const fire = (): void => {
    quietUntil = performance.now() + 1000;
    swallowEnd();
    if (!pic) {
      stop();
      noSelecting(view);
      o.tableMenu(down.clientX, down.clientY);
      return;
    }
    const mark = doc.createElement('div');
    mark.className = 'fn-drop';
    pic.line.classList.add('fn-lifted');
    doc.body.appendChild(mark);
    const scroller = scrollerOf(view.dom);
    lifted = { ...pic, mark, slot: null, timer: null, scroller, x: down.clientX, y: down.clientY };
    // Near the page's top or bottom edge the page scrolls, so a long note can be crossed.
    if (scroller) {
      lifted.timer = win.setInterval(() => {
        if (!lifted) return;
        const r = scroller.getBoundingClientRect();
        const dy = lifted.y < r.top + EDGE ? -STEP : lifted.y > r.bottom - EDGE ? STEP : 0;
        if (dy !== 0) { scroller.scrollTop += dy; place(); }
      }, 16);
    }
    doc.addEventListener('touchmove', block, { capture: true, passive: false });
    place();
  };

  function move(e: PointerEvent): void {
    if (e.pointerId !== down.pointerId) return;
    if (lifted) { lifted.x = e.clientX; lifted.y = e.clientY; place(); e.preventDefault(); } else press?.move(e.clientX, e.clientY);
  }
  function up(e: PointerEvent): void {
    if (e.pointerId !== down.pointerId) return;
    const l = lifted;
    const was = press?.end() ?? false;
    stop();
    if (!was) return;
    quietUntil = performance.now() + 600;
    if (l && l.slot !== null) {
      const tr = moveEmbed(view.state, l.pos, l.slot);
      if (tr) view.dispatch(closeHistory(tr.scrollIntoView()));
    }
  }
  function cancel(e: PointerEvent): void { if (e.pointerId === down.pointerId) stop(); }
  function key(e: KeyboardEvent): void { if (e.key === 'Escape' && lifted) { e.preventDefault(); e.stopPropagation(); stop(); } }

  press = longPress({ x: down.clientX, y: down.clientY }, { fire, timers: { set: (fn, ms) => win.setTimeout(fn, ms), clear: (h) => win.clearTimeout(h as number) } });
  win.addEventListener('pointermove', move, true);
  win.addEventListener('pointerup', up, true);
  win.addEventListener('pointercancel', cancel, true);
  win.addEventListener('keydown', key, true);
}
