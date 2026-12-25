// Nodes lifted and dragged over the map (Xmind): the originals fade, a preview follows the pointer, a blue line and
// block show where they would land, and letting go moves them as one undo step: into a branch, into a space object that
// takes them (an in-place board's cell, space/objects/), or to a free spot. Moved out of view.ts (refactor R7d, docs/design/code-architecture.md).
//
// The gestures (space/gestures.ts) say when a press lifts a Node and feed this the pointer; this draws the preview and
// writes the drop. It never moves the map: the scrolling near an edge is the gestures'.

import { Box, centreFor } from '../layout';
import { moveTopics, floatTopics } from '../edit';
import { isNoteAt } from '../note/model';
import type { RawSheet } from '../xmind';
import { Drop, DRAG_COLOUR, dropTarget } from '../drop';
import { topLevel } from '../selection';
import { type RawTopic, MANY_IDS, findTopic, indexTopics } from '../xmind';
import { dropInBoundaries } from '../spans';
import { type Area, FRAME } from '../treeframes';
import type { Boundaries } from './boundaries';
import type { FreeFrames } from './freeframes';
import type { ViewHost } from '../viewhost';
import type { Viewport } from './viewport';
import type { ObjectDrop, SpaceObjects } from './objects/registry';

/** Is every one of [ids] still in the map? With many, the map is walked once. */
function allExist(root: RawTopic, ids: readonly string[]): boolean {
  if (ids.length <= MANY_IDS) return ids.every((x) => findTopic(root, x));
  const index = indexTopics(root);
  return ids.every((x) => index.topics.has(x));
}

const SVG = 'http://www.w3.org/2000/svg';

interface Point { x: number; y: number }

/** What a drag of Nodes asks of the view. */
export interface NodeDragSurface {
  /** The open document, its selection and undo steps (viewhost.ts). */
  readonly host: ViewHost;
  /** Where the map is on screen. Read only here. */
  readonly viewport: Pick<Viewport, 'toWorld'>;
  /** The boxes as drawn now. */
  boxes(): readonly Box[];
  /** What the map is drawn on: the preview goes here, and a redraw takes it away. */
  world(): SVGGElement;
  /** Where the map's drawing is in the window (a board is asked in window px). */
  viewRect(): { left: number; top: number };
  /** Draws the map and its chrome again. */
  render(): void;
  updateChrome(): void;
  /**
   * The space objects: which Nodes move on their own (never into a branch, nothing dropped into them), and what the
   * Nodes [ids] would land in at a window point (K3: null over an object that does not take them there, undefined over
   * none), with the drop. A Node that lands free (a free picture) is lifted with the others but only moves: it is never put
   * into a branch, a board or a Sprint box, and nothing is dropped into it. When free pictures are lifted alone (or
   * with other pictures) they may go into an object that takes pictures (a note box: pictureDropAt, pictureDropIn).
   */
  readonly objects: Pick<SpaceObjects, 'alone' | 'landsFree' | 'canBeChild' | 'dropAt' | 'endDrop' | 'dropIn' | 'pictureDropAt' | 'pictureDropIn'>;
  /** [id] was put where it is seen: a screen shift that held its corner goes (space/pins.ts). */
  unpin(id: string): void;
  /** Moves the saved centre of the floating [id] so that its box, as laid out now, has its top-left corner at [corner]. */
  keepCorner(sheet: RawSheet, id: string, corner: Point): void;
  /**
   * Is map point [p] on a board or Sprint box painted as its grey outline (zoomed far out, G3)? It has no cells to take
   * Nodes, so Nodes let go there land nowhere, as over a board's title bar. Absent: nothing is painted so.
   */
  greyAt?(p: Point): boolean;
  /** The boundaries the pointer is in (space/boundaries.ts): Nodes let go there are in them, and let go outside they are not. */
  readonly boundaries?: Pick<Boundaries, 'around'>;
  /** The free frames (space/freeframes.ts): one lifted takes everything in it along, and it only moves. */
  readonly freeFrames?: Pick<FreeFrames, 'is' | 'carried' | 'stopped' | 'move' | 'lit'>;
  /** The connectors of the Nodes [ids], being dragged and [by] away from where they were (space/connectorlayer.ts). */
  connectors?(ids: readonly string[], by: Point): SVGElement[];
  /** How far each Node reaches with everything under it, as drawn. */
  reach?(): ReadonlyMap<string, Area>;
}

