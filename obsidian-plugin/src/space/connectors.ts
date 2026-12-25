// The lines between two things, worked by hand (docs/design/connectors.md, C3 and C4): pulled from the dot under the
// selected thing, or made by a press on the other one (Connect to…); the selected line, its words typed over it, its ends
// pulled to something else, its middle pulled to bend it, its arrows and colour, and taking it away. Each change is one
// undo step. What a line is in the file is src/connectors.ts,
// where it runs src/connectorpath.ts, its element space/connectordraw.ts; the gestures (space/gestures.ts) say when a
// press is on one.
//
// A line is selected on its own, as a Boundary is: while one is, no Node and no Boundary is. The dot, the ends to pull,
// the handle in the middle and the line in the hand lie over the map in a layer of their own (tools), which a redraw of
// the map does not touch.

import { type End } from '../connectorends';
import { LINE, type Way, bendAt, pointOn } from '../connectorpath';
import { type Arrows, addLine, arrowLine, attachLine, bendLine, chosenLook, colourLine, endsIn, lineBetween, namedLines, placesOf, removeLine, wordLine } from '../connectors';
import { randomId } from '../core/ids';
import { MIN_ZOOM } from '../fold';
import type { Box } from '../layout';
import { roundsOf } from '../spans';
import type { Area, Pt } from '../treeframes';
import type { ViewHost } from '../viewhost';
import { type RawSheet, findTopic } from '../xmind';
import type { Boundaries } from './boundaries';
import { openNameBox } from './cardeditor';
import { type ConnectorMark, SELECTED, drawConnector } from './connectordraw';
import type { ConnectorLayer, LaidConnector } from './connectorlayer';
import { hiddenRect, hiddenShown } from './hidemark';
import type { Viewport } from './viewport';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** How near (px on screen) a line has to be to be touched: a finger has 44 px in all. */
const NEAR = { mouse: 6, touch: 22 };
/** The dot under a thing, in map px (it fits between two Nodes): from the thing to its middle, and half its size. */
export const DOT = { off: 7, r: 4.5 };
/** The round ends of the selected line, in px on screen. */
const END = { mouse: 5.5, touch: 8 };
/** A press slips this far before it pulls, and a line let go on empty space this near to where it began was a slip too, px on screen. */
const SLIP = { mouse: 3, touch: 8, note: 24 };

export type Grab = 'dot' | 'from' | 'to' | 'bend';

/** Half the size of the handle in the middle of the selected line, in px on screen. */
const HANDLE = 4.5;

/** What a press could connect to: a thing, or ([id] null) something no line can end at. */
interface Target { id: string | null; end: End | null }

export interface ConnectorsSurface {
  readonly host: ViewHost;
  /** Where the map is on screen. Read only here. */
  readonly viewport: Pick<Viewport, 'tx' | 'ty' | 'scale' | 'toWorld'>;
  /** The element the map fills: the text box of the words is put in it, and it takes the keys back. */
  readonly container: HTMLElement;
  /** What the map's drawing is in: the tools are laid over it. */
  svg(): SVGSVGElement;
  /** The size of the view in px; null while it has none. */
  viewSize(): { w: number; h: number } | null;
  /** The lines as laid out now. */
  layer(): ConnectorLayer;
  /** The box at view point [p]. */
  hit(p: Pt): Box | null;
  readonly boundaries: Pick<Boundaries, 'at' | 'select' | 'selected'>;
  mobile(): boolean;
  /** Something is typed, carried or resized, or lies over the map: no dot is shown. */
  busy(): boolean;
  /** Is a branch looked at alone (a new note would not be seen)? */
  looking(): boolean;
  /** A new note at view point [p], typed in at once, with a line to it from [from]. */
  newNote(p: Pt, from: string): void;
  /** Goes to Node [id] as a link does: what it is folded away in opens. */
  goTo(id: string): boolean;
  /** Draws the map again. [onlySelection]: only what is selected changed (I4). */
  render(onlySelection?: boolean): void;
  updateChrome(): void;
  /** Something is typed: a phone's keyboard must not cover it. */
  revealSoon(): void;
  notice(message: string): void;
}

/** Where the dot under a thing at [a] is; [mark]: the "✓ N" hanging there, which it makes room for. */
export function dotAt(a: Area, mark: Area | null = null, side = 1): Pt {
  const mid = a.x + a.w / 2, room = DOT.r + 3;
  const x = !mark ? mid : side < 0 ? Math.max(mid, mark.x + mark.w + room) : Math.min(mid, mark.x - room);
  return { x, y: a.y + a.h + DOT.off };
}

