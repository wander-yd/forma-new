// The DOM of one in-place board (refactor R8 split it from mapview/localboards.ts, which keeps the control: input,
// drags, the card editor, the drop of Nodes). Drawn from the file and this session's choices; it calls back through
// its hooks and keeps nothing itself.
import { DIRECT_COLOUR, branchColour, colourIndexes } from '../core/colours';
import { type RawTopic, attached } from '../xmind';
import { waitingCount } from '../note';
import { cardsWithSubtasks, objectBoard } from './projection';
import { BOARD_WIDTH, type Display, CARD_FIELDS, fieldShown } from './display';
import { STATUSES, STATUS_TITLES, type Status, isLeafTask, isReference, manualOf } from './model';
import { MORE_HEAD } from '../menuitems';
import { DIRECT } from './objectcards';
import { plainTitle } from '../note/words';
import { drawBoardName } from './boardname';
import { fk, fkButton } from '../cards/dom';
import { drawDisplayPanel } from '../cards/displaypanel';
import { type CardContext, type CardHooks, drawTaskCard, manualButton, progressBadge, referenceLines, statusDot } from '../cards/taskcard';
import { timeBadge } from '../cards/badges';

// What a board keeps for this session only. Whether it is a board and how it is shown live in the file (formaKanban).
export interface BoardPreference {
  // Explicit choices survive a card becoming a subtask when grouping changes.
  expanded: Map<string, boolean>;
  // Reference lines unfolded, by the Node they sit under. Folded until opened; kept for this session only.
  references: Map<string, boolean>;
  // The Display choices are open under the board's title. Session only; the choices themselves are in the file.
  displayOpen: boolean;
}

// One colour per lane, in the map's branch colours (core/colours.ts); Direct tasks stay grey. Drawn by .fk-grouped in styles.css.
// A board with lanes on the left has a 120 px lane column; resized, the column keeps that share.
const LANE_COLUMN = 120;
/** The lane column's width (--fk-lane) for a board [width] px wide. */
export const laneWidth = (width: number): string => Math.round(LANE_COLUMN * width / BOARD_WIDTH) + 'px';

export interface BoardHooks extends CardHooks {
  /** The board's own menu (the right-click menu of its Node), its corner at [x], [y] (px in the page). */
  more(x: number, y: number, fold: FoldAll | null): void;
  add(row: string, status: Status): void;
  /** A board beside its branch: goes to the branch on the map (its name pressed). */
  home(): void;
  /** Bring back as cards the statuses the note kept whose lines are gone (Back to note, PR 6a). */
  restore(): void;
}

/** "Collapse all" or "Expand all" of a board's subtask lists, as its ⋯ offers it: which of the two, and doing it. */
export interface FoldAll { collapse: boolean; press(): void }

