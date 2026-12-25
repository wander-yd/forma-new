// A card of an in-place board (mapview/localboards.ts): a Node with a status, drawn with its subtasks, Progress,
// manual status, Sprint pin, priority, note and Reference lines as the board's Display choices say. Lanes use the
// same dot, Progress, Manual and Reference pieces. Draws from the tree and calls back; it changes nothing itself.
import { type RawTopic, attached } from '../xmind';
import { noteOf } from '../note';
import { plainTitle } from '../note/words';
import { type Card, listedSubtasks } from '../board/projection';
import { type Display, fieldShown, noteMarkShown, splitDone } from '../board/display';
import { STATUS_TITLES, isLeafTask, isReference, manualOf, progressOf, rolledStatus } from '../board/model';
import { priorityOf } from '../board/priority';
import { fk, fkButton } from './dom';
import { noteIcon, priorityBadge, progressText, tagChips, timeBadge } from './badges';
import type { TimeMark } from '../whenmarks';
import { tagsOf } from '../tags';
import { childPicture } from '../attach/free';
import { drawTitle } from './title';
import type { Pictures } from '../attach/shown';
import { drawPicture } from './picturecard';

/** What a card asks of its board. */
export interface CardHooks {
  /** Draw the board again ([back]: the board's Node becomes a map branch again). */
  act(back: boolean): void;
  /** Change a display choice kept in the file: one undo step. */
  show(change: Partial<Display>): void;
  /** Back to Auto for the Node [id] that has a manual status. */
  auto(id: string): void;
  /** Done, or back to Backlog, for the subtask [id] (a Node with no child tasks). */
  tick(id: string): void;
  /** Called for every card and subtask drawn. */
  card(el: HTMLElement, t: RawTopic): void;
  /** Is the Node [id] pinned to an open Sprint? It wears a pin. */
  pinned(id: string): boolean;
  /** The time label of the Node [id], when it has a time (planner A2). */
  time(id: string): TimeMark | undefined;
  /** Where the file of picture card [t] is loaded from (F3b): it may live in another file, behind a door. Without it the card shows its name. */
  pictures?(t: RawTopic): Pictures;
}

/** One board's cards as they are drawn now: its Display choices and what is open this session. */
export interface CardContext {
  display: Display;
  /** Cards opened or closed by hand, by id. Kept when a card becomes a subtask after the grouping changes. */
  expanded: Map<string, boolean>;
  /** Reference lines unfolded, by the Node they sit under. */
  references: Map<string, boolean>;
  hooks: CardHooks;
}

/** The status dot of [t] (rolled up from its child tasks), with its name on hover. */
export function statusDot(parent: HTMLElement, t: RawTopic): HTMLElement {
  const status = rolledStatus(t);
  const mark = fk(parent, 'dot');
  mark.dataset.state = status;
  mark.title = STATUS_TITLES[status];
  mark.setAttribute('aria-label', STATUS_TITLES[status]);
  return mark;
}

/** Progress of a Node with child tasks: done over all of them, as "2/5". Nothing when there are none. */
export function progressBadge(parent: HTMLElement, t: RawTopic): void {
  const p = progressOf(t);
  if (!p) return;
  const el = fk(parent, 'progress', progressText(p));
  el.title = 'Tasks done';
  el.setAttribute('aria-label', `${p.done} of ${p.total} tasks done`);
}

/** "Manual" on a Node whose status was set by hand: a click sets it back to Auto. [name]: what it reads out. */
export function manualButton(parent: HTMLElement, t: RawTopic, name: string, hooks: CardHooks): HTMLButtonElement {
  const manual = fkButton(parent, 'Manual', () => hooks.auto(t.id));
  manual.className = 'fk-manual';
  manual.title = 'Status set by hand. Click for Auto';
  manual.setAttribute('aria-label', 'Back to Auto: ' + name);
  return manual;
}

// Reference material under [t]: one folded line, "Reference (n)", that unfolds to a plain outline.
// It is not a card and has no status, so nothing here is draggable or counted.
export function referenceLines(ctx: CardContext, parent: HTMLElement, t: RawTopic, key: string): void {
  const refs = attached(t).filter(isReference);
  if (!refs.length || ctx.display.hideReference) return;
  const open = ctx.references.get(key) ?? false;
  const box = fk(parent, 'ref');
  const toggle = fkButton(box, (open ? '▾ ' : '▸ ') + `Reference (${refs.length})`, () => {
    ctx.references.set(key, !open);
    ctx.hooks.act(false);
  });
  toggle.className = 'fk-reftoggle';
  toggle.dataset.look = '';
  toggle.setAttribute('aria-expanded', String(open));
  if (!open) return;
  const outline = (into: HTMLElement, n: RawTopic): void => {
    const item = fk(into, 'refitem', plainTitle(n.title ?? '') || 'Untitled');
    const kids = attached(n);
    if (!kids.length) return;
    const sub = fk(item, 'reflist');
    for (const k of kids) outline(sub, k);
  };
  const list = fk(box, 'reflist');
  for (const r of refs) outline(list, r);
}

