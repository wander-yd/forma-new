// One card as the phone's list draws it (Sprint module M5 and Kanban on a phone, docs/design/phone-notes.md section 7): a row
// at least 44 px high with a tick on the left, the title (two lines at most) and one small tag on the right. The colour bar
// of its area is kept. The Sprint box (mapview/sprintboxes.ts) and the board (mapview/localboards.ts) listen for the
// clicks; this only draws.
import { type SprintCard, subRows } from '../sprint/cards';
import { phoneTag } from '../sprint/phonelist';
import type { Status } from '../board/model';
import { button, part } from './dom';
import { type SubContext, count } from './sprintcard';
import { fieldShown } from '../board/display';
import { CARD_TAGS, SUB_TAGS, noteIcon, tagChips, timeBadge } from './badges';
import type { TimeMark } from '../whenmarks';
import { noteOf } from '../note';
import { tagsOf } from '../tags';
import { drawTitle } from './title';

/** What a row of the list shows. */
export interface PhoneRow {
  /** The Node's id. It goes in the attribute [attr] of the row (and in data-tick of the tick). */
  id: string;
  attr: 'data-scard' | 'data-task' | 'data-sub';
  status: Status;
  title: string;
  /** The title as written, when the row draws it with its formatting ([title] is then its words). */
  written?: string;
  tag: string | null;
  /** The colour bar on the left, any CSS colour. */
  colour: string;
  /** Show a tick: a Node that takes a status has one (a note box, a card folded into a note and a card with tasks of its own do not). */
  tick: boolean;
  /** A card folded into a note: no id to act on. */
  folded?: boolean;
  /** How far a task is indented under its card (0 for a card). */
  depth?: number;
  /** A small line under the title: the lane a card sits in (SL1). */
  sub?: string;
  /** The Node's tags, as chips under the title. */
  tags?: string[];
  /** The most chips the row shows (a card: 3, a task under it: 2). */
  tagLimit?: number;
  /** The Node's time, a small tag on the right (planner A2). */
  time?: TimeMark;
  /** The Node holds a note: its row wears the page icon, a mark only (the card's menu has Show note; NP1b). */
  note?: boolean;
  /** A picture card (F3b): a small picture in front of the title (its file's name). [url] is null when the file is missing. */
  picture?: { url: string | null; target: string };
}

/** Draws [row] in [parent]. */
export function drawPhoneRow(parent: HTMLElement, row: PhoneRow): HTMLElement {
  const card = part(parent, 'fsp-card');
  card.style.setProperty('--fs-color', row.colour);
  if (row.folded) card.dataset.folded = '';
  else card.setAttribute(row.attr, row.id);
  card.dataset.status = row.status;
  if (row.depth) card.style.setProperty('--fs-pdepth', String(row.depth));
  if (row.tick && !row.folded) {
    const done = row.status === 'done';
    const box = card.ownerDocument.createElement('button');
    box.type = 'button';
    box.className = 'fsp-tick';
    box.dataset.shows = '';
    box.dataset.tick = row.id;
    box.setAttribute('aria-pressed', String(done));
    box.setAttribute('aria-label', (done ? 'Not done: ' : 'Done: ') + row.title);
    box.textContent = done ? '✓' : '';
    card.appendChild(box);
  }
  if (row.picture?.url) {
    const img = card.ownerDocument.createElement('img');
    img.className = 'fsp-thumb';
    img.src = row.picture.url;
    img.alt = row.title;
    img.draggable = false;
    img.dataset.embed = row.picture.target;
    card.appendChild(img);
  }
  const text = row.sub ? part(card, 'fsp-text') : card;
  const name = part(text, 'fsp-title', row.title);
  if (row.written !== undefined) drawTitle(name, row.written, true);
  if (row.sub) part(text, 'fsp-lane', row.sub);
  if (row.note && !row.folded) noteIcon(card, row.id, 'fsp-noteicon');
  if (row.tag) part(card, 'fsp-tag', row.tag);
  if (row.time) timeBadge(card, row.time, 'fsp-when');
  if (row.tags?.length) tagChips(card, row.tags, 'fsp-tags', row.tagLimit ?? CARD_TAGS);
  return card;
}

/**
 * Draws Sprint card [c] in [parent]. It carries its Node's id in data-scard, like the desktop's card. [tick]: a Node that takes a
 * status has the tick (a note box and a card folded into a note have none).
 */
