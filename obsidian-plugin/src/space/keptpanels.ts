// Boards and Sprint boxes laid out with the sizes this device kept of them, and built only when they are drawn
// (docs/design/grey-boards.md, G2). A first open built every board and Sprint box and asked the page how big it is (a
// reflow each), even off screen. With a kept size (store/devicesizes.ts) the layout uses that size and the box is built
// only when it is about to be drawn: then all the boxes drawn in one go are built and measured together (one reflow, before
// the drawing changes the page) and compared with what was kept. A size that is wrong is replaced by the measured one and the map is laid out again (the safety net); two wrong
// sizes in one open drop the device's record of the file. Each kind (mapview/localboards.ts, mapview/sprintboxes.ts) keeps
// its own; this is the part they share.

import { sameSize, type KeptSizes, type Size } from '../store/devicesizes';

/** This file's kept sizes and the device's look (mapview/noterender.ts keptLook), while they are in use. */
export interface KeptLook { readonly sizes: KeptSizes; readonly look: string }

/** A box laid out with a kept size and not built yet: what it is drawn from, to build it when it is drawn. */
export interface Waiting<F> { keys: readonly string[]; size: Size; look: string; key: string; from: F }

/** What the kept sizes of one kind did on this screen (the speed report and the smoke tests). */
export interface PanelStats {
  /** Laid out with a kept size (not built then), built and compared when drawn, found wrong. */
  kept: number; compared: number; wrong: number;
  /** Built to be measured, alone or several in one layout ([measureAll]). */
  measured: number;
}

const sameKeys = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((k, i) => k === b[i]);

export class KeptPanels<F> {
  private readonly lazy = new Map<string, Waiting<F>>();
  readonly stats: PanelStats = { kept: 0, compared: 0, wrong: 0, measured: 0 };

  /**
   * [kind]: what the keys of this kind start with ('board', 'sprint'), so two kinds never share one. [kept]: the file's
   * kept sizes and the device's look, null when none are in use. [container]: where a box is measured (the map's page
   * element, as an unkept box is). [wrong]: a kept size was wrong, the map is laid out again (not now: soon).
   */
  constructor(private readonly kind: string, private readonly kept: () => KeptLook | null, private readonly container: () => HTMLElement, private readonly wrong: () => void) {}

  /**
   * The kept size of box [id], drawn from [keys] ([fits]: its build would be the same as [from]'s), or undefined: it is
   * built and measured now. [key] is everything its size comes from, asked only when the device is asked.
   */
  size(id: string, keys: readonly string[], from: F, fits: (was: F) => boolean, key: () => string): Size | undefined {
    const w = this.lazy.get(id);
    if (w && sameKeys(w.keys, keys) && fits(w.from)) return w.size;
    this.lazy.delete(id);
    const k = this.kept();
    if (!k) return undefined;
    const full = `${this.kind}|${key()}`;
    const size = k.sizes.get(k.look, full);
    if (!size) return undefined;
    this.lazy.set(id, { keys, size, look: k.look, key: full, from });
    this.stats.kept++;
    return size;
  }

  /** Box [id] was built and measured as [size] (not from a kept size): the device keeps it. [key] as for [size]. */
  put(key: () => string, size: Size): void {
    const k = this.kept();
    if (k) k.sizes.put(k.look, `${this.kind}|${key()}`, size);
  }

  /**
   * Builds the boxes [items] (each by its own [build]) and measures them in one layout of the page, as one would be
   * measured alone: added to [container] hidden, its size read, taken out. Returns each one's element and size. [count]:
   * counted as measured for the layout (not a sample, not a check).
   */
  measureAll<T>(items: readonly T[], build: (item: T) => HTMLElement, count = true): { item: T; el: HTMLElement; size: Size }[] {
    const container = this.container();
    const built = items.map((item) => {
      const el = build(item);
      el.style.visibility = 'hidden';
      container.appendChild(el);
      return { item, el };
    });
    const out = built.map(({ item, el }) => ({ item, el, size: { w: el.offsetWidth, h: el.offsetHeight } }));
    for (const { el } of out) {
      el.remove();
      el.style.visibility = '';
    }
    if (count) this.stats.measured += out.length;
    return out;
  }

  /**
   * Boxes [ids] are about to be drawn: those laid out with a kept size are built now by [build], measured together (one
   * layout of the page, before the drawing changes it, so only they are laid out) and compared with what was kept; [made]
   * makes what a build notes about itself (its cards), handed to [build] and to [done]. [done]
   * gets each one's element and the size to use from now on: the kept one, or the measured one when the kept one was wrong
   * (it is kept again as measured, and the map is laid out again soon).
   */
  buildDrawn<X>(ids: Iterable<string>, build: (w: Waiting<F>, made: X) => HTMLElement, made: () => X, done: (id: string, w: Waiting<F>, el: HTMLElement, size: Size, made: X) => void): void {
    const todo: { id: string; w: Waiting<F>; made: X }[] = [];
    for (const id of ids) {
      const w = this.lazy.get(id);
      if (w) todo.push({ id, w, made: made() });
    }
    if (todo.length === 0) return;
    for (const { id } of todo) this.lazy.delete(id);
    let wrong = false;
    for (const { item: { id, w, made: m }, el, size } of this.measureAll(todo, (x) => build(x.w, x.made), false)) {
      this.stats.compared++;
      if (sameSize(w.size, size)) done(id, w, el, w.size, m);
      else {
        wrong = true;
        this.stats.wrong++;
        this.kept()?.sizes.wrong(w.look, w.key, size);
        done(id, w, el, size, m);
      }
    }
    if (wrong) this.wrong();
  }

  /** Box [id] no longer waits (it was closed, or it is no board any more). */
  drop(id: string): void {
    this.lazy.delete(id);
  }

  /** Only the boxes [ids] may wait (the others are gone or no longer what is drawn). */
  keepOnly(ids: ReadonlySet<string>): void {
    for (const id of this.lazy.keys()) if (!ids.has(id)) this.lazy.delete(id);
  }

  /** Nothing waits: a new file, a restyle, or something going on in a box (every box is built). */
  clear(): void {
    this.lazy.clear();
  }
}
