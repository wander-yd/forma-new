// Boundaries on the map, worked by hand (docs/design/boundary-summary.md, B2): the selected one, making one round the
// selected Nodes, its name typed in a small text box over it, its ends pulled, and taking it away. Each change is one
// undo step. The rules of what a boundary is round are src/spans.ts, where it is drawn src/treeframes.ts, its element
// space/framedraw.ts; the gestures (space/gestures.ts) say when a press is on one and carry its Nodes.
//
// A boundary is selected on its own, apart from the Nodes: while one is, no Node is, so nothing done to the selected
// Nodes reaches what is inside it. The bracket of a summary (B3) is no such thing: its Node is what is selected, named
// and deleted, as any Node is; here a summary is made, and its bracket's ends are pulled while its Node is selected.
//
// A free frame (B4) has a key too, the id of its Node: it is selected as a Node is (so it can be selected with others,
// copied and undone like them), and here it is touched, named, pulled at a corner and taken away without what is in it.

import type { Box } from '../layout';
import { toggle } from '../selection';
import { randomId } from '../core/ids';
import { branchColour } from '../core/colours';
import { addBoundaries, addSummaries, boundTo, boundariesOf, canBound, nameBoundary, removeBoundary, roundsOf } from '../spans';
import { type Area, type FrameHandle, type FrameHit, type FramesLaid, type FramePiece, type Pt, type TreeFrame, FRAME, frameHit, framesAt, nameArea, pulledTo } from '../treeframes';
import { openNameBox } from './cardeditor';
import { FREE_COLOUR } from './framedraw';
import type { FreeFrames } from './freeframes';
import { type RawTopic, detachedOf, findTopic } from '../xmind';
import type { ViewHost } from '../viewhost';
import type { Viewport } from './viewport';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** How near (px on screen) an edge has to be to be touched, with a mouse and with a finger; a finger's name and handles are at least 44 px. */
const NEAR = { mouse: 5, touch: 14, least: 44 };
/** How far a press on a corner may slip, in view px, before it pulls. */
const SLIP = { mouse: 3, touch: 8 };

/** What the boundaries ask of the view. */
export interface BoundariesSurface {
  /** The open document, its selection and undo steps. */
  readonly host: ViewHost;
  /** Where the map is on screen. Read only here. */
  readonly viewport: Pick<Viewport, 'tx' | 'ty' | 'scale' | 'toWorld'>;
  /** The element the map fills: the text box of a name is put in it, and it takes the keys back. */
  readonly container: HTMLElement;
  /** What the map is drawn on: the outline of an end being pulled goes here, and a redraw takes it away. */
  world(): SVGGElement;
  boxes(): readonly Box[];
  /** The boundaries as drawn now. */
  laid(): FramesLaid;
  colourOf(b: Box): string | null;
  /** The free frames (space/freeframes.ts). Absent: there are none and none are made. */
  readonly free?: FreeFrames;
  /** The Node whose branch alone is shown, or null. */
  lookedAt(): string | null;
  /** Draws the map again. [onlySelection]: only what is selected changed (I4). */
  render(onlySelection?: boolean): void;
  updateChrome(): void;
  cursor(css: string): void;
  /** A name is being typed: a phone's keyboard must not cover it. */
  revealSoon(): void;
  notice(message: string): void;
}

/** The pointer over (or pulling) [h]: up and down for an end, the way the corner goes for a corner. */
export const pullCursor = (h: FrameHandle): string => (!h.corner ? 'ns-resize' : h.corner === 'nw' || h.corner === 'se' ? 'nwse-resize' : 'nesw-resize');

/** Names free frame [id]: one line, no spaces round it. False when that changes nothing. */
function nameFrame(root: RawTopic, id: string, name: string): boolean {
  const t = findTopic(root, id), words = name.replace(/\s+/g, ' ').trim();
  if (!t || (t.title ?? '') === words) return false;
  t.title = words;
  return true;
}

/** [t] and every Node under it. */
function* walk(t: RawTopic): Generator<RawTopic> {
  yield t;
  for (const list of Object.values(t.children ?? {})) if (Array.isArray(list)) for (const k of list as RawTopic[]) yield* walk(k);
}