export class Connectors {
  private key: string | null = null;
  /** Where on the map the selected line was touched: its menu stands there, and the other end is the one further from it. */
  private touched: Pt | null = null;
  private typing: { key: string; text: string; box: ReturnType<typeof openNameBox> | null } | null = null;
  /** An end in the hand: [key]: of this line (null: a new one); [fixed]: the end that stays, [end] where that is. */
  private pull: {
    grab: Grab; key: string | null; fixed: string; end: End; start: Pt; at: Pt; moved: boolean; finger: boolean; target: Target | null;
    /** The middle is in the hand: on the map, where the press was, where the line's handle was and the middle between its things. */
    bend?: { pressed: Pt; held: Pt; between: Pt };
  } | null = null;
  /** Connect to…: the next press on a thing is the other end. [shield] keeps presses from what is in the things. */
  private pick: { from: string; at: Pt | null; shield: HTMLElement } | null = null;
  private tools: SVGGElement | null = null;
  /** What the tools were drawn from, so that they are only drawn again when they change. */
  private drawn = '';

  constructor(private readonly view: ConnectorsSurface) {}

  // ------------------------------------------------------------ what the drawing reads

  /** The line to draw as selected: none once something else is (every way to select something ends in a draw). */
  chosen(): string | null {
    if (this.key !== null && (this.view.host.selectedIds.length > 0 || this.view.boundaries.selected)) this.key = null;
    return this.key;
  }

  markOf(key: string): ConnectorMark {
    return this.pull?.key === key && this.pull.moved ? 'lifted' : this.typing?.key === key ? 'typed' : this.chosen() === key ? 'selected' : null;
  }

  // ------------------------------------------------------------ the selected one

  /** The selected line where it is drawn; null when none is, or it is not in sight. */
  get selected(): LaidConnector | null {
    const key = this.chosen();
    return key === null ? null : this.view.layer().laid.find((l) => l.connector.key === key) ?? null;
  }

  /** What line [key] of the file is between on the map (a note box or a door, for what is put away in it); null when there is none, or an end is not there. */
  endsOf(key: string): [string, string] | null {
    const l = this.sheet && namedLines(this.sheet).get(key);
    if (!l) return null;
    const place = placesOf(this.sheet!), from = place(l.end1Id), to = place(l.end2Id);
    return from !== null && to !== null ? [from, to] : null;
  }

  /** Selects line [key] where it is drawn and answers the middle of it; null when it is not drawn. */
  show(key: string): Pt | null {
    const l = this.view.layer().laid.find((x) => x.connector.key === key);
    if (!l) return null;
    const mid = pointOn(l.way, 0.5);
    this.select(key, mid);
    return mid;
  }

  /** So many lines of the file the selected one stands for (folded away, those between the same two things are drawn as one). */
  get count(): number { return this.selected?.connector.count ?? 0; }

  /** Selects line [key] and nothing else, or no line. [at]: where on the map it was touched. */
  select(key: string | null, at: Pt | null = null): void {
    if (key === null && this.key === null) return;
    if (key !== null) {
      this.view.host.selectedIds = [];
      this.view.host.multiMode = false;
      this.view.boundaries.select(null);
    }
    this.key = key;
    this.touched = at;
    this.view.render(true);
  }

  /** The line at map point [p] for a mouse or a finger. A Boundary's name comes before it, and so does any Node (the caller asks for those). */
  at(p: Pt, touch: boolean): string | null {
    const l = this.view.layer().at(p, (touch ? NEAR.touch : NEAR.mouse) / this.view.viewport.scale);
    if (!l) return null;
    const bound = this.view.boundaries.at(p, touch);
    return bound && bound.part !== 'edge' ? null : l.connector.key;
  }

  /** What key [k] does while a line is selected, or something to connect to is waited for; null when it is not for them. */
  keyOn(k: string): (() => void) | null {
    if (this.pick) return k === 'Escape' ? () => this.stop() : null;
    if (!this.selected) return null;
    if (k === 'Escape') return () => this.select(null);
    if (k === 'Delete' || k === 'Backspace') return () => this.remove();
    if (k === ' ' || k === 'F2') return () => this.rename();
    return null;
  }

