// The space objects of one map view (refactor R8): every kind registered once, and the questions the drawing, the
// pointers and the Node drag ask of them all. The view builds it with its kinds (src/view.ts); nothing here knows a kind.
// Kinds are asked in the order they were registered.

import type { RawTopic } from '../../xmind';
import type { Box, BranchPanels } from '../../layout';
import type { BoxSwitch, ObjectKey, SpaceObject } from './object';
import type { Command, MenuEntry } from '../../viewhost';
import type { Ghost } from '../ghost';

/** Where dragged Nodes would land: in which kind, and what that kind said (K3). */
export interface ObjectDrop {
  readonly object: SpaceObject;
  readonly to: object;
}

export class SpaceObjects {
  readonly kinds: readonly SpaceObject[];

  constructor(kinds: SpaceObject[]) {
    // K1: one kind per name and per field, so a Node's field says which kind it is.
    for (const key of ['kind', 'field'] as const) {
      const seen = new Set<string>();
      for (const k of kinds) {
        if (seen.has(k[key])) throw new Error(`Forma: two space objects with the ${key} "${k[key]}"`);
        seen.add(k[key]);
      }
    }
    this.kinds = [...kinds];
  }

  /**
   * How many times the kinds were asked what to lay out ([panels]): each time they forget what they built and measured for
   * the layout before, so a layout kept by the drawing (I4) is only drawn again while this has not moved.
   */
  get asked(): number { return this.panelsAsked; }
  private panelsAsked = 0;

  /** What the layout leaves room for: every kind's panels, the first kind that measures a Node wins. */
  panels(): BranchPanels | undefined {
    this.panelsAsked++;
    const all = this.kinds.map((k) => k.panels?.()).filter((p): p is BranchPanels => p !== undefined);
    if (all.length === 0) return undefined;
    if (all.length === 1) return all[0];
    return {
      // How many main branches go right is the first kind's that keeps one (the boards; a Sprint box keeps none).
      right: all.find((p) => p.right !== null)?.right ?? null,
      measure: (t) => {
        for (const p of all) {
          const size = p.measure(t);
          if (size !== undefined) return size;
        }
        return undefined;
      },
    };
  }

  /** A draw begins (laid out or not, I4): every kind shows the selection [selected] again. */
  drawing(selected: readonly string[]): void {
    for (const k of this.kinds) k.drawing?.(selected);
  }

  /** Is something going on in any kind that its layout must see? */
  busy(): boolean {
    return this.kinds.some((k) => k.busy?.() ?? false);
  }

  /** Is Node [id] drawn inside a kind (a card of a board) as the last layout laid it out? */
  drawsInside(id: string): boolean {
    return this.kinds.some((k) => k.drawsInside?.(id) ?? false);
  }

  /** Is Node [id] selected inside a kind (a card of a box beside its branch), not on the map? */
  pickedInside(id: string): boolean {
    return this.kinds.some((k) => k.pickedInside?.(id) ?? false);
  }

  /** Does a kind draw box [b] (a note box, a picture...)? */
  draws(b: Box): boolean {
    return this.kinds.some((x) => x.draws(b));
  }

  /** Draws box [b] if a kind draws it: true, and nothing else is drawn in [g]. */
  draw(g: SVGGElement, rect: SVGRectElement, b: Box, selected: boolean): boolean {
    const k = this.kinds.find((x) => x.draws(b));
    if (!k) return false;
    k.draw(g, rect, b, selected);
    return true;
  }

  /**
   * What the kind that draws box [b] draws it from, as text (I2): the drawing keeps the box's group while it is the same.
   * Null when that kind does not say (or no kind draws [b]): the box is drawn again at every draw.
   */
  keyOf(b: Box, selected: boolean): string | null {
    const k = this.kinds.find((x) => x.draws(b));
    const key = k?.keyOf?.(b, selected) ?? null;
    return key === null ? null : `${k!.kind}:${key}`;
  }

  /** The grey outline of panel [b] from the kind that draws it (G3), or null. */
  ghost(b: Box): Ghost | null {
    if (!b.panel) return null;
    const k = this.kinds.find((x) => x.draws(b));
    return k?.ghost?.(b.id) ?? null;
  }

  /** Where the columns of box [id] begin (SpaceObject.columns); none: it has no columns. */
  columns(id: string): readonly number[] {
    for (const k of this.kinds) { const at = k.columns?.(id) ?? []; if (at.length > 0) return at; }
    return [];
  }

