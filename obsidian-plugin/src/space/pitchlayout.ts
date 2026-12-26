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
import { notesToMeasure } from './maplayout';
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
  /** All that is pitched from: a branch keeps the colour it has among the branches of this. */
  whole: RawTopic;
  /** Where the map is on the screen. */
  pan: Pan;
}

/** How far the circle with the number of a folded Node reaches past it, in px of the map. */
const FOLD_ROOM = FOLD_DISTANCE + 2 * UNFOLD_R;

/** Lays out the steps of one map: made once for all of them, as what its boards and notes measure is asked for only once. */
export class PitchLayout {
  private readonly title: Measure;
  private readonly panels: BranchPanels | undefined;

  /** [root]: the map of the file; [whole]: the same without what Hide Done and the filters hide. */
  constructor(private readonly s: Pick<RenderSurface, 'measuring' | 'notes' | 'objects'>, root: RawTopic, readonly whole: RawTopic) {
    this.title = s.measuring.titles(root);
    s.notes.prewarm(notesToMeasure(root));
    const own = indexTopics(whole).topics, sizes = new Map<string, ReturnType<BranchPanels['measure']>>();
    const panels = s.objects.panels();
    this.panels = panels && {
      right: panels.right,
      measure: (t) => {
        const saved = own.get(t.id) ?? t;
        // (On the branch above it a board is only its Node: the step's copy has it closed.)
        if (isInPlaceView(root, saved) && !isInPlaceView(root, t)) return undefined;
        if (!sizes.has(t.id)) sizes.set(t.id, panels.measure(saved));
        const size = sizes.get(t.id);
        return size && { ...size };
      },
    };
  }

  lay(view: RawTopic): StepLaid {
    const { measuring } = this.s, specs = frameSpecs(view, measuring.boundaryName);
    // (How many main branches go right was worked out for all of them.)
    const panels = this.panels && { ...this.panels, right: attached(view).length === attached(this.whole).length ? this.panels.right : null };
    const boxes = measuring.together(() => layoutTree(view, this.title, measuring.note, panels, measuring.tags, specs));
    for (const b of boxes) if (b.docMark?.state === 'wait' && measuring.fileGone(b.id)) b.docMark = { ...b.docMark, state: 'gone' };
    const { reach } = framesIn(specs, boxes, true);
    return { view, boxes, specs, reach, free: framesOn(view, { boxes, reach }) };
  }

  /** The boundaries and brackets of [laid] that are round nothing but [ids], and the free frames among [ids]. */
  frames(laid: StepLaid, ids: ReadonlySet<string>): FramesLaid {
    const away = new Set([...heldBy(laid.view).values()].flatMap((held) => [...held]));
    const free = framesDrawn(detachedOf(laid.view).filter((t) => isFreeFrame(t) && ids.has(t.id) && !away.has(t.id)), laid.free, this.s.measuring.boundaryName);
    const round = framesIn(laid.specs, laid.boxes, true).frames.filter((f) => f.pieces.every((p) => p.ids.every((id) => ids.has(id))));
    return { frames: [...free, ...round], reach: laid.reach };
  }

  /** The rectangle round what is drawn of [ids] in [laid]: with the boundaries round them, and the number at a fold; null when nothing is. */
  extent(laid: StepLaid, ids: ReadonlySet<string>): Rect | null {
    const all: Area[] = laid.boxes.filter((b) => ids.has(b.id)).map((b) => {
      const by = b.folded && b.hiddenChildren > 0 ? FOLD_ROOM : 0;
      return { x: b.side > 0 ? b.x : b.x - by, y: b.y, w: b.w + by, h: b.h };
    });
    for (const f of this.frames(laid, ids).frames) all.push(...f.pieces);
    if (all.length === 0) return null;
    const x = minOf(all.map((a) => a.x)), y = minOf(all.map((a) => a.y));
    return { x, y, w: maxOf(all.map((a) => a.x + a.w)) - x, h: maxOf(all.map((a) => a.y + a.h)) - y };
  }

  /** Where thing [id] of [laid] is, with everything under it. */
  static area(laid: StepLaid, id: string): Area | undefined {
    const at = laid.free.drawn.get(id);
    return at ? (laid.free.holds.has(id) ? barOf(at) : at) : laid.reach.get(id) ?? laid.boxes.find((b) => b.id === id);
  }
}

