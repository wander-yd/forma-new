// The map screen as a Pitch shows it (docs/design/pitch-mode.md): one step at a time instead of the whole map. It says what
// the steps are (src/pitch/steps.ts, with the sizes of the real layout), shows one, and says what is under a click. Only on
// a screen whose shell hands over the space (ScreenShell.staged); when to plan, what step, where on the screen it goes and
// what a click does are src/pitch/. Part of the map screen (src/mapscreen.ts).
import { playUnder } from '../mapview/playerlayer';
import { FLOATING_ID, FLOATING_LABEL } from '../floating';
import { hitFoldButton } from '../fold';
import { foldedOver, isFreeFrame } from '../frame';
import { isInPlaceView } from '../board/display';
import { NOTE } from '../layout';
import { plainTitle } from '../note/words';
import { labelOf } from '../outline/rows';
import { type PitchInput, type PitchScreen, type PitchStep, pitchInto, pitchSteps } from '../pitch/steps';
import { coloursAmong } from '../space/branchcolours';
import { onDoor } from '../space/doormark';
import { linkUnder, ownerUnder } from '../space/links';
import { onMark } from '../space/notemark';
import { PitchLayout, type ShownStep, type StepLaid } from '../space/pitchlayout';
import { branchLabel } from '../space/tabname';
import type { Pan, Rect } from '../space/viewport';
import { boundariesOf } from '../spans';
import { type RawTopic, detachedOf, findTopic, indexTopics, isFolded } from '../xmind';
import type { ScreenParts } from './parts';

/** Something in a step that a click is for. */
export type PitchHit =
  /** The number of what is folded or comes later, or the mark of a door. */
  | { do: 'fold' | 'later' | 'door'; id: string }
  /** A link in the text of [from]. */
  | { do: 'link'; href: string; from?: string }
  /** A video's ▶, or the card of a sound. */
  | { do: 'play'; card: HTMLElement }
  /** The mark of a Node's note. */
  | { do: 'note'; id: string }
  /** A page of a PDF, of Node [id]. */
  | { do: 'page'; id: string; el: HTMLElement };

export class ScreenStage {
  constructor(private readonly s: Pick<ScreenParts, 'contentEl' | 'display' | 'doorJoin' | 'drawing' | 'freeFiles' | 'gestures' | 'host' | 'links' | 'measuring' | 'noteFiles' | 'notes' | 'objects' | 'pdfBar' | 'pdfNotes' | 'playCard' | 'players' | 'preview' | 'render' | 'scale' | 'shell' | 'store' | 'svg' | 'viewport'>) {}

  /** Is this the screen of a Pitch? */
  get on(): boolean { return this.s.shell.staged !== undefined; }

  /** Runs when the space or something in it (a picture that came in) has to be drawn again: its steps may be others now. */
  stale: () => void = () => {};
  /** A link in the open note window was clicked. */
  link: (href: string, from?: string, note?: boolean) => void = () => {};

  private layout: PitchLayout | null = null;
  private input: PitchInput | null = null;
  /** The steps as they were laid out to be measured, by their tree. */
  private laid = new Map<RawTopic, StepLaid>();
  private now: ShownStep | null = null;
  private shown: PitchStep | null = null;
  /** Where on the screen it is. */
  private at: Rect = { x: 0, y: 0, w: 0, h: 0 };
  /** The Node whose PDF was clicked, in this step. */
  private picked: string | null = null;
  private drawing = false;
  private colours: (id: string) => string = () => '';

  /** What is drawn. */
  get step(): ShownStep | null { return this.now; }

  private get root(): RawTopic | null { return this.s.host.doc?.sheets[0].rootTopic ?? null; }

  /** A draw was asked for; does the screen draw? Not on its own: what is shown is told by [show]. */
  draws(): boolean {
    if (!this.on || this.drawing) return true;
    this.stale();
    return false;
  }

  /** The space is read again: it changed in the tab it is pitched from. ([stale] runs.) */
  refresh(): void { if (this.s.shell.staged) this.s.store?.reload(this.s.shell.staged.doc()); }

  /** The map was loaded: its boards and Gantts are opened, folded and scrolled as in the tab it is pitched from; every .md is there whole. */
  loaded(): void {
    const tab = this.s.shell.staged;
    if (!tab) return;
    this.s.objects.showAs(tab.shownAs);
    this.s.noteFiles.allWhole = true;
  }