  /** Where the phone's menu of the selected line stands, in px of the view: where it was touched, else the middle of what is in sight of it. */
  spot(): Pt | null {
    const l = this.selected, size = this.view.viewSize();
    if (!l || !size) return null;
    const seen = (p: Pt): Pt | null => { const s = this.screen(p); return s.x >= 0 && s.y >= 0 && s.x <= size.w && s.y <= size.h ? s : null; };
    const at = this.touched && seen(this.touched);
    if (at) return at;
    const all = Array.from({ length: 41 }, (_x, i) => seen(pointOn(l.way, i / 40))).filter((p) => p !== null);
    return all[all.length >> 1] ?? null;
  }

  // ------------------------------------------------------------ made, worded, taken away

  private get sheet(): RawSheet | null { return this.view.host.doc?.sheets[0] ?? null; }

  /** One undo step; none when [edit] says nothing changed. */
  private change(edit: (sheet: RawSheet) => boolean): boolean {
    const sheet = this.sheet;
    return !!sheet && this.view.host.change(() => (edit(sheet) ? '' : null), false, true);
  }

  /** Can a line start or end at [id]: is it a thing of its own in sight (no card in a board), and not a page's title? */
  private takes(id: string): boolean {
    const e = this.view.layer().end(id);
    return !!e && !e.inside;
  }

  /** What is selected, for connecting it: one thing or two; null when it is something else. [ids]: these instead. */
  among(ids: readonly string[] = this.chosenIds()): readonly string[] | null {
    return (ids.length === 1 || (ids.length === 2 && ids[0] !== ids[1])) && ids.every((id) => this.takes(id)) ? ids : null;
  }

  private chosenIds(): readonly string[] {
    const bound = this.view.boundaries.selected;
    return this.view.host.selectedIds.length > 0 ? this.view.host.selectedIds : bound ? [bound.key] : [];
  }

  /** Connects two things, or with one waits for the other. [ids]: what was selected when the menu opened. */
  start(ids?: readonly string[]): void {
    this.view.host.finishEditing?.(true);
    this.stop();
    const on = this.among(ids);
    if (!on) { this.view.notice('Select one or two things to connect first.'); return; }
    if (on.length === 2) { this.connect(on[0], on[1]); return; }
    this.view.host.multiMode = false;
    // (Over the map and under the bars: a press on a card or a link in a note is a press on the board or the note.)
    const shield = this.view.container.ownerDocument.createElement('div');
    shield.className = 'forma-connect-shield';
    Object.assign(shield.style, { position: 'absolute', inset: '0', zIndex: '4', cursor: 'crosshair' } as Partial<CSSStyleDeclaration>);
    this.view.container.appendChild(shield);
    this.pick = { from: on[0], at: null, shield };
    this.view.updateChrome();
  }

  /** Connects the two selected things, the one selected first to the other (the command). */
  startPair(): void {
    const on = this.among();
    if (on?.length === 2) this.start(on); else this.view.notice('Select two things to connect first.');
  }

  /** Is what to connect to waited for? */
  get picking(): boolean { return this.pick !== null; }

  /** Nothing is waited for any more. */
  stop(): void {
    if (!this.pick) return;
    this.pick.shield.remove();
    this.pick = null;
    this.view.updateChrome();
  }

  /** While waiting: a tap at view point [p]. On empty space it goes on waiting. */
  pickAt(p: Pt, touch: boolean): void {
    const from = this.pick?.from, t = this.targetAt(p, touch);
    if (from === undefined || !t || t.id === from) return;
    if (t.id === null) { this.view.notice('Cannot connect to that.'); return; }
    this.stop();
    this.connect(from, t.id);
  }

  /** While waiting: the mouse is at view point [p]. */
  hoverPick(p: Pt): void {
    if (!this.pick) return;
    this.pick.at = p;
    this.refresh();
  }

  /** A line from [a] to [b]; when there is one between them already, that one is selected. */
  private connect(a: string, b: string): void {
    const sheet = this.sheet;
    if (!sheet || a === b) return;
    const there = endsIn([sheet.rootTopic]);
    if (!there.has(a) || !there.has(b)) return;
    let key = lineBetween(sheet, a, b);
    if (key === null) {
      const id = key = randomId(26);
      this.change((s) => { addLine(s, a, b, id); return true; });
    }
    this.select(key);
  }

