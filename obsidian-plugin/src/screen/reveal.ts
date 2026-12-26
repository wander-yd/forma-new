// What the view is moved to keep in sight: the caret of what is being typed, or the selected Node. When it moves, and how
// far, is the viewport's (space/viewport.ts). Part of the map screen (src/mapscreen.ts).
import type { RevealReason, RevealTarget } from '../space/viewport';
import { clipToTop } from '../note/page';
import type { ScreenParts } from './parts';

export class ScreenReveal {
  constructor(private readonly s: Pick<ScreenParts, 'bars' | 'boundaries' | 'boxes' | 'connectors' | 'contentEl' | 'editing' | 'freeFrames' | 'gestures' | 'host' | 'notePages' | 'objects' | 'svg' | 'viewport'>) {}

  /** Where text is typed that is not a title or a note (in a space object, a boundary's name), in the window; null when none is. */
  typedAt(): DOMRect | null { return this.s.objects.typedAt() ?? this.s.boundaries.typedAt() ?? this.s.connectors.typedAt(); }

  /**
   * What a reveal keeps on screen (px in this view): the caret of the open editor, or else the selected topic. How
   * far the map then moves is the viewport's rule (revealShift in src/space/viewport.ts, like Xmind's
   * viewportMetricsToRevealArea). While typing, it also keeps clear of the add / done buttons.
   */
  private target(): RevealTarget | null {
    const input = this.s.editing.input;
    let r = this.s.editing.caret();
    const inside = input ? null : this.typedAt();
    if (inside) {
      const v = this.s.svg.getBoundingClientRect();
      r = { x: inside.x - v.x, y: inside.y - v.y, w: inside.width, h: inside.height };
    }
    if (!r) {
      const b = this.s.boxes.find((x) => x.id === this.s.host.selected) ?? (this.s.host.selected ? this.s.freeFrames.area(this.s.host.selected) : null);
      if (b) r = this.s.viewport.rectToScreen(b);
    }
    if (!r) return null;
    // The safety margin applies only on a clipped axis while typing. A keyboard
    // covering the bottom must not pull a visible first column sideways.
    // A note page covers the bottom of the view: the note is brought up into what shows above it, by its top.
    const cover = !input && this.s.notePages.page.isOpen ? this.s.notePages.page.cover : 0;
    if (cover) {
      const H = this.s.contentEl.clientHeight;
      r = clipToTop(r, H - cover - 2 * Math.max(20, 0.05 * H));
    }
    // The format bar fixed at the top covers the top of the view the way the typing buttons cover the bottom.
    return { rect: r, typing: !!input || !!inside, below: input ? 64 : cover, above: input ? this.s.bars.topCover : 0 };
  }

  /** A reveal asked for is not wanted any more. */
  cancel(): void {
    this.s.viewport.cancelReveal();
  }

  /**
   * Asks the viewport to show the caret or the selected topic in a moment, and says why: only explicit navigation and
   * an active caret move the map ([reason], see RevealReason). An old request is never retargeted.
   */
  soon(reason: RevealReason): void {
    const doc = this.s.host.doc, selection = this.s.host.selectedIds, editor = this.s.editing.input;
    this.s.viewport.revealSoon(reason, !doc || (!this.s.host.selected && !editor && !this.typedAt()) ? null : {
      current: () => doc === this.s.host.doc && selection === this.s.host.selectedIds && editor === this.s.editing.input && !this.s.gestures.pressing,
      target: () => this.target(),
    });
  }
}
