// The When menu's part of the time work (planner A2): the quick choices, who takes a time, the labels, writing to several
// Nodes at once, the room a label takes, and the switch that hides them. The calculation itself is when.test.ts.
import assert from 'node:assert/strict';
import { type RawTopic, findTopic } from './xmind';
import { type When, daysLabel, pathLabel, pathTo, whenChoices, whenOf } from './when';
import { takesWhen, timeMarks } from './whenmarks';
import { whenMenu } from './viewmenu';
import { whenOn } from './cardedits';
import { WHEN_MARK, layoutTree, withTimes } from './layout';
import { textToNote } from './note';
import { hideView, lookCount, lookOn } from './space/hide';
import { sprintReads } from './sprint/reads';

// ---------------------------------------------------------------- the quick choices

// Mon 9 August 2027 is in August's second week (weeks are never cut).
{
  const c = whenChoices('2027-08-09');
  assert.deepEqual(c.map((x) => x.title), ['Today', 'Tomorrow', 'This week', 'Next week', 'This month', 'This quarter', 'This year']);
  assert.deepEqual(c.map((x) => x.hint), ['Mon 9', 'Tue 10', 'W2', 'W3', 'Aug', 'Q3 2027', '2027']);
  assert.deepEqual(c[0].when, { start: '2027-08-09', end: '2027-08-09' });
  assert.deepEqual(c[2].when, { in: '2027-W32' });
  assert.deepEqual(c[5].when, { in: '2027-Q3' });
}
// The last week of a month: next week is the next month's first, and says so.
assert.equal(whenChoices('2027-08-27')[3].hint, 'Sep W1');
assert.equal(pathLabel('2027-Q3'), 'Q3 Jul – Sep', 'a quarter of the year says its months (the Daywheel has a Q3 too)');
assert.deepEqual(pathTo('2027-W32'), ['2027', '2027-Q3', '2027-08', '2027-W32']);
assert.equal(daysLabel('2027-W32'), '9 – 15 Aug');
assert.equal(daysLabel('2027-W26'), '28 Jun – 4 Jul');

// ---------------------------------------------------------------- who takes a time, and the labels

function map(): RawTopic {
  const note = textToNote('Shopping\n- eggs');
  note.id = 'note';
  note.position = { x: 0, y: 200 };
  return {
    id: 'root', title: 'Central', formaDate: { in: '2027' },
    children: {
      attached: [
        {
          id: 'trip', title: 'Trip', formaDate: { in: '2027-08' },
          children: { attached: [
            { id: 'inside', title: 'Book', formaDate: { start: '2027-08-09' } },
            { id: 'late', title: 'Renew', formaDate: { start: '2027-09-20' } },
            { id: 'plain', title: 'No time', children: { attached: [{ id: 'deep', title: 'Deep', formaDate: { in: '2027-09' } }] } },
          ] },
        },
        { id: 'pic', title: '![[p.png]]', formaFile: { key: 'p.png' }, formaDate: { in: '2027' } },
        { id: 'ref', title: 'Ref', formaTask: { kind: 'reference' }, formaDate: { in: '2027' }, children: { attached: [{ id: 'under', title: 'Under', formaDate: { in: '2027' } }] } },
      ],
      detached: [note],
    },
  } as unknown as RawTopic;
}
const root = map();
const t = (id: string): RawTopic => findTopic(root, id)!;
for (const [id, takes] of [['trip', true], ['inside', true], ['root', false], ['note', false], ['pic', false]] as [string, boolean][]) {
  assert.equal(takesWhen(root, t(id)), takes, id);
}
{
  const marks = timeMarks(root, '2027-03-01');
  assert.deepEqual(marks.get('trip'), { text: 'August', late: false }, 'the central Node\'s own time is not read');
  assert.deepEqual(marks.get('inside'), { text: 'Mon 9 Aug', late: false });
  assert.deepEqual(marks.get('late'), { text: 'Mon 20 Sep', late: true }, 'outside the time of the Node above: red, not refused');
  assert.equal(marks.get('deep')?.late, true, 'the nearest timed Node above counts, over one without a time');
  assert.equal(marks.get('pic'), undefined);
  assert.equal(marks.get('root'), undefined);
}
// The menu: ticked when all the picked Nodes share the time; nothing for Nodes that take none.
{
  const menu = whenMenu(root, ['inside'], '2027-08-09');
  assert.ok(menu && menu !== '-' && 'sub' in menu);
  const ticked = menu.sub.flatMap((e) => (e !== '-' && 'checked' in e && e.checked ? [e.title] : []));
  assert.deepEqual(ticked, ['Today']);
  assert.equal(whenMenu(root, ['root', 'note'], '2027-08-09'), null);
}
// One write for several: only what takes a time is written; the same time again is no change.
{
  const r = map();
  const when: When = { in: '2027-Q4' };
  assert.equal(whenOn(r, ['root', 'note', 'inside', 'late'], when), true);
  assert.deepEqual(whenOf(findTopic(r, 'inside')!), when);
  assert.deepEqual(whenOf(findTopic(r, 'late')!), when);
  assert.deepEqual(whenOf(r), { in: '2027' }, 'the central Node is left alone');
  assert.equal(whenOf(findTopic(r, 'note')!), null);
  assert.equal(whenOn(r, ['inside'], when), false);
  assert.equal(whenOn(r, ['inside'], null), true);
  assert.equal(findTopic(r, 'inside')!.formaDate, undefined);
}

