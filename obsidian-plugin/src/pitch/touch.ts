// The fingers on the step of a Pitch on a phone: a sideways swipe turns the page (to the left is the next one), two fingers
// zoom into the step, and one moves what is zoomed. A tap stays the browser's click.
import { Fingers } from '../ui/fingers';
import { listen } from '../ui/listen';
import { swipeTurn, swipeWay } from '../ui/readlayout';
import { type Zoom, pinched, settled } from './zoom';

/** A finger that moved less than this (px) still tapped: the browser gives it its click. */
const TAP = 15;

export interface PitchTouchEnds {
  zoom(): Zoom;
  zoomTo(z: Zoom): void;
  turn(by: -1 | 1): void;
}

/** Listens on [el]; what is returned says whether the fingers last down did more than tap, so the click after them is none. */
export function pitchTouch(el: HTMLElement, until: (f: () => void) => void, ends: PitchTouchEnds): () => boolean {
  const fingers = new Fingers();
  let x = 0, y = 0, dragged = false, start = 1;
  const held: number[] = [];
  listen(until, el, 'pointerdown', (e) => {
    if (e.isPrimary) { for (const id of held.splice(0)) fingers.lift(id); } // (one whose lift never came)
    if (fingers.count === 0) { x = 0; y = 0; dragged = false; }
    held.push(e.pointerId);
    if (fingers.press(e.pointerId, e.clientX, e.clientY)) { start = ends.zoom().k; dragged = true; }
  });
  listen(until, el, 'pointermove', (e) => {
    const move = fingers.move(e.pointerId, e.clientX, e.clientY);
    if (!move) return;
    if (move.two) {
      const at = el.getBoundingClientRect(), two = move.two;
      ends.zoomTo(pinched(ends.zoom(), start * two.ratio, two.x - at.left, two.y - at.top, two.dx, two.dy));
      return;
    }
    x += move.dx;
    y += move.dy;
    const zoom = ends.zoom();
    if (!dragged && Math.hypot(x, y) < TAP) return;
    // (The first move past a tap takes up what came before it.)
    const [dx, dy] = dragged ? [move.dx, move.dy] : [x, y];
    dragged = true;
    if (zoom.k > 1) ends.zoomTo({ k: zoom.k, x: zoom.x + dx, y: zoom.y + dy });
  });
  const lift = (e: PointerEvent): void => {
    const two = fingers.pinched;
    if (!fingers.lift(e.pointerId)) return;
    held.length = 0;
    const zoom = ends.zoom();
    if (two) ends.zoomTo(settled(zoom));
    else if (e.type === 'pointerup' && zoom.k === 1 && swipeWay(x, y) === 'x') {
      const by = swipeTurn(x);
      if (by) ends.turn(by);
    }
  };
  listen(until, el, 'pointerup', lift);
  listen(until, el, 'pointercancel', lift);
  return () => dragged;
}
