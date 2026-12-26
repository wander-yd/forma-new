// How the steps of a Pitch (src/pitch/steps.ts, docs/design/pitch-mode.md) are laid out: the tree of one step with the
// same measuring, boards, boundaries and brackets as the map, and how large what it shows is together. The steps are
// planned with it and drawn from the very same layout (space/maplayout.ts), so what was planned is what is seen. Reads the
// map and changes nothing; makes no element.

import { type Box, type BranchPanels, type Measure, layoutTree } from '../layout';
import { type RawTopic, attached, detachedOf, indexTopics } from '../xmind';
import { type Area, type FramesLaid, type FrameSpecs, frameSpecs, framesIn } from '../treeframes';
import { type FramesNow, barOf, heldBy, isFreeFrame } from '../frame';
import { isInPlaceView } from '../board/display';
import { minOf, maxOf } from '../core/extent';
import { FOLD_DISTANCE, UNFOLD_R } from '../fold';
import { framesDrawn, framesOn } from './freeframes';
import type { InSight } from '../connectorends';
import { ConnectorLayer } from './connectorlayer';
import { notesToMeasure } from './maplayout';
import type { HideResult } from './hide';
import type { RenderSurface } from './rendersurface';
import type { Pan, Rect } from './viewport';

/** The tree of a step laid out, and the free frames in it. */
export interface StepLaid { view: RawTopic; boxes: Box[]; specs: FrameSpecs; free: FramesNow; reach: FramesLaid['reach'] }

/** The step on the screen, as the drawing asks for it. */
export interface ShownStep {
  laid: StepLaid;
  /** Only these of it are drawn. The Nodes above them are laid out too, for where they hang and their colour. */
  ids: ReadonlySet<string>;
  /** The boundaries, brackets and free frames drawn with them. */
  frames: FramesLaid;
  /** Where the lines between things go. */
  sight: InSight;
  /** The colour of Node [id]: the one it has on the whole map (branchcolours.ts, coloursAmong). */
  colours(id: string): string;
  /** Where the map is on the screen. */
  pan: Pan;
}

/** How far the circle with the number of a folded Node reaches past it, in px of the map. */
const FOLD_ROOM = FOLD_DISTANCE + 2 * UNFOLD_R;

/** Lays out the steps of one map: made once for all of them, as what its boards and notes measure is asked for only once. */
export class PitchLayout {
  private readonly title: Measure;
  private readonly panels: BranchPanels | undefined;
  private readonly lines: ConnectorLayer;
  /** How many things each folded free frame holds: a step has them no more. */
  private readonly held: ReadonlyMap<string, number>;

  /** [whole] laid out. */
  readonly all: StepLaid;

  /**
   * [root]: the map of the file; [whole]: the same without what Hide Done and the filters hide, and [hid] what they did:
   * of so many of the main branches, how many go on the right without those, and what is shown grey.
   */
  constructor(private readonly s: Pick<RenderSurface, 'host' | 'measuring' | 'notes' | 'objects'>, private readonly root: RawTopic, private readonly whole: RawTopic, private readonly hid?: Pick<HideResult, 'right' | 'grey'>) {
    this.lines = new ConnectorLayer(s.measuring.boundaryName);
    this.title = s.measuring.titles(root);
    s.notes.prewarm(notesToMeasure(root));
    const own = indexTopics(whole).topics, sizes = new Map<string, ReturnType<BranchPanels['measure']>>();
    const panels = s.objects.panels();
    this.panels = panels && {
      right: hid ? hid.right(panels.right) : panels.right,
      measure: (t) => {
        const saved = own.get(t.id) ?? t;
        // (On the branch above it a board is only its Node: the step's copy has it closed.)
        if (isInPlaceView(root, saved) && !isInPlaceView(root, t)) return undefined;
        if (!sizes.has(t.id)) sizes.set(t.id, panels.measure(saved));
        const size = sizes.get(t.id);
        return size && { ...size };
      },
    };
    this.all = this.lay(whole);
    const held = new Map<string, number>();
    for (const { home } of this.all.free.things.values()) if (home) held.set(home, (held.get(home) ?? 0) + 1);
    this.held = held;
  }

