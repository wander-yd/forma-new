// The Display panel: what a card shows. One drawing for the in-place board (board/inplace.ts) and the Sprint box
// (mapview/sprintboxes.ts); each says which choices it has and writes the change itself. Plain DOM, no view.
import { type CardField, type Display, type Subtasks } from '../board/display';
import { fk, fkButton } from './dom';

/** Which choices a panel offers. */
export interface PanelChoices {
  /** The card fields that can be switched off, in order. */
  fields: readonly CardField[];
  /** Subtasks Inside / Cards (the board's 5c). */
  subtasks: boolean;
  /** Done subtasks Fold / Show: not for a board that draws its subtasks as cards. */
  done: boolean;
  /** Lanes Auto / All / None (a board). */
  lanes?: boolean;
  /** Lane style Left column / Top bar: only while the board has lanes. */
  laneStyle?: boolean;
  /** Reference Show / Hide: only while the board has Reference Nodes. */
  reference?: boolean;
  /** Rows of the box's own, drawn first (a Sprint box's Lanes: None / By area). */
  extra?: readonly PanelRow[];
}

/** A row of buttons the box writes itself: each button's name, whether it is on, and what it does. */
export interface PanelRow {
  label: string;
  items: readonly { name: string; on: boolean; pick(): void }[];
}

const FIELD_LABELS: Record<CardField, string> = { subtasks: 'Subtasks', note: 'Note', priority: 'Priority', progress: 'Progress', tags: 'Tags', when: 'Time' };

/**
 * Draws the panel in [parent] for [display]. Each button calls [show] with the one choice it makes; only what differs from
 * the default is stored by whoever writes it.
 */
export function drawDisplayPanel(parent: HTMLElement, display: Display, choices: PanelChoices, show: (change: Partial<Display>) => void): HTMLElement {
  const panel = fk(parent, 'display');
  const choice = <T,>(label: string, items: [string, T, boolean][], pick: (value: T) => void, toggle = false): void => {
    const row = fk(panel, 'choice');
    fk(row, 'choicename', label);
    const group = fk(row, 'modes');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    for (const [name, value, on] of items) {
      const b = fkButton(group, name, () => pick(value));
      b.setAttribute('aria-pressed', String(on));
      b.title = label + ' · ' + name;
      if (toggle) b.dataset.toggle = 'true';
    }
  };
  for (const row of choices.extra ?? []) choice(row.label, row.items.map(i => [i.name, i, i.on] as [string, PanelRow['items'][number], boolean]), i => i.pick());
  if (choices.lanes) choice('Lanes', [['Auto', 'auto', display.grouping === 'auto'], ['All', 'all', display.grouping === 'all'], ['None', 'none', display.grouping === 'none']] as [string, Display['grouping'], boolean][], grouping => show({ grouping }));
  if (choices.laneStyle) choice('Lane style', [['Left column', 'left', display.style === 'left'], ['Top bar', 'top', display.style === 'top']] as [string, Display['style'], boolean][], style => show({ style }));
  if (choices.reference) choice('Reference', [['Show', false, !display.hideReference], ['Hide', true, display.hideReference]], hideReference => show({ hideReference }));
  // A field is on unless it is switched off (Compact leaves out Subtasks and Note whatever is chosen).
  const fields = choices.fields.filter(f => f !== 'subtasks' || display.subtasks === 'inside');
  choice('On cards', fields.map(f => [FIELD_LABELS[f], f, !display.hidden.includes(f)] as [string, CardField, boolean]),
    f => show({ hidden: display.hidden.includes(f) ? display.hidden.filter(x => x !== f) : [...display.hidden, f] }), true);
  if (choices.subtasks) choice('Subtasks', [['Inside', 'inside', display.subtasks === 'inside'], ['Cards', 'cards', display.subtasks === 'cards']] as [string, Subtasks, boolean][], subtasks => show({ subtasks }));
  choice('Cards', [['Normal', false, !display.compact], ['Compact', true, display.compact]], compact => show({ compact }));
  // Subtask cards are all drawn: there is no list inside a card to fold.
  if (choices.done && display.subtasks === 'inside') choice('Done subtasks', [['Fold', false, !display.showDone], ['Show', true, display.showDone]], showDone => show({ showDone }));
  return panel;
}
