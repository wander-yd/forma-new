// Quick keys on hover (design 2026-12-15, docs/design/typing-tags-priority.md, I1). With the map focused and nothing being
// typed, a plain key sets the priority, status or tags of the Node, card or note box under the mouse. This file only
// decides: which key means what, which Nodes it acts on and what they become. The screen reads the mouse and runs the result.

import { type RawTopic, type TopicIndex, MANY_IDS, indexTopics, topicsOf } from './xmind';
import { type HungOf, type Status, rolledStatus } from './board/model';
import { type Priority, priorityOf } from './board/priority';
import { takesPriority, takesStatus, takesTags } from './viewmenu';

/** What a quick key asks for, before it is known which Nodes can take it. */
export type HoverKey =
  | { do: 'priority'; priority: Priority }
  | { do: 'status'; status: Status | 'toggle-done' }
  | { do: 'tags' };

/** What to do to which Nodes (only those that can take it). A priority or status is already toggled. */
export type HoverChange =
  | { do: 'priority'; priority: Priority; ids: string[] }
  | { do: 'status'; status: Status; ids: string[] }
  | { do: 'tags'; ids: string[] };

/** The parts of a key event that matter (a KeyboardEvent has them all). */
export interface KeyLike {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
  repeat?: boolean;
  keyCode?: number;
}

const PRIORITY_CODES: Record<string, Priority> = { Digit0: 0, Digit1: 1, Digit2: 2, Digit3: 3, Numpad0: 0, Numpad1: 1, Numpad2: 2, Numpad3: 3 };

/**
 * The quick key [e] is, or null. Read by the key's place on the keyboard (`code`), so a Chinese keyboard switched on or
 * another layout works. Never with Ctrl, Alt, Cmd or Shift held (Obsidian's hotkeys and typing stay theirs), while an
 * input method is composing, or on a held key (it would toggle again and again).
 */
export function hoverKeyOf(e: KeyLike): HoverKey | null {
  if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing || e.repeat || e.keyCode === 229) return null;
  if (e.code in PRIORITY_CODES) return { do: 'priority', priority: PRIORITY_CODES[e.code] };
  switch (e.code) {
    case 'KeyB': return { do: 'status', status: 'backlog' };
    case 'KeyW': return { do: 'status', status: 'wip' };
    case 'KeyD': return { do: 'status', status: 'toggle-done' };
    case 'KeyT': return { do: 'tags' };
    default: return null;
  }
}

/**
 * The Nodes a quick key acts on: the one under the mouse, or the whole selection when that one is in it; with nothing
 * under the mouse, the selection.
 */
export function targetIds(hovered: string | null, selected: readonly string[]): string[] {
  if (hovered === null) return [...selected];
  return selected.includes(hovered) ? [...selected] : [hovered];
}

/**
 * What [key] does to [ids] in the map under [root]: null when none of them can take it (the key then does nothing). The
 * same priority key on Nodes that all have it takes it off; Done on Nodes that are all Done sets Backlog. [hung]: what
 * doors hang from their files, so a door is judged by the status its mark shows (LV4e part 2).
 */
export function hoverChange(root: RawTopic, key: HoverKey, ids: readonly string[], hung?: HungOf): HoverChange | null {
  const index = ids.length > MANY_IDS ? indexTopics(root) : undefined; // one walk for all the checks below
  const topics = (can: (r: RawTopic, t: RawTopic | null, index?: TopicIndex) => boolean): RawTopic[] =>
    topicsOf(root, ids, index).filter((t) => can(root, t, index));
  if (key.do === 'priority') {
    const ts = topics(takesPriority);
    if (ts.length === 0) return null;
    const priority = key.priority !== 0 && ts.every((t) => priorityOf(t) === key.priority) ? 0 : key.priority;
    return { do: 'priority', priority, ids: ts.map((t) => t.id) };
  }
  if (key.do === 'status') {
    const ts = topics(takesStatus);
    if (ts.length === 0) return null;
    const status = key.status === 'toggle-done' ? (ts.every((t) => rolledStatus(t, hung) === 'done') ? 'backlog' : 'done') : key.status;
    return { do: 'status', status, ids: ts.map((t) => t.id) };
  }
  const ts = topics(takesTags);
  return ts.length === 0 ? null : { do: 'tags', ids: ts.map((t) => t.id) };
}
