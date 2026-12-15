// The checkboxes a note already has and Done (Kanban 6c, docs/design/kanban-notebox-roundtrip.md answer 3). A list
// line that starts with "[ ]" or "[x]" is one and the same thing as a card's Done. Reading a note into cards, [x]
// makes the card Done; writing the cards back to text, only the one character inside the brackets is changed. A line
// with no box never gets one, and a line whose box agrees with its card is not touched at all.

import { RawTopic, attached } from '../xmind';
import { isLeafTask, isReference, setStatus, statusOf, today } from '../board/model';
import { SRC_KEY, srcOf } from './source';

const BOX = /\[([ xX])\](\s*)$/;

/** Is the marker [head] of a line ("- [x] ", "1. [ ] ") one with a box: true checked, false not checked, null no box. */
export function boxOf(head: string): boolean | null {
  const m = BOX.exec(head);
  return m ? m[1] !== ' ' : null;
}

/** [head] with its box checked or not (only the character inside the brackets changes). */
export function withBox(head: string, checked: boolean): string {
  return head.replace(BOX, (_, __, space: string) => `[${checked ? 'x' : ' '}]${space}`);
}

/** A card the box rules apply to: a line of its own with nothing under it that counts, and no Reference material. */
export const takesBox = (t: RawTopic): boolean => isLeafTask(t) && !isReference(t);

/**
 * The cards just read from a note ([tops] and everything under them): a checked box is Done, an unchecked one is not
 * Done (a card that was Done goes back to Backlog; WIP stays WIP). The text is the truth, so it wins over a status
 * remembered from before.
 */
export function readBoxes(tops: RawTopic[]): void {
  const day = today();
  const walk = (t: RawTopic): void => {
    const s = srcOf(t);
    const box = boxOf(s?.head ?? '');
    if (s && box !== null && takesBox(t)) {
      if (box) setStatus(t, 'done', day);
      else if (statusOf(t) === 'done') setStatus(t, 'backlog', day);
      // Its box and its status are one thing from now on: Back to note keeps them in step. Text pasted in as nodes
      // never went through here, so its boxes stay as typed.
      t[SRC_KEY] = { ...s, bx: true };
    }
    for (const c of attached(t)) walk(c);
  };
  for (const t of tops) walk(t);
}
