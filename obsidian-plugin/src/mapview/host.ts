// Only the Map presentation needs these coordinates, DOM elements and layout operations.
// Every module sees the same per-file ViewHost through view.
import { type Box, detached, floatingFallback } from '../layout';
import type { Command, MenuEntry, ViewHost } from '../viewhost';

import type { FormaPlatform } from '../core/platform';

export interface Point { x: number; y: number }

/**
 * One button of the top bar while no text is typed (design ui-ux-review.md, owner choice 5): what the selection can do.
 * [cmd] runs when it is pressed; [entries] open as a list under it; neither: the bar does it ('new-note', 'more').
 */
export interface ContextItem {
  id: 'new-note' | 'new-node' | 'paste' | 'sibling' | 'child' | 'edit' | 'status' | 'priority' | 'tags' | 'branch' | 'fit' | 'remove' | 'more' | `sw-${string}`;
  /** Buttons of one group sit together, a line between the groups. */
  group: 'new' | 'add' | 'mark' | 'branch' | 'box' | 'more';
  label: string;
  icon: string;
  cmd?: Command;
  entries?: MenuEntry[];
  /** A switch that is on now (a box's Display panel open, the Gantt's scale): drawn pressed. */
  on?: boolean;
  /** Keeps its words in a narrow bar: its icon is the same as its neighbours' (a Gantt's scales). */
  words?: boolean;
}

/** The part of FormaPlatform the map modules use. */
export type MapPlatform = Pick<FormaPlatform, 'notice' | 'icon' | 'isPhone' | 'dialogs' | 'fetchPage'>;

export interface MapHost {
  readonly view: ViewHost;
  /** What the map modules need from the app: notices, icons, phone or not, dialogs (core/platform.ts). */
  readonly platform: MapPlatform;
  readonly contentEl: HTMLElement;
  readonly svg: SVGSVGElement;
  /** The topics as last drawn. */
  readonly boxes: Box[];
  /** Last tapped empty spot, in sheet coordinates (root centre = 0,0): where a paste on empty space lands. */
  floatingPoint: Point | null;
  /** Where empty space was last tapped (view pixels), for the phone's Paste menu there. */
  blankTapAt: Point | null;
  /** Where the last tap on the map landed (view pixels), for placing the selection menu. */
  readonly lastTapPoint: Point | null;
  readonly tx: number;
  readonly ty: number;
  readonly scale: number;
  /** Fingers or a mouse button are down on the map. */
  readonly pressing: boolean;
  /** A link to a note was followed, so there is a place to go back to. */
  readonly canLinkBack: boolean;
  /** The phone's note page is open: it covers the bottom of the view, so the menus there stay hidden. */
  readonly pageOpen: boolean;
  /** A Node's title is typed where the typing bar's B, I and link work (a phone, a picture Node) (A3). */
  readonly titleTyped: boolean;
  /** The name of a boundary is typed (space/boundaries.ts), or the words of a connector: the typing bar's buttons add Nodes, so it stays away. */
  readonly boundaryTyped: boolean;
  /** Connect to… waits for a tap on what to connect to (space/connectors.ts): the dark menu of the selected Node stays away. */
  readonly connecting: boolean;
  /** For the Node [id] of a summary: from where to where its bracket goes on the map, whose ends a finger pulls. Null for any other Node. */
  bracketOf(id: string): { y: number; h: number } | null;
  /** Is Node [id] drawn as a box (a Sprint box)? A box is no topic to edit, cut or add to (the phone's bars skip it). */
  isBox(id: string): boolean;
  /** A free picture is in the phone's crop mode: the dark bar steps aside (its bars and Done are there to touch). */
  isCropping(id: string): boolean;
  /** Is there a Sprint box to show (a Sprint that runs, in the master map)? The phone's empty-space menu offers it. */
  readonly canShowSprint: boolean;
  /** The space can be shared by a link (Share…). */
  readonly canShare: boolean;
  /** Can the space be pitched? */
  readonly canPitch: boolean;
  /** The format bar fixed at the top of the space is showing: undo, redo and search live in it, not in the round buttons. */
  readonly topBarShown: boolean;
  /** Bottom offset clearing Obsidian mobile's nav bar. */
  readonly liftBottom: string;
  /** The current sheet laid out afresh (with any edit just made), without drawing it. */
  layout(): Box[];
  /** The same with what a look at one branch, Hide Done or a filter leaves out: a free frame must not come down on that either. */
  wholeLayout?(): Box[];
  /** Moves the view, when it has to, so that what is selected is in it. */
  showSelected?(): void;
  /** Adds a picture on the system clipboard as an attachment (mapview/attachtool.ts); false when there is none. */
  pasteFiles?(): Promise<boolean>;
  /** Adds [files] as pasted: free pictures, or the selected Node's picture children. */
  addPastedFiles?(files: File[]): Promise<void>;
  /** Saves [files] as attachments and gives their lines, for a text being pasted into the file [from] (left out: this map). */
  pastePictures?(files: File[], from?: string): Promise<string[]>;
}

/** A paste must not need a camera jump. Keep an on-screen tap or the usual
 * below-map spot. After panning away, start the new group in the visible area. */
export function pastePoint(h: MapHost): Point {
  const at = h.floatingPoint ?? floatingFallback(h.view.doc ? detached(h.view.doc.sheets[0].rootTopic).length : 0);
  const { clientWidth: width, clientHeight: height } = h.contentEl;
  const x = h.tx + at.x * h.scale, y = h.ty + at.y * h.scale;
  if (!width || !height || (x >= 0 && x < width && y >= 0 && y < height)) return at;
  return { x: (width / 2 - h.tx) / h.scale, y: (height / 2 - h.ty) / h.scale };
}

/**
 * The bottom of the view in map units: what a paste or drop put at [at] is not pushed below to keep clear of other things
 * (a packed view has no room; it then stays on its spot and overlaps). None for a view with no height (hidden pane), and
 * for a spot already below the view: nothing is kept in view there, so it is moved clear as ever.
 */
export const viewBottom = (h: MapHost, at: Point): number | undefined => {
  if (!h.contentEl.clientHeight) return undefined;
  const bottom = (h.contentEl.clientHeight - h.ty) / h.scale;
  return at.y < bottom ? bottom : undefined;
};
