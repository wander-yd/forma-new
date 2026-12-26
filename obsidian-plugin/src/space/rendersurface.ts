// What drawing the map (space/render.ts and the files it is made of) asks of the screen around it: the document, the parts
// that are DOM of the app (notes with their formatting, badges), the space objects, and what is told back when it has drawn.
// Types only. src/space does not import mapview/, so those come in through here.

import type { Box } from '../layout';
import type { HungOf } from '../board/model';
import type { DoorLook } from '../door';
import type { Sprint } from '../sprint/model';
import type { ViewHost } from '../viewhost';
import type { RawTopic } from '../xmind';
import type { Boundaries } from './boundaries';
import type { Connectors } from './connectors';
import type { Editing } from './editing';
import type { FreeFrames } from './freeframes';
import type { Ghost } from './ghost';
import type { HideResult } from './hide';
import type { Measuring } from './measure';
import type { SpaceObjects } from './objects/registry';
import type { CornerPins } from './pins';
import type { ShownStep } from './pitchlayout';
import type { Pan, Viewport } from './viewport';

/** Notes, and titles with something to draw, drawn with their formatting and kept between redraws (mapview/noterender.ts). */
export interface NoteDrawer {
  /** Notes not measured yet, measured together. */
  prewarm(items: { text: string; customWidth?: number; from?: string }[]): void;
  /** The formatted text of box [b] (its note, or its title), to add to its group. */
  draw(b: Box): SVGElement;
  /**
   * What [draw] gives for [b] now, as text: while the answer is the same, the element on the page is the one [draw]
   * would give, with the same text in it (I2). Null: [draw] would make another. Absent: never known, drawn every time.
   */
  drawKey?(b: Box): string | null;
  /** After a redraw: forget what is gone (the notes of the map and the titles drawn now, ids [kept], stay). */
  sweep(kept: Set<string>): void;
}

/** The pieces of DOM the map is drawn with that live in mapview/ (mapview/badge.ts). */
export interface RenderParts {
  statusBadge(status: 'wip' | 'done', cx: number, cy: number): SVGGElement;
  refBadge(cx: number, cy: number): SVGGElement;
  priorityBadge(priority: 1 | 2 | 3, cx: number, cy: number): SVGGElement;
  pinBadge(cx: number, cy: number): SVGGElement;
  linkBadge(count: number, id: string, cx: number, cy: number, tap: boolean): SVGGElement;
}

/** What the canvas of the far look paints (space/farcanvas.ts): the boxes [ids] of the layout [boxes], at the view's transform. */
export interface FarSource {
  boxes: readonly Box[];
  ids: ReadonlySet<string>;
  /** The colour a box is drawn in (its branch's). */
  colourOf(b: Box): string;
  /** About how wide a plain line of a title is (for its grey bar). */
  widthOf(depth: number, line: string): number;
  /** The grey outline of a board or Sprint box (G3), or null. */
  ghostOf(b: Box): Ghost | null;
}

/** Paints the far look (space/farcanvas.ts). */
export interface FarPainter {
  /** Paints [src] at the view as it is now (nothing when neither changed since the last paint); null clears the canvas. */
  show(src: FarSource | null): void;
}

