import { type RawTopic, attached, findTopic } from '../xmind';
import { addChild, moveTopic } from '../edit';
import { madeFromNote, noteOf, setNote } from '../note';
import { type Status, STATUSES, TASK_KEY, taskOf, statusOf, setStatus, today, rankBetween } from './model';
import { type Card, type Columns, lanes, projectLane } from './projection';
export { type Card, type Lane, lanes } from './projection';

function putRank(topic: RawTopic, rank: string): void {
  topic[TASK_KEY] = { ...taskOf(topic), rank };
}

/** Copied cards can share a rank. Split only the tied run when a drop needs space in it. */
export function insertAt(cards: Card[], slot: number, topic: RawTopic): void {
  const left = cards[slot - 1]?.rank ?? null;
  let right = cards[slot]?.rank ?? null;
  if (left && left === right) {
    let end = slot;
    while (cards[end]?.rank === left) end++;
    right = cards[end]?.rank ?? null;
    for (let i = end - 1; i >= slot; i--) {
      right = rankBetween(left, right);
      putRank(cards[i].topic, right);
    }
  }
  putRank(topic, rankBetween(left, right));
}

/**
 * Removing a leaf can shift the tree indices of later, unranked siblings.
 * Keep manually placed cards between the same neighbours. Only repair ranks
 * that lost their slot, leaving untouched topics free of metadata.
 */
export function preserveSourceOrder(before: Columns, after: Columns): void {
  for (const status of STATUSES) {
    const current = new Map(after[status].map(c => [c.topic, c.rank]));
    const kept = before[status].filter(c => current.has(c.topic));
    let left: string | null = null;
    for (let i = 0; i < kept.length;) {
      let end = i;
      while (end < kept.length && taskOf(kept[end].topic).rank === kept[end].rank) end++;
      const right = end < kept.length ? current.get(kept[end].topic)! : null;
      for (; i < end; i++) {
        const { topic, rank } = kept[i];
        if ((left !== null && rank <= left) || (right !== null && rank >= right)) {
          left = rankBetween(left, right);
          putRank(topic, left);
        } else left = rank;
      }
      left = right;
      i++;
    }
  }
}

/** A null beforeId means append. The caller wraps this entire operation in one ViewHost.change. */
export function moveCard(root: RawTopic, id: string, laneId: string, status: Status, beforeId: string | null): string | null {
  const rows = lanes(root);
  const dest = rows.find(l => l.area.id === laneId);
  const t = findTopic(root, id);
  if (!dest || !t || beforeId === id) return null;
  const from = rows.find(l => l.columns[statusOf(t)].some(c => c.topic === t));
  if (!from) return null;
  const current = dest.columns[status];
  const rest = current.filter(c => c.topic !== t);
  const slot = beforeId === null ? rest.length : rest.findIndex(c => c.topic.id === beforeId);
  if (slot < 0 || current[slot]?.topic === t) return null;
  if (from !== dest) {
    if (!moveTopic(root, id, laneId, attached(dest.area).length)) return null;
    preserveSourceOrder(from.columns, projectLane(from.area).columns);
  }
  setStatus(t, status, today());
  insertAt(rest, slot, t);
  return id;
}

/**
 * The first line is the title and the rest is the note. A title that already has several lines keeps them, and
 * never grows by itself: while the text still starts with the old title, what follows is the note. When the title
 * was changed and the text still ends with the old note, the title is what comes before it. When both were
 * changed, the title keeps its number of lines if something is left for the note (or there was no note);
 * otherwise only the first line is the title, so no note text is ever dropped.
 */
function splitCard(t: RawTopic, text: string, note: string): [string, string] {
  const lines = text.split('\n');
  const title = (t.title ?? '').replace(/\r\n?/g, '\n');
  const count = title.split('\n').length;
  let cut = 1;
  if (count > 1) {
    const kept = text.trimEnd();
    if (text === title || text.startsWith(title + '\n')) cut = count;
    else if (note !== '' && kept.endsWith('\n' + note)) cut = kept.split('\n').length - note.split('\n').length;
    else if (note === '') cut = Math.min(count, lines.length);
    else if (lines.length > count) cut = count;
  }
  return [lines.slice(0, cut).join('\n'), lines.slice(cut).join('\n')];
}

/** Writes a card's text to its topic. It stays the kind it was: a card never becomes a note box by being edited. [shown]: its note as it was given to type in (a card that shows an .md: its links as seen from where the card is), and how such words are written there. */
export function writeCard(root: RawTopic, id: string, text: string, shown?: { note: string; back(note: string): string }): string | null {
  const t = findTopic(root, id);
  if (!t || !text.trim()) return null;
  // A Node made from a note has all its lines in its title, and keeps them there: moved into a note they would be
  // drawn as plain symbols, with the note icon.
  if (madeFromNote(t)) {
    t.title = text.replace(/\r\n?/g, '\n').trimEnd();
    return id;
  }
  // Compare using the editor's line endings and setNote's trailing whitespace rule.
  const original = noteOf(t).replace(/\r\n?/g, '\n').trimEnd();
  const was = shown ? shown.note.replace(/\r\n?/g, '\n').trimEnd() : original;
  const [title, body] = splitCard(t, text.replace(/\r\n?/g, '\n'), was);
  t.title = title;
  // A title-only edit must not replace an imported rich note with its plain fallback.
  if (body.trimEnd() !== was) setNote(t, shown ? shown.back(body) : body);
  return id;
}

export function addCard(root: RawTopic, laneId: string, status: Status, text: string): string | null {
  if (!text.trim()) return null;
  const lane = lanes(root).find(l => l.area.id === laneId);
  if (!lane) return null;
  const id = addChild(root, laneId);
  if (!id) return null;
  const t = findTopic(root, id)!;
  writeCard(root, id, text);
  setStatus(t, status, today());
  const cards = lane.columns[status];
  if (cards.length) insertAt(cards, cards.length, t);
  return id;
}
