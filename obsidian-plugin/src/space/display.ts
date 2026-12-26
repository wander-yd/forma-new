// What one tab's Display panel has on (docs/design/top-bar-display.md sections 5-6, HD1): Hide Done and the filters, kept
// for the tab (the app saves it with the tab, like the branch looked at alone, space/focus.ts FOCUS_KEY), never in the
// file, so two tabs and two devices each look as they like and a sync sends nothing. It also keeps what was shown by
// hand while the options stay the same: a Node a search or a link jumped to, and a spot opened by its "✓ N". What is
// hidden is worked out in space/hide.ts; the drawing (space/render.ts) asks here before each layout. Only calculates.

import type { RawTopic } from '../xmind';
import type { HungOf, Status } from '../board/model';
import type { Priority } from '../board/priority';
import { type HideResult, type LookFilter, type LookOptions, NO_LOOK, hideView, hidesNodes, lookOn } from './hide';

/** The key the Display options are kept under in the tab's state. */
export const LOOK_KEY = 'formaDisplay';

const STATUS = new Set<unknown>(['backlog', 'wip', 'done']);
const PRIORITY = new Set<unknown>([0, 1, 2, 3]);
const list = <T>(v: unknown, ok: (x: unknown) => boolean): T[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = v.filter(ok) as T[];
  return out.length > 0 ? out : undefined;
};

/** The options a saved tab state holds; none on for anything missing or damaged. */
export function readLook(state: unknown): LookOptions {
  const v = state && typeof state === 'object' ? (state as Record<string, unknown>)[LOOK_KEY] : null;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return NO_LOOK;
  const r = v as Record<string, unknown>;
  const f = r.filter && typeof r.filter === 'object' ? (r.filter as Record<string, unknown>) : {};
  const filter: LookFilter = {};
  const statuses = list<Status>(f.statuses, (x) => STATUS.has(x));
  const priorities = list<Priority>(f.priorities, (x) => PRIORITY.has(x));
  const tags = list<string>(f.tags, (x) => typeof x === 'string' && x !== '');
  if (statuses) filter.statuses = statuses;
  if (priorities) filter.priorities = priorities;
  if (tags) filter.tags = tags;
  return { hideDone: r.hideDone === true, filter, ...(r.hideTimes === true ? { hideTimes: true as const } : {}) };
}

/** What a tab saves for [o]: null when nothing is on (the tab's state then has no key at all). */
export function lookState(o: LookOptions): Record<string, unknown> | null {
  return lookOn(o) ? { hideDone: o.hideDone, filter: o.filter, ...(o.hideTimes ? { hideTimes: true } : {}) } : null;
}

const same = (a: LookOptions, b: LookOptions): boolean => JSON.stringify(lookState(a)) === JSON.stringify(lookState(b));

/** What shows in a tab though its options would hide it: [opened]: Nodes whose "✓ N" was clicked; [kept]: Nodes jumped to or selected. */
export interface ByHand { opened: readonly string[]; kept: readonly string[] }

export class SpaceDisplay {
  private now: LookOptions = NO_LOOK;
  /** Nodes a search or a link jumped to: shown with the way to them until the options change (rule 7). */
  private readonly revealed = new Set<string>();
  /** Nodes whose "✓ N" was clicked: what is hidden right under them shows (rule 5). */
  private readonly opened = new Set<string>();
  /** What the last layout hid (null: nothing on, or not laid out yet). */
  private last: HideResult | null = null;

  /** The options on now. */
  get options(): LookOptions { return this.now; }

  /** Are Nodes hidden (Hide Done or a filter)? */
  get on(): boolean { return hidesNodes(this.now); }

  /** What the last layout hid, or null. */
  get result(): HideResult | null { return this.last; }

  /** Sets the options; what was shown by hand is hidden again. True when they changed (the map is drawn again). */
  set(o: LookOptions): boolean {
    if (same(o, this.now)) return false;
    this.now = lookOn(o) ? o : NO_LOOK;
    this.revealed.clear();
    this.opened.clear();
    this.last = null;
    return true;
  }

  /** What was shown by hand, for a second screen over the same space ([take]); [keep]: what the last layout was to keep. */
  byHand(keep: readonly string[]): ByHand { return { opened: [...this.opened], kept: [...new Set([...this.revealed, ...keep])] }; }

  /** The options of another screen, with what is shown by hand there. */
  take(o: LookOptions, shown: ByHand): void {
    this.set(o);
    this.forget();
    for (const id of shown.opened) this.opened.add(id);
    for (const id of shown.kept) this.revealed.add(id);
  }

  /**
   * A jump (search, a link, the capture notice) to Node [id]: it shows if hidden (until the options change). True when it
   * was hidden (draw again). A Node already shown is not kept: marked Done later, it hides as any other.
   */
  reveal(id: string): boolean {
    if (!this.on || this.revealed.has(id)) return false;
    if (this.last && !this.last.hidden.has(id) && !this.last.away.has(id)) return false;
    this.revealed.add(id);
    return true;
  }

  /** The "✓ N" of Node [id] was clicked: what is hidden right under it shows. True when it had any. */
  open(id: string): boolean {
    if (!this.on || this.opened.has(id)) return false;
    this.opened.add(id);
    return this.last?.marks.has(id) ?? true;
  }

  /** Another file is shown in the tab: what was shown by hand belongs to the last one. */
  forget(): void {
    this.revealed.clear();
    this.opened.clear();
    this.last = null;
  }

  /**
   * What to lay out of [shown] (the file's tree, or the branch looked at alone) for the file [root], with [keep] shown
   * whatever the options say (the selection, the branch looked at alone); [closedNow]: hide.ts. Null when nothing is on.
   */
  hide(shown: RawTopic, root: RawTopic, keep: readonly string[], hung?: HungOf, closedNow?: (t: RawTopic) => boolean): HideResult | null {
    if (!this.on) { this.last = null; return null; }
    this.last = hideView(shown, root, this.now, { keep: new Set([...keep, ...this.revealed]), open: this.opened, hung, closedNow });
    return this.last;
  }

  /**
   * What the layout depends on besides the file, as text: the options, what was shown by hand, and which of [selected]
   * the last layout showed only because they were selected (or would hide). While it is the same, a draw for a click can
   * use the last layout again (I4); a click that moves the selection off a Done Node lays out again, and it hides (rule 8).
   */
  key(selected: readonly string[]): string {
    if (!this.on) return this.now.hideTimes ? 'no time labels' : '';
    const l = this.last;
    const leaning = l ? selected.filter((id) => l.forced.has(id) || l.hidden.has(id) || l.away.has(id)) : [...selected];
    return JSON.stringify([lookState(this.now), [...this.revealed], [...this.opened], leaning]);
  }
}
