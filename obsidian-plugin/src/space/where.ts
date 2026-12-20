// Where this tab is (X5 of docs/research/2026-12-19-review.md): one branch looked at alone or all of them, the floating
// objects together, and the files above this one through doors. The tabs, the path bar, the outline, the tab's title,
// the doors and ↑ / Alt+↑ read it here; the screen (mapscreen.ts) only wires it up. The look is kept for this tab (the
// app saves it with the tab, space/focus.ts FOCUS_KEY), never in the file, so two tabs and two devices each look as they
// like. What a look shows is worked out in space/focus.ts and space/pathbar.ts; the way down through doors is kept by
// mapview/doors.ts, which follows the file loads (read here through [WhereDeps.above] and [WhereDeps.fileUp]).

import { RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { FLOATING_ID } from '../floating';
import type { Pan } from './viewport';
import { BarItem, barShown, canFocus, canFocusHere, focusBar, focusView, inFocus } from './focus';
import { PathStep, levelUp, pathSteps } from './pathbar';
import { tabBranch } from './tabname';

export interface WhereDeps {
  /** The central Node of the file shown (null: none yet). */
  root(): RawTopic | null;
  /** The view: where it is, whether it was placed, and a call that makes the next draw place it again. */
  view: { readonly fitted: boolean; readonly pan: Pan; unfit(): void };
  /** Before a jump: what is being typed is kept and a reveal still to come is dropped. */
  settle(): void;
  render(): void;
  /** The Nodes selected now, and a way to change them. */
  selected(): readonly string[];
  select(ids: string[]): void;
  /** The tab is told what it shows now (it saves that with its state). */
  told(id: string | null): void;
  /** The tab's title follows once the view has settled. */
  titleSoon(): void;
  /** The view goes to what was chosen once it is drawn. */
  revealSoon(): void;
  /** The files above this one (the top first), with the words of the path as the path shows them. */
  above(): { label: string }[];
  /** Up to the file with a door to this one. */
  fileUp(): void;
  /** Is Node [id] drawn as one piece (a board): it has no branch to look at alone. */
  panel(id: string): boolean;
  /** A Node's title as a few words (for the tabs and the path). */
  label(title: string): string;
  /** The file's name, for a page with no title. */
  pageName(): string;
  /** The tabs were turned off (they still show while a look is chosen: the way back). */
  tabsOff(): boolean;
}

export class Where {
  /** The Node whose branch alone is drawn, FLOATING_ID for all the floating objects together, or null for all. */
  private focusId: string | null = null;
  /** The floating objects there were when the look was chosen: one made after that is drawn with it (see kept), or it would be made out of sight. Null: not taken yet. */
  private floating: Set<string> | null = null;
  /** Where the view was while looking at all branches, to go back to when the look ends. */
  private allPan: Pan | null = null;

  constructor(private readonly d: WhereDeps) {}

  /** What is looked at now (null: all). */
  get id(): string | null { return this.focusId; }

  /** Where all the branches were seen before a look was chosen (null: nowhere kept); the next draw at all branches goes there. */
  get back(): Pan | null { return this.allPan; }

  private tops(root: RawTopic | null): Set<string> | null {
    return root ? new Set(detachedOf(root).map((t) => t.id)) : null;
  }

  /** Only sets what is looked at, with no drawing: the state the tab was saved with, or a look the file no longer allows. */
  private apply(id: string | null): void {
    if (id !== null && this.focusId === null && this.d.view.fitted) this.allPan = this.d.view.pan;
    this.focusId = id;
    this.floating = id !== null ? this.tops(this.d.root()) : null;
    // The next draw puts the view where it belongs: on the branch, or back where all of them were seen.
    this.d.view.unfit();
    this.d.titleSoon(); // the tab's title says Floating (or the branch) once the view has settled
  }

  /**
   * The tab was saved looking at one branch (null: all): it is shown again. [now]: the file is already shown (else its load
   * draws). A Node the file no longer has is dropped by the first draw.
   */
  restore(id: string | null, now: boolean): void {
    if (id === this.focusId) return;
    this.focusId = id;
    // The floating objects there are now are the ones that are hidden; one made from here on is drawn (a draw before the file is shown takes this itself).
    this.floating = id !== null && now ? this.tops(this.d.root()) : null;
    this.allPan = null;
    if (!now || !this.d.root()) return;
    this.d.view.unfit();
    this.d.render();
  }

  /** Shows only the branch of Node [id] (the tabs, the menu, Ctrl+;, the path), or all branches with null. The view goes to what is shown. */
  go(id: string | null): void {
    const root = this.d.root();
    if (!root || id === this.focusId || (id !== null && !canFocus(root, id))) return;
    this.d.settle();
    this.apply(id);
    // A branch or a floating Node is selected when it is looked at; all the floating objects together are no Node (the selection keeps what is still shown).
    if (id === FLOATING_ID) this.d.select(this.d.selected().filter((x) => inFocus(root, id, x)));
    else if (id !== null) this.d.select([id]);
    this.d.render();
    this.d.told(id);
    this.d.revealSoon();
  }

  /** The floating objects made since the look was chosen: drawn with it, so a new note made by a double click is not made out of sight (F1). Undefined: no look, none made, or the baseline is not taken yet. */
  kept(root: RawTopic): Set<string> | undefined {
    if (this.focusId === null || !this.floating) return undefined;
    const made = detachedOf(root).map((t) => t.id).filter((x) => !this.floating!.has(x));
    return made.length > 0 ? new Set(made) : undefined;
  }

  /** Before a draw: takes the floating objects there are if not taken yet, and ends a look the file no longer allows (the Node is gone, or is no longer anywhere that can be looked at). */
  check(): void {
    const root = this.d.root();
    if (!root || this.focusId === null) return;
    this.floating ??= this.tops(root);
    if (canFocus(root, this.focusId)) return;
    this.apply(null);
    this.d.told(null);
  }

  /** Is Node [id] in sight with the look now (all branches: always). */
  inSight(id: string): boolean {
    const root = this.d.root();
    return this.focusId === null || (!!root && inFocus(root, this.focusId, id, this.kept(root)));
  }

  /** A jump (a link, search) to Node [id] that this look hides ends it, so the Node can be shown. True when it did. */
  leaveFor(id: string): boolean {
    if (this.focusId === null || !this.d.root() || this.inSight(id)) return false;
    this.apply(null);
    this.d.told(null);
    return true;
  }

  /**
   * ↑ and Alt+↑: one level up (docs/design/path-bar.md): a Node to its parent, a floating object to Floating, a main
   * branch or Floating to the whole file; from the whole file up to the file with a door to it.
   */
  up(): void {
    const root = this.d.root();
    if (!root) return;
    const up = levelUp(root, this.focusId);
    if ('file' in up) this.d.fileUp(); else this.go(up.to);
  }

  /** Ctrl+;: back to all branches while one is shown, else the selected Node's branch alone (a Node with no children has none). */
  toggle(): void {
    if (this.focusId !== null) { this.go(null); return; }
    const root = this.d.root();
    const ids = this.d.selected();
    const id = ids[ids.length - 1] ?? null; // the active one: the last selected (viewhost.ts selected)
    const t = root && id ? findTopic(root, id) : null;
    if (root && id && t && canFocusHere(root, t) && !this.d.panel(id)) this.go(id);
  }

  /** A file is loaded: nothing of the last one's view is kept, and the floating objects are taken again at the next draw. */
  forget(): void {
    this.allPan = null;
    this.floating = null;
  }

  /** After a draw: back at all branches the view went where they were seen, so that place is used up. */
  drawn(): void {
    if (this.focusId === null) this.allPan = null;
  }

  // ---------------------------------------------------------------- what the drawing reads

  /** The tree to lay out: the file's own with no look, else the branch looked at (a copy, space/focus.ts focusView). */
  shown(root: RawTopic): RawTopic {
    return this.focusId === null ? root : focusView(root, this.focusId, this.kept(root)) ?? root;
  }

  /** While a look is chosen, the file's main branches (their colours stay those of the whole map); null with no look. */
  mainBranches(root: RawTopic): RawTopic[] | null {
    return this.focusId === null ? null : attached(root);
  }

  /** While a look is chosen, the file's floating objects; null with no look. */
  floatingTops(root: RawTopic): RawTopic[] | null {
    return this.focusId === null ? null : detachedOf(root);
  }

  // ---------------------------------------------------------------- the tabs, the path, the tab's title

  /** The tabs to show (null: none): when there is something to choose between and the tabs are on, and always while a look is chosen. */
  tabs(root: RawTopic): BarItem[] | null {
    return this.tabsShown(root) ? focusBar(root, this.focusId, this.d.label).tabs : null;
  }

  private tabsShown(root: RawTopic): boolean {
    return barShown(root, this.focusId) && (this.focusId !== null || !this.d.tabsOff());
  }

  /** The steps of the path bar now: the files above through doors, then this file down to what is looked at (with the tabs hidden, the whole file). */
  path(root: RawTopic): PathStep[] {
    return pathSteps(root, this.tabsShown(root) ? this.focusId : null, this.d.label, this.d.above(), this.d.pageName());
  }

  /** The steps in this file alone down to what is looked at (what a › marks as the way through). */
  steps(root: RawTopic): PathStep[] {
    return pathSteps(root, this.focusId, this.d.label, []);
  }

  /** The branch word in the tab's title: Floating for all the floating objects, else the branch in view ([inView], read by the screen). */
  tabWord(inView: string | null): string | null {
    return tabBranch(this.focusId, inView);
  }
}
