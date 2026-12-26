// The map screen as a Pitch shows it (docs/design/pitch-mode.md): one step at a time instead of the whole map. It says what
// the steps are (src/pitch/steps.ts, with the sizes of the real layout) and shows one. Only on a screen whose shell hands
// over the space (ScreenShell.staged); when to plan, what step and where on the screen it goes are src/pitch/screen.ts.
// Part of the map screen (src/mapscreen.ts).
import { FLOATING_ID, FLOATING_LABEL } from '../floating';
import { plainTitle } from '../note/words';
import { labelOf } from '../outline/rows';
import { type PitchScreen, type PitchStep, pitchSteps } from '../pitch/steps';
import { coloursAmong } from '../space/branchcolours';
import { PitchLayout, type ShownStep, type StepLaid } from '../space/pitchlayout';
import { branchLabel } from '../space/tabname';
import type { Pan, Rect } from '../space/viewport';
import { boundariesOf } from '../spans';
import { type RawTopic, detachedOf, findTopic } from '../xmind';
import type { ScreenParts } from './parts';

export class ScreenStage {
  constructor(private readonly s: Pick<ScreenParts, 'display' | 'doorJoin' | 'host' | 'measuring' | 'noteFiles' | 'notes' | 'objects' | 'render' | 'shell' | 'store'>) {}

  /** Is this the screen of a Pitch? */
  get on(): boolean { return this.s.shell.staged !== undefined; }

  /** Runs when the space or something in it (a picture that came in) has to be drawn again: its steps may be others now. */
  stale: () => void = () => {};

  private layout: PitchLayout | null = null;
  /** The steps as they were laid out to be measured, by their tree. */
  private laid = new Map<RawTopic, StepLaid>();
  private now: ShownStep | null = null;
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

  /** The map was loaded: its boards, Gantts and long notes are opened, folded and scrolled as in the tab it is pitched from. */
  loaded(): void {
    const tab = this.s.shell.staged;
    if (!tab) return;
    this.s.objects.showAs(tab.shownAs);
    this.s.noteFiles.showWhole(tab.whole);
  }

  /** The steps from [from] (absent: the whole space), with what Hide Done and the filters of the tab hide left out. */
  plan(from: string | undefined, screen: PitchScreen): PitchStep[] {
    const root = this.root, tab = this.s.shell.staged;
    if (!root || !tab) return [];
    const { display } = this.s;
    display.take(tab.look, tab.byHand);
    const hid = display.hide(root, root, from === undefined ? [] : [from], this.s.doorJoin.hungOf(this.s.host.doc?.sheets[0]) ?? undefined, (t) => this.s.objects.closedNow(t));
    const tree = hid?.tree ?? root, layout = this.layout = new PitchLayout(this.s, root, tree, hid ?? undefined), { all } = layout;
    this.colours = coloursAmong(tree, tab.alone ? root : tree);
    const laid = this.laid = new Map<RawTopic, StepLaid>();
    const layOf = (view: RawTopic): StepLaid => { let one = laid.get(view); if (!one) laid.set(view, one = view === tree ? all : layout.lay(view)); return one; };
    const steps = pitchSteps({
      root, tree, gone: hid?.behindFolds(), from, screen,
      size: (view, ids) => layout.extent(layOf(view), new Set(ids)) ?? { w: 0, h: 0 },
      area: (id) => PitchLayout.area(all, id),
      home: (id) => all.free.things.get(id)?.home,
    });
    const used = new Set(steps.map((s) => s.view));
    for (const view of laid.keys()) if (!used.has(view)) laid.delete(view);
    return steps;
  }

  /** Shows [step], of the last [plan]: [place] says where the rectangle it takes up on the map goes on the screen. */
  show(step: PitchStep, place: (at: Rect) => Pan): void {
    const { layout } = this;
    if (!layout) return;
    const laid = this.laid.get(step.view) ?? layout.lay(step.view), ids = new Set([...step.head, ...step.items.flat()]);
    let at = layout.extent(laid, ids, !step.part);
    if (at && step.part) at = { x: at.x + step.part.x, y: at.y + step.part.y, w: step.part.w, h: step.part.h };
    if (!at) return;
    this.now = { laid, ids, frames: layout.frames(laid, ids), sight: layout.sight(laid, ids), colours: this.colours, pan: place(at) };
    this.drawing = true;
    try { this.s.render(); } finally { this.drawing = false; }
  }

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
