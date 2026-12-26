// What a space object is (refactor R8, docs/design/code-architecture.md, docs/design/planner-views.md section 2): a Node
// of the map that is drawn as something other than a title, such as a note box, an in-place board or a Sprint box.
// Each kind is registered once, by the topic field that makes a Node that kind (K1), with one of two placements (K2),
// and may take Nodes dragged onto it (K3). The drawing (space/render.ts), the pointers (space/gestures.ts) and the Node
// drag (space/nodedrag.ts) ask the registry (registry.ts); they never ask which kind a Node is.
//
// A kind lives where its DOM lives (mapview/localboards.ts, mapview/sprintboxes.ts, space/objects/notes.ts): this file
// is types only, so a later kind (a week plan, a Gantt) plugs in without a change to the view, the drawing or the gestures.

import type { RawTopic } from '../../xmind';
import type { Box, BranchPanels } from '../../layout';
import type { Command, MenuEntry } from '../../viewhost';
import type { Ghost } from '../ghost';

/** What a key pressed while a Node drawn inside an object is selected does (see [SpaceObject.keyOn]). */
export type ObjectKey = 'edit' | 'subtask' | 'stop' | 'pass';

/**
 * K2, where an object sits.
 * - 'in-place': drawn instead of a Node's subtree, where the tree puts that Node; it moves with the tree (an in-place board).
 * - 'floating': a Node of its own off the tree, placed by its stored position and never moved by the layout (a Sprint
 *   box keeps its top-left corner; a note box keeps the centre of its anchor size, layout.ts cornerOf).
 */
export type Placement = 'in-place' | 'floating';

/** One of a box's own switches, as the top bar shows it while the box is selected: [key] is what its command names. */
export interface BoxSwitch { key: string; label: string; icon: string; on?: boolean; words?: boolean }

/**
 * One kind of space object. Only [kind], [field], [placement], [draws] and [draw] are needed; the rest is asked only
 * of the kinds that have it.
 */
export interface SpaceObject<Drop extends object = object> {
  /** Its name, for tests and debugging ('note', 'board', 'sprint'). */
  readonly kind: string;
  /** K1: the topic field that makes a Node this kind (NOTE_FLAG, KANBAN_KEY, SPRINT_BOX_KEY). One kind per field. */
  readonly field: string;
  readonly placement: Placement;

  /** Does this kind draw box [b], as laid out now? */
  draws(b: Box): boolean;
  /** Draws box [b] into its group [g]; [rect] is the box's outline, already in [g]. */
  draw(g: SVGGElement, rect: SVGRectElement, b: Box, selected: boolean): void;
  /**
   * Everything [draw] draws box [b] from, as text, besides the box's place and size (x, y, w, h), which the drawing
   * compares itself: while the answer is the same, the group on the page is what [draw] would make again, and the drawing
   * keeps it instead of building it (I2, docs/design/incremental-redraw.md section 5.2). What [draw] reads of anything
   * else must be in the answer: the rest of the box (a note's text), [selected], the view (the zoom, phone or desktop),
   * what is hovered or typed in. Null, or no keyOf: not known, [draw] runs at every draw. Asked after [willDraw]; an
   * element the kind keeps between draws and puts in the group is part of the answer too, so a box whose element was
   * built again is drawn again.
   */
  keyOf?(b: Box, selected: boolean): string | null;
  /**
   * Boxes [ids] are about to be drawn (a draw, or the boxes added as the view moved), before the page changes: what was laid
   * out with a size kept on the device and not built yet (space/keptpanels.ts, G2) is built and measured now, in one go.
   */
  willDraw?(ids: readonly string[]): void;
  /**
   * The grey outline of box [id] (a board, a Sprint box) as its last build measured it or the device kept it, or null when
   * none is known: zoomed far out the drawing then paints it instead of building it (G3, space/ghost.ts).
   */
  ghost?(id: string): Ghost | null;

  /** Where the columns of box [id] begin, in map units from its left edge: too wide to be read at once, it can be cut there (a Pitch). */
  columns?(id: string): readonly number[];