export class NodeDrag {
  /**
   * The Nodes being dragged: where they were picked up and where they would land (world coords). [id]: the Node under
   * the finger; [ids]: every Node moving (the selection, top-level only). [into]: over a space object that takes them,
   * where they would land (drag-in); then [drop] is null.
   */
  private drag: { id: string; ids: string[]; from: Point; to: Point; drop: Drop | null; into?: ObjectDrop | null; pictures?: boolean; /** Pictures let go on a Node: they go in as its children (F3). */ children?: boolean; /** All that go: [ids], and with a boundary also its Nodes that Hide Done or a filter hides, in their order. */ all: readonly string[]; /** Several Nodes carried by their boundary: they stay together, so they never land free one by one. */ together: boolean; /** A free frame is among them: all that go, and what was selected; they only move, together. */ whole: { ids: string[]; selected: string[]; by: Point } | null } | null = null;

  /** What is lit up now, so the same is not drawn again at every move. */
  private litKey = '';

  /** The Nodes lifted, drawn faded with their branches while they are carried (space/render.ts draws them so). */
  private lifted: string[] = [];

  constructor(private readonly view: NodeDragSurface) {}

  /** Are Nodes being dragged? */
  get active(): boolean { return this.drag !== null; }

  /** The Nodes being carried: the drawing fades them and every Node under them, wherever they are. */
  get fading(): readonly string[] { return this.lifted; }

  /** Can [id] be lifted at all? Not with no file open, and never the central Node: it stays put. */
  can(id: string): boolean {
    const doc = this.view.host.doc;
    return !!doc && id !== doc.sheets[0].rootTopic.id;
  }

  /**
   * Lifts Node [id] (see [can]) at [at] (view px): selects it, fades it and its branch, and adds the preview. False
   * when nothing moves (only the central Node was selected). [bound]: all the Nodes of the boundary it is lifted by, the ones in sight selected.
   */
  start(id: string, at: Point, bound: readonly string[] | null = null): boolean {
    const host = this.view.host;
    if (!host.doc) return false;
    host.finishEditing?.(true);
    // Xmind: lifting a selected topic moves the whole selection; any other topic moves alone.
    const root = host.doc.sheets[0].rootTopic;
    if (!host.selectedIds.includes(id)) host.selected = id;
    // An object that moves on its own (a Sprint box): lifted by it, only the selected ones like it move; lifted by a
    // Node, they stay.
    const lifted = topLevel(root, host.selectedIds);
    const alone = (x: string): boolean => this.view.objects.alone(x);
    // Lifted by a free frame or something that stands on the space, a frame among them takes all it holds along; by a Node
    // of a tree, the frames stay.
    const free = this.view.freeFrames, held = free?.carried(lifted) ?? null, whole = held?.includes(id) ? held : null;
    const ids = whole ?? (alone(id) ? lifted.filter(alone) : lifted.filter((x) => !alone(x) && !free?.is(x)));
    if (ids.length === 0) return false; // only the root was selected
    // Xmind: the originals fade to 30 % (the drawing does it, also for Nodes drawn later as the map scrolls), a 70 %
    // preview follows the finger.
    this.lifted = ids;
    this.litKey = '';
    this.view.render();
    const world = this.view.world();
    const from = this.view.viewport.toWorld(at);
    this.drag = { id, ids, from, to: from, drop: null, all: bound ?? ids, together: bound !== null && bound.length > 1, whole: whole && { ids: whole, selected: [...host.selectedIds], by: { x: 0, y: 0 } } };
    const overlay = activeDocument.createElementNS(SVG, 'g');
    overlay.classList.add('xmind-drag');
    overlay.style.pointerEvents = 'none';
    // Xmind's indicator: a blue line from the new parent to a 50×18 block
    // where the topic would sit, like a placeholder child.
    const link = activeDocument.createElementNS(SVG, 'path');
    link.classList.add('xmind-drop-line');
    link.setAttribute('fill', 'none');
    link.setAttribute('stroke', DRAG_COLOUR);
    link.setAttribute('stroke-width', '2');
    link.style.display = 'none';
    overlay.appendChild(link);
    const marker = activeDocument.createElementNS(SVG, 'rect');
    marker.classList.add('xmind-drop-marker');
    marker.setAttribute('rx', '4');
    marker.setAttribute('fill', DRAG_COLOUR);
    marker.style.display = 'none';
    overlay.appendChild(marker);
    // The boundary they would be in, let go here.
    const into = activeDocument.createElementNS(SVG, 'rect');
    into.classList.add('forma-boundary-into');
    for (const [k, v] of Object.entries({ fill: 'none', stroke: DRAG_COLOUR, 'stroke-width': '2.5', rx: `${FRAME.radius}` })) into.setAttribute(k, v);
    into.style.display = 'none';
    overlay.appendChild(into);
    // What a free frame would take in, let go here (or the frame that would).
    const lit = activeDocument.createElementNS(SVG, 'g');
    lit.classList.add('forma-frame-lit');
    overlay.appendChild(lit);
    // One preview per moving topic, all in one group that follows the finger.
    const ghosts = activeDocument.createElementNS(SVG, 'g');
    for (const top of ids) {
      const g = world.querySelector(`g[data-id="${top}"]`) ?? (whole ? world.querySelector(`g[data-frame="${top}"]`) : null);
      if (!g) continue;
      const ghost = g.cloneNode(true) as SVGGElement;
      ghost.removeAttribute('data-id');
      ghost.removeAttribute('data-frame');
      ghost.querySelectorAll('circle[data-end]').forEach((h) => h.remove());
      ghost.querySelectorAll('[data-forma$="-handle"]').forEach((h) => h.remove()); // the handles stay behind
      ghost.style.opacity = '0.7';
      ghost.querySelector('rect')?.setAttribute('stroke', DRAG_COLOUR);
      ghosts.appendChild(ghost);
    }
    ghosts.classList.add('xmind-drag-ghosts');
    // Under the indicator: the landing spot is usually right under the finger.
    overlay.insertBefore(ghosts, overlay.firstChild);
    // The connectors that go with them, under the preview as they are under the Nodes.
    const lines = activeDocument.createElementNS(SVG, 'g');
    lines.classList.add('forma-connectors-carried');
    overlay.insertBefore(lines, ghosts);
    world.appendChild(overlay);
    this.view.updateChrome();
    return true;
  }