  lay(view: RawTopic): StepLaid {
    const { measuring } = this.s, specs = frameSpecs(view, measuring.boundaryName);
    // (How many main branches go right was worked out for all of them.)
    const panels = this.panels && { ...this.panels, right: attached(view).length === attached(this.whole).length ? this.panels.right : null };
    const boxes = measuring.together(() => layoutTree(view, this.title, measuring.note, panels, measuring.tags, specs));
    for (const b of boxes) if (b.docMark?.state === 'wait' && measuring.fileGone(b.id)) b.docMark = { ...b.docMark, state: 'gone' };
    // (Grey as in the tab. Its "✓ N" are left out: they are there to be clicked.)
    for (const b of boxes) if (this.hid?.grey.has(b.id)) b.dim = true;
    const { reach } = framesIn(specs, boxes, true);
    return { view, boxes, specs, reach, free: framesOn(view, { boxes, reach }) };
  }

  /** The boundaries and brackets of [laid] that are round nothing but [ids], and the free frames among [ids]. */
  frames(laid: StepLaid, ids: ReadonlySet<string>): FramesLaid {
    const away = new Set([...heldBy(laid.view).values()].flatMap((held) => [...held]));
    const free = framesDrawn(detachedOf(laid.view).filter((t) => isFreeFrame(t) && ids.has(t.id) && !away.has(t.id)), laid.free, this.s.measuring.boundaryName, null, (id) => this.held.get(id) ?? 0);
    const round = framesIn(laid.specs, laid.boxes, true).frames.filter((f) => f.pieces.every((p) => p.ids.every((id) => ids.has(id))));
    return { frames: [...free, ...round], reach: laid.reach };
  }

  /** What the lines between [ids] in [laid] are laid out from (space/connectorlayer.ts). */
  sight(laid: StepLaid, ids: ReadonlySet<string>, frames = this.frames(laid, ids)): InSight {
    const out = new Set(laid.boxes.map((b) => b.id));
    return { root: this.root, shown: laid.view, boxes: new Map(laid.boxes.filter((b) => ids.has(b.id)).map((b) => [b.id, b])), frames: frames.frames, hidden: (id) => out.has(id) && !ids.has(id) };
  }

  /**
   * The rectangle round what is drawn of [ids] in [laid]: with the boundaries round them, the number at a fold and the
   * lines between them ([lines]: false for a box shown in parts, which are parts of the box alone); null when nothing is.
   */
  extent(laid: StepLaid, ids: ReadonlySet<string>, lines = true): Rect | null {
    const all: Area[] = laid.boxes.filter((b) => ids.has(b.id)).map((b) => {
      const by = b.folded && b.hiddenChildren > 0 ? FOLD_ROOM : 0;
      return { x: b.side > 0 ? b.x : b.x - by, y: b.y, w: b.w + by, h: b.h };
    });
    const frames = this.frames(laid, ids);
    for (const f of frames.frames) all.push(...f.pieces);
    if (all.length === 0) return null;
    if (lines) {
      this.lines.lay(this.s.host.doc!.sheets[0], this.sight(laid, ids, frames));
      for (const l of this.lines.laid) all.push(l.area);
    }
    const x = minOf(all.map((a) => a.x)), y = minOf(all.map((a) => a.y));
    return { x, y, w: maxOf(all.map((a) => a.x + a.w)) - x, h: maxOf(all.map((a) => a.y + a.h)) - y };
  }

  /** Where thing [id] of [laid] is, with everything under it. */
  static area(laid: StepLaid, id: string): Area | undefined {
    const at = laid.free.drawn.get(id);
    return at ? (laid.free.holds.has(id) ? barOf(at) : at) : laid.reach.get(id) ?? laid.boxes.find((b) => b.id === id);
  }
}