  /**
   * The Nodes this kind draws instead of their subtree, measured, for the layout; undefined when it draws none now.
   * Called once at the start of every layout: what it measured is what [draw] shows. A draw where only the selection
   * changed may use the last layout again (I4): then it is not called, and what it measured last time is drawn again.
   */
  panels?(): BranchPanels | undefined;
  /**
   * A draw begins, after the layout or without one ([panels] not called: only the selection changed, I4), before any box
   * is drawn: what the object shows of the selection ([selected], the Nodes selected) is set again, and what it keeps for
   * one draw goes.
   */
  drawing?(selected: readonly string[]): void;
  /**
   * Is something going on in the object that its layout must see (a card being carried, an editor over a card)? While
   * it is, every draw lays the map out (I4).
   */
  busy?(): boolean;
  /**
   * Is Node [id] drawn inside the object as the last layout laid it out (a card, a lane, a subtask of a board built then)?
   * A draw for a selection that holds a Node that is neither a box nor drawn inside lays the map out (I4): an object
   * may need to build what shows it.
   */
  drawsInside?(id: string): boolean;
  /**
   * Is Node [id], which the map draws too, selected inside this object (a card of a box beside its branch)? Its own box on
   * the map then has a pale edge: the selected one is the card.
   */
  pickedInside?(id: string): boolean;
  /**
   * Does a main-button press at [target] belong to the object's own controls (a card, a button, its corner)? The map then
   * leaves the press alone. [ctrl]: the Ctrl key is down.
   */
  ownsPress?(target: EventTarget | null, ctrl: boolean): boolean;
  /**
   * A finger pressed on content of the object that is not a control (a card of a phone's list): the action a tap that
   * lifts there runs, or null. Asked at the press (the pointer is taken after it). The map then does nothing else with
   * the tap, and still pans when the finger moves.
   */
  tapAt?(target: EventTarget | null): (() => void) | null;
  /**
   * A finger pressed on a part of the object that is moved sideways (the time axis of a Gantt): what a move of [dx] map
   * px does, or null. Asked at the press. A finger that sets off sideways then moves that part, any other pans the map.
   */
  swipeAt?(target: EventTarget | null): ((dx: number) => void) | null;
  /** Is Node [id] drawn as this kind, so that it moves only with others of its kind and never goes into a branch? */
  alone?(id: string): boolean;
  /**
   * Is Node [id] drawn as this kind, so that in a drag with other Nodes it only travels with them and lands free (never
   * into a branch, a board or another object), while the others land by the usual rules? A free picture does.
   */
  landsFree?(id: string): boolean;
  /**
   * Is Node [id] a free picture that becomes a child Node (showing only the picture) when it is lifted alone, or with
   * other pictures, and let go on a Node (F3)? Otherwise it only lands free, as in a mixed drag.
   */
  canBeChild?(id: string): boolean;
  /**
   * Is the person working inside the object (a Daywheel box pressed last), so that keys are its own? The map then leaves
   * every key alone, until something else is pressed.
   */
  hasKeys?(): boolean;
  /** Where text is being typed in a box of the object's own (not the map's editor), on the page: kept on screen while a phone's keyboard is up. */
  typedAt?(): DOMRect | null;
  /** The map was drawn, or the group of box [only] was added to it: what moving an element to a new frame lost (how far a list was scrolled) is put back. */
  placed?(only?: string): void;
  /** Escape: a drag inside the object stops. True when one was running (the key is then used up). */
  cancelDrag?(): boolean;
  /** A new file, or none: whatever the object kept for this session goes. */
  reset?(): void;
  /**
   * What was opened, folded and scrolled in the objects this session, which the file does not have: a copy, for another
   * screen over the same map (a Pitch), whose object of this kind is given it by [showAs] after the map is loaded.
   */
  shownAs?(): unknown;
  showAs?(as: unknown): void;
  /** The theme's fonts or styles changed: whatever the object measured or built for the layout is out of date (Q4). */
  restyle?(): void;
  /**
   * Was Node [id] last picked on a card of this kind, that still shows? A Node can be drawn inside two kinds (a card of a
   * board and of the time levels): this one then keeps it selected, and is asked first what a key does.
   */
  picks?(id: string): boolean;
  /** The ids of [ids] that are still shown; one hidden inside an object becomes what shows it. */
  visibleSelection?(root: RawTopic, ids: string[], boxes: ReadonlyMap<string, Box>): string[];
  /** Explicit navigation to Node [id]: opens what hides it. True when the layout changes. */
  reveal?(root: RawTopic, id: string): boolean;
  /** Did that close object [t] for now: the file says it is one of this kind, its Nodes are drawn on the map? */
  closedNow?(t: RawTopic): boolean;
  /** Opens the editor over Node [id] when this kind draws it inside (a card). False when it does not. */
  edit?(id: string): boolean;
  /** Add subtask: opens an empty editor for a new child of Node [id] when this kind draws it inside (a card). False when it does not. */
  addChild?(id: string): boolean;