export interface RenderSurface {
  host: ViewHost;
  viewport: Viewport;
  measuring: Measuring;
  notes: NoteDrawer;
  parts: RenderParts;
  /** Maps shifted on screen so a board keeps its corner (space/pins.ts). */
  pins: CornerPins;
  editing: () => Editing;
  /** The document the SVG elements are made in. */
  page: Pick<Document, 'createElementNS'>;
  /** The group everything is drawn into. */
  world: () => SVGGElement;
  /** The view's rectangle on screen, to fit a file into. */
  viewRect: () => { width: number; height: number };
  /** Where this file was last seen on this device (space/viewmemory.ts), or null: the first draw then fits. */
  remembered: () => Pan | null;
  /** How much of the top of the view a bar floats over (px): a page opens with its title below it. */
  topInset?: () => number;
  mobile: () => boolean;
  /** How many places link to each Node and note box (note/backlinks.ts). */
  linkCounts: () => ReadonlyMap<string, number>;
  /** How each door looks now (door.ts, mapview/doors.ts), by its Node's id; absent: every door looks not read yet. */
  doorLooks?: () => ReadonlyMap<string, DoorLook>;
  /** The Sprints of the master map while this file is behind one of its doors (sprint/outside.ts): their pins show here. */
  outsideSprints?: () => readonly Sprint[] | null;
  /**
   * What this file's doors hang under them from their files (src/doorjoin.ts hungOf), or null when none: the status
   * marks roll up through doors, so a door shows the status of its file's tasks (LV4e part 2).
   */
  hungThrough?: () => HungOf | null;
  /** The note boxes, in-place boards and Sprint boxes: what the layout leaves room for, and what they draw. */
  objects: SpaceObjects;
  /** A note being typed in, or a Node's width being dragged, keeps its top-left corner: where. */
  pinned: () => { id: string; x: number; y: number } | null;
  /** Pictures that were missing are looked up again by this draw: true when any was missing (a layout may find it now). */
  lookAgain: () => boolean;
  /** The pictures of a title can be picked and resized (space/titlepictures.ts); absent where nothing can. */
  titlePictures?: {
    draw(g: SVGGElement, b: Box): void;
    /** What [draw] adds to the group of [b] now, as text ('' for nothing): the group is kept while it is the same (I2). */
    keyOf(b: Box): string;
  };
  /** Tells the notes which part of the map is on screen, so those off screen are not built. */
  showView: () => void;
  /** The map was drawn: what follows it (links, the transform, the note page, the bars). */
  drawn: () => void;
  /**
   * Show one branch only (space/focus.ts): the tree to lay out, with everything else of [root] left out; [root] itself
   * when all is shown. Absent where nothing can be looked at alone.
   */
  shown?: (root: RawTopic) => RawTopic;
  /**
   * Hide Done and the Display filters (space/display.ts): what to lay out of [shown] (what `shown` gave) for the file
   * [root], with which Nodes greyed and how many hidden under each; null when nothing is hidden. Absent: never.
   */
  hide?: (shown: RawTopic, root: RawTopic) => HideResult | null;
  /** What `hide` depends on besides the file, as text: a draw for a click uses the last layout only while it is the same (I4). */
  hideKey?: () => string;
  /** With one branch shown, the main branches of the whole map: a branch keeps the colour it has among all of them. */
  mainBranches?: (root: RawTopic) => RawTopic[] | null;
  /** With a look at some of the floating objects, all of the floating Nodes of the whole map: one keeps the colour it has among them. */
  floatingTops?: (root: RawTopic) => RawTopic[] | null;
  /** The step of a Pitch that is shown instead of the map (screen/stage.ts), or null; absent: never. */
  step?: () => ShownStep | null;
  /** The view's size on screen (px), or null while it has none (a background tab): then everything is drawn. */
  viewSize: () => { w: number; h: number } | null;
  /** The Nodes being dragged (space/nodedrag.ts): they and their branches are drawn faded, wherever they are. */
  dragged: () => readonly string[];
  /** A finger or a mouse button is down: nothing is taken off the page (the browser ties a drag to its element). */
  held: () => boolean;
  /** The Node whose drawing holds the keyboard focus (an editor in a board, a Sprint box or a note), or null. */
  focused: () => string | null;
  /** A group was drawn because the view moved (not by a redraw): what a redraw does after drawing is done for it. */
  added: (g: SVGGElement) => void;
  /** The boundaries: which is selected, whose name is being typed (space/boundaries.ts). Absent: drawn, but never selected. */
  boundaries?: Pick<Boundaries, 'chosen' | 'naming' | 'lookedAt'>;
  /** The connectors, worked by hand (space/connectors.ts): which is selected, or has an end in the hand. Absent: drawn, but never selected. */
  picked?: Pick<Connectors, 'chosen' | 'markOf'>;
  /** The free frames (space/freeframes.ts): where each is drawn. Absent: there are none. */
  freeFrames?: Pick<FreeFrames, 'any' | 'lay' | 'is' | 'behind' | 'hidden'>;
  /** The canvas the far look is painted on (V4c); absent: every Node is SVG at any zoom. */
  far?: FarPainter;
}