// ---------------------------------------------------------------- on the map

// A labelled Node is wider by its label.
{
  const measure = (s: string): { w: number; h: number; lines: string[] } => ({ w: 20 + s.length * 8, h: 30, lines: [s] });
  const note = (s: string): { w: number; h: number; lines: string[] } => ({ w: 100, h: 60, lines: s.split('\n') });
  const plain = layoutTree(root, measure, note);
  const timed = layoutTree(root, withTimes(measure, timeMarks(root, '2027-03-01'), (s) => s.length * 6), note);
  const at = (list: typeof plain, id: string) => list.find((b) => b.id === id)!;
  assert.equal(at(plain, 'inside').when, undefined);
  const b = at(timed, 'inside');
  assert.deepEqual(b.when, { text: 'Mon 9 Aug', late: false, w: 'Mon 9 Aug'.length * 6 });
  assert.equal(b.w, at(plain, 'inside').w + b.when!.w + WHEN_MARK.gap);
  assert.equal(at(timed, 'root').w, at(plain, 'root').w);
}
// A set width too narrow for the label: the box grows so the words keep a column beside it, and the label stays inside.
{
  const narrow = map();
  findTopic(narrow, 'inside')!.customWidth = 60;
  findTopic(narrow, 'late')!.customWidth = 60;
  findTopic(narrow, 'late')!.notes = { plain: { content: 'a note' } };
  const measure = (s: string, _d: number, cw?: number): { w: number; h: number; lines: string[] } => ({ w: cw ?? 20 + s.length * 8, h: 30, lines: [s] });
  const note = (s: string): { w: number; h: number; lines: string[] } => ({ w: 100, h: 60, lines: s.split('\n') });
  const boxes = layoutTree(narrow, withTimes(measure, timeMarks(narrow, '2027-03-01'), () => 80), note);
  for (const id of ['inside', 'late']) {
    const b = boxes.find((x) => x.id === id)!;
    assert.ok(b.w >= 80 + WHEN_MARK.gap + 48, `${id}: ${b.w}`);
  }
}
// Time labels off (the Display panel) hides no Node; it only counts as a choice on the button.
{
  const off = { hideDone: false, filter: {}, hideTimes: true as const };
  assert.equal(lookOn(off), true);
  assert.equal(lookCount(off), 1);
  assert.equal(hideView(root, root, off).hidden.size, 0);
}
// A Sprint box is drawn again when the time of a Node above a card changes (the card's label may turn red or back).
{
  const sheet = { id: 's', rootTopic: { id: 'r', title: 'R', children: { attached: [{ id: 'a', title: 'A', formaDate: { in: '2027-08' }, children: { attached: [{ id: 'c', title: 'C', formaTask: { sprint: 'sp' }, formaDate: { start: '2027-09-01' } }] } }] } } };
  const before = sprintReads(sheet as never, ['sp']).get('sp');
  findTopic(sheet.rootTopic as unknown as RawTopic, 'a')!.formaDate = { in: '2027-09' };
  assert.notEqual(sprintReads(sheet as never, ['sp']).get('sp'), before);
}
console.log('ok - When: choices, labels, writing, room and switch');