  /** Several lines are drawn as the selected one: what is done to one line waits until they are apart. */
  private several(): boolean {
    if (this.count <= 1) return false;
    this.view.notice(`${this.count} connectors are shown as one here. Unfold to change them.`);
    return true;
  }

  // ------------------------------------------------------------ its look (C4)

  /** What the menus tick of the selected line; null when none is selected. */
  look(): ReturnType<typeof chosenLook> | null {
    const l = this.selected, line = l && this.sheet ? namedLines(this.sheet).get(l.connector.key) : undefined;
    return line ? chosenLook(line) : null;
  }

  /** One undo step for [edit] on the selected line, which stays the selected one. */
  private restyle(edit: (sheet: RawSheet, key: string, id: () => string) => string | null): void {
    const key = this.selected?.connector.key;
    if (key === undefined || this.several()) return;
    this.change((s) => { const now = edit(s, key, () => randomId(26)); if (now !== null) this.key = now; return now !== null; });
  }

  arrows(arrows: Arrows): void { this.restyle((s, key, id) => arrowLine(s, key, arrows, id)); }

  /** [colour]: the number of a branch colour; null: grey. */
  colour(colour: number | null): void { this.restyle((s, key, id) => colourLine(s, key, colour, id)); }

  /** The selected line runs its own way again. */
  reshape(): void { this.restyle((s, key, id) => bendLine(s, key, null, id)); }

  /** Can the middle of the selected line [l] be pulled? Not while it is dashed: it then ends at something else than it is between. */
  private bendable(l: LaidConnector): boolean {
    return !this.view.mobile() && !l.connector.dashed && !this.typing && !this.view.busy();
  }

  /** Takes the selected line away; what it was between stays. */
  remove(): void {
    const key = this.selected?.connector.key;
    if (key === undefined || this.several()) return;
    this.key = null;
    this.change((s) => removeLine(s, key));
  }

  /** The words of the selected line are typed over it: Enter or a press elsewhere keeps them, Escape does not. */
  rename(): void {
    const key = this.selected?.connector.key, host = this.view.host;
    if (key === undefined || host.viewOnly || this.several()) return;
    host.finishEditing?.(true);
    const line = this.sheet && namedLines(this.sheet).get(key);
    if (!line) return;
    const typing: NonNullable<typeof this.typing> = { key, text: typeof line.title === 'string' ? line.title : '', box: null };
    this.typing = typing;
    this.view.render(true); // the words go from under the box
    typing.box = openNameBox(host, this.view.container, {
      initial: typing.text, className: 'forma-connector-words', hint: 'Text', label: 'Connector text', font: `600 ${LINE.size}px sans-serif`,
      at: () => this.wordsAt(),
      changed: (text) => { typing.text = text; typing.box?.place(); },
      closed: (words) => {
        this.typing = null;
        if (words !== null) this.change((s) => { const now = wordLine(s, key, words.replace(/\s+/g, ' '), () => randomId(26)); if (now !== null) this.key = now; return now !== null; });
        this.view.render(true);
      },
    });
    const { input, place } = typing.box;
    input.style.textAlign = 'center';
    place();
    input.focus({ preventScroll: true });
    input.select();
    this.view.updateChrome();
    this.view.revealSoon();
  }

  private wordsAt(): { x: number; y: number; w: number; h: number; scale: number; colour: string } | null {
    const l = this.typing && this.view.layer().laid.find((x) => x.connector.key === this.typing!.key);
    if (!l) return null;
    // Zoomed far out it stays large enough to read.
    const p = this.screen(l.way.words), scale = Math.max(0.8, this.view.viewport.scale), w = Math.max(90, this.view.layer().widthOf(this.typing!.text) + 24), h = LINE.word + 4;
    return { x: p.x - (w * scale) / 2, y: p.y - (h * scale) / 2, w, h, scale, colour: l.connector.colour ?? '' };
  }

  /** Are the words of a line being typed? */
  get naming(): boolean { return this.typing !== null; }

  /** Where the words being typed are in the window; null while none are. */
  typedAt(): DOMRect | null { return this.typing?.box?.input.getBoundingClientRect() ?? null; }