export class Boundaries {
  private key: string | null = null;
  /** The one whose name is being typed, and its text so far. */
  private typing: { key: string; text: string; box: ReturnType<typeof openNameBox> | null } | null = null;
  /** An end being pulled: what was drawn when it began, and the child it is at now. */
  private pull: { frame: TreeFrame; handle: FrameHandle; boxes: readonly Box[]; laid: FramesLaid; /** From the pointer to the end's edge (a free frame: its corner), in map px. */ off: Pt; /** The press, in view px: a corner follows once the pointer went [slop] from it. */ from: Pt | null; slop: number; id: string | null; /** Of a free frame: where it would be. */ at: Area | null } | null = null;

  constructor(private readonly view: BoundariesSurface) {}

  // ------------------------------------------------------------ what the drawing reads

  /** The one to draw as selected: none once a Node is (every way to select a Node ends in a draw). */
  chosen(): string | null {
    if (this.view.host.selectedIds.length > 0) this.key = null;
    return this.key ?? this.bracket();
  }

  /** The bracket of the summary whose Node is selected alone (its ends can be pulled), or the free frame that is; else null. */
  private bracket(): string | null {
    const ids = this.view.host.selectedIds;
    return ids.length === 1 ? this.view.laid().frames.find((f) => f.sum?.id === ids[0] || (f.free && f.key === ids[0]))?.key ?? null : null;
  }

  /** The one whose name is being typed and its text so far: it is laid out with it. */
  get naming(): { key: string; text: string } | null { return this.typing; }

  /** The Node looked at alone: the boundary round it is not drawn. */
  lookedAt(): string | null { return this.view.lookedAt(); }

  // ------------------------------------------------------------ the selected one

  /** The selected boundary as drawn (a free frame when it alone is selected), or null. */
  get selected(): TreeFrame | null {
    const ids = this.view.host.selectedIds;
    if (ids.length > 0) { const f = ids.length === 1 && this.view.free?.is(ids[0]) ? this.find(ids[0]) : null; return f?.free ? f : null; }
    return this.key === null ? null : this.find(this.key);
  }

  /** From where to where on the map the bracket of the summary whose Node is [id] goes; null when it is no such Node. */
  bracketOf(id: string): { y: number; h: number } | null {
    return this.view.laid().frames.find((f) => f.sum?.id === id)?.pieces[0] ?? null;
  }

  /** Where the selected one is in a view of [size], in px on screen; null when none is, or it is out of sight. */
  onScreen(size: { w: number; h: number } | null): { x: number; y: number; w: number; h: number } | null {
    const p = this.selected?.pieces.find((x) => x.named), { tx, ty, scale } = this.view.viewport;
    if (!p || !size) return null;
    const r = { x: tx + p.x * scale, y: ty + p.y * scale, w: p.w * scale, h: p.h * scale };
    return r.x < size.w && r.x + r.w > 0 && r.y < size.h && r.y + r.h > 0 ? r : null;
  }

  private find(key: string): TreeFrame | null {
    return this.view.laid().frames.find((f) => f.key === key) ?? null;
  }

  /** Selects boundary [key] (and no Node), or none. The key of a summary's bracket selects the summary's Node, that of a free frame its own. */
  select(key: string | null): void {
    if (key === null && this.key === null) return;
    const f = key === null ? null : this.find(key), node = f?.free ? f.key : f?.sum?.id;
    if (node !== undefined) {
      this.key = null;
      this.view.host.selected = node;
      this.view.render(true);
      return;
    }
    this.key = key;
    if (key !== null) this.view.host.selectedIds = [];
    this.view.render(true);
  }

  /** A tap with Ctrl, Shift or in multi-select mode on free frame [f]: it comes to the selection, or goes. */
  pick(f: TreeFrame): void {
    const host = this.view.host;
    host.selectedIds = toggle(host.selectedIds, f.key, host.multiMode);
    this.view.render(true);
  }

  /** What of a boundary is at map point [p], for a mouse or a finger ([touch]). */
  at(p: Pt, touch: boolean): FrameHit | null {
    const s = this.view.viewport.scale;
    return frameHit(this.view.laid().frames, this.view.boxes(), p, this.selected?.key ?? this.bracket(), (touch ? NEAR.touch : NEAR.mouse) / s, touch ? NEAR.least / s : 0);
  }