  /** The steps from [from] (absent: the whole space), with what Hide Done and the filters of the tab hide left out; [right]: every main branch on the right. */
  plan(from: string | undefined, screen: PitchScreen, right = false): PitchStep[] {
    const root = this.root, tab = this.s.shell.staged;
    if (!root || !tab) return [];
    const { display } = this.s;
    display.take(tab.look, tab.byHand);
    const hid = display.hide(root, root, from === undefined ? [] : [from], this.s.doorJoin.hungOf(this.s.host.doc?.sheets[0]) ?? undefined, (t) => this.s.objects.closedNow(t));
    const tree = hid?.tree ?? root, layout = this.layout = new PitchLayout(this.s, root, tree, hid ?? undefined), { all } = layout;
    this.colours = coloursAmong(tree, tab.alone ? root : tree);
    const laid = this.laid = new Map<RawTopic, StepLaid>();
    const layOf = (view: RawTopic): StepLaid => { let one = laid.get(view); if (!one) laid.set(view, one = view === tree ? all : layout.lay(view)); return one; };
    this.input = {
      root, tree, gone: hid?.behindFolds(), from, screen, right,
      size: (view, ids) => layout.extent(layOf(view), new Set(ids)) ?? { w: 0, h: 0 },
      area: (id) => PitchLayout.area(all, id),
      home: (id) => all.free.things.get(id)?.home,
      columns: (id) => this.s.objects.columns(id),
      breaks: (id) => this.breaks(all, id),
    };
    return this.keeping(() => pitchSteps(this.input!));
  }

  /** The steps of a fold clicked in the last [plan] (pitch/steps.ts pitchInto). */
  into(opened: readonly string[]): PitchStep[] { return this.input ? this.keeping(() => pitchInto(this.input!, opened)) : []; }

  /** [make]s steps; what was laid out only to choose them is dropped. */
  private keeping(make: () => PitchStep[]): PitchStep[] {
    const before = new Set(this.laid.keys()), steps = make(), used = new Set(steps.map((s) => s.view));
    for (const view of this.laid.keys()) if (!used.has(view) && !before.has(view)) this.laid.delete(view);
    return steps;
  }

  /** Between which lines note box [id] can be cut, in px of the map from its top: before each block, and between the lines of a long one. */
  private breaks(all: StepLaid, id: string): number[] {
    const b = all.boxes.find((x) => x.id === id);
    if (b?.noteText === undefined) return [];
    return this.s.notes.lineSpans(b.noteText, Math.max(0, b.w - 2 * NOTE.padX), b.doc?.file).flatMap((s) =>
      Array.from({ length: s.lines }, (_, i) => NOTE.padY + s.y + i * s.h));
  }

  /**
   * Shows [step], of the last [plan]: [place] says where the rectangle it takes up on the map goes on the screen, and what of the screen it is cut to ([clip], CSS).
   * Of its items the first [count] are drawn (all when left out); it is placed by all of them, so nothing moves as they come.
   */
  show(step: PitchStep, place: (at: Rect) => { pan: Pan; clip: string }, count = step.items.length): void {
    const { layout } = this;
    if (!layout) return;
    const laid = this.laid.get(step.view) ?? layout.lay(step.view), ids = new Set([...step.head, ...step.items.flat()]);
    let at = layout.extent(laid, ids, !step.part);
    if (at && step.part) at = { x: at.x + step.part.x, y: at.y + step.part.y, w: step.part.w, h: step.part.h };
    if (!at) return;
    const was = this.shown;
    if (was?.at !== step.at || was.turn !== step.turn) this.leave();
    this.shown = step;
    const { pan, clip } = place(at);
    this.at = { x: at.x * pan.scale + pan.tx, y: at.y * pan.scale + pan.ty, w: at.w * pan.scale, h: at.h * pan.scale };
    this.s.svg.style.clipPath = clip;
    const drawn = count < step.items.length ? new Set([...step.head, ...step.items.slice(0, count).flat()]) : ids;
    // (A summary's bracket waits for its Node.)
    const framed = layout.frames(laid, drawn), frames = drawn === ids ? framed : { ...framed, frames: framed.frames.filter((f) => !f.sum || drawn.has(f.sum.id)) };
    this.now = { laid, ids: drawn, frames, sight: layout.sight(laid, drawn, frames), colours: this.colours, pan };
    this.drawing = true;
    try { this.s.render(); } finally { this.drawing = false; }
    this.s.pdfBar.update();
  }

  /** What was opened over the step goes: a player, the note window, the bar of a PDF. */
  leave(): void {
    this.s.players.close();
    this.s.preview.close('moved');
    this.picked = null;
    this.shown = null;
  }

  /** The Node whose PDF has the bar with its pages: the one clicked, else the one the step is about. */
  get page(): string | null {
    const id = this.picked ?? this.shown?.at ?? null;
    return id !== null && this.now?.ids.has(id) ? id : null;
  }

  /** Is some of [r] (px of the screen) in the part that is shown? */
  sees(r: Rect): boolean {
    const { at } = this;
    return Math.min(r.x + r.w, at.x + at.w) - Math.max(r.x, at.x) > 4 && Math.min(r.y + r.h, at.y + at.h) - Math.max(r.y, at.y) > 4;
  }

  // ------------------------------------------------------------ what a click is for

