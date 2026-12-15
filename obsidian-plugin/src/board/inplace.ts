// The DOM of one in-place board (refactor R8 split it from mapview/localboards.ts, which keeps the control: input,
// drags, the card editor, the drop of Nodes). Drawn from the file and this session's choices; it calls back through
// its hooks and keeps nothing itself.
import { type RawTopic, attached } from '../xmind';
import { srcOf, waitingCount } from '../note';
import { objectBoard } from './projection';
import { type CardField, type Display, type Subtasks, CARD_FIELDS } from './display';
import { STATUSES, STATUS_TITLES, type Status, isLeafTask, isReference, manualOf } from './model';
import { DIRECT } from './objectcards';
import { plainTitle } from '../note/wikilink';
import { fk, fkButton } from '../cards/dom';
import { type CardContext, type CardHooks, drawTaskCard, manualButton, progressBadge, referenceLines, statusDot } from '../cards/taskcard';

// What a board keeps for this session only. Whether it is a board and how it is shown live in the file (formaKanban).
export interface BoardPreference {
  // Explicit choices survive a card becoming a subtask when grouping changes.
  expanded: Map<string, boolean>;
  // Reference lines unfolded, by the Node they sit under. Folded until opened; kept for this session only.
  references: Map<string, boolean>;
  // The Display choices are open under the board's title. Session only; the choices themselves are in the file.
  displayOpen: boolean;
}

// One colour per lane, in the map's branch colours (view.ts BRANCH_COLOURS); Direct tasks stay grey. Drawn by .fk-grouped in styles.css.
export const LANE_COLOURS = ['#e05a47', '#f0a030', '#3c9a5f', '#3d7fd6', '#8a5cd0', '#d0508a'];
export const DIRECT_COLOUR = '#8a8f98';
// A board with lanes on the left is 774 px wide with a 120 px lane column; resized, the column keeps that share.
const LANE_BASE = 774, LANE_COLUMN = 120;
/** The lane column's width (--fk-lane) for a board [width] px wide. */
export const laneWidth = (width: number): string => Math.round(LANE_COLUMN * width / LANE_BASE) + 'px';

export interface BoardHooks extends CardHooks {
  /** Back to note, for a board that was a Note Box. */
  note(): void;
  add(row: string, status: Status): void;
  /** Bring back as cards the statuses the note kept whose lines are gone (Back to note, PR 6a). */
  restore(): void;
}

