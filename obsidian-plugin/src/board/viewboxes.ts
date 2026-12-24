// The view boxes on the map (docs/design/add-view.md): a branch shown a second time, beside it, as a Kanban board, a Gantt or
// a Daywheel. What is in one is drawn and handled by the in-place boards (mapview/localboards.ts), the Gantts (mapview/gantts.ts)
// or the Daywheel boxes (mapview/daywheelbox.ts); here is what a view box has of its own: which boxes there are, what one says when it has no board to show, its menu, and adding
// one beside a branch. What the file holds is branchview.ts.
import type { Box } from '../layout';
import type { RawTopic } from '../xmind';
import type { MenuEntry, ViewHost } from '../viewhost';
import { REMOVE_VIEW, openInMapItem } from '../menuitems';
import { fk, fkButton } from '../cards/dom';
import { isPage } from '../page';
import { type ViewLook, addView, besideBranch, canAddView, placeView, problemWords, viewBoxes, viewLook, viewProblem, viewSource } from './branchview';
import { BOARD_WIDTH } from './display';
import { metricsOf } from '../gantt/draw';
import { DAYWHEEL_SIZE } from '../planner/box';

export interface ViewBoxEffects {
  container: HTMLElement;
  desktop: boolean;
  /** Every Node of the map laid out, also one that Hide Done hides, where it is seen now. */
  everywhere(root: RawTopic): Box[];
  /** Looking at one branch alone ends: a box beside the branch would not be drawn. */
  showAll(): void;
  /** Bring the selected Node on screen in a moment. */
  revealSoon(): void;
  /** A phone: nothing selected, the view goes to box [id] with its width filling the screen, as Show Sprint does. */
  phoneShow(id: string): void;
}

/** What a box with no board says takes this much room (styles.css .fk-lost and .fk-lost-phone have the same numbers). */
const LOST = { desktop: { w: 300, h: 104 }, phone: { w: 300, h: 120 } };

export class ViewBoxes {
  /** The view boxes of the map as the last layout found it, each with what it says instead of a board (null: it has one). */
  private boxes = new Map<string, string | null>();
  /** Those another kind draws: a Gantt (mapview/gantts.ts) or a Daywheel (mapview/daywheelbox.ts) with something to show. */
  private others = new Set<string>();
  /** The page elements of those with something to say, kept while the words are the same. */
  private readonly lost = new Map<string, { words: string; el: HTMLElement }>();

  constructor(private readonly host: ViewHost, private readonly fx: ViewBoxEffects) {}

  /** A layout begins: the boxes of the map under [root] now. */
  read(root: RawTopic | undefined): void {
    this.boxes = new Map((root ? viewBoxes(root) : []).map((t) => {
      const why = viewProblem(root!, t);
      return [t.id, why === null ? null : problemWords(root!, t, why)];
    }));
    this.others = new Set((root ? viewBoxes(root) : []).filter((t) => viewLook(t) !== 'kanban' && this.boxes.get(t.id) === null).map((t) => t.id));
    for (const id of this.lost.keys()) if (this.boxes.get(id) == null) this.lost.delete(id);
  }

  reset(): void {
    this.boxes.clear();
    this.others.clear();
    this.lost.clear();
  }

  has(id: string): boolean { return this.boxes.has(id); }

  /** Is view box [id] drawn by another kind than the boards? What is in it has its own menu. */
  drawnElsewhere(id: string): boolean { return this.others.has(id); }

  /** Has view box [id] no board to show? It then says why. */
  isLost(id: string): boolean { return this.boxes.get(id) != null; }

  /** Is there a box that says why it has no board? */
  get anyLost(): boolean { return [...this.boxes.values()].some((words) => words !== null); }

  get lostSize(): { w: number; h: number } { return { ...(this.fx.desktop ? LOST.desktop : LOST.phone) }; }

  /** The words of view box [id] that has no board, with Remove view under them. */
  lostElement(id: string): HTMLElement | undefined {
    const words = this.boxes.get(id);
    if (words == null) return undefined;
    const was = this.lost.get(id);
    if (was?.words === words) return was.el;
    const el = this.fx.container.ownerDocument.createElement('div');
    el.className = this.fx.desktop ? 'fk-board fk-lost' : 'fk-board fk-lost fk-lost-phone';
    el.dataset.lostView = id;
    fk(el, 'losttext', words);
    fkButton(el, REMOVE_VIEW.title, () => this.remove(id)).className = 'fk-removeview';
    this.lost.set(id, { words, el });
    return el;
  }

  /** The box's own menu (a right-click on it, its ⋯ button, the phone's ⋮): the Nodes in it have theirs. */
  menu(root: RawTopic, id: string): MenuEntry[] {
    const source = this.isLost(id) ? null : this.sourceOf(root, id);
    return [...(source ? [openInMapItem(source), '-' as const] : []), REMOVE_VIEW];
  }

  /** Remove view: the box goes, its Nodes stay (one undo step). */
  private remove(id: string): void {
    this.host.finishEditing?.(true);
    this.host.selected = id;
    this.host.send(REMOVE_VIEW.cmd);
  }

  private sourceOf(root: RawTopic, id: string): string | null {
    const t = viewBoxes(root).find((x) => x.id === id);
    return t ? viewSource(t) : null;
  }

  /**
   * Add view: a box beside the branch of Node [of], where it touches nothing, as one undo step. It is laid out once to
   * learn how big what is in it is. Then it is brought on screen: on a phone with its width filling the screen, as Show Sprint
   * does.
   */
  add(of: string, look: ViewLook): void {
    const doc = this.host.doc;
    if (!doc || !canAddView(doc.sheets[0].rootTopic, of, look)) return;
    this.host.finishEditing?.(true);
    this.fx.showAll();
    const sheet = doc.sheets[0];
    let made: string | null = null;
    this.host.change(() => {
      const t = addView(sheet, of, look, { x: 0, y: 0 });
      if (!t) return null;
      const boxes = this.fx.everywhere(sheet.rootTopic);
      const own = boxes.find((b) => b.id === t.id);
      const least = look === 'gantt' ? metricsOf(true).width : look === 'daywheel' ? DAYWHEEL_SIZE.width : BOARD_WIDTH; // what a desktop draws, at least
      placeView(t, besideBranch(boxes.filter((b) => b.id !== t.id), of, own ?? { w: 0, h: 0 }, isPage(sheet.rootTopic), least));
      return made = t.id;
    });
    if (made === null) return;
    if (this.fx.desktop) this.fx.revealSoon();
    else this.fx.phoneShow(made);
  }
}
