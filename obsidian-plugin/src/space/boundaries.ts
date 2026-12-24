// Boundaries on the map, worked by hand (docs/design/boundary-summary.md, B2): the selected one, making one round the
// selected Nodes, its name typed in a small text box over it, its ends pulled, and taking it away. Each change is one
// undo step. The rules of what a boundary is round are src/spans.ts, where it is drawn src/treeframes.ts, its element
// space/framedraw.ts; the gestures (space/gestures.ts) say when a press is on one and carry its Nodes.
//
// A boundary is selected on its own, apart from the Nodes: while one is, no Node is, so nothing done to the selected
// Nodes reaches what is inside it. The bracket of a summary (B3) is no such thing: its Node is what is selected, named
// and deleted, as any Node is; here a summary is made, and its bracket's ends are pulled while its Node is selected.

import type { Box } from '../layout';
import { randomId } from '../core/ids';
import { addBoundaries, addSummaries, boundTo, boundariesOf, canBound, nameBoundary, removeBoundary, roundsOf } from '../spans';
import { type FrameHandle, type FrameHit, type FramesLaid, type FramePiece, type Pt, type TreeFrame, FRAME, frameHit, framesAt, nameArea, pulledTo } from '../treeframes';
import { openNameBox } from './cardeditor';
import type { RawTopic } from '../xmind';
import type { ViewHost } from '../viewhost';
import type { Viewport } from './viewport';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** How near (px on screen) an edge has to be to be touched, with a mouse and with a finger; a finger's name and handles are at least 44 px. */
const NEAR = { mouse: 5, touch: 14, least: 44 };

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

export class Boundaries {
  private key: string | null = null;
  /** The one whose name is being typed, and its text so far. */
  private typing: { key: string; text: string; box: ReturnType<typeof openNameBox> | null } | null = null;
  /** An end being pulled: what was drawn when it began, and the child it is at now. */
  private pull: { frame: TreeFrame; handle: FrameHandle; boxes: readonly Box[]; laid: FramesLaid; /** From the pointer to the end's edge, in map px. */ off: number; id: string | null } | null = null;

  constructor(private readonly view: BoundariesSurface) {}

  // ------------------------------------------------------------ what the drawing reads

  /** The one to draw as selected: none once a Node is (every way to select a Node ends in a draw). */
  chosen(): string | null {
    if (this.view.host.selectedIds.length > 0) this.key = null;
    return this.key ?? this.bracket();
  }

  /** The bracket of the summary whose Node is selected alone (its ends can be pulled), or null. */
  private bracket(): string | null {
    const ids = this.view.host.selectedIds;
    return ids.length === 1 ? this.view.laid().frames.find((f) => f.sum?.id === ids[0])?.key ?? null : null;
  }

  /** The one whose name is being typed and its text so far: it is laid out with it. */
  get naming(): { key: string; text: string } | null { return this.typing; }

  /** The Node looked at alone: the boundary round it is not drawn. */
  lookedAt(): string | null { return this.view.lookedAt(); }

  // ------------------------------------------------------------ the selected one

  /** The selected boundary as drawn, or null. */
  get selected(): TreeFrame | null {
    return this.view.host.selectedIds.length > 0 || this.key === null ? null : this.find(this.key);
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

  /** Selects boundary [key] (and no Node), or none. The key of a summary's bracket selects the summary's Node. */
  select(key: string | null): void {
    if (key === null && this.key === null) return;
    const sum = key === null ? undefined : this.find(key)?.sum;
    if (sum) {
      this.key = null;
      this.view.host.selected = sum.id;
      this.view.render(true);
      return;
    }
    this.key = key;
    if (key !== null) this.view.host.selectedIds = [];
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
    if (k === 'Escape') return () => this.select(null);
    if (k === 'Delete' || k === 'Backspace') return () => this.remove();
    if (k === ' ' || k === 'F2') return () => this.rename();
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

  /** A boundary round the selected Nodes, one for each stretch of neighbours, and the first one's name to type. */
  make(): void {
    const on = this.about(), host = this.view.host;
    if (!on) return;
    const { root, ids, drawn } = on;
    let keys: string[] = [];
    host.multiMode = false;
    host.change(() => {
      const had = boundariesOf(root).length;
      keys = addBoundaries(root, ids, () => randomId(26), (id) => !drawn.has(id));
      return boundariesOf(root).length > had ? '' : null;
    });
    this.select(keys[0]);
    this.rename();
  }

  /** Takes the selected boundary away; its Nodes stay. */
  remove(): void {
    const f = this.selected;
    if (!f) return;
    this.key = null;
    this.change((root) => removeBoundary(root, f.key));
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
    if (!f) return;
    host.finishEditing?.(true);
    const root = this.root;
    const b = root && boundariesOf(root).find((x) => x.key === f.key);
    if (!b) return;
    const typing: NonNullable<typeof this.typing> = { key: f.key, text: typeof b.entry.title === 'string' ? b.entry.title : '', box: null };
    this.typing = typing;
    this.view.render(); // room for the name
    typing.box = openNameBox(host, this.view.container, {
      initial: typing.text, className: 'forma-boundary-name', hint: 'Name', label: 'Boundary name', font: `600 ${FRAME.size}px sans-serif`,
      at: () => this.nameAt(),
      changed: (text) => { typing.text = text; this.view.render(); },
      closed: (name) => {
        this.typing = null;
        if (name !== null) this.change((root) => nameBoundary(root, f.key, name));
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
    return { x: tx + (at.x - 3) * scale, y: ty + at.y * scale, w: Math.max(90, f.nameW + 24), h: FRAME.name, scale: Math.max(0.8, scale), colour: (first && this.view.colourOf(first)) ?? '' };
  }

  /** Where the name being typed is in the window, for keeping it clear of a phone's keyboard; null while none is. */
  typedAt(): DOMRect | null { return this.typing?.box?.input.getBoundingClientRect() ?? null; }

  // ------------------------------------------------------------ an end pulled

  /** Is an end being pulled? */
  get pulling(): boolean { return this.pull !== null; }

  /** A press at view point [p] on [handle] of [frame]: its end follows the pointer. The map stays as it was drawn until it is let go. */
  startPull(frame: TreeFrame, handle: FrameHandle, p: Pt): void {
    this.view.host.finishEditing?.(true);
    this.pull = { frame, handle, boxes: this.view.boxes(), laid: this.view.laid(), off: handle.y - this.view.viewport.toWorld(p).y, id: null };
    this.view.cursor('ns-resize');
    this.view.updateChrome();
  }

  /** The pointer is at view point [p]: the outline shows what the boundary would be round. */
  movePull(p: Pt): void {
    const d = this.pull;
    if (!d) return;
    const to = pulledTo(d.frame, d.handle, this.view.viewport.toWorld(p).y + d.off, d.boxes, d.laid.reach);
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
   * one would show it, and move the map under the pointer). The first of them, and all that go; null when it is gone.
   */
  carry(key: string): { first: string; all: readonly string[] } | null {
    const f = this.find(key);
    if (!f) return null;
    this.view.host.finishEditing?.(true);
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
  }
}