  /** The pointer is at [p] (view px): the preview follows, and the landing spot shows. */
  move(p: Point): void {
    const d = this.drag;
    const host = this.view.host;
    if (!d || !host.doc) return;
    d.to = this.view.viewport.toWorld(p);
    if (d.whole) { this.moveWhole(d.whole, d); return; }
    // An object that moves on its own (a Sprint box) only moves: it never goes into a branch, nor into another object.
    const objects = this.view.objects;
    const alone = d.ids.some((id) => objects.alone(id));
    // What lands by the map's rules: all but the Nodes that land free. With only those, the drag only moves them.
    const rest = d.all.filter((id) => !objects.landsFree(id));
    // Over an object that takes Nodes they go into it or nowhere (drag-in, K3); elsewhere the map's rules.
    const r = this.view.viewRect();
    // Only pictures: an object that takes pictures may take them (a note box); no other object does.
    const pictures = !alone && rest.length === 0;
    const asked = alone ? undefined : pictures ? objects.pictureDropAt(d.ids, p.x + r.left, p.y + r.top) : objects.dropAt(rest, p.x + r.left, p.y + r.top);
    // Over a grey board (no cells): over an object that does not take them.
    const into = asked === undefined && !alone && this.view.greyAt?.(d.to) ? null : asked;
    d.pictures = pictures;
    const boxes = this.view.boxes().filter((b) => !objects.alone(b.id) && !objects.landsFree(b.id));
    const root = host.doc.sheets[0].rootTopic;
    if (pictures && into === undefined) {
      // Pictures over no note: over a board or another object that refuses them they only move; let go on a Node they
      // become its child (F3), else they float. (Asking the objects is only to see whether the point is over one: the
      // marks they paint for a drop that takes the Nodes are taken away again.)
      const over = objects.dropAt(d.ids, p.x + r.left, p.y + r.top);
      objects.endDrop();
      d.into = null;
      d.children = true;
      d.drop = over !== undefined || !d.ids.every((id) => objects.canBeChild(id)) ? { kind: 'float' } : dropTarget(root, boxes, d.ids, d.to.x, d.to.y);
    } else {
      d.into = into ?? null;
      d.children = false;
      // (Pictures over a note that takes none now answer null: they only move, as on empty space.)
      d.drop = alone || (pictures && !into) ? { kind: 'float' } : into !== undefined ? null : dropTarget(root, boxes, rest, d.to.x, d.to.y);
    }
    if (d.together && d.drop?.kind === 'float') d.drop = null;
    const overlay = this.view.world().querySelector('g.xmind-drag');
    if (!overlay) return;
    const ghost = overlay.querySelector('g.xmind-drag-ghosts') as SVGGElement;
    ghost.setAttribute('transform', `translate(${d.to.x - d.from.x},${d.to.y - d.from.y})`);
    this.follow(d.ids, { x: d.to.x - d.from.x, y: d.to.y - d.from.y });
    const marker = overlay.querySelector('rect.xmind-drop-marker') as SVGRectElement;
    const link = overlay.querySelector('path.xmind-drop-line') as SVGPathElement;
    if (d.drop?.kind === 'into') {
      const m = d.drop.marker;
      marker.setAttribute('x', `${m.x}`);
      marker.setAttribute('y', `${m.y}`);
      marker.setAttribute('width', `${m.w}`);
      marker.setAttribute('height', `${m.h}`);
      marker.style.display = '';
      // Same curve as the map's own lines (render()).
      const { x1, y1, x2, y2 } = d.drop.line;
      const midX = (x1 + x2) / 2;
      link.setAttribute('d', `M${x1},${y1} C${midX},${y1} ${midX},${y2} ${x2},${y2}`);
      link.style.display = '';
    } else {
      marker.style.display = 'none';
      link.style.display = 'none';
    }
    const frame = overlay.querySelector('rect.forma-boundary-into') as SVGRectElement;
    const piece = d.drop?.kind === 'into' ? this.view.boundaries?.around(d.drop.parentId, d.to).piece : null;
    frame.style.display = piece ? '' : 'none';
    if (piece) for (const [k, v] of Object.entries({ x: piece.x, y: piece.y, width: piece.w, height: piece.h })) frame.setAttribute(k, `${v}`);
    this.light(d.drop?.kind === 'float' ? d.ids : [], { x: d.to.x - d.from.x, y: d.to.y - d.from.y });
  }