  /** What key [k] does to the selected boundary; null when none is selected or the key is not for it. */
  keyOn(k: string): (() => void) | null {
    const f = this.selected;
    if (!f) return null;
    if (k === 'Escape') return () => { if (f.free) { this.view.host.selected = null; this.view.host.multiMode = false; this.view.render(true); } else this.select(null); };
    if (k === 'Delete' || k === 'Backspace') return () => this.remove();
    if (k === ' ' || k === 'F2') return () => this.rename();
    if (f.free) {
      if (k === '/') return () => this.fold(f.key, f.folded === undefined);
      // (No Node to type under or beside.)
      if (k === 'Tab' || k === 'Enter') return () => {};
      if (!k.startsWith('Arrow')) return null;
      const first = this.view.free?.firstIn(f.key);
      return () => { if (first) { this.view.host.selected = first; this.view.render(true); } };
    }
    // An arrow goes in: to its first Node.
    if (k.startsWith('Arrow')) return () => { this.view.host.selected = f.pieces[0].ids[0]; this.view.render(true); };
    return null;
  }

  // ------------------------------------------------------------ made, named, taken away

  /** The selected Nodes to put a boundary or a summary on, and what is drawn now; null (and a notice) when there can be none. */
  private about(): { root: RawTopic; ids: string[]; drawn: ReadonlySet<string> } | null {
    const host = this.view.host;
    host.finishEditing?.(true);
    const root = this.root;
    if (!root) return null;
    const drawn = new Set(this.view.boxes().map((b) => b.id));
    const ids = host.selectedIds.filter((id) => drawn.has(id) && id !== this.view.lookedAt());
    if (canBound(root, ids)) return { root, ids, drawn };
    this.view.notice('Select one or more Nodes under another Node first.');
    return null;
  }

  /** A summary of the selected Nodes, one for each stretch of neighbours, and the first one's words to type. */
  makeSummary(): void {
    const on = this.about(), host = this.view.host;
    if (!on) return;
    const count = (): number => roundsOf(on.root).filter((b) => b.topic).length;
    let ids: string[] = [];
    host.multiMode = false;
    const made = host.change(() => {
      const had = count();
      ids = addSummaries(on.root, on.ids, 'Summary', () => randomId(26), (id) => !on.drawn.has(id));
      return count() > had ? ids[0] : null;
    }, true);
    if (made) return;
    host.selected = ids[0]; // (each stretch has one: the first is shown)
    this.view.render(true);
  }

  /**
   * A boundary round what is selected, and its name to type: one round each stretch of neighbours among the Nodes of a tree,
   * and one free frame round everything that stands on the space by itself. [ids]: round these instead.
   */
  make(ids?: string[]): void {
    const host = this.view.host;
    if (ids) host.selectedIds = ids;
    const tops = this.view.free?.framable(host.selectedIds) ?? [];
    if (tops.length > 0) { this.makeFree(tops); return; }
    const on = this.about();
    if (!on) return;
    const { root, drawn } = on;
    let keys: string[] = [];
    host.multiMode = false;
    host.change(() => {
      const had = boundariesOf(root).length;
      keys = addBoundaries(root, on.ids, () => randomId(26), (id) => !drawn.has(id));
      return boundariesOf(root).length > had ? '' : null;
    });
    this.select(keys[0]);
    this.rename();
  }

  /** A free frame round [tops], and boundaries round the Nodes of trees that are selected with them, in one undo step. */
  private makeFree(tops: string[]): void {
    const host = this.view.host, free = this.view.free!;
    host.finishEditing?.(true);
    const root = this.root;
    if (!root) return;
    const drawn = new Set(this.view.boxes().map((b) => b.id));
    // (A Node of a tree that gets the frame as a whole is in it already.)
    const under = new Set(detachedOf(root).filter((t) => tops.includes(t.id)).flatMap((t) => [...walk(t)].map((x) => x.id)));
    const nodes = host.selectedIds.filter((id) => drawn.has(id) && !under.has(id));
    const bound = nodes.length > 0 && canBound(root, nodes);
    const all = free.gathered(tops);
    let key = free.roundOf(tops) ?? free.roundOf(all);
    if (key !== null && !free.is(key) && !bound) { this.view.notice('It has a Boundary already. Show all branches to see it.'); return; }
    host.multiMode = false;
    host.change(() => {
      const had = boundariesOf(root).length, made = key === null;
      if (key === null) free.add(root, key = randomId(26), all);
      if (bound) addBoundaries(root, nodes, () => randomId(26), (id) => !drawn.has(id));
      return made || boundariesOf(root).length > had ? key : null;
    });
    this.select(key);
    this.rename();
  }

  // ------------------------------------------------------------ free frames folded, fitted, coloured

  /** Folds free frame [id], or opens it. */
  fold(id: string, on: boolean): void {
    this.view.host.finishEditing?.(true);
    this.view.host.multiMode = false;
    this.view.free?.fold(id, on);
  }

