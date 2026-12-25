// A row of Upcoming dragged with the mouse to another day (docs/design/todoist-style.md §4, TD5): the section or the day
// of the strip under the pointer is marked, the list scrolls at its ends, and Escape takes it back. A finger never drags
// here: it scrolls, and When… gives another day. Plain DOM; what a drop does is the tab's.

export interface RowDrag {
  /** The tab: a drop outside it is none. */
  root: HTMLElement;
  /** What scrolls, and what lies over its top (the strip). */
  body: HTMLElement;
  over(): HTMLElement | null;
  row: HTMLElement;
  /** Would a drop on period [period] do something? */
  can(period: string): boolean;
  /** The pointer moved far enough: it is a drag now, not a click. */
  lift(): void;
  drop(period: string): void;
  /** The drag is over, dropped or not. */
  end(): void;
}

/** A click may move this far (px). */
const SLACK = 5;
/** So near an end of the list it scrolls (px), by this much a frame. */
const EDGE = 48, STEP = 12;

/** Follows the mouse from its press [down] on a row; returns what stops it. */
export function dragRow(down: PointerEvent, d: RowDrag): () => void {
  const doc = d.root.ownerDocument, win = doc.defaultView ?? window;
  let at = { x: down.clientX, y: down.clientY };
  let lifted = false, over = false, frame = 0;
  let target: HTMLElement | null = null;

  const mark = (el: HTMLElement | null): void => {
    target?.classList.remove('is-target');
    target = el;
    target?.classList.add('is-target');
  };
  const look = (): void => {
    const el = doc.elementFromPoint(at.x, at.y)?.closest<HTMLElement>('[data-period]') ?? null;
    mark(el && d.root.contains(el) && d.can(el.dataset.period!) ? el : null);
  };
  const scroll = (): void => {
    const box = d.body.getBoundingClientRect(), top = d.over()?.getBoundingClientRect().bottom ?? box.top;
    // (On the strip itself the list stays: its days are places to drop on.)
    const by = at.y > box.bottom - EDGE ? STEP : at.y >= top && at.y < top + EDGE ? -STEP : 0;
    if (by) { d.body.scrollTop += by; look(); }
    frame = win.requestAnimationFrame(scroll);
  };
  const move = (e: PointerEvent): void => {
    if (e.pointerId !== down.pointerId) return;
    // (The button was let go where no event came: nothing is dropped.)
    if (e.buttons === 0) { stop(); return; }
    at = { x: e.clientX, y: e.clientY };
    if (!lifted) {
      if (Math.hypot(at.x - down.clientX, at.y - down.clientY) <= SLACK) return;
      lifted = true;
      d.root.classList.add('ftd-dragging');
      d.row.classList.add('is-dragged');
      d.lift();
      frame = win.requestAnimationFrame(scroll);
    }
    look();
  };
  const up = (e: PointerEvent): void => {
    if (e.pointerId !== down.pointerId) return;
    if (lifted) { at = { x: e.clientX, y: e.clientY }; look(); }
    const period = target?.dataset.period;
    stop();
    if (period !== undefined) d.drop(period);
  };
  const key = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !lifted) return;
    e.preventDefault();
    e.stopPropagation();
    stop();
  };
  const cancel = (): void => stop();
  const events: [EventTarget, string, EventListener, boolean][] = [
    [doc, 'pointermove', move as EventListener, true], [doc, 'pointerup', up as EventListener, true],
    [doc, 'pointercancel', cancel, true], [doc, 'keydown', key as EventListener, true], [win, 'blur', cancel, false],
  ];
  const stop = (): void => {
    if (over) return;
    over = true;
    for (const [on, name, f, capture] of events) on.removeEventListener(name, f, capture);
    win.cancelAnimationFrame(frame);
    mark(null);
    d.root.classList.remove('ftd-dragging');
    d.row.classList.remove('is-dragged');
    d.end();
  };
  for (const [on, name, f, capture] of events) on.addEventListener(name, f, capture);
  return stop;
}