export function drawPhoneCard(parent: HTMLElement, c: SprintCard, colours: string[], tick: boolean, subs?: SubContext): HTMLElement {
  const colour = c.area >= 0 ? colours[c.area % colours.length] : '#929ba9';
  const card = drawPhoneRow(parent, {
    id: c.topic.id, attr: 'data-scard', status: c.status, title: c.title, written: c.written, tag: phoneTag(c, !subs || fieldShown(subs.display, 'priority')), tick, colour, folded: !!c.folded, sub: c.lane,
    tags: !subs || fieldShown(subs.display, 'tags') ? tagsOf(c.topic) : [], note: noteOf(c.topic).trim() !== '',
    time: !c.folded && subs && fieldShown(subs.display, 'when') ? subs.time?.(c.topic.id) : undefined,
  });
  if (subs && c.subs.length > 0 && fieldShown(subs.display, 'subtasks')) {
    // The fold at the row's right end: a 44 px button that hides the card's whole list of tasks, or shows it again
    // (a card folded into a note has no Node to hold it).
    const folded = subs.foldedCards.includes(c.topic.id);
    if (!c.folded && !subs.locked) {
      const fold = button(card, folded ? '▸' : '▾', () => subs.hooks.foldCard(c.topic.id, !folded));
      fold.dataset.look = '';
      fold.className = 'fsp-fold';
      fold.setAttribute('aria-expanded', String(!folded));
      fold.setAttribute('aria-label', (folded ? 'Show the subtasks of ' : 'Fold the subtasks of ') + c.title);
    }
    drawPhoneSubs(parent, c, colour, subs);
  }
  return card;
}

/**
 * The tasks of card [c] as rows under it, each with its title and, where it has no tasks of its own, a tick (the box turns
 * a tap on it into Done or back to Backlog). They carry data-sub, not data-scard: a tap on one never opens the card. Open
 * unless folded on the desktop (there is no arrow here); the done ones fold into one "N done" line per list.
 */
function drawPhoneSubs(parent: HTMLElement, c: SprintCard, colour: string, ctx: SubContext): void {
  for (const row of subRows(c.subs, c.topic.id, ctx.display, ctx.expanded, ctx.foldedCards, ctx.allShown)) {
    if (row.kind === 'more') {
      const line = button(parent, `+${row.count}`, () => ctx.hooks.more(row.parent));
      line.dataset.look = '';
      line.className = 'fsp-submore';
      line.style.setProperty('--fs-pdepth', '1');
      line.setAttribute('aria-label', `Show ${row.count} more lines`);
      continue;
    }
    if (row.kind === 'less') {
      if (ctx.locked) continue;
      const line = button(parent, 'Show less', () => ctx.hooks.less(row.parent));
      line.dataset.look = '';
      line.className = 'fsp-submore';
      line.style.setProperty('--fs-pdepth', '1');
      continue;
    }
    if (row.kind === 'folded') {
      const line = button(parent, `▸ ${count(row.count)}`, () => ctx.hooks.foldCard(row.parent, false));
      line.dataset.look = '';
      line.className = 'fsp-subfolded';
      line.style.setProperty('--fs-pdepth', '1');
      line.setAttribute('aria-expanded', 'false');
      continue;
    }
    if (row.kind === 'done') {
      const fold = button(parent, (row.unfolded ? '▾ ' : '▸ ') + `${row.count} done`, () => { if (!row.unfolded) ctx.hooks.more(c.topic.id); ctx.hooks.fold(row.parent); });
      fold.dataset.look = '';
      fold.className = 'fsp-subdone';
      fold.style.setProperty('--fs-pdepth', String(row.depth + 1));
      fold.setAttribute('aria-expanded', String(row.unfolded));
      continue;
    }
    const { sub } = row;
    drawPhoneRow(parent, { id: sub.id, attr: 'data-sub', status: sub.status, title: sub.title, written: sub.written, tag: null, tick: sub.leaf, colour, depth: row.depth + 1, note: sub.note,
      tags: fieldShown(ctx.display, 'tags') ? sub.tags : [], tagLimit: SUB_TAGS, time: fieldShown(ctx.display, 'when') ? ctx.time?.(sub.id) : undefined });
  }
}