export function buildBoard(doc: Document, scope: RawTopic, state: BoardPreference, display: Display, hooks: BoardHooks): HTMLElement {
  const { act } = hooks;
  const data = objectBoard(scope, scope.id, display.grouping, display.subtasks)!;
  const div = fk, button = fkButton;
  const cards: CardContext = { display, expanded: state.expanded, references: state.references, hooks };
  const root = doc.createElement('div');
  root.className = 'fk-board';
  root.dataset.localBoard = scope.id;
  if (display.compact) root.classList.add('fk-compact');
  // The size set by dragging the corner. The lane column keeps its share of the width; extra height goes to the rows.
  if (display.width !== null) root.style.width = display.width + 'px';
  if (display.height !== null) {
    root.style.minHeight = display.height + 'px';
    root.classList.add('fk-sized');
  }
  const header = div(root, 'bar');
  div(header, 'name', plainTitle(scope.title ?? '') || 'Untitled');
  const modes = div(header, 'modes');
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', 'Swimlanes');
  for (const [key, label] of [['auto', 'Auto'], ['all', 'All'], ['none', 'None']] as const) {
    const b = button(modes, label, () => hooks.show({ grouping: key }));
    b.setAttribute('aria-pressed', String(display.grouping === key));
    b.title = 'Swimlanes · ' + label;
  }
  if (data.lanes.length) {
    const styles = div(header, 'modes');
    styles.setAttribute('role', 'group');
    styles.setAttribute('aria-label', 'Lane style');
    for (const [key, label] of [['left', 'Left column'], ['top', 'Top bar']] as const) {
      const b = button(styles, label, () => hooks.show({ style: key }));
      b.setAttribute('aria-pressed', String(display.style === key));
      b.title = 'Lane style · ' + label;
    }
  }
  if (hasReference(scope)) {
    const refs = div(header, 'modes');
    refs.setAttribute('role', 'group');
    refs.setAttribute('aria-label', 'Reference');
    for (const [hide, label] of [[false, 'Show'], [true, 'Hide']] as const) {
      const b = button(refs, label, () => hooks.show({ hideReference: hide }));
      b.setAttribute('aria-pressed', String(display.hideReference === hide));
      b.title = 'Reference · ' + label;
    }
  }
  const displayButton = button(header, 'Display', () => {
    state.displayOpen = !state.displayOpen;
    act(false);
  });
  displayButton.className = 'fk-displaybutton';
  displayButton.setAttribute('aria-expanded', String(state.displayOpen));
  displayButton.title = 'What the cards show';
  displayButton.setAttribute('aria-label', 'Display');
  const back = button(header, 'Mind Map', () => act(true));
  back.className = 'fk-back';
  back.setAttribute('aria-label', 'Mind Map');
  // A board that was a Note Box folds back into that note in one click (Kanban 6b); statuses are kept in it.
  if (srcOf(scope)?.from === scope.id) {
    const note = button(header, 'Back to note', () => hooks.note());
    note.className = 'fk-tonote';
    note.title = 'Back to note: the board becomes the note again, its statuses kept';
    note.setAttribute('aria-label', 'Back to note');
  }
  // The note this board was opened from kept statuses whose lines were edited away. Never dropped: one click
  // brings them back as cards (docs/design/kanban-notebox-roundtrip.md).
  const waiting = waitingCount(scope);
  if (waiting) {
    const box = div(root, 'waiting');
    const restore = button(box, `Restore ${waiting} ${waiting === 1 ? 'card' : 'cards'}`, () => hooks.restore());
    restore.className = 'fk-restore';
    restore.title = `${waiting === 1 ? 'A status' : 'Statuses'} kept from the note whose ${waiting === 1 ? 'line is' : 'lines are'} no longer in its text. Bring ${waiting === 1 ? 'it' : 'them'} back as ${waiting === 1 ? 'a card' : 'cards'}.`;
  }
  if (state.displayOpen) {
    // What a card shows. Each choice is saved in the file as one undo step; only what differs from the default is stored.
    const panel = div(root, 'display');
    const choice = <T,>(label: string, items: [string, T, boolean][], pick: (value: T) => void, toggle = false) => {
      const row = div(panel, 'choice');
      div(row, 'choicename', label);
      const group = div(row, 'modes');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', label);
      for (const [name, value, on] of items) {
        const b = button(group, name, () => pick(value));
        b.setAttribute('aria-pressed', String(on));
        b.title = label + ' · ' + name;
        if (toggle) b.dataset.toggle = 'true';
      }
    };
    const fieldLabels: Record<CardField, string> = { subtasks: 'Subtasks', note: 'Note', priority: 'Priority', progress: 'Progress' };
    // A field is on unless it is switched off (Compact leaves out Subtasks and Note whatever is chosen).
    choice('On cards', CARD_FIELDS.filter(f => f !== 'subtasks' || display.subtasks === 'inside').map(f => [fieldLabels[f], f, !display.hidden.includes(f)] as [string, CardField, boolean]),
      f => hooks.show({ hidden: display.hidden.includes(f) ? display.hidden.filter(x => x !== f) : [...display.hidden, f] }), true);
    choice('Subtasks', [['Inside', 'inside', display.subtasks === 'inside'], ['Cards', 'cards', display.subtasks === 'cards']] as [string, Subtasks, boolean][], subtasks => hooks.show({ subtasks }));
    choice('Cards', [['Normal', false, !display.compact], ['Compact', true, display.compact]], compact => hooks.show({ compact }));
    // Subtask cards are all drawn: there is no list inside a card to fold.
    if (display.subtasks === 'inside') choice('Done subtasks', [['Fold', false, !display.showDone], ['Show', true, display.showDone]], showDone => hooks.show({ showDone }));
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
  const section = (id: string, title: string, columns: typeof data.direct, area: RawTopic | null) => {
    const row = div(root, 'grid fk-row');
    row.dataset.row = id;
    if (data.lanes.length) {
      const at = data.lanes.findIndex(l => l.area.id === id);
      row.style.setProperty('--fk-c', at < 0 ? DIRECT_COLOUR : LANE_COLOURS[at % LANE_COLOURS.length]);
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