  /** What of the step is at a point of the window; null: nothing that opens. */
  under(e: { clientX: number; clientY: number }): PitchHit | null {
    const step = this.shown, root = this.root, { now, layout } = this;
    if (!step || !now || !layout || !root) return null;
    // (The lowest one asked for lies under a cover: the elements at the point are gone through.)
    const target = this.s.svg.ownerDocument.elementsFromPoint(e.clientX, e.clientY).find((el) => this.s.svg.contains(el)) ?? null;
    if (!target) return null; // (outside the part that is shown)
    const p = this.s.viewport.toWorld(this.s.gestures.local(e)), boxes = this.s.drawing.boxes;
    const number = hitFoldButton(boxes, [], this.s.scale, p.x, p.y), stop = number === null ? undefined : step.stops.find((s) => s.id === number && s.kind !== 'door');
    if (stop) return { do: stop.kind, id: stop.id };
    for (const s of step.stops) {
      if (s.kind !== 'fold' || !isFreeFrame(findTopic(root, s.id) ?? { id: '' })) continue;
      const bar = PitchLayout.area(now.laid, s.id);
      if (bar && p.x >= bar.x && p.x <= bar.x + bar.w && p.y >= bar.y && p.y <= bar.y + bar.h) return { do: 'fold', id: s.id };
    }
    const door = boxes.find((b) => onDoor(b, p.x, p.y));
    if (door) return { do: 'door', id: door.id };
    const href = linkUnder(target), owner = ownerUnder(target) ?? undefined;
    if (href !== null) return { do: 'link', href, from: owner };
    // (The card of a free file hears no press itself: its Node does.)
    const card = playUnder(target) ?? (owner === undefined ? null : this.s.svg.querySelector<HTMLElement>(`g[data-id="${CSS.escape(owner)}"] .fn-card[data-fid][data-play]`));
    if (card) return { do: 'play', card };
    const icon = target.closest<HTMLElement>('[data-note-icon]')?.dataset.noteIcon ?? boxes.find((b) => onMark(b, p.x, p.y))?.id;
    if (icon) return { do: 'note', id: icon };
    const page = target.closest<HTMLElement>('.fn-pdf');
    if (owner !== undefined && (page || this.s.freeFiles.pageBar(owner))) return { do: 'page', id: owner, el: page ?? this.s.contentEl };
    return null;
  }

  /** How much larger the note window is than on a map: its words can be read as those of a step can. 1 on a map. */
  get enlarged(): number { return this.on && this.input ? Math.max(1, this.input.screen.least / NOTE.size) : 1; }

  /** Is the note window open? */
  get reading(): boolean { return this.s.preview.isOpen; }
  closeNote(): void { this.s.preview.close('moved'); }
  /** Opens the note of Node [id] in its window: to read. */
  openNote(id: string): void { this.s.preview.edit(id); }

  /** Plays it; a look-only screen asks for its file first. */
  play(card: HTMLElement): void { this.s.playCard(card); }

  /** The bar with its pages goes to the PDF clicked. */
  pickPage(id: string, el: HTMLElement): void {
    this.picked = id;
    this.s.pdfNotes.press(el);
    this.s.pdfBar.update();
  }

  /** What is folded over Node [id], the outer one first, and what of the space shows it: itself, or the board it is on. */
  wayTo(id: string): { folds: string[]; at: string } {
    const root = this.root;
    if (!root) return { folds: [], at: id };
    const { topics, parents } = indexTopics(root), folds: string[] = [];
    let at = id;
    for (let up = parents.get(id)?.parent; up && up !== root; up = parents.get(up.id)?.parent) {
      if (isInPlaceView(root, up)) { at = up.id; folds.length = 0; }
      else if (isFolded(topics.get(up.id)!)) folds.unshift(up.id);
    }
    return { folds: [...foldedOver(root, id), ...folds], at };
  }

  /** Where a link leads (space/links.ts aim). */
  aim(href: string, from?: string, note?: boolean): ReturnType<ScreenParts['links']['aim']> { return this.s.links.aim(href, from, note); }

  /** Node [id] of the space. */
  topic(id: string): RawTopic | null { return this.root && findTopic(this.root, id); }

  /** What Node, thing or boundary [id] is called in a path. */
  name(id: string): string {
    const root = this.root;
    if (!root || id === FLOATING_ID) return FLOATING_LABEL;
    const t = findTopic(root, id);
    if (!t) { const title = boundariesOf(root).find((b) => b.key === id)?.entry.title; return (typeof title === 'string' && branchLabel(title)) || 'Boundary'; }
    const words = t === root ? plainTitle(t.title ?? '') : labelOf(t, detachedOf(root).includes(t));
    return branchLabel(words) || (t === root ? this.s.shell.file()?.name.replace(/\.[^.]*$/, '') ?? '' : 'Untitled');
  }
}
