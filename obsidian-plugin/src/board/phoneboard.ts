// The DOM of one in-place board on a phone (Kanban on a phone, P6, docs/design/phone-notes.md section 7): one column the width
// of a phone. The board's name and how many cards are done, then the cards by status, WIP first and Done folded; a board
// with lanes is a section per lane that folds. The same rows as the Sprint box's list (cards/phonecard.ts). Nothing here
// changes the file: it calls back through its hooks, and keeps nothing. mapview/localboards.ts listens.
import type { RawTopic } from '../xmind';
import { noteOf } from '../note';
import { plainTitle } from '../note/words';
import { fk, fkButton } from '../cards/dom';
import { drawPhoneRow } from '../cards/phonecard';
import type { TimeMark } from '../whenmarks';
import { type Display } from './display';
import { drawBoardName } from './boardname';
import { isLeafTask, rolledStatus } from './model';
import { objectBoard } from './projection';
import { DIRECT_COLOUR, branchColour, colourIndexes } from '../core/colours';
import { childPicture } from '../attach/free';
import { baseName } from '../attach/embed';
import { tagsOf } from '../tags';
import type { Pictures } from '../attach/shown';
import { type PhoneState, boardTag, groupTitle, phoneSections } from './phonelist';

/** What a phone's board keeps for this session only: the lanes folded and the sections whose Done is open. */
export interface PhonePreference extends PhoneState {
  folded: Set<string>;
  doneOpen: Set<string>;
}

export interface PhoneBoardHooks {
  /** Called for every card drawn (it is marked selected there). */
  card(el: HTMLElement, t: RawTopic): void;
  /** Something the person opened or folded changed: draw the board again. */
  redraw(): void;
  /** A board beside its branch: goes to the branch on the map (its name pressed). */
  home(): void;
  /** Where a picture card's file is loaded from (F3b). */
  pictures?(t: RawTopic): Pictures;
  /** The time label of the Node [id], when it has a time (planner A2). */
  time(id: string): TimeMark | undefined;
}

/** The width of a board on a phone, in map px: a phone's width at 100%, so one card is one row. */
export const PHONE_BOARD_WIDTH = 360;

/** The list that shows Node [scope], drawn for Node [frame] (itself, for a board in place: board/frame.ts). */
export function buildPhoneBoard(doc: Document, frame: string, scope: RawTopic, state: PhonePreference, display: Display, hooks: PhoneBoardHooks): HTMLElement {
  const data = objectBoard(scope, scope.id, display.grouping, display.subtasks)!;
  const root = doc.createElement('div');
  root.className = 'fkp-board';
  root.dataset.localBoard = frame;
  root.style.width = PHONE_BOARD_WIDTH + 'px';
  const sections = phoneSections(data, state);
  const head = fk(root, 'phead');
  drawBoardName(head, scope, frame, () => hooks.home());
  const total = sections.reduce((n, s) => n + s.total, 0), done = sections.reduce((n, s) => n + s.done, 0);
  const tally = fk(head, 'ptally', `${done} of ${total} done`);
  tally.dataset.tally = `${done}/${total}`;
  if (!sections.length) fk(root, 'pempty', 'No cards yet.');
  const lanes = data.lanes.map((l) => l.area.id);
  const laneColours = colourIndexes(data.lanes.map((l) => l.area));
  for (const s of sections) {
    const colour = s.area && lanes.includes(s.id) ? branchColour(laneColours[lanes.indexOf(s.id)]) : DIRECT_COLOUR;
    if (data.lanes.length) {
      // A lane: one 44 px line that folds it, with the lane's name and how many of its cards are done.
      const lane = fkButton(root, '', () => {
        if (!state.folded.delete(s.id)) state.folded.add(s.id);
        hooks.redraw();
      });
      lane.className = 'fkp-lane';
      lane.dataset.look = '';
      lane.dataset.section = s.id;
      lane.style.setProperty('--fs-color', colour);
      lane.setAttribute('aria-expanded', String(!s.folded));
      fk(lane, 'parrow', s.folded ? '▸' : '▾');
      fk(lane, 'pname', plainTitle(s.title) || 'Untitled');
      fk(lane, 'pcount', `${s.done} / ${s.total}`);
    }
    for (const g of s.groups) {
      const line = fk(root, 'pgroup');
      line.dataset.status = g.status;
      // Done is one line that opens and folds; WIP and Backlog are only a heading.
      if (g.status === 'done') {
        const b = fkButton(line, groupTitle(g), () => {
          if (!state.doneOpen.delete(s.id)) state.doneOpen.add(s.id);
          hooks.redraw();
        });
        b.className = 'fkp-done';
        b.dataset.look = '';
        b.dataset.section = s.id;
        b.setAttribute('aria-expanded', String(g.shown));
      } else fk(line, 'pgrouptitle', groupTitle(g));
      if (!g.shown) continue;
      for (const card of g.cards) {
        const t = card.topic;
        // A card with tasks of its own takes its status from them: there is nothing to tick on it.
        // A Node that is only a picture is a picture card: a small picture and its file's name, no tick (F3b).
        const picture = childPicture(t);
        const row = drawPhoneRow(root, {
          id: t.id, attr: 'data-task', status: rolledStatus(t), title: picture ? baseName(picture.target) : plainTitle(t.title ?? '') || 'Untitled', written: picture ? undefined : t.title ?? '',
          tag: picture ? null : boardTag(t, display.hidden, card.parent),
          tags: picture || display.hidden.includes('tags') ? [] : tagsOf(t), tick: !picture && isLeafTask(t), colour: s.area ? colour : DIRECT_COLOUR,
          note: !picture && noteOf(t).trim() !== '', // a phone's row never shows the note text
          time: picture || display.hidden.includes('when') ? undefined : hooks.time(t.id),
          ...(picture ? { picture: { url: hooks.pictures?.(t).url(picture.target) ?? null, target: picture.target } } : {}),
        });
        hooks.card(row, t);
      }
    }
  }
  return root;
}