/** The board that shows Node [scope], drawn for Node [frame] (itself, for a board in place: board/frame.ts). */
export function buildBoard(doc: Document, frame: string, scope: RawTopic, state: BoardPreference, display: Display, hooks: BoardHooks): HTMLElement {
  const { act } = hooks;
  const data = objectBoard(scope, scope.id, display.grouping, display.subtasks)!;
  const div = fk, button = fkButton;
  const cards: CardContext = { display, expanded: state.expanded, references: state.references, hooks };
  const root = doc.createElement('div');
  root.className = 'fk-board';
  root.dataset.localBoard = frame;
  if (display.compact) root.classList.add('fk-compact');
  // The size set by dragging the corner. The lane column keeps its share of the width; extra height goes to the rows.
  if (display.width !== null) root.style.width = display.width + 'px';
  if (display.height !== null) {
    root.style.minHeight = display.height + 'px';
    root.classList.add('fk-sized');
  }
  const header = div(root, 'bar');
  drawBoardName(header, scope, frame, () => hooks.home(), true);
  // One press folds the subtask list of every card, the next opens them all again: in the ⋯ menu. Session only, like a card's own arrow.
  const foldable = display.subtasks === 'inside' && fieldShown(display, 'subtasks') ? cardsWithSubtasks(data) : [];
  const fold = (): FoldAll | null => {
    if (!foldable.length) return null;
    const collapse = foldable.some(id => state.expanded.get(id) ?? true);
    return { collapse, press: () => { for (const id of foldable) state.expanded.set(id, !collapse); act(false); } };
  };
  // The head of a box (UI review 2, T2): name and kind on the left; on the right Display (Lanes, Lane style, Reference and
  // what the cards show, each with its name) and ⋯ (Collapse all, then the board's own menu: Turn into mind map, Back to note, …).
  const displayButton = button(header, 'Display', () => {
    state.displayOpen = !state.displayOpen;
    act(false);
  });
  displayButton.className = 'fk-displaybutton forma-boxbtn';
  displayButton.setAttribute('aria-expanded', String(state.displayOpen));
  displayButton.title = 'What the board shows';
  displayButton.setAttribute('aria-label', 'Display');
  const more = button(header, '⋯', () => { const r = more.getBoundingClientRect(); hooks.more(r.left, r.bottom + 2, fold()); });
  more.className = 'fk-morebutton forma-boxbtn';
  more.dataset.look = '';
  more.title = MORE_HEAD.title;
  more.setAttribute('aria-label', MORE_HEAD.title);
  // The note this board was opened from kept statuses whose lines were edited away. Never dropped: one click
  // brings them back as cards (docs/design/kanban-notebox-roundtrip.md).
  // (In the board of the Node itself; a second look at it does not ask again.)
  const waiting = frame === scope.id ? waitingCount(scope) : 0;
  if (waiting) {
    const box = div(root, 'waiting');
    const restore = button(box, `Restore ${waiting} ${waiting === 1 ? 'card' : 'cards'}`, () => hooks.restore());
    restore.className = 'fk-restore';
    restore.title = `${waiting === 1 ? 'A status' : 'Statuses'} kept from the note whose ${waiting === 1 ? 'line is' : 'lines are'} no longer in its text. Bring ${waiting === 1 ? 'it' : 'them'} back as ${waiting === 1 ? 'a card' : 'cards'}.`;
  }
  if (state.displayOpen) {
    // What a card shows. Each choice is saved in the file as one undo step; only what differs from the default is stored.
    drawDisplayPanel(root, display, { fields: CARD_FIELDS, subtasks: true, done: true, lanes: true, laneStyle: data.lanes.length > 0, reference: hasReference(scope) }, hooks.show);
  }
  referenceLines(cards, root, scope, scope.id);

  const heads = div(root, 'grid fk-heads');
  if (data.lanes.length) {
    root.classList.add('fk-grouped');
    if (display.style === 'top') root.classList.add('fk-top');
    div(heads, 'corner').setAttribute('aria-hidden', 'true');
    if (display.width !== null && display.style !== 'top') root.style.setProperty('--fk-lane', laneWidth(display.width));
  }
  for (const status of STATUSES) {
    const head = div(heads, 'label');
    div(head, 'dot').dataset.state = status;
    div(head, 'text', STATUS_TITLES[status]);
    const total = data.lanes.reduce((n, lane) => n + lane.columns[status].length, data.direct[status].length);
    div(head, 'count', String(total));
  }
  const laneColours = colourIndexes(data.lanes.map(l => l.area));
  const section = (id: string, title: string, columns: typeof data.direct, area: RawTopic | null) => {
    const row = div(root, 'grid fk-row');
    row.dataset.row = id;
    if (data.lanes.length) {
      const at = data.lanes.findIndex(l => l.area.id === id);
      row.style.setProperty('--fk-c', at < 0 ? DIRECT_COLOUR : branchColour(laneColours[at]));
    }
    const top = display.style === 'top' && data.lanes.length > 0;
    const folded = top && display.folded.includes(id);
    if (title) {
      const lane = div(row, 'lane');
      // The arrow, the dot and the name stay together at the top left; the badges wrap below them.
      const head = div(lane, 'lanehead');
      if (top) {
        // The arrow folds the row away; the Nodes under it are not touched.
        const fold = button(head, folded ? '▸' : '▾', () => hooks.show({ folded: folded ? display.folded.filter(x => x !== id) : [...display.folded, id] }));
        fold.className = 'fk-fold';
        fold.dataset.look = '';
        fold.setAttribute('aria-label', (folded ? 'Unfold ' : 'Fold ') + title);
        fold.setAttribute('aria-expanded', String(!folded));
      }
      if (area) {
        // A lane is a Node with child tasks: it shows its status, Progress and any status set by hand, like a card.
        // Selecting it (a right-click) is what lets its menu act on it, so it counts as drawn.
        lane.dataset.laneTitle = area.id;
        hooks.card(lane, area);
        statusDot(head, area);
      }
      div(head, 'lanename', title);
      if (area) {
        progressBadge(lane, area);
        const time = fieldShown(display, 'when') ? hooks.time(area.id) : undefined;
        if (time) timeBadge(lane, time, 'fk-when');
        if (!isLeafTask(area) && manualOf(area)) manualButton(lane, area, title, hooks);
        referenceLines(cards, lane, area, area.id);
      }
    }
    if (folded) return;
    for (const status of STATUSES) {
      const cell = div(row, 'cell');
      cell.dataset.column = status;
      // An empty cell is one thin row with its +; it opens as a drop target under a card being carried.
      if (!columns[status].length) cell.dataset.empty = 'true';
      for (const card of columns[status]) drawTaskCard(cards, cell, card.topic, 0, card);
      const add = button(cell, '+', () => hooks.add(id, status));
      add.className = 'fk-add';
      add.title = 'Add card';
      add.setAttribute('aria-label', 'Add card to ' + STATUS_TITLES[status] + (title ? ' in ' + title : ''));
    }
  };
  for (const lane of data.lanes) section(lane.area.id, plainTitle(lane.area.title ?? '') || 'Untitled', lane.columns, lane.area);
  if (!data.lanes.length || STATUSES.some(s => data.direct[s].length)) {
    section(DIRECT, data.lanes.length ? 'Direct tasks' : '', data.direct, null);
  }
  // The right and bottom edges are thin strips that resize one way; the corner both ways. A double click is automatic size.
  const right = div(root, 'edge');
  right.dataset.edge = 'right';
  right.title = 'Drag to change the width. Double-click for automatic width';
  const bottom = div(root, 'edge');
  bottom.dataset.edge = 'bottom';
  bottom.title = 'Drag to change the height. Double-click for automatic height';
  const corner = div(root, 'resize');
  corner.title = 'Resize the board. Double-click for automatic size';
  return root;
}

function hasReference(t: RawTopic): boolean {
  return attached(t).some(c => isReference(c) || hasReference(c));
}