/**
 * Draws [t] in [parent]: a card of its cell ([depth] 0, data-task) or a subtask inside a card (data-sub). [card] is
 * the board's card for it, when it is one; a subtask card (Subtasks: Cards) shows the Node it sits under.
 */
export function drawTaskCard(ctx: CardContext, parent: HTMLElement, t: RawTopic, depth: number, card?: Card): void {
  const { display, hooks } = ctx;
  const row = fk(parent, depth ? 'sub' : 'task');
  if (depth) row.dataset.sub = t.id;
  else {
    row.dataset.task = t.id;
    if (!isLeafTask(t)) row.dataset.rolled = rolledStatus(t);
    // Subtasks: Cards. A subtask card is a card of its own, drawn with the name of the Node it sits under.
    if (card?.parent !== undefined) row.dataset.nested = 'true';
  }
  hooks.card(row, t);
  // A Node that is only a picture is drawn as the picture (F3b): no status, Progress or text.
  const picture = childPicture(t);
  if (picture) {
    row.classList.add('fk-picture');
    drawPicture(row, t, picture, hooks.pictures?.(t));
    if (card?.parent !== undefined) fk(row, 'path', '↳ ' + card.parent).title = card.path || card.parent;
    return;
  }
  const line = fk(row, 'line');
  // The arrow, the dot and the title stay together at the top left; only the badges wrap below them.
  const head = fk(line, 'head');
  const listed = display.subtasks === 'inside' && fieldShown(display, 'subtasks');
  const children = listed ? listedSubtasks(t) : [];
  const open = ctx.expanded.get(t.id) ?? (depth === 0);
  const name = plainTitle(t.title ?? '') || 'Untitled';
  if (children.length) {
    const b = fkButton(head, open ? '▾' : '▸', () => {
      ctx.expanded.set(t.id, !open);
      hooks.act(false);
    });
    b.dataset.look = '';
    b.setAttribute('aria-label', (open ? 'Collapse ' : 'Expand ') + name);
    b.setAttribute('aria-expanded', String(open));
  }
  if (depth) {
    const status = rolledStatus(t);
    // A subtask with no tasks of its own: its dot is a tick box. Otherwise the dot only shows the status.
    const tick = isLeafTask(t) ? fkButton(head, '', () => hooks.tick(t.id)) : null;
    const mark = statusDot(tick ?? head, t);
    if (status === 'done') row.dataset.done = 'true';
    if (tick) {
      tick.className = 'fk-tick';
      tick.dataset.shows = '';
      tick.setAttribute('role', 'checkbox');
      tick.setAttribute('aria-checked', String(status === 'done'));
      tick.setAttribute('aria-label', name);
      tick.title = status === 'done' ? 'Done. Click for Backlog' : 'Click to mark Done';
      mark.removeAttribute('aria-label');
    }
  }
  const text = fk(head, 'text');
  drawTitle(text, t.title ?? '');
  text.title = name; // a title shows at most two lines (one when compact); the hover has all of it
  // A note whose text is not on the card: its page icon, which opens the note window on hover (NP1b).
  if (noteOf(t).trim() !== '' && noteMarkShown(display, depth)) noteIcon(head, t.id, 'fk-noteicon');
  if (!isLeafTask(t) && fieldShown(display, 'progress')) progressBadge(line, t);
  // A manual status only means something on a Node with child tasks.
  if (!depth && !isLeafTask(t) && manualOf(t)) manualButton(line, t, name, hooks);
  if (hooks.pinned(t.id)) fk(line, 'pin fb-pin').title = 'In a Sprint';
  const priority = fieldShown(display, 'priority') ? priorityOf(t) : 0;
  if (priority) priorityBadge(line, priority, 'fk-priority');
  const time = fieldShown(display, 'when') ? hooks.time(t.id) : undefined;
  if (time) timeBadge(line, time, 'fk-when');
  if (fieldShown(display, 'tags')) tagChips(row, tagsOf(t), 'fk-tags');
  if (!depth && noteOf(t) && fieldShown(display, 'note')) fk(row, 'preview', noteOf(t));
  if (open && children.length) {
    // Done subtasks fold into one "N done" line, open or closed as the file says, unless Done subtasks is Show.
    const { shown, done, unfolded } = splitDone(display, t.id, children, child => rolledStatus(child) === 'done');
    const list = fk(row, 'list');
    for (const child of shown) drawTaskCard(ctx, list, child, depth + 1);
    if (done.length) {
      const fold = fkButton(list, (unfolded ? '▾ ' : '▸ ') + `${done.length} done`, () =>
        hooks.show({ doneOpen: unfolded ? display.doneOpen.filter(x => x !== t.id) : [...display.doneOpen, t.id] }));
      fold.className = 'fk-donefold';
      fold.dataset.look = '';
      fold.setAttribute('aria-expanded', String(unfolded));
      fold.title = unfolded ? 'Fold the done subtasks' : 'Show the done subtasks';
      if (unfolded) for (const child of done) drawTaskCard(ctx, list, child, depth + 1);
    }
  }
  if (card?.parent !== undefined) {
    const under = fk(row, 'path', '↳ ' + card.parent);
    under.title = card.path || card.parent;
  }
  if (!display.compact) referenceLines(ctx, row, t, t.id);
}
