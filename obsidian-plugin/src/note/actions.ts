// The note menu as data: every action that turns a note, a map or a topic into another form, with the one
// rule for when it shows. The right-click menu and the phone's ⋮ menu both draw this list (view.ts), so a
// rule changes in one place and a test can check what any topic offers.

import { RawSheet, RawTopic, findTopic } from '../xmind';
import { noteText } from './model';
import { srcOf } from './source';
import {
  canSplitLines, canTurnIntoMap, canTurnIntoNote, canTurnIntoTopic, noteHasStructure, splitLines, turnIntoMap, turnIntoNote, turnIntoTopic,
} from './convert';

export interface NoteAction {
  key: 'split' | 'map' | 'paragraphs' | 'topic' | 'note';
  title: string;
  /** Obsidian icon name. */
  icon: string;
  /** Does it show for the topic [id]? */
  when(root: RawTopic, id: string): boolean;
  /**
   * Does it, and returns the id to select afterwards (null if nothing changed). [ids] is the whole selection ([id] among them); only "Back to note" works on more than the one topic.
   */
  run(sheet: RawSheet, id: string, ids?: string[]): string | null;
}

/** Non-blank lines of the topic's text: "each paragraph" needs at least two to split. */
function lineCount(root: RawTopic, id: string): number {
  const t = findTopic(root, id);
  return t ? noteText(t).split('\n').filter((l) => l.trim() !== '').length : 0;
}

/** All the actions, in menu order. */
export const NOTE_ACTIONS: readonly NoteAction[] = [
  {
    key: 'split', title: 'Split into Nodes', icon: 'list',
    when: (root, id) => canSplitLines(root, id),
    run: (sheet, id) => splitLines(sheet, id)[0] ?? null,
  },
  {
    key: 'map', title: 'Turn into mind map', icon: 'network',
    // Needs a list, heading or indent to build a tree from.
    when: (root, id) => canTurnIntoMap(root, id) && noteHasStructure(root, id),
    run: (sheet, id) => turnIntoMap(sheet, id)[0] ?? null,
  },
  {
    key: 'paragraphs', title: 'Turn each paragraph into a node', icon: 'list-tree',
    when: (root, id) => canTurnIntoMap(root, id) && lineCount(root, id) > 1,
    run: (sheet, id) => turnIntoMap(sheet, id, true)[0] ?? null,
  },
  {
    key: 'topic', title: 'Turn into one node', icon: 'square',
    // Any note, even one line or one with no structure at all.
    when: (root, id) => canTurnIntoTopic(root, id),
    run: (sheet, id) => turnIntoTopic(sheet, id)[0] ?? null,
  },
  {
    key: 'note', title: 'Back to note', icon: 'sticky-note',
    when: (root, id) => canTurnIntoNote(root, id),
    run: (sheet, id, ids) => {
      // The selected maps of the note this one came from (or the selection, for other topics).
      const from = srcOf(findTopic(sheet.rootTopic, id)!)?.from;
      const sel = ids?.includes(id) ? ids : [id];
      const same = from === undefined ? sel : sel.filter((x) => srcOf(findTopic(sheet.rootTopic, x) ?? { id: x })?.from === from);
      return turnIntoNote(sheet, same)[0] ?? null;
    },
  },
];

/** What the menu offers for the topic [id], in order. */
export function noteActions(root: RawTopic, id: string): NoteAction[] {
  return NOTE_ACTIONS.filter((a) => a.when(root, id));
}