  // Menus and keys (N7): what the view used to decide by asking which kind a Node is.
  /**
   * A desktop right-click at window point (x, y) on box [b] (null: on blank space): the object's own menu there, or
   * null when it has none (the map's menu then shows). It first makes the selection the menu acts on; the view draws.
   */
  menuAt?(b: Box | null, x: number, y: number): MenuEntry[] | null;
  /** The Node this kind draws inside itself (a card, a lane title, a subtask) at window point (x, y), or null: the quick keys act on it (I1). */
  nodeAt?(x: number, y: number): string | null;
  /**
   * Is Node [id] drawn as a box of this kind (a Sprint box)? It is then left out when Nodes are cut, copied, duplicated,
   * pasted into or moved by a Node's menu, and the bars offer no child or sibling for it.
   */
  staysOut?(id: string): boolean;
  /**
   * A key [key] pressed (no Ctrl) while Node [id] is selected, when this kind draws [id] inside (a card): 'edit' opens
   * its editor, 'stop' uses the key up and does nothing, 'pass' leaves it to the page; undefined: not this kind's.
   * Delete and Backspace are never asked (they delete, as on the map).
   */
  keyOn?(id: string, key: string): ObjectKey | undefined;
  /** Arrow navigation landed on [ids]: each one drawn inside this kind becomes what shows it (a card's board). */
  owners?(ids: string[]): string[];

  // Commands (S5): what the map shell used to run itself for one kind (Turn into Kanban, Show Sprint, a picture's items).
  /**
   * A command from a menu, a bar or a key that is this kind's own: runs it and says true; false when it is not this
   * kind's (the map runs it). Every command is offered, in the order the kinds were registered; the first that takes it
   * runs it.
   */
  run?(c: Command): boolean;
  /** The phone's ⋮ menu for the selected Node [id] when this kind has its own list for it ([multi]: the multi-select mode); null: the map's. */
  moreMenu?(id: string, multi: boolean): MenuEntry[] | null;

  /**
   * The switches in the head of box [id] that the top bar shows too (Display, a Gantt's scale): empty when [id] is no box
   * of this kind. A press comes back to [run] as 'box-switch'.
   */
  switches?(id: string): BoxSwitch[];

  // K3: Nodes dragged onto the object. While the drag runs, [dropAt] says what the Nodes would land in at window point
  // (x, y) (null: over the object, but nothing takes them there; undefined: not over the object) and marks it; [endDrop]
  // takes the marks away; [dropIn] lets go there and writes the change as one ViewHost.change.
  dropAt?(ids: string[], x: number, y: number): Drop | null | undefined;
  endDrop?(): void;
  dropIn?(ids: string[], to: Drop): void;

  // The same for free pictures (F2). A drag of free pictures only (they land free, see [landsFree]) asks these instead
  // of [dropAt]: an object that takes pictures (the note box) says where they would go and writes them in. [endDrop]
  // takes the marks away for both.
  pictureDropAt?(ids: string[], x: number, y: number): Drop | null | undefined;
  pictureDropIn?(ids: string[], to: Drop): void;
}
