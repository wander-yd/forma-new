// One Sprint card as drawn by the Sprint box (mapview/sprintboxes.ts): its title, priority, path, Progress and carried count, with the colour of its area.
import { type SprintCard, subRows } from '../sprint/cards';
import { type Display, fieldShown } from '../board/display';
import { type Status, STATUS_TITLES } from '../board/model';
import type { SprintRecord } from '../sprint/end';
import { button, part } from './dom';
import { SUB_TAGS, noteIcon, priorityBadge, progressText, tagChips, timeBadge } from './badges';
import type { TimeMark } from '../whenmarks';
import { noteOf } from '../note';
import { tagsOf } from '../tags';
import { drawTitle } from './title';

/**
 * How a card of a Sprint box is drawn: the box's Display choices (which fields, compact, the done tasks folded), and what a
 * click on a task does (the box writes; this only draws).
 */
export interface SubContext {
  display: Display;
  /** Tasks folded (false) or opened (true) by hand, by id; open when absent. */
  expanded: ReadonlyMap<string, boolean>;
  /** The cards whose whole list of tasks is folded (their ids, from the file). */
  foldedCards: readonly string[];
  /** The cards whose long list of tasks shows every line, not the first few and a "+N" (their ids, this session). */
  allShown: ReadonlySet<string>;
  /** The list shows what a search found (docs/design/search.md, "Inside a Sprint box"): the card has no fold button, its arrows wait. */
  locked?: boolean;
  /** The time label of a Node, when it has a time (planner A2). */
  time?(id: string): TimeMark | undefined;
  hooks: {
    /** The tick of a task with no tasks of its own: Done, or back to Backlog (the status it shows now is [status]). */
    tick(id: string, status: Status): void;
    /** The "N done" line of the list under [parent] was clicked. */
    fold(parent: string): void;
    /** The arrow of task [id] was clicked. */
    open(id: string, open: boolean): void;
    /** The ▸/▾ at the top right of card [id]: fold its whole list of tasks ([fold] true), or show it again. */
    foldCard(id: string, fold: boolean): void;
    /** The "+N" line under card [parent] was clicked, or a task of it was opened: show every line of its list. */
    more(parent: string): void;
    /** The "Show less" line under card [parent] was clicked: cut its list again. */
    less(parent: string): void;
  };
}

/**
 * Draws card [c] in [parent]. A card of the Sprint carries its Node's id in data-scard; a card that can be added
 * ([add] given) carries it in data-cand and has a + that adds it. [when]: a time label to show on a card with no [subs].
 */
export function drawSprintCard(parent: HTMLElement, c: SprintCard, colours: string[], add?: () => void, subs?: SubContext, when?: TimeMark): HTMLElement {
  const card = part(parent, add ? 'fs-card fs-cand' : 'fs-card');
  const shows = (f: 'subtasks' | 'priority' | 'progress' | 'tags' | 'when'): boolean => !subs || fieldShown(subs.display, f);
  if (subs?.display.compact) card.classList.add('fs-compact');
  card.style.setProperty('--fs-color', c.area >= 0 ? colours[c.area % colours.length] : '#929ba9');
  // A card folded into a note has no Node to select, drag or open: it is shown, and End Sprint moves it.
  if (c.folded) card.dataset.folded = '';
  else card.dataset[add ? 'cand' : 'scard'] = c.topic.id;
  card.dataset.status = c.status;
  if (!add && !c.folded) card.setAttribute('role', 'button');
  const top = part(card, 'fs-cardtop');
  drawTitle(part(top, 'fs-title'), c.written ?? c.title, true);
  // A Sprint card shows no note text, so a note is always its page icon (NP1b). A card folded into a note has no Node.
  if (!c.folded && noteOf(c.topic).trim() !== '') noteIcon(top, c.topic.id, 'fs-noteicon');
  if (add) {
    const plus = button(top, '+', add);
    plus.className = 'fs-plus';
    plus.setAttribute('aria-label', 'Add ' + c.title);
    plus.title = 'Add to Sprint';
  }
  if (shows('tags')) tagChips(card, tagsOf(c.topic), 'fs-tags');
  const listed = !!subs && c.subs.length > 0 && shows('subtasks');
  // A card to add and a card folded into a note have no Node to hold a fold.
  if (subs && listed && !subs.locked && !add && !c.folded) {
    const folded = subs.foldedCards.includes(c.topic.id);
    const fold = button(top, folded ? '▸' : '▾', () => subs.hooks.foldCard(c.topic.id, !folded));
    fold.dataset.look = '';
    fold.className = 'fs-cardfold';
    fold.setAttribute('aria-expanded', String(!folded));
    fold.setAttribute('aria-label', (folded ? 'Show the subtasks of ' : 'Fold the subtasks of ') + c.title);
    fold.title = folded ? 'Show the subtasks' : 'Fold the subtasks';
  }
  if (subs && listed) drawSubs(card, c, subs);
  const foot = part(card, 'fs-foot');
  if (c.priority && shows('priority')) priorityBadge(foot, c.priority);
  const time = when ?? (!c.folded && shows('when') ? subs?.time?.(c.topic.id) : undefined);
  if (time) timeBadge(foot, time, 'fs-when');
  const where = [c.path, c.progress && shows('progress') ? progressText(c.progress) : ''].filter(Boolean).join(' · ');
  if (where) part(foot, 'fs-path', where).title = c.path;
  if (c.carried > 0) part(foot, 'fs-carried', `carried ${c.carried}×`);
  return card;
}