  /** Boxes [ids] are about to be drawn: every kind builds and measures what it has not built yet (G2). */
  willDraw(ids: readonly string[]): void {
    for (const k of this.kinds) k.willDraw?.(ids);
  }

  /** Does a main-button press at [target] belong to an object's own controls? */
  ownsPress(target: EventTarget | null, ctrl: boolean): boolean {
    return this.kinds.some((k) => k.ownsPress?.(target, ctrl) ?? false);
  }

  /** What a tap on an object's own content (not a control) does, asked of every kind at the press: the first answer, or null. */
  tapAt(target: EventTarget | null): (() => void) | null {
    for (const k of this.kinds) {
      const act = k.tapAt?.(target);
      if (act) return act;
    }
    return null;
  }

  /** What a finger moving sideways from [target] moves in an object, asked at the press: the first answer, or null (the map pans). */
  swipeAt(target: EventTarget | null): ((dx: number) => void) | null {
    for (const k of this.kinds) {
      const move = k.swipeAt?.(target);
      if (move) return move;
    }
    return null;
  }

  /** Is Node [id] an object that moves on its own (never into a branch, and lifted only with its own kind)? */
  alone(id: string): boolean {
    return this.kinds.some((k) => k.alone?.(id) ?? false);
  }

  /** Does Node [id] travel with others but always land free (a free picture)? */
  landsFree(id: string): boolean {
    return this.kinds.some((k) => k.landsFree?.(id) ?? false);
  }

  /** Is Node [id] a free picture that becomes a child Node when it is let go on a Node (F3)? A card of another file does not. */
  canBeChild(id: string): boolean {
    return this.kinds.some((k) => k.canBeChild?.(id) ?? false);
  }

  /** Is the person working inside an object, so that the map leaves the keys alone? */
  hasKeys(): boolean {
    return this.kinds.some((k) => k.hasKeys?.() ?? false);
  }

  /** Where text is being typed inside an object, on the page, or null. */
  typedAt(): DOMRect | null {
    for (const k of this.kinds) {
      const at = k.typedAt?.();
      if (at) return at;
    }
    return null;
  }

  /** The map was drawn, or box [only] was added to it: every kind puts back what the move of an element lost. */
  placed(only?: string): void {
    for (const k of this.kinds) k.placed?.(only);
  }

  /** Escape: the first kind with a drag running stops it (true); the kinds after it are not asked. */
  cancelDrag(): boolean {
    return this.kinds.some((k) => k.cancelDrag?.() ?? false);
  }

  /** A new file, or none. */
  reset(): void {
    for (const k of this.kinds) k.reset?.();
  }

  /** What each kind keeps of this session, for another screen over the same map; and such a screen shows it so. */
  shownAs(): ReadonlyMap<string, unknown> { return new Map(this.kinds.flatMap((k) => (k.shownAs ? [[k.kind, k.shownAs()] as const] : []))); }
  showAs(as: ReadonlyMap<string, unknown>): void { for (const k of this.kinds) if (as.has(k.kind)) k.showAs?.(as.get(k.kind)); }

  /** The theme's fonts or styles changed: whatever an object measured is out of date. */
  restyle(): void {
    for (const k of this.kinds) k.restyle?.();
  }

  /** The selection, with what is hidden inside an object replaced by what shows it. */
  visibleSelection(root: RawTopic, ids: string[], boxes: ReadonlyMap<string, Box>): string[] {
    const shown = (list: string[]): string[] => this.kinds.reduce((at, k) => k.visibleSelection?.(root, at, boxes) ?? at, list);
    const picked = new Set(ids.filter((id) => this.kinds.some((k) => k.picks?.(id))));
    return picked.size === 0 ? shown(ids) : [...new Set(ids.flatMap((id) => (picked.has(id) ? [id] : shown([id]))))];
  }

  /** Explicit navigation to [id]: every kind opens what hides it. True when any did. */
  reveal(root: RawTopic, id: string): boolean {
    return this.kinds.map((k) => k.reveal?.(root, id) ?? false).some(Boolean);
  }

  /** Is object [t] closed for now by that? */
  closedNow(t: RawTopic): boolean {
    return this.kinds.some((k) => k.closedNow?.(t) ?? false);
  }

  /** Opens the editor over [id] if a kind draws it inside. */
  edit(id: string): boolean {
    return this.kinds.some((k) => k.edit?.(id) ?? false);
  }

  /** Add subtask on [id]: the kind that draws it inside opens the editor for the new child. */
  addChild(id: string): boolean {
    return this.kinds.some((k) => k.addChild?.(id) ?? false);
  }

