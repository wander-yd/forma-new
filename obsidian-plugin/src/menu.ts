// Where the selection toolbar goes, like Xmind (the XMind research notes (not published),
// "Selection toolbar (context menu) placement"): centred on the topic and
// kept 16 px from the sides; 12 px above it, or 12 px below when that
// would cross the top of the safe area. A topic too tall to leave 60 px
// above and below anchors the menu at the tap point instead. It does not
// avoid other topics (Xmind doesn't either).

import { keepIn, sideFor } from './ui/popup';

export interface Rect { x: number; y: number; w: number; h: number }

export const MENU_SIDE_MARGIN = 16;
export const MENU_GAP = 12;
export const MENU_ROOM = 60;

/**
 * Top-left of a [menuW] x [menuH] menu for a topic at screen rect [topic]
 * in a view [viewW] x [viewH] whose usable area starts at [safeTop] and
 * ends [safeBottom] from the bottom. [tap]: where the topic was tapped.
 */
export function placeMenu(
  topic: Rect, menuW: number, menuH: number, viewW: number, viewH: number,
  safeTop: number, safeBottom = 0, tap: { x: number; y: number } | null = null,
): { left: number; top: number } {
  let a = topic;
  if (tap && topic.y < MENU_ROOM + safeTop && topic.y + topic.h > viewH - safeBottom - MENU_ROOM) {
    a = { x: tap.x, y: tap.y, w: 0, h: 0 };
  }
  const left = keepIn(a.x + (a.w - menuW) / 2, menuW, viewW, MENU_SIDE_MARGIN);
  const side = sideFor('above', menuH + MENU_GAP, { above: a.y - Math.max(safeTop, 0), below: viewH - a.y - a.h }, 'always');
  return { left, top: side === 'above' ? a.y - menuH - MENU_GAP : a.y + a.h + MENU_GAP };
}