  /** Goes to what is at the end of the selected line that is further from where it was touched (else from the middle of the view). */
  goOther(): void {
    const l = this.selected, between = l && this.endsOf(l.connector.key), size = this.view.viewSize();
    if (!l || !between) return;
    const from = this.touched ?? this.view.viewport.toWorld({ x: (size?.w ?? 0) / 2, y: (size?.h ?? 0) / 2 }), far = (p: Pt): number => Math.hypot(p.x - from.x, p.y - from.y);
    const id = between[far(l.way.a) > far(l.way.b) ? 0 : 1], root = this.sheet!.rootTopic;
    if (findTopic(root, id)) { this.view.goTo(id); return; }
    // A Boundary: to its first Node, and then it is selected. The bracket of a summary (a file of XMind): to the summary's Node.
    const b = roundsOf(root).find((x) => x.entry.id === id);
    if (b?.topic) this.view.goTo(b.topic.id);
    else if (b && this.view.goTo(b.ids[0])) this.view.boundaries.select(b.key);
  }

  // ------------------------------------------------------------ pulled

  /** The one thing selected that shows a dot, and where; null when there is none (a phone has none). */
  private dot(): { id: string; end: End; at: Pt } | null {
    const v = this.view, ids = this.pick || this.pull || v.host.viewOnly || v.mobile() || v.host.multiMode || v.viewport.scale < MIN_ZOOM || v.busy() ? [] : this.chosenIds();
    const end = ids.length === 1 ? v.layer().end(ids[0]) : null;
    if (!end || end.inside) return null;
    const b = end.box, mark = b && hiddenShown(b, v.viewport.scale) ? hiddenRect(b, b.hiddenHere!) : null;
    return { id: ids[0], end, at: dotAt(end.areas[0], mark, b?.side) };
  }

  /**
   * What a press at map point [p] takes in the hand: the dot, an end of the selected line, or (a mouse) the line itself, to
   * bend it. [over]: the box there, which comes first but for the drawn circle of an end.
   */
  grabAt(p: Pt, finger: boolean, over: Box | null): Grab | null {
    const scale = this.view.viewport.scale, l = this.selected, far = (q: Pt): number => Math.hypot(p.x - q.x, p.y - q.y);
    if (l) {
      if (l.connector.count > 1 || this.typing || this.view.busy()) return null;
      const r = (finger ? END.touch : END.mouse) / scale, reach = over ? r : (finger ? NEAR.touch : END.mouse + 2) / scale;
      const a = far(l.way.a), b = far(l.way.b);
      if (Math.min(a, b) <= reach) return a < b ? 'from' : 'to';
      return !finger && !over && this.bendable(l) && this.at(p, false) === l.connector.key ? 'bend' : null;
    }
    if (finger) return null;
    const d = this.dot();
    return d && (!over || over.id === d.id) && far(d.at) <= DOT.r + 1 / scale ? 'dot' : null;
  }

  /** Is an end in the hand? */
  get pulling(): boolean { return this.pull !== null; }
  /** Has it left where it was pressed? */
  get carrying(): boolean { return !!this.pull?.moved; }
  /** Is the middle of a line pressed and not pulled yet (let go now, it was a click on the line)? */
  get pressed(): boolean { return this.pull?.grab === 'bend' && !this.pull.moved; }

  /** A press at view point [p] on [grab]: the end follows the pointer. */
  startPull(grab: Grab, p: Pt, finger: boolean): void {
    const l = this.selected, d = grab === 'dot' ? this.dot() : null;
    const between = l && this.endsOf(l.connector.key);
    const rest = { grab, start: p, at: p, moved: false, finger, target: null };
    if (grab === 'bend') {
      if (l && between) this.pull = {
        ...rest, key: l.connector.key, fixed: between[0], end: l.connector.from,
        bend: { pressed: this.view.viewport.toWorld(p), held: this.handleOf(l), between: bendAt(l.connector.from, l.connector.to, { x: 0, y: 0 }) },
      };
    } else if (d) this.pull = { ...rest, key: null, fixed: d.id, end: d.end };
    else if (l && between) this.pull = { ...rest, key: l.connector.key, fixed: between[grab === 'from' ? 1 : 0], end: grab === 'from' ? l.connector.to : l.connector.from };
    this.view.updateChrome();
  }

  /** The pointer is at view point [p]. */
  movePull(p: Pt): void {
    const d = this.pull;
    if (!d) return;
    const first = !d.moved;
    if (first && Math.hypot(p.x - d.start.x, p.y - d.start.y) <= (d.finger ? SLIP.touch : SLIP.mouse)) return;
    d.moved = true;
    d.at = p;
    if (d.bend) { if (first) this.view.render(true); this.refresh(); return; }
    // (What the end that stays is drawn to, folded away in there, is no other thing: the line would have no length.)
    const t = this.targetAt(p, true);
    d.target = t && t.id === d.end.id ? { id: d.fixed, end: t.end } : t;
    if (first && d.key !== null) this.view.render(true); // the line it was fades
    this.refresh();
  }

