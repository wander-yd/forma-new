// What each Node takes: a status, a Reference mark, a priority, a link, tags. The menus, the keys, the boards, the planner
// and the Tasks tab ask here (a time: whenmarks.ts). Only calculates.
import { type RawTopic, type TopicIndex, inSummary } from './xmind';
import { isNoteAt } from './note';
import { isReference, underReference } from './board/model';
import { displayOf, isInPlaceView } from './board/display';
import { parentOf } from './edit';
import { isViewBox } from './viewbox';
import { hasFileKey } from './filekey';
import { isPage } from './page';
import { childPicture } from './attach/free';
import { readMarkdown } from './note/markdown';

/**
 * Can topic [t] take a status? Not the central topic, a note box, a Reference Node (it has none), or anything under
 * reference material or part of a summary. A topic with children takes a status by hand (its manual status); Auto sets it back.
 */
export function takesStatus(root: RawTopic, t: RawTopic | null, index?: TopicIndex): t is RawTopic {
  return canMarkReference(root, t, index) && !isReference(t) && !underReference(root, t.id, index);
}

/**
 * Can topic [t] be marked as reference material, or turned back? Not the central topic, a note box, a Sprint box or part of a summary (never a task).
 * A Node under reference material can: its own mark is kept (and shown) when the Node above is marked later, and a
 * multi-select that mixes both must not lose the item. Only the status stays out of reach there (takesStatus).
 */
export function canMarkReference(root: RawTopic, t: RawTopic | null, index?: TopicIndex): t is RawTopic {
  return !!t && t.id !== root.id && !isNoteAt(root, t.id, index) && !isViewBox(t) && !hasFileKey(t) && !inSummary(root, t.id, index);
}

/** Can topic [t] take a priority? Any but the central topic, a note box, a Sprint box and part of a summary. */
export function takesPriority(root: RawTopic, t: RawTopic | null, index?: TopicIndex): t is RawTopic {
  return !!t && t.id !== root.id && !isNoteAt(root, t.id, index) && !isViewBox(t) && !hasFileKey(t) && !inSummary(root, t.id, index);
}

/** A title that is a Markdown table (drawn as a table, not as words). */
const tableTitle = (t: RawTopic): boolean => {
  const title = t.title ?? '';
  return title.includes('\n') && title.includes('|') && title.includes('-') && readMarkdown(title).blocks.some((b) => b.type === 'table');
};

/**
 * Add link… for Node [t] (drawn as [box] when known): a Node or the central Node whose title is words. Not a note box (it
 * has Ctrl+K and 🔗 while typed in), a board or a Gantt that is open, a Sprint box, a picture Node, or a title that is a table.
 */
export function takesLink(root: RawTopic, t: RawTopic | null, box?: { panel?: boolean }): t is RawTopic {
  return !!t && !box?.panel && !isNoteAt(root, t.id) && !isViewBox(t) && !hasFileKey(t) && !isInPlaceView(root, t) && childPicture(t) === null && !tableTitle(t);
}

/**
 * Can [t] take tags? Any Node, card or note box (the central Node too). Not a page's title (docs/design/page-space.md), a Sprint box, a free picture or file, or what has
 * no place to draw the chips: a board or a Gantt that is open, a picture Node and a Node whose title is a table. A tag a person
 * cannot see could not be found again to take away.
 */
export function takesTags(root: RawTopic, t: RawTopic | null): t is RawTopic {
  return !!t && !(t.id === root.id && isPage(root)) && !isViewBox(t) && !hasFileKey(t) && !(isInPlaceView(root, t) && (displayOf(t).open || !coveredByView(root, t))) && childPicture(t) === null && !tableTitle(t);
}

/** Is [t] a card or a row of a board or a Gantt above it? What it was turned into itself is then not drawn. */
function coveredByView(root: RawTopic, t: RawTopic): boolean {
  for (let at = parentOf(root, t.id); at && at.list !== 'detached'; at = parentOf(root, at.parent.id)) if (isInPlaceView(root, at.parent)) return true;
  return false;
}