  /** The selected free frame just round what is in it. */
  fit(): void {
    const f = this.selected;
    if (!f?.free) return;
    this.view.host.finishEditing?.(true);
    this.view.free?.fit(f.key);
  }

  /** The selected free frames in colour [n] (null: grey). */
  colour(n: number | null): void {
    const ids = this.view.host.selectedIds.filter((id) => this.view.free?.is(id));
    if (ids.length === 0) return;
    this.view.host.finishEditing?.(true);
    this.view.free?.colour(ids, n);
  }

  /** An empty free frame with its corner at map point [p], and its name to type (Boundary here). */
  makeHere(p: Pt): void {
    const host = this.view.host, free = this.view.free;
    host.finishEditing?.(true);
    if (!free || !this.root) return;
    if (this.view.lookedAt() !== null) { this.view.notice('Show all branches first.'); return; }
    const key = randomId(26);
    host.multiMode = false;
    host.change(() => { const root = this.root; if (!root) return null; free.addAt(root, key, p); return key; });
    this.select(key);
    this.rename();
  }

  /** Takes the selected boundary away; its Nodes stay (and what is in a free frame). */
  remove(): void {
    const f = this.selected;
    if (!f || this.view.host.viewOnly) return;
    this.key = null;
    this.change((root) => {
      if (!f.free) return removeBoundary(root, f.key);
      const list = detachedOf(root);
      root.children = { ...root.children, detached: list.filter((t) => t.id !== f.key) };
      return true;
    });
  }

  private get root(): RawTopic | null { return this.view.host.doc?.sheets[0].rootTopic ?? null; }

  /** One undo step; none when [edit] says nothing changed. The root is looked up now: a sync may have replaced the map. */
  private change(edit: (root: RawTopic) => boolean): void {
    const root = this.root;
    if (root) this.view.host.change(() => (edit(root) ? '' : null), false, true);
  }

  /** The name of the selected boundary is typed over it: Enter or a press elsewhere keeps it, Escape does not. */
  rename(): void {
    const f = this.selected, host = this.view.host;
    if (!f || host.viewOnly) return;
    host.finishEditing?.(true);
    const root = this.root;
    const title = !root ? undefined : f.free ? findTopic(root, f.key)?.title ?? '' : boundariesOf(root).filter((x) => x.key === f.key).map((b) => (typeof b.entry.title === 'string' ? b.entry.title : ''))[0];
    if (title === undefined) return;
    const typing: NonNullable<typeof this.typing> = { key: f.key, text: title, box: null };
    this.typing = typing;
    this.view.render(); // room for the name
    typing.box = openNameBox(host, this.view.container, {
      initial: typing.text, className: 'forma-boundary-name', hint: 'Name', label: 'Boundary name', font: `600 ${FRAME.size}px sans-serif`,
      at: () => this.nameAt(),
      changed: (text) => { typing.text = text; this.view.render(); },
      closed: (name) => {
        this.typing = null;
        if (name !== null) this.change((root) => (f.free ? nameFrame(root, f.key, name) : nameBoundary(root, f.key, name)));
        this.view.render(); // the line for a name that stayed empty goes, and the name is drawn again
      },
    });
    const { input, place } = typing.box;
    place();
    input.focus({ preventScroll: true });
    input.select();
    this.view.updateChrome();
    this.view.revealSoon();
  }

  private nameAt(): { x: number; y: number; w: number; h: number; scale: number; colour: string } | null {
    const f = this.typing && this.find(this.typing.key), piece = f?.pieces.find((p) => p.named);
    if (!f || !piece) return null;
    const at = nameArea(f, piece), { tx, ty, scale } = this.view.viewport;
    const first = this.view.boxes().find((b) => b.id === piece.ids[0]);
    // Zoomed far out it stays large enough to read.
    return { x: tx + (at.x - 3) * scale, y: ty + at.y * scale, w: Math.max(90, f.nameW + 24), h: FRAME.name, scale: Math.max(0.8, scale), colour: f.free ? (f.tint === undefined ? FREE_COLOUR : branchColour(f.tint)) : (first && this.view.colourOf(first)) ?? '' };
  }

  /** Where the name being typed is in the window, for keeping it clear of a phone's keyboard; null while none is. */
  typedAt(): DOMRect | null { return this.typing?.box?.input.getBoundingClientRect() ?? null; }

  // ------------------------------------------------------------ an end pulled

