// Turn into page, turn back into mind map. Part of the map screen (src/mapscreen.ts).
import type { RawTopic } from '../xmind';
import { type Box, drawnPlace } from '../layout';
import { isPage } from '../page';
import { canTurnBack, canTurnIntoPage, turnBack, turnIntoPage } from '../centre';
import { freeFrames, savedArea } from '../frame';
import type { ScreenParts } from './parts';

/** A mind map turned into a page and back (src/centre.ts, docs/design/page-space.md). */
export class ScreenPageTurn {
  constructor(private readonly s: Pick<ScreenParts, 'fitting' | 'host' | 'mapLayout' | 'render' | 'shell' | 'viewport' | 'where'>) {}

  /** Is the open space a page (src/page.ts): a title at the top left, no central Node? */
  get isPage(): boolean {
    return isPage(this.s.host.doc?.sheets[0].rootTopic);
  }

  /** Can the open mind map be turned into a page (src/centre.ts)? */
  get canTurnIntoPage(): boolean {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    // Only a .forma file: an .xmind is always a mind map (src/page.ts).
    return !!root && this.s.shell.file()?.extension === 'forma' && canTurnIntoPage(root);
  }

  /** Can the open page be turned back into a mind map: it has exactly one central Node (src/centre.ts)? */
  get canTurnBack(): boolean {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    return !!root && this.s.shell.file()?.extension === 'forma' && canTurnBack(root);
  }

  /**
   * "Turn into page": the whole mind map stays as it is, the central Node standing on a page with its branches on both
   * sides, all of it moved under the new title. One undo step. The view goes to the top of the page.
   */
  turnIntoPage(): void {
    const doc = this.s.host.doc;
    if (!doc || !this.canTurnIntoPage) return;
    this.s.host.finishEditing?.(true);
    // The whole map is measured (not the one branch a tab shows), so every Node moves by the same amount.
    this.s.where.go(null);
    const root = doc.sheets[0].rootTopic;
    const boxes = [...this.s.mapLayout(root), ...freeFrames(root).map((t) => savedArea(t))]; // (the frames are no boxes)
    this.s.host.change(() => turnIntoPage(root, boxes, new Date()), false, false);
    this.s.viewport.unfit();
    this.s.fitting.recentre();
  }

  /** "Turn back into mind map": the page's one central Node is the root again, the rest of the page placed round it. One undo step. */
  turnBack(): void {
    const doc = this.s.host.doc;
    if (!doc || !this.canTurnBack) return;
    this.s.host.finishEditing?.(true);
    this.s.where.go(null);
    const root = doc.sheets[0].rootTopic;
    const drawn = this.drawnPlaces();
    this.s.host.change(() => turnBack(root, drawn), false, false);
    this.s.viewport.unfit();
    this.s.render();
    this.s.fitting.recentre();
  }

  /** Where the page's moved trees are seen (layout.ts drawnPlace), from one layout made at the first ask: before the change that asks. */
  drawnPlaces(): (t: RawTopic) => { x: number; y: number } | null {
    let boxes: Box[] | null = null;
    return (t) => {
      const root = this.s.host.doc?.sheets[0].rootTopic;
      return root && isPage(root) ? drawnPlace(boxes ??= this.s.mapLayout(root, true), t) : null;
    };
  }
}