  /** A free frame is carried: the preview moves as far as it may go, and what it would take in lights up. */
  private moveWhole(whole: { ids: string[]; by: Point }, d: { from: Point; to: Point }): void {
    whole.by = this.view.freeFrames!.stopped(whole.ids, d.to.x - d.from.x, d.to.y - d.from.y);
    this.view.world().querySelector('g.xmind-drag g.xmind-drag-ghosts')?.setAttribute('transform', `translate(${whole.by.x},${whole.by.y})`);
    this.follow(whole.ids, whole.by);
    this.light(whole.ids, whole.by);
  }

  /** The connectors of [ids] go to the preview, [by] away. */
  private follow(ids: readonly string[], by: Point): void {
    this.view.world().querySelector('g.xmind-drag g.forma-connectors-carried')?.replaceChildren(...(this.view.connectors?.(ids, by) ?? []));
  }

  /** Lights up what [ids], carried by [by], would be in, or would take in (space/freeframes.ts lit). */
  private light(ids: readonly string[], by: Point): void {
    const g = this.view.world().querySelector('g.xmind-drag g.forma-frame-lit');
    if (!g) return;
    const areas = ids.length > 0 ? this.view.freeFrames?.lit(ids, by.x, by.y, this.view.reach?.() ?? new Map()) ?? [] : [];
    const key = areas.map((a) => `${a.x},${a.y},${a.w},${a.h}`).join(' ');
    if (key === this.litKey) return;
    this.litKey = key;
    g.replaceChildren(...areas.map((a) => {
      const r = activeDocument.createElementNS(SVG, 'rect');
      for (const [k, v] of Object.entries({ x: a.x, y: a.y, width: a.w, height: a.h, rx: FRAME.radius, fill: 'none', stroke: DRAG_COLOUR, 'stroke-width': 2.5 })) r.setAttribute(k, `${v}`);
      return r;
    }));
  }