  /** A desktop right-click at (x, y) on [b] (null: blank space): the first kind's own menu there, or null. */
  menuAt(b: Box | null, x: number, y: number): MenuEntry[] | null {
    for (const k of this.kinds) {
      const m = k.menuAt?.(b, x, y);
      if (m) return m;
    }
    return null;
  }

  /** The Node drawn inside a kind (a card, a lane title, a subtask) at window point (x, y), or null: what the quick keys act on under the mouse. */
  nodeAt(x: number, y: number): string | null {
    for (const k of this.kinds) {
      const id = k.nodeAt?.(x, y);
      if (id) return id;
    }
    return null;
  }

  /**
   * Is Node [id] drawn as a box now (a Sprint box), so that it is never cut, copied, duplicated, pasted into or moved with
   * others, and takes no child or sibling? (What a Node is, drawn or not: viewbox.ts.)
   */
  staysOut(id: string): boolean {
    return this.kinds.some((k) => k.staysOut?.(id) ?? false);
  }

  /** [ids] without the Nodes that stay out ([staysOut]). */
  leaveOut(ids: string[]): string[] {
    return ids.filter((id) => !this.staysOut(id));
  }

  /** What key [key] does while Node [id] is selected: the kind it was picked in, then the first that draws [id] inside answers; undefined: none. */
  keyOn(id: string, key: string): ObjectKey | undefined {
    const first = this.kinds.find((k) => k.picks?.(id));
    for (const k of first ? [first, ...this.kinds] : this.kinds) {
      const r = k.keyOn?.(id, key);
      if (r !== undefined) return r;
    }
    return undefined;
  }

  /** Arrow navigation landed on [ids]: every kind puts what shows a Node in its place. */
  owners(ids: string[]): string[] {
    return this.kinds.reduce((at, k) => k.owners?.(at) ?? at, ids);
  }

  /** A command that is one kind's own: the first kind that takes it runs it (true); false when none does (the map's). */
  run(c: Command): boolean {
    return this.kinds.some((k) => k.run?.(c) ?? false);
  }

  /** The switches of box [id], from every kind that has some (a view box may be a Gantt's and a board's). */
  switches(id: string): BoxSwitch[] {
    return this.kinds.flatMap((k) => k.switches?.(id) ?? []);
  }

  /** The phone's ⋮ menu for Node [id]: the first kind's own list, or null (the map's menu). */
  moreMenu(id: string, multi: boolean): MenuEntry[] | null {
    for (const k of this.kinds) {
      const m = k.moreMenu?.(id, multi);
      if (m) return m;
    }
    return null;
  }

  /**
   * K3: where Nodes [ids] dragged to window point (x, y) would land. Every kind that takes Nodes is asked, so the
   * ones not under the point take their marks away; the first that answers wins. undefined: over no object, the map's
   * own rules apply; null: over an object that does not take them there.
   */
  dropAt(ids: string[], x: number, y: number): ObjectDrop | null | undefined {
    let found: ObjectDrop | null | undefined;
    for (const k of this.kinds) {
      if (!k.dropAt) continue;
      const to = k.dropAt(ids, x, y);
      if (found !== undefined || to === undefined) continue;
      found = to === null ? null : { object: k, to };
    }
    return found;
  }

  /**
   * The same as [dropAt] for a drag of free pictures only (they land free): the first kind that takes pictures there
   * answers; undefined over none. Every kind is asked, so the ones not under the point take their marks away.
   */
  pictureDropAt(ids: string[], x: number, y: number): ObjectDrop | null | undefined {
    let found: ObjectDrop | null | undefined;
    for (const k of this.kinds) {
      if (!k.pictureDropAt) continue;
      const to = k.pictureDropAt(ids, x, y);
      if (found !== undefined || to === undefined) continue;
      found = to === null ? null : { object: k, to };
    }
    return found;
  }

  /** Lets go of free pictures [ids] where [pictureDropAt] said. */
  pictureDropIn(ids: string[], drop: ObjectDrop): void {
    drop.object.pictureDropIn?.(ids, drop.to);
  }

  /** The drag ended: every kind takes its marks away. */
  endDrop(): void {
    for (const k of this.kinds) k.endDrop?.();
  }

  /** Lets go of Nodes [ids] where [dropAt] said: that kind writes the change. */
  dropIn(ids: string[], drop: ObjectDrop): void {
    drop.object.dropIn?.(ids, drop.to);
  }
}
