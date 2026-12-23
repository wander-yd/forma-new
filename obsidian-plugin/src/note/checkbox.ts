// The checkboxes a note already has and a card's status (Kanban 6c, docs/design/kanban-notebox-roundtrip.md answer 3,
// and docs/design/embedded-markdown.md EM1). A list line that starts with "[ ]", "[/]" or "[x]" is one and the same
// thing as a card's Backlog, WIP or Done. Reading a note into cards, [/] makes the card WIP and [x] Done; writing the
// cards back to text, only the one character inside the brackets is changed. A line with no box never gets one, and a
// line whose box agrees with its card is not touched at all. Other marks ("[-]", "[?]") are words, not boxes.

import { RawTopic, attached } from '../xmind';
import { Status, isLeafTask, isReference, setStatus, statusOf, today } from '../board/model';
import { CHECKBOX, itemMarker } from './markers';
import { SRC_KEY, srcOf } from './source';

const BOX = /\[([ xX/])\](\s*)$/;
const MARKS: Record<Status, string> = { backlog: ' ', wip: '/', done: 'x' };

/** What the marker [head] of a line ("- [x] ", "1. [/] ") says with its box; null when it has no box. */
export function boxOf(head: string): Status | null {
  const m = BOX.exec(head);
  return m ? (m[1] === ' ' ? 'backlog' : m[1] === '/' ? 'wip' : 'done') : null;
}

/** [head] with its box saying [status] (only the character inside the brackets changes). */
export function withBox(head: string, status: Status): string {
  return head.replace(BOX, (_, __, space: string) => `[${MARKS[status]}]${space}`);
}

/** Is [line] of a note one that reads back as a card with a WIP box? Only a list line has a box (parse.ts). */
export function saysWip(line: string): boolean {
  const s = line.trim();
  const m = itemMarker(s);
  const rest = m ? s.slice(m.len) : '';
  return rest.startsWith('[/]') && CHECKBOX.test(rest);
}

/** A card the box rules apply to: a line of its own with nothing under it that counts, and no Reference material. */
export const takesBox = (t: RawTopic): boolean => isLeafTask(t) && !isReference(t);

/**
 * The cards just read from a note ([tops] and everything under them): "[x]" is Done, "[/]" is WIP, and an empty box
 * is not Done (a card that was Done goes back to Backlog). The text is the truth, so it wins over a status remembered
 * from before. A WIP remembered beside an empty box stays: a note folded before "[/]" was read has its WIP only there
 * (since then a "[/]" line keeps no WIP of its own, keep.ts). [remembered]: cards whose status was set while their
 * "[/]" was still words of the title (keep.ts); it wins over the box. [day]: when a box that is new here was ticked.
 */
export function readBoxes(tops: RawTopic[], remembered = new Set<RawTopic>(), day = today()): void {
  const walk = (t: RawTopic): void => {
    const s = srcOf(t);
    const box = boxOf(s?.head ?? '');
    if (s && box !== null && takesBox(t)) {
      if (remembered.has(t)) { /* keeps its status */ }
      else if (box !== 'backlog') setStatus(t, box, day);
      else if (statusOf(t) === 'done') setStatus(t, 'backlog', day);
      // Its box and its status are one thing from now on: Back to note keeps them in step. Text pasted in as nodes
      // never went through here, so its boxes stay as typed.
      t[SRC_KEY] = { ...s, bx: true };
    }
    for (const c of attached(t)) walk(c);
  };
  for (const t of tops) walk(t);
}