  /** Lets go: moves the Nodes (one undo step) if [drop] and the spot allows it. */
  end(drop: boolean): void {
    const host = this.view.host;
    const d = this.drag;
    this.drag = null;
    this.lifted = [];
    this.view.objects.endDrop();
    this.view.render(); // clears the preview whatever happens
    // Undone (or deleted) while carried: nothing to drop.
    if (d && host.doc && !allExist(host.doc.sheets[0].rootTopic, [...d.all])) return;
    if (d?.whole) {
      const { ids, selected, by } = d.whole, root = host.doc?.sheets[0].rootTopic;
      if (drop && root && (by.x !== 0 || by.y !== 0)) {
        host.change(() => {
          this.view.freeFrames!.move(root, ids, by);
          // (They moved from where they were seen: a held corner is in that, and the draw that ends the edit must not add it again.)
          for (const x of ids) this.view.unpin(x);
          return '';
        }, false, true);
      }
      if (host.doc && allExist(host.doc.sheets[0].rootTopic, selected)) { host.selectedIds = selected; this.view.render(); }
      return;
    }
    const objects = this.view.objects;
    const rest = d?.all.filter((id) => !objects.landsFree(id)) ?? [];
    if (drop && d?.into && host.doc) {
      // (A Node that lands free stays where it was when the others go into an object.)
      if (d.pictures) objects.pictureDropIn(d.ids, d.into);
      else objects.dropIn(rest, d.into);
      return;
    }
    if (!drop || !d?.drop || !host.doc) return;
    const sheet = host.doc.sheets[0];
    const root = sheet.rootTopic;
    const target = d.drop;
    // Each lands where its preview was: its centre moved by the drag, so the group keeps its shape.
    const drawn = new Map(this.view.boxes().map((bx) => [bx.id, bx])); // by id: a find per dragged Node is slow with thousands
    const at = (ids: string[]): { x: number; y: number }[] => ids.map((x) => {
      const b = drawn.get(x)!;
      const dx = d.to.x - d.from.x, dy = d.to.y - d.from.y;
      // A note's position is the centre of its anchor size, not of its drawn box (layout.ts cornerOf).
      return b.anchor ? centreFor(b, { x: b.x + dx, y: b.y + dy }) : { x: b.x + b.w / 2 + dx, y: b.y + b.h / 2 + dy };
    });
    if (target.kind === 'into') {
      // The Nodes that land free only move, in the same undo step.
      // (Pictures let go on a Node are all of the drag: they are the children.)
      const free = d.children ? [] : d.ids.filter((id) => objects.landsFree(id));
      const moved = d.children ? d.ids : rest;
      // Where the pointer is says which boundaries they are in (as drawn now, before they move).
      const inside = this.view.boundaries?.around(target.parentId, d.to).keys;
      host.change(() => {
        const next = moveTopics(root, moved, target.parentId, target.slot, target.side);
        const parent = inside && next !== null ? findTopic(root, target.parentId) : null;
        if (parent) dropInBoundaries(root, parent, new Set(moved), inside!, (x) => !drawn.has(x));
        if (free.length > 0) floatTopics(root, free, at(free));
        for (const x of free) this.view.unpin(x);
        return next;
      });
    } else {
      const positions = at(d.ids);
      // Not yet drawn as a note box (a note that was made a Node): it may turn back into one where it lands.
      const wasNode = d.ids.filter((x) => !drawn.get(x)!.anchor);
      host.change(() => {
        const next = floatTopics(root, d.ids, positions);
        // A note box's position is the centre of its own size, far from a Node's: it keeps the preview's corner instead,
        // so a long note does not reach up by half its height.
        for (const x of wasNode) {
          if (!isNoteAt(root, x)) continue;
          const b = drawn.get(x)!;
          this.view.keepCorner(sheet, x, { x: b.x + d.to.x - d.from.x, y: b.y + d.to.y - d.from.y });
        }
        // The dragged position already holds the shift, so it must not be applied twice (nor in the draw that ends the edit:
        // a free frame grows round what that shows).
        for (const x of d.ids) this.view.unpin(x);
        return next;
      });
    }
    // Xmind: the dropped topics stay selected.
    if (allExist(root, d.ids)) {
      host.selectedIds = d.ids.filter((x) => x !== d.id).concat(d.id);
      this.view.render();
    }
  }
}