  /** Lets go: connected to what is there. On empty space the dot makes a note there and connects it; an end goes back. ([commit] false: nothing changes.) */
  endPull(commit: boolean): void {
    const d = this.pull;
    if (!d) return;
    this.pull = null;
    if (commit && d.moved) this.drop(d);
    if (d.key !== null) this.view.render(true);
    this.view.updateChrome();
  }

  /** Where the handle of line [l] is on the map: the point a bent one goes through, else its half way. */
  private handleOf(l: LaidConnector): Pt {
    const c = l.connector;
    return c.bend && !c.dashed ? bendAt(c.from, c.to, c.bend) : pointOn(l.way, 0.5);
  }

  /** The bend the handle in the hand stands for: it moves as far as the pointer did. */
  private bendNow(d: { at: Pt; bend?: { pressed: Pt; held: Pt; between: Pt } }): Pt {
    const { pressed, held, between } = d.bend!, p = this.view.viewport.toWorld(d.at);
    return { x: held.x + p.x - pressed.x - between.x, y: held.y + p.y - pressed.y - between.y };
  }

  private drop(d: NonNullable<typeof this.pull>): void {
    if (d.bend) {
      const key = d.key!, bend = this.bendNow(d);
      this.change((s) => { const now = bendLine(s, key, bend, () => randomId(26)); if (now !== null) this.key = now; return now !== null; });
      return;
    }
    const id = d.target?.id, sheet = this.sheet;
    if (!sheet || !endsIn([sheet.rootTopic]).has(d.fixed)) return; // (gone with a sync meanwhile)
    if (d.key === null) {
      if (id) this.connect(d.fixed, id);
      else if (!d.target && Math.hypot(d.at.x - d.start.x, d.at.y - d.start.y) >= SLIP.note) {
        if (this.view.looking()) this.view.notice('Show all branches first.'); else this.view.newNote(d.at, d.fixed);
      }
      return;
    }
    const l = this.view.layer().laid.find((x) => x.connector.key === d.key), end = d.grab as 'from' | 'to', key = d.key;
    // (Back on what it is drawn to: also when it ends at something folded away in there.)
    if (!id || !l || id === d.fixed || id === l.connector[end].id) return;
    if (lineBetween(sheet, d.fixed, id, key) !== null) { this.view.notice('They are connected already.'); return; }
    this.change((s) => { const now = attachLine(s, key, end, id, () => randomId(26)); if (now !== null) this.key = now; return now !== null; });
    this.touched = null;
  }

  /** What is at view point [p] to connect to; null: empty space. */
  private targetAt(p: Pt, wide: boolean): Target | null {
    const box = this.view.hit(p), bound = box ? null : this.view.boundaries.at(this.view.viewport.toWorld(p), wide);
    const id = box?.id ?? bound?.frame.sum?.id ?? bound?.frame.key;
    if (id === undefined) return null;
    const end = this.view.layer().end(id);
    return end && !end.inside ? { id, end } : { id: null, end: null };
  }

  // ------------------------------------------------------------ what lies over the map

  private screen(p: Pt): Pt {
    const { tx, ty, scale } = this.view.viewport;
    return { x: tx + p.x * scale, y: ty + p.y * scale };
  }

