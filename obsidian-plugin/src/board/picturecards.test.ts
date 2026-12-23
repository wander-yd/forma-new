// Pictures on a board (F3b): a Node that is only a picture is a picture card. It sits in a cell like any card, does not
// count as a task of the card it hangs under, and a free picture may be let go in a cell or on a card.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawTopic, attached, findTopic } from '../xmind';
import { isLeafTask, manualOf, progressOf, rolledStatus, settleTasks, statusOf } from './model';
import { objectBoard } from './projection';
import { cardMenu } from '../mapview/menus';
import { canDropIntoBoard, canDropPicturesOnCard, dropIntoBoard, dropPicturesOnCard } from './objectcards';

const picture = (id: string, extra: Partial<RawTopic> = {}): RawTopic => ({ id, title: `![[${id}.png|120x80]]`, formaFile: {}, ...extra });
const make = (): RawTopic => ({ id: 'root', children: {
  attached: [{ id: 'project', title: 'Project', children: { attached: [
    { id: 'plan', title: 'Plan', children: { attached: [{ id: 'step', title: 'Step' }, picture('child')] } },
    { id: 'card', title: 'A card', formaTask: { status: 'done', done: '2026-12-01' } },
    { id: 'other', title: 'Other' },
  ] } }, { id: 'elsewhere', title: 'Elsewhere', children: { attached: [picture('away')] } }],
  detached: [picture('free', { position: { x: 400, y: 10 } }), { id: 'clip', title: '![[a.mp4]]', formaFile: {}, position: { x: 0, y: 0 } }],
} });

// A picture under a card is not a task of it: the card stays a card, with its own status and no Progress.
{
  const root = make();
  const card = findTopic(root, 'card')!;
  attached(card).push(picture('shot'));
  assert.equal(isLeafTask(card), true, 'a picture child does not make a card a parent');
  assert.equal(rolledStatus(card), 'done', 'its status stays');
  assert.equal(progressOf(card), null);
  // Next to a real task it is left out of the count.
  const plan = findTopic(root, 'plan')!;
  assert.deepEqual(progressOf(plan), { done: 0, total: 1 });
  assert.equal(rolledStatus(plan), 'backlog');
  // The same holds when an edit gives a card its first picture: nothing to settle.
  const before = JSON.parse(JSON.stringify(make())) as RawTopic;
  const after = make();
  attached(findTopic(after, 'card')!).push(picture('shot'));
  settleTasks(before, after, '2026-12-15');
  assert.equal(statusOf(findTopic(after, 'card')!), 'done');
  assert.equal(manualOf(findTopic(after, 'card')!), null);
}

// A picture child is a card of its row, in its own column.
{
  const root = make();
  const board = objectBoard(root, 'plan')!;
  assert.deepEqual(board.direct.backlog.map((c) => c.topic.id), ['step', 'child']);
}

// What may be let go in a cell: pictures (free or child), not another file card.
{
  const root = make();
  assert.equal(canDropIntoBoard(root, 'project', 'auto', ['free'], 'direct'), true, 'a free picture goes into a cell');
  assert.equal(canDropIntoBoard(root, 'project', 'auto', ['away'], 'direct'), true, 'so does a picture child of a Node outside the board');
  assert.equal(canDropIntoBoard(root, 'project', 'auto', ['child'], 'direct'), false, 'a picture card already on the board is a card drag');
  assert.equal(canDropIntoBoard(root, 'project', 'auto', ['clip'], 'direct'), false, 'a video card is no picture');
  assert.equal(canDropIntoBoard(root, 'project', 'auto', ['free', 'clip'], 'direct'), false);
}

// Let go in a cell: the picture is a card there, in the column's status, and has no position of its own any more.
{
  const root = make();
  assert.equal(dropIntoBoard(root, 'project', 'auto', ['free'], 'direct', 'wip', 'card'), 'free');
  const free = findTopic(root, 'free')!;
  assert.equal(free.position, undefined);
  assert.ok(free.formaFile, 'it stays a picture');
  assert.equal(free.title, '![[free.png|120x80]]');
  assert.equal(statusOf(free), 'wip');
  assert.ok(attached(findTopic(root, 'project')!).includes(free));
  const board = objectBoard(root, 'project')!;
  assert.ok(board.direct.wip.some((c) => c.topic.id === 'free'));
}

// Let go on a card: the picture becomes a child of that card, which stays the same kind of card.
{
  const root = make();
  assert.equal(canDropPicturesOnCard(root, 'project', ['free'], 'card'), true);
  assert.equal(canDropPicturesOnCard(root, 'project', ['free'], 'child'), false, 'a picture takes no picture');
  assert.equal(canDropPicturesOnCard(root, 'project', ['free'], 'project'), false, 'not the board itself');
  assert.equal(canDropPicturesOnCard(root, 'plan', ['free'], 'card'), false, 'a card of another board');
  assert.equal(canDropPicturesOnCard(root, 'project', ['clip'], 'card'), false, 'a file card is no picture');
  assert.equal(canDropPicturesOnCard(root, 'project', ['free'], 'missing'), false);
  assert.equal(dropPicturesOnCard(root, 'project', ['free'], 'child'), null);
  assert.ok(findTopic(root, 'free')!.position, 'a refused drop changes nothing');
  assert.equal(dropPicturesOnCard(root, 'project', ['free'], 'card'), 'free');
  const card = findTopic(root, 'card')!;
  assert.deepEqual(attached(card).map((t) => t.id), ['free']);
  assert.equal(findTopic(root, 'free')!.position, undefined);
  assert.equal(rolledStatus(card), 'done');
  assert.equal(isLeafTask(card), true);
}

// The menu of a picture card opens it; it has no Edit and no Move to (F3b).
{
  const root = make();
  const menu = cardMenu(root, ['child']);
  assert.equal(typeof menu[0] === 'string' ? '' : menu[0].title, 'Open');
  const every = (m: typeof menu): string[] => m.flatMap((e) => (typeof e === 'string' ? [] : 'sub' in e ? every(e.sub) : [e.title]));
  const names = every(menu); // (Delete and Copy are under More)
  assert.ok(!names.includes('Edit') && !names.includes('Move to…'));
  assert.ok(names.includes('Delete') && names.includes('Copy'));
  assert.ok(every(cardMenu(root, ['step'])).includes('Edit'), 'a text card still has Edit');
}