  /** Is an end being pulled? */
  get pulling(): boolean { return this.pull !== null; }

  /** A press at view point [p] on [handle] of [frame]: its end follows the pointer. The map stays as it was drawn until it is let go. */
  startPull(frame: TreeFrame, handle: FrameHandle, p: Pt, finger = false): void {
    this.view.host.finishEditing?.(true);
    const at = this.view.viewport.toWorld(p);
    this.pull = { frame, handle, boxes: this.view.boxes(), laid: this.view.laid(), off: { x: handle.x - at.x, y: handle.y - at.y }, from: p, slop: finger ? SLIP.touch : SLIP.mouse, id: null, at: null };
    this.view.cursor(pullCursor(handle));
    this.view.updateChrome();
  }

  /** The pointer is at view point [p]: the outline shows what the boundary would be round. */
  movePull(p: Pt): void {
    const d = this.pull;
    if (!d) return;
    const at = this.view.viewport.toWorld(p);
    if (d.handle.corner) {
      if (d.from && Math.hypot(p.x - d.from.x, p.y - d.from.y) < d.slop) return;
      d.from = null;
      d.at = this.view.free?.is(d.frame.key) ? this.view.free.pulled(d.frame.key, d.handle.corner, { x: at.x + d.off.x, y: at.y + d.off.y }) : null;
      this.outline(d.at);
      return;
    }
    const to = pulledTo(d.frame, d.handle, at.y + d.off.y, d.boxes, d.laid.reach);
    // (Back at the Node in sight it ended at: not changed, hidden ones past it stay in it.)
    d.id = to.id === d.handle.id ? null : to.id;
    this.outline(to.area);
  }

  /** Lets go: the boundary is round what the outline showed, as one undo step, or ([commit] false) stays as it was. */
  endPull(commit: boolean): void {
    const d = this.pull;
    this.pull = null;
    this.outline(null);
    this.view.cursor('');
    if (d?.at && commit) this.view.free?.put(d.frame.key, d.at);
    if (d?.id && commit) this.change((root) => boundTo(root, d.frame.key, d.handle.end, d.id!));
    this.view.updateChrome();
  }

  private outline(a: Pick<FramePiece, 'x' | 'y' | 'w' | 'h'> | null): void {
    const world = this.view.world();
    let r = world.querySelector<SVGRectElement>('rect.forma-boundary-pull');
    if (!a) { r?.remove(); return; }
    if (!r) {
      r = world.ownerDocument.createElementNS(SVG_NS, 'rect');
      r.classList.add('forma-boundary-pull');
      for (const [k, v] of Object.entries({ fill: 'none', stroke: '#2ebdff', 'stroke-width': '2', 'stroke-dasharray': '6 4', rx: `${FRAME.radius}`, 'pointer-events': 'none' })) r.setAttribute(k, v);
      world.appendChild(r);
    }
    for (const [k, v] of Object.entries({ x: a.x, y: a.y, width: a.w, height: a.h })) r.setAttribute(k, `${v}`);
  }

  // ------------------------------------------------------------ Nodes carried

  /**
   * The Nodes boundary [key] is round are about to be carried together: those in sight are selected (selecting a hidden
   * one would show it, and move the map under the pointer). The first of them, and all that go; null when it is gone. A free frame is
   * lifted itself ([all] null), with the others when it is selected with them: the drag knows what is in it (space/nodedrag.ts).
   */
  carry(key: string): { first: string; all: readonly string[] | null } | null {
    const f = this.find(key);
    if (!f) return null;
    this.view.host.finishEditing?.(true);
    if (f.free) return { first: key, all: null };
    const seen = f.pieces.flatMap((p) => p.ids);
    this.view.host.selectedIds = seen;
    return { first: seen[0], all: f.ids };
  }

  /** The boundaries round children of [parent] that map point [p] is in: their keys, and the piece to light up (the innermost). */
  around(parent: string, p: Pt): { keys: Set<string>; piece: FramePiece | null } {
    const frames = this.view.laid().frames, keys = framesAt(frames, parent, p);
    const inner = frames.filter((f) => keys.has(f.key)).pop();
    const has = (a: FramePiece): boolean => p.x >= a.x && p.x <= a.x + a.w && p.y >= a.y && p.y <= a.y + a.h;
    return { keys, piece: inner?.pieces.find(has) ?? null };
  }

  /** Another file, or none: nothing of the last one is kept. */
  reset(): void {
    this.key = null;
    this.pull = null;
    this.view.free?.reset();
  }
}