/** "1 subtask", "3 subtasks". */
export const count = (n: number): string => `${n} subtask${n === 1 ? '' : 's'}`;

/** The tasks of card [c] under its title: an arrow where a task has tasks, a tick where it has none, and one "N done" line for each list's done ones. */
function drawSubs(card: HTMLElement, c: SprintCard, ctx: SubContext): void {
  const list = part(card, 'fs-sublist');
  for (const row of subRows(c.subs, c.topic.id, ctx.display, ctx.expanded, ctx.foldedCards, ctx.allShown)) {
    if (row.kind === 'more') {
      // A long list is cut: one line that shows the rest.
      const line = button(list, `+${row.count}`, () => ctx.hooks.more(row.parent));
      line.dataset.look = '';
      line.className = 'fs-submore';
      line.title = `Show ${row.count} more lines`;
      continue;
    }
    if (row.kind === 'less') {
      // A search shows the whole list: there is nothing to cut then.
      if (ctx.locked) continue;
      const line = button(list, 'Show less', () => ctx.hooks.less(row.parent));
      line.dataset.look = '';
      line.className = 'fs-submore';
      continue;
    }
    if (row.kind === 'folded') {
      // The list folded by hand: one line that opens it again.
      const line = button(list, `▸ ${count(row.count)}`, () => ctx.hooks.foldCard(row.parent, false));
      line.dataset.look = '';
      line.className = 'fs-subfolded';
      line.setAttribute('aria-expanded', 'false');
      line.title = 'Show the subtasks';
      continue;
    }
    if (row.kind === 'done') {
      // The done tasks just opened are not to be cut off either.
      const fold = button(list, (row.unfolded ? '▾ ' : '▸ ') + `${row.count} done`, () => { if (!row.unfolded) ctx.hooks.more(c.topic.id); ctx.hooks.fold(row.parent); });
      fold.dataset.look = '';
      fold.className = 'fs-subdone';
      fold.style.setProperty('--fs-depth', String(row.depth));
      fold.setAttribute('aria-expanded', String(row.unfolded));
      fold.title = row.unfolded ? 'Fold the done subtasks' : 'Show the done subtasks';
      continue;
    }
    const { sub } = row;
    const line = part(list, 'fs-sub');
    line.dataset.sub = sub.id;
    line.dataset.status = sub.status;
    line.style.setProperty('--fs-depth', String(row.depth));
    if (row.arrow) {
      // The tasks just opened are not to be cut off: the card shows its whole list.
      const arrow = button(line, row.open ? '▾' : '▸', () => { if (!row.open) ctx.hooks.more(c.topic.id); ctx.hooks.open(sub.id, !row.open); });
      arrow.dataset.look = '';
      arrow.className = 'fs-subarrow';
      arrow.disabled = !!ctx.locked;
      arrow.setAttribute('aria-expanded', String(row.open));
      arrow.setAttribute('aria-label', (row.open ? 'Collapse ' : 'Expand ') + sub.title);
    } else part(line, 'fs-subgap');
    const dot = part(sub.leaf ? button(line, '', () => ctx.hooks.tick(sub.id, sub.status)) : line, 'fs-subdot');
    dot.dataset.state = sub.status;
    if (sub.leaf) {
      const tick = dot.parentElement!;
      tick.className = 'fs-subtick';
      tick.dataset.shows = '';
      tick.setAttribute('role', 'checkbox');
      tick.setAttribute('aria-checked', String(sub.status === 'done'));
      tick.setAttribute('aria-label', sub.title);
      tick.title = sub.status === 'done' ? 'Done. Click for Backlog' : 'Click to mark Done';
    } else dot.title = STATUS_TITLES[sub.status];
    const name = part(line, 'fs-subtitle');
    drawTitle(name, sub.written ?? sub.title, true);
    name.title = sub.title;
    if (sub.note) noteIcon(line, sub.id, 'fs-noteicon fs-subnote');
    const time = fieldShown(ctx.display, 'when') ? ctx.time?.(sub.id) : undefined;
    if (time) timeBadge(line, time, 'fs-subwhen');
    if (fieldShown(ctx.display, 'tags')) tagChips(line, sub.tags, 'fs-subtags', SUB_TAGS);
  }
}

/** What an ended Sprint held when it ended, read only: done, kept, moved on, back to Backlog, and its note. */
export function drawSprintRecord(parent: HTMLElement, r: SprintRecord, cls = 'fs-record'): HTMLElement {
  const box = part(parent, cls);
  const section = (name: string, kind: string, items: string[]): void => {
    if (items.length === 0) return;
    const sec = part(box, 'fs-rec');
    sec.dataset.rec = kind;
    part(sec, 'fs-rec-title', name);
    for (const t of items) part(sec, 'fs-rec-item', t);
  };
  section('Done', 'done', r.done);
  section('Not done, kept here', 'kept', r.kept);
  section('Moved to the next Sprint', 'next', r.moved.filter((m) => m.to === 'next').map((m) => m.title));
  section('Back to Backlog', 'backlog', r.moved.filter((m) => m.to === 'backlog').map((m) => m.title));
  if (r.sprint.note) { const n = part(box, 'fs-rec'); n.dataset.rec = 'note'; part(n, 'fs-rec-title', 'Note'); part(n, 'fs-rec-note', r.sprint.note); }
  if (r.total === 0) part(box, 'fs-rec-empty', 'No cards were in this Sprint.');
  return box;
}
