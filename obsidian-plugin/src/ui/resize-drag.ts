// The one place a resize drag is handled (architecture step R5). Four things are resized by dragging a handle: a note
// box's or topic's side border (space/widthdrag.ts), the corner of an in-place board or a Sprint box (board/cornerresize.ts), a
// table's borders and corner (note/pm/sizing.ts) and a picture's handles (note/pm/picture-view.ts). They all share
// the same rules, kept here so they cannot drift apart:
//
// - a press that goes less than [threshold] screen px is a click, not a drag, and nothing is resized;
// - the sizes handed to the caller are in the thing's own px (the map and the note editor are zoomed), measured from
//   where the press began;
// - one end, however it comes: the button lifts (commit), or Escape, a lost window, a cancelled pointer or a lost
//   button puts everything back (no commit). The caller's [end] runs exactly once, so it is the one place that writes
//   the result, once, as one undo step;
// - Escape belongs to a drag that has moved: nothing else sees it.
//
// Two ways in. resizeGesture is the rules alone: the caller feeds it positions and calls end (the map's border drag,
// whose pointers space/gestures.ts routes itself, so a cancelled pointer reaches it through there). dragResize adds
// the listening on the window, for a drag that owns its events (corners, tables, pictures).
//
// A drag never moves the caret and never reveals the selection (R2): that stays with the callers, which mark their
// transactions (note/pm/sizes.ts markResize). This module only follows the pointer.

/** How far the pointer went, in the thing's own px (screen px divided by the zoom). */
export interface Delta { dx: number; dy: number }

export interface ResizeGestureOptions {
  /** Screen px per own px: the map's scale, or the note editor's. Default 1. */
  zoom?: number;
  /** Screen px the pointer must go before the press is a drag. Default 3. A tap cancels (Xmind). */
  threshold?: number;
  /** How far the pointer went along what is dragged, in screen px (a column border only goes sideways). Default: straight line. */
  along?(dx: number, dy: number): number;
  /** The pointer moved, past the threshold (also every later move, even back under it). */
  move(d: Delta): void;
  /** The drag is over, once. [commit]: it was dropped, not cancelled. [moved]: it went past the threshold (else it was a click). */
  end(r: { commit: boolean; moved: boolean }): void;
}

/** One press and what follows it, without any event listening: the caller feeds it pointer positions (screen px). */
export interface ResizeGesture {
  move(x: number, y: number): void;
  /** Ends it: [commit] true when the pointer was let go, false when it was cancelled. Only the first call counts. */
  end(commit: boolean): void;
  readonly moved: boolean;
  readonly active: boolean;
}

export function resizeGesture(from: { x: number; y: number }, o: ResizeGestureOptions): ResizeGesture {
  const zoom = o.zoom || 1;
  const threshold = o.threshold ?? 3;
  const along = o.along ?? Math.hypot;
  let moved = false, active = true;
  return {
    move(x, y) {
      if (!active) return;
      const sx = x - from.x, sy = y - from.y;
      if (!moved && Math.abs(along(sx, sy)) < threshold) return;
      moved = true;
      o.move({ dx: sx / zoom, dy: sy / zoom });
    },
    end(commit) {
      if (!active) return;
      active = false;
      o.end({ commit, moved });
    },
    get moved() { return moved; },
    get active() { return active; },
  };
}

export interface ResizeDragOptions extends ResizeGestureOptions {
  /**
   * Which events follow the press: 'pointer' (default; the pointer is kept when the mouse leaves the window) or 'mouse'
   * for a press that began as a mousedown (tables, pictures), so the release comes after pointerup, as before.
   */
  events?: 'pointer' | 'mouse';
  /** Count a move with no button held as a lost button: the drag is cancelled (a mouse let go outside the window). Mouse flows only. */
  buttonGuard?: boolean;
}

/**
 * Follows a press on a handle until it ends: moves, release, Escape, cancel, blur. [down] is the press that started it
 * (a mouse or pointer event; a pointer keeps its capture so the drag goes on outside the window). Returns a call that
 * cancels the drag (nothing if it is over).
 */
export function dragResize(doc: Document, down: { clientX: number; clientY: number; pointerId?: number; target?: EventTarget | null }, o: ResizeDragOptions): () => void {
  const win = doc.defaultView ?? window;
  const g = resizeGesture({ x: down.clientX, y: down.clientY }, o);
  if (down.pointerId !== undefined) {
    // The mouse may leave the window while it drags: the handle keeps the pointer until the button is up.
    try { (down.target as Element).setPointerCapture(down.pointerId); } catch { /* a synthetic event has no pointer to keep */ }
  }
  const mouse = o.events === 'mouse';
  const [MOVE, UP] = mouse ? ['mousemove', 'mouseup'] : ['pointermove', 'pointerup'];
  const stop = (commit: boolean): void => {
    if (!g.active) return;
    win.removeEventListener(MOVE, move as EventListener, true);
    win.removeEventListener(UP, up as EventListener, true);
    if (!mouse) win.removeEventListener('pointercancel', cancel, true);
    win.removeEventListener('keydown', key, true);
    win.removeEventListener('blur', cancel);
    g.end(commit);
  };
  // A second finger is not this drag (a pointer drag follows the pointer that went down on the handle).
  const other = (e: MouseEvent): boolean => !mouse && down.pointerId !== undefined && (e as PointerEvent).pointerId !== undefined && (e as PointerEvent).pointerId !== down.pointerId;
  function move(e: MouseEvent): void {
    if (other(e)) return;
    if (o.buttonGuard && !(e.buttons & 1)) return stop(false);
    g.move(e.clientX, e.clientY);
  }
  function up(e: MouseEvent): void {
    if (other(e)) return;
    stop(true);
    if (mouse && g.moved) e.preventDefault();
  }
  function cancel(e?: Event): void { if (e && other(e as MouseEvent)) return; stop(false); }
  function key(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    // Before the pointer moved it is only a press: Escape still goes where it was going.
    if (g.moved) { e.stopPropagation(); e.preventDefault(); }
    stop(false);
  }
  win.addEventListener(MOVE, move as EventListener, true);
  win.addEventListener(UP, up as EventListener, true);
  if (!mouse) win.addEventListener('pointercancel', cancel, true);
  win.addEventListener('keydown', key, true);
  win.addEventListener('blur', cancel);
  return cancel;
}