  /** The dot, the round ends, the line in the hand: drawn again when the map moved or something was selected (the bars' update). */
  refresh(): void {
    // A line that is not there any more (folded away, hidden, undone) is let go of, or it would come back selected.
    if (this.key !== null && !this.pull && !this.typing && !this.selected) this.key = null;
    if (this.pick && this.sheet && !endsIn([this.sheet.rootTopic]).has(this.pick.from)) { this.stop(); return; } // (undone, or gone with a sync)
    const { tx, ty, scale } = this.view.viewport;
    const bending = this.pull?.moved && this.pull.bend ? this.pull : null;
    const hand = bending ? null : this.pull?.moved ? this.pull : this.pick?.at ? this.fromPick(this.pick.from, this.pick.at) : null;
    const l = hand || this.pull ? null : this.selected, dot = this.dot();
    const way = hand && hand.target?.id !== hand.fixed ? this.inHand(hand) : null;
    const was = bending && this.view.layer().laid.find((x) => x.connector.key === bending.key);
    const bent = was ? this.view.layer().bent(was, this.bendNow(bending!)) : null;
    // (With words on it, they are in the middle: no handle over them.)
    const middle = l && l.connector.count === 1 && l.words === '' && this.bendable(l) ? this.screen(this.handleOf(l)) : null;
    const lit = hand?.target?.id && hand.target.id !== hand.fixed ? hand.target.end!.areas : [];
    const ends = l && l.connector.count === 1 && !this.typing && !this.view.busy() ? [l.way.a, l.way.b].map((p) => this.screen(p)) : [];
    const key = JSON.stringify([way, lit, ends, dot && this.screen(dot.at), bent, middle, way || lit.length || dot || bent ? [tx, ty, scale] : 0]);
    if (key === this.drawn && (this.tools?.isConnected || key === EMPTY)) return;
    this.drawn = key;
    this.tools?.remove();
    this.tools = null;
    if (!way && !bent && !middle && lit.length + ends.length === 0 && !dot) return;
    const svg = this.view.svg(), page = svg.ownerDocument;
    const add = (to: Element, name: string, attrs: Record<string, string | number>): SVGElement => {
      const el = page.createElementNS(SVG_NS, name) as SVGElement;
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, `${v}`);
      return to.appendChild(el);
    };
    const g = this.tools = add(svg, 'g', { class: 'forma-connector-tools', 'pointer-events': 'none' }) as SVGGElement;
    const map = add(g, 'g', { transform: `translate(${tx},${ty}) scale(${scale})` });
    for (const a of lit) add(map, 'rect', { class: 'forma-connect-target', x: a.x - 3, y: a.y - 3, width: a.w + 6, height: a.h + 6, rx: 8, fill: SELECTED, 'fill-opacity': 0.12, stroke: SELECTED, 'stroke-width': 2 });
    if (way) map.appendChild(drawConnector(page, { key: 'hand', way, words: '', wide: 0, arrows: [false, true], dashed: true, colour: SELECTED, faded: false, selected: false }));
    if (bent) map.appendChild(drawConnector(page, { ...bent, key: 'hand' }));
    if (middle) add(g, 'rect', { class: 'forma-connector-bend', x: middle.x - HANDLE, y: middle.y - HANDLE, width: 2 * HANDLE, height: 2 * HANDLE, rx: 2, fill: '#fff', stroke: SELECTED, 'stroke-width': 2 });
    if (dot) add(map, 'circle', { class: 'forma-connect-dot', cx: dot.at.x, cy: dot.at.y, r: DOT.r, fill: SELECTED });
    for (const p of ends) add(g, 'circle', { class: 'forma-connector-end', cx: p.x, cy: p.y, r: this.view.mobile() ? END.touch : END.mouse, fill: '#fff', stroke: SELECTED, 'stroke-width': 2 });
  }

  /** Waiting for a press, the mouse shows what it would be. */
  private fromPick(from: string, at: Pt): { grab: Grab; fixed: string; end: End; at: Pt; target: Target | null } | null {
    const end = this.view.layer().end(from);
    return end && { grab: 'dot', fixed: from, end, at, target: this.targetAt(at, false) };
  }

  /** The way of the line in the hand, to what is lit up or to the pointer. */
  private inHand(d: { grab: Grab; end: End; at: Pt; target: Target | null }): Way | null {
    const p = this.view.viewport.toWorld(d.at), there = d.target?.end ?? { id: '', areas: [{ ...p, w: 0, h: 0 }], inside: false };
    if (!d.target?.end && d.end.areas.some((a) => p.x >= a.x && p.x <= a.x + a.w && p.y >= a.y && p.y <= a.y + a.h)) return null;
    return d.grab === 'from' ? this.view.layer().wayBetween(there, d.end) : this.view.layer().wayBetween(d.end, there);
  }

  /** Another file, or none: nothing of the last one is kept. */
  reset(): void {
    this.key = null;
    this.touched = null;
    this.pull = null;
    this.stop();
    this.tools?.remove();
    this.tools = null;
    this.drawn = '';
  }
}

/** The tools' key with nothing to draw. */
const EMPTY = JSON.stringify([null, [], [], null, null, null, 0]);
