// A Gantt (docs/design/planner-levels.md section 7, step G1): the field, turning a Node into one and back, its rows and spans, and
// its time axis. Run with `npm test`.
import assert from 'node:assert/strict';
import { type RawTopic, detachedOf } from '../xmind';
import { DATE_KEY, type When, daysOf, nextTo, spanOf } from '../when';
import { timeMarks, takesWhen } from '../whenmarks';
import { dragged } from './bardrag';
import { GANTT_KEY, SCALES, type Scale, ganttOf, setGantt } from '../ganttkey';
import { closeBoard, displayOf, isInPlaceView, openBoard } from '../board/display';
import { changeLevel } from '../board/level';
import { takesTags } from '../viewmenu';
import { belowPage } from '../placement';
import { canMoveOut } from '../doormove';
import { isReference } from '../board/model';
import { turnIntoNote } from '../note';
import { BRANCH_COLOURS, DIRECT_COLOUR } from '../core/colours';
import { canShowGantt, canTurnIntoGantt, openGantt, openGantts } from './open';
import { MANY_ROWS, type RowInput, ganttRows, isLarge, rowColours, rowsDays, timeWith } from './rows';
import { DAY_WIDTH, aroundToday, columns, dayAt, dayNo, openAt, place, rescaled, showing, stepFrom, todayX } from './axis';

const T = (id: string, kids: RawTopic[] = [], more: Record<string, unknown> = {}): RawTopic => ({ id, title: id, ...more, ...(kids.length ? { children: { attached: kids } } : {}) });
const at = (time: unknown, more: Record<string, unknown> = {}): Record<string, unknown> => ({ [DATE_KEY]: time, ...more });
const TODAY = '2027-08-12';

// ------------------------------------------------------------------ the field

{
  const t = T('a');
  assert.deepEqual(ganttOf(t), { open: false, scale: 'months' });
  assert.equal(setGantt(t, { open: true }), true);
  assert.deepEqual(t[GANTT_KEY], { open: true }, 'only what differs from the default is written');
  assert.equal(setGantt(t, { open: true }), false);
  setGantt(t, { scale: 'weeks' });
  assert.deepEqual(t[GANTT_KEY], { open: true, scale: 'weeks' });
  setGantt(t, { open: false });
  assert.deepEqual(ganttOf(t), { open: false, scale: 'weeks' }, 'the scale is kept for the next time');
  setGantt(t, { scale: 'months' });
  assert.ok(!(GANTT_KEY in t), 'an empty field goes');
  for (const bad of [null, 1, 'x', [], { open: 'yes', scale: 'days' }]) assert.deepEqual(ganttOf(T('a', [], { [GANTT_KEY]: bad })), { open: false, scale: 'months' });
  const newer = T('a', [], { [GANTT_KEY]: { open: true, arrows: [1] } });
  setGantt(newer, { open: false });
  assert.deepEqual(newer[GANTT_KEY], { arrows: [1] }, 'what a newer Forma keeps stays');
}

// ------------------------------------------------------------------ inside a board there is no Gantt

{
  // Dropped into a board, it and any under it are cards like others, on the map again too.
  const field = T('field', [T('talk', [T('q')], { [GANTT_KEY]: { open: true } })], { [GANTT_KEY]: { open: true, scale: 'weeks' } });
  const root = T('root', [T('board', [T('lane', [T('x')])], { formaKanban: { open: true } }), field]);
  assert.equal(changeLevel(root, { id: 'board', grouping: 'auto', subtasks: 'inside' } as never, 'field', { to: 'card', onto: 'x' }), 'field');
  assert.deepEqual([field[GANTT_KEY], GANTT_KEY in field.children!.attached![0]], [{ scale: 'weeks' }, false]);
  // One that a board above it covers for now draws its chips as a card does: it takes tags. On the map it has no place for them.
  const g = T('g', [T('k')], { [GANTT_KEY]: { open: true } }), over = T('over', [g]), all = T('root', [over]);
  assert.equal(takesTags(all, g), false);
  openBoard(over);
  assert.equal(takesTags(all, g), true);
}

// ------------------------------------------------------------------ Reference material is no Gantt

{
  // Drawn as branches again while it is Reference, though the file keeps the choice: it is a Node like others for the menus too.
  for (const open of [{ [GANTT_KEY]: { open: true } }, { formaKanban: { open: true } }]) {
    const g = T('g', [T('k', [T('l')])], open), root = T('root', [g]);
    assert.deepEqual([takesTags(root, g), canMoveOut(root, 'k')], [false, false]);
    g.formaTask = { kind: 'reference' };
    assert.ok(isReference(g));
    assert.deepEqual([takesTags(root, g), canMoveOut(root, 'k')], [true, true]);
  }
}

// ------------------------------------------------------------------ back to a note

{
  // A branch of the map that folds into a note is a Node again, not a Gantt of one row.
  const a = T('a', [T('b')], { [GANTT_KEY]: { open: true, scale: 'weeks' } });
  assert.deepEqual(turnIntoNote({ id: 's', title: 's', rootTopic: T('root', [a]) } as never, ['a']), ['a']);
  assert.deepEqual([a.children, a[GANTT_KEY]], [undefined, { scale: 'weeks' }]);
}

// ------------------------------------------------------------------ a page that is not open

{
  // What is put under everything on it goes under a Gantt's last row: a chain is one line as branches, a row each as a Gantt.
  const chain = (n: number): RawTopic => T(`c${n}`, n > 0 ? [chain(n - 1)] : []);
  const page = (gantt: boolean): RawTopic => ({ ...T('root'), children: { attached: [], detached: [{ ...chain(8), position: { x: 400, y: 400 }, ...(gantt ? { [GANTT_KEY]: { open: true } } : {}) }] } }) as unknown as RawTopic;
  assert.ok(belowPage(page(true)).y > belowPage(page(false)).y + 9 * 30 / 2);
}

// ------------------------------------------------------------------ a Node is a board or a Gantt, never both

{
  const t = T('a', [T('b')]);
  openBoard(t);
  assert.ok(isInPlaceView(T('root', [t]), t));
  openGantt(t);
  assert.ok(ganttOf(t).open && !displayOf(t).open);
  openBoard(t);
  assert.ok(!ganttOf(t).open && displayOf(t).open);
  closeBoard(t);
  assert.ok(!isInPlaceView(T('root', [t]), t));
  // A merge of two devices may leave both open: a board.
  const both = T('a', [T('b')], { [GANTT_KEY]: { open: true }, formaKanban: { open: true } });
  assert.equal(openGantts(T('root', [both]), new Set()).size, 0);
  closeBoard(both);
  assert.ok(!isInPlaceView(T('root', [both]), both), 'Turn into Mind Map gives the map back at once');
}
{
  const note = T('note', [], { formaNote: true });
  const root = T('root', [T('a', [T('b')]), T('leaf'), T('ref', [T('x')], { formaTask: { kind: 'reference' } }), T('door', [], { formaDoor: 'Other.forma' })]);
  root.children!.detached = [note, T('free', [T('f')])] as never;
  const find = (id: string): RawTopic => [...root.children!.attached!, ...detachedOf(root)].find((t) => t.id === id)!;
  assert.ok(canTurnIntoGantt(root, find('a')) && canTurnIntoGantt(root, root) && canTurnIntoGantt(root, find('free')));
  assert.ok(!canTurnIntoGantt(root, find('leaf')), 'a Node with nothing under it has nothing to list');
  assert.ok(canShowGantt(root, find('leaf')), 'one whose last subtask went stays a Gantt');
  assert.ok(!canShowGantt(root, find('ref')) && !canShowGantt(root, find('note')) && !canShowGantt(root, null));
  openGantt(find('a')); openGantt(find('free'));
  assert.deepEqual([...openGantts(root, new Set())], [['a', 'a'], ['free', 'free']]);
  assert.deepEqual([...openGantts(root, new Set(['a']))], [['free', 'free']], 'closed for now by navigation');
}

// ------------------------------------------------------------------ rows

const input = (over: Partial<RowInput> = {}): RowInput => ({ root: 'root', today: TODAY, folded: new Map(), colours: { own: '#000', each: null }, ...over });
{
  const thesis = T('Thesis', [
    T('Chapter 1', [], at({ in: '2027-Q3' })),
    T('Chapter 2', [T('Read', [], at({ start: '2027-08-09', end: '2027-08-20' })), T('Write', [T('Draft', [], at({ start: '2027-09-01', end: '2027-09-03' }))])]),
    T('No time'),
    T('Book', [T('Page', [], at({ in: '2020' }))], { formaTask: { kind: 'reference' } }),
  ]);
  const rows = ganttRows(thesis, input());
  assert.deepEqual(rows.map((r) => [r.name, r.depth]), [['Thesis', 0], ['Chapter 1', 1], ['Chapter 2', 1], ['Read', 2], ['Write', 2], ['Draft', 3], ['No time', 1]], 'map order, no Reference');
  const bar = (name: string) => rows.find((r) => r.name === name)!.bar;
  assert.deepEqual(bar('Chapter 1'), { kind: 'loose', days: daysOf({ in: '2027-Q3' }), label: 'Q3 2027', long: 'some time in Q3 2027' });
  assert.deepEqual(bar('Read'), { kind: 'exact', days: { start: '2027-08-09', end: '2027-08-20' }, label: '9 – 20 Aug', long: '9 – 20 Aug' });
  assert.deepEqual(bar('Chapter 2'), { kind: 'span', days: { start: '2027-08-09', end: '2027-09-03' }, label: '9 Aug – 3 Sep', long: '9 Aug – 3 Sep' });
  assert.deepEqual(bar('Thesis')!.days, daysOf({ in: '2027-Q3' }), 'the time of Reference material does not stretch a span');
  assert.equal(bar('No time'), null);
  assert.deepEqual(rowsDays(rows), daysOf({ in: '2027-Q3' }));
  assert.equal(rowsDays(ganttRows(T('a', [T('b')]), input())), null);
  // Folded here by hand, and as on the map.
  assert.deepEqual(ganttRows(thesis, input({ folded: new Map([['Chapter 2', true]]) })).map((r) => r.name), ['Thesis', 'Chapter 1', 'Chapter 2', 'No time']);
  thesis.children!.attached![1].branch = 'folded'; thesis.branch = 'folded';
  assert.equal(ganttRows(thesis, input()).length, 4, 'folded on the map; the Node itself never starts folded');
  assert.equal(ganttRows(thesis, input({ folded: new Map([['Chapter 2', false]]) })).length, 7);
  assert.equal(ganttRows(thesis, input({ folded: new Map([['Thesis', true]]) })).length, 1);
}
{
  // The central Node takes no time, even when a file has one; a Node with a time of its own keeps it over what is under it.
  const root = T('root', [T('a', [T('b', [], at({ start: '2027-01-01' }))], at({ start: '2027-08-09' }))], at({ in: '2030' }));
  const rows = ganttRows(root, input());
  assert.deepEqual(rows[0].bar!.days, { start: '2027-08-09', end: '2027-08-09' });
  assert.equal(rows[0].bar!.kind, 'span');
  // Done: a task's status, a parent's roll-up.
  // A Sprint box or a Daywheel box (of a file behind a door) is no task.
  assert.equal(ganttRows(T('p', [T('x'), T('s', [], { formaSprintBox: { sprint: 'q' } }), T('d', [], { formaDaywheel: {} })]), input()).length, 2);
  const done = ganttRows(T('p', [T('x', [], { formaTask: { status: 'done' } })]), input());
  assert.deepEqual(done.map((r) => r.done), [true, true]);
  assert.equal(ganttRows(T('p', [T('x', [], { title: '**Bold**\nsecond line' }), T('y', [], { title: '' })]), input()).map((r) => r.name).join(), 'p,Bold,Untitled');
}
{
  const many = T('m', Array.from({ length: 60 }, (_, i) => T(`k${i}`, [T(`k${i}a`), T(`k${i}b`)])));
  assert.ok(60 * 3 > MANY_ROWS);
  assert.equal(isLarge(many, null), true);
  assert.equal(ganttRows(many, input({ large: true })).length, 61, 'a big branch opens at its first level');
  assert.equal(ganttRows(many, input({ large: true, folded: new Map([['k3', false]]) })).length, 63);
  assert.equal(isLarge(many, false), false, 'one that is open does not close when it grows past the limit');
  assert.equal(isLarge(T('m', [T('x')]), true), true, 'nor opens by itself');
  assert.equal(isLarge(T('m', [many, structuredClone(many)]), false), true, 'a whole file that came in: its first level');
}
{
  const root = T('root', [T('a', [T('a1', [T('a2')])]), T('b')]);
  root.children!.detached = [T('f', [T('f1', [T('f2')])]), T('g')] as never;
  const [c0, c1] = BRANCH_COLOURS;
  assert.deepEqual(rowColours(root, 'a2'), { own: c0, each: null });
  assert.deepEqual(rowColours(root, 'b'), { own: c1, each: null });
  assert.deepEqual(rowColours(root, 'root'), { own: DIRECT_COLOUR, each: new Map([['a', c0], ['b', c1]]) });
  assert.deepEqual(rowColours(root, 'f'), { own: c0, each: new Map([['f1', c0]]) });
  assert.deepEqual(rowColours(root, 'f2'), { own: c0, each: null });
  assert.deepEqual(ganttRows(root, input({ colours: rowColours(root, 'root') })).map((r) => r.colour), [DIRECT_COLOUR, c0, c0, c0, c1]);
}

// ------------------------------------------------------------------ the time axis

{
  // Months over weeks, weeks over days, quarters over months: the words, and no gap between the columns.
  const heads = (scale: Scale, day: string, width: number) => columns(scale, dayNo(day), width, TODAY);
  const months = heads('months', '2027-08-02', 500);
  assert.deepEqual(months.top.map((c) => c.label), ['August', 'September', 'October']);
  assert.deepEqual(months.sub.slice(0, 6).map((c) => c.label), ['W1', 'W2', 'W3', 'W4', 'W1', 'W2']);
  assert.equal(months.top[0].x, 0);
  assert.equal(months.top[0].w, 28 * DAY_WIDTH.months, 'August is 2 to 29 August');
  const weeks = heads('weeks', '2027-08-09', 400);
  assert.deepEqual(weeks.top.map((c) => c.label), ['Aug W2', 'Aug W3', 'Aug W4']);
  assert.deepEqual(weeks.sub.slice(0, 7).map((c) => [c.label, !!c.weekend]), [['9', false], ['10', false], ['11', false], ['12', false], ['13', false], ['14', true], ['15', true]]);
  const quarters = heads('quarters', '2027-06-28', 600);
  assert.deepEqual(quarters.top.map((c) => c.label), ['Q3 Jul – Sep', 'Q4 Oct – Dec', 'Q1 Jan – Mar 2028', 'Q2 Apr – Jun 2028']);
  assert.deepEqual(quarters.sub.slice(0, 3).map((c) => c.label), ['Jul', 'Aug', 'Sep']);
  assert.equal(heads('months', '2028-01-03', 100).top[0].label, 'January 2028', 'another year is said');
  for (const scale of SCALES) for (const from of [dayNo('2026-12-28') + 0.4, dayNo('2027-02-28') + 0.9, dayNo('1999-12-31')]) {
    const { top, sub } = columns(scale, from, 620, TODAY);
    for (const row of [top, sub]) {
      assert.ok(row[0].x <= 0 && row[row.length - 1].x + row[row.length - 1].w >= 620, scale);
      row.slice(1).forEach((c, i) => assert.ok(Math.abs(row[i].x + row[i].w - c.x) < 1e-6, `${scale} ${c.key}`));
    }
  }
}
{
  // Where a bar is, across years too.
  const from = dayNo('2027-12-20'), w = DAY_WIDTH.months;
  assert.deepEqual(place({ start: '2027-12-27', end: '2028-01-09' }, 'months', from, 600), { x: 7 * w, w: 14 * w, cutLeft: false, cutRight: false });
  assert.deepEqual(place({ start: '2027-01-01', end: '2027-12-21' }, 'months', from, 600), { x: 0, w: 2 * w, cutLeft: true, cutRight: false });
  assert.deepEqual(place({ start: '2027-01-01', end: '2029-12-21' }, 'months', from, 600), { x: 0, w: 600, cutLeft: true, cutRight: true });
  assert.deepEqual(place({ start: '2027-01-01', end: '2027-12-19' }, 'months', from, 600), { out: 'left' });
  assert.deepEqual(place({ start: '2029-01-01', end: '2029-01-01' }, 'months', from, 600), { out: 'right' });
  assert.equal(todayX('2027-12-21', 'months', from, 600), 1.5 * w);
  assert.equal(todayX('2027-12-19', 'months', from, 600), null);
}
{
  // Where it opens.
  const open = (start: string, end: string, width = 620): string => dayAt(openAt({ start, end }, 'months', width, TODAY));
  assert.equal(open('2027-08-09', '2027-09-03'), '2027-08-02', 'all of it and today fit: from the start of the month');
  assert.equal(dayAt(openAt(null, 'months', 620, TODAY)), '2027-08-02');
  const shows = (from: number, day: string): boolean => dayNo(day) >= from && dayNo(day) < from + 620 / DAY_WIDTH.months;
  const past = openAt({ start: '2026-01-01', end: '2026-06-30' }, 'months', 620, TODAY), next = openAt({ start: '2028-01-10', end: '2028-12-31' }, 'months', 620, TODAY);
  assert.ok(shows(past, '2026-06-30') && !shows(past, TODAY), 'all over: its end');
  assert.ok(shows(next, '2028-01-10') && !shows(next, TODAY), 'all to come: its start');
  assert.equal(openAt({ start: '2027-01-01', end: '2028-12-31' }, 'months', 620, TODAY), aroundToday('months', 620, TODAY), 'long, with today in it: today');
  for (let day = dayNo('2027-01-01'); day < dayNo('2028-01-01'); day += 3) {
    const span = { start: dayAt(day), end: dayAt(day + 12) }, from = openAt(span, 'months', 620, TODAY);
    assert.ok(shows(from, span.start) || shows(from, span.end), span.start);
  }
}
{
  // ‹ › go from column to column; another scale keeps the middle day; a press on a bar out of sight shows its start.
  const from = dayNo('2027-08-12');
  assert.equal(dayAt(stepFrom(from, 'months', 1)), '2027-08-30');
  assert.equal(dayAt(stepFrom(from, 'months', -1)), '2027-08-02', 'first the start of this one');
  assert.equal(dayAt(stepFrom(dayNo('2027-08-02'), 'months', -1)), '2027-06-28');
  assert.equal(dayAt(stepFrom(dayNo('2027-08-02'), 'quarters', 1)), '2027-10-04');
  assert.equal(dayAt(stepFrom(from, 'weeks', 1)), '2027-08-16');
  const middle = from + 620 / DAY_WIDTH.months / 2, other = rescaled(from, 'months', 'weeks', 620);
  assert.ok(Math.abs(other + 620 / DAY_WIDTH.weeks / 2 - middle) < 1e-9);
  const seen = place({ start: '2031-03-01', end: '2031-03-02' }, 'months', showing({ start: '2031-03-01', end: '2031-03-02' }, 'months', 620), 620);
  assert.ok('x' in seen && Math.abs(seen.x - 62) < 1e-6);
  // Far away it stops, and never throws.
  let far = dayNo('7999-12-01');
  for (let i = 0; i < 40; i++) far = stepFrom(far, 'quarters', 1);
  assert.ok(columns('quarters', far, 620, TODAY).top.length > 0);
}

// ------------------------------------------------------------------ a bar is dragged (G2)

{
  const d = dayNo, drag = (was: When | null, grip: Parameters<typeof dragged>[1], from: number, to: number) => dragged(was, grip, from, to);
  const talk = { start: '2027-08-09', end: '2027-08-20' };
  // Exact days: the whole bar goes by whole days and stays as long; back where it was, it is as before.
  assert.deepEqual(drag(talk, 'move', d('2027-08-12') + 0.3, d('2027-08-15') + 0.6), { start: '2027-08-12', end: '2027-08-23' });
  assert.deepEqual(drag(talk, 'move', d('2027-08-12') + 0.9, d('2027-07-29') + 0.9), { start: '2027-07-26', end: '2027-08-06' });
  assert.deepEqual(drag(talk, 'move', d('2027-08-12') + 0.3, d('2027-08-12') + 0.7), talk);
  // Over a year's end, and the day summer time begins.
  assert.deepEqual(drag({ start: '2027-12-30', end: '2028-01-02' }, 'move', 0, 1), { start: '2027-12-31', end: '2028-01-03' });
  assert.deepEqual(drag({ start: '2027-03-27', end: '2027-03-29' }, 'move', 0, 1), { start: '2027-03-28', end: '2027-03-30' });
  // One end: the other one stays, and it cannot go past it.
  assert.deepEqual(drag(talk, 'end', d('2027-08-21'), d('2027-08-24')), { start: '2027-08-09', end: '2027-08-23' });
  assert.deepEqual(drag(talk, 'start', d('2027-08-09'), d('2027-08-01')), { start: '2027-08-01', end: '2027-08-20' });
  assert.deepEqual(drag(talk, 'end', d('2027-08-21'), d('2027-07-01')), { start: '2027-08-09', end: '2027-08-09' });
  assert.deepEqual(drag(talk, 'start', d('2027-08-09'), d('2027-12-01')), { start: '2027-08-20', end: '2027-08-20' });

  // "Some time in": to the period the mouse is in, of its own level, whatever its length; an end makes it exact days.
  for (const key of ['2027', '2027-Q3', '2027-08', '2027-W32']) {
    const { start, end } = spanOf(key), grab = d(end) + 0.5;
    assert.deepEqual(drag({ in: key }, 'move', grab, d(start) + 0.1), { in: key }, 'anywhere in it, it stays');
    assert.deepEqual(drag({ in: key }, 'move', grab, d(end) + 1.1), { in: nextTo(key, 1) });
    assert.deepEqual(drag({ in: key }, 'move', grab, d(start) - 0.1), { in: nextTo(key, -1) });
    assert.deepEqual(drag({ in: key }, 'end', grab, grab + 0.4), { in: key }, 'an end that has not moved a day changes nothing');
    assert.deepEqual(drag({ in: key }, 'end', grab, grab + 2), { start, end: dayAt(d(end) + 2) });
    assert.deepEqual(drag({ in: key }, 'start', d(start), d(start) - 3), { start: dayAt(d(start) - 3), end });
  }

  // An empty row: the days the mouse went over, either way.
  const drawn = { start: '2027-08-10', end: '2027-08-13' };
  assert.deepEqual(drag(null, 'draw', d('2027-08-10') + 0.9, d('2027-08-13') + 0.1), drawn);
  assert.deepEqual(drag(null, 'draw', d('2027-08-13') + 0.1, d('2027-08-10') + 0.9), drawn);
  assert.deepEqual(drag(null, 'draw', d('2027-08-10') + 0.2, d('2027-08-10') + 0.8), { start: '2027-08-10', end: '2027-08-10' });
}
{
  // While a bar is dragged the spans it is in and the red ones go with it, and nothing is written.
  const p = T('p', [T('q', [T('x', [], at({ start: '2027-08-09' })), T('y')], {}), T('z', [T('z1', [], at({ start: '2027-08-10' }))], at({ in: '2027-W32' }))]);
  const root = T('root', [p]), was = JSON.stringify(root), days = { start: '2027-09-01', end: '2027-09-02' };
  const rows = ganttRows(p, input({ moved: { id: 'x', when: days } }));
  assert.deepEqual(rows.filter((r) => ['q', 'x'].includes(r.id)).map((r) => [r.bar!.kind, r.bar!.days]), [['span', days], ['exact', days]]);
  assert.deepEqual(ganttRows(p, input({ moved: { id: 'y', when: days } })).find((r) => r.id === 'y')!.bar!.days, days, 'an empty row too');
  assert.equal(timeMarks(root, TODAY).get('z1')!.late, false);
  assert.equal(timeMarks(root, TODAY, timeWith({ id: 'z1', when: days })).get('z1')!.late, true);
  assert.equal(JSON.stringify(root), was);
}
{
  // What a bar can be drawn for is what When is offered for.
  const root = T('root', [T('a'), T('pic', [], { image: { src: 'xap:x.png' }, title: '' }), T('door', [], { formaDoor: 'Other.forma' }), T('box', [], { formaSprintBox: { sprint: 'q' } })]);
  const all = [root, ...root.children!.attached!];
  for (const r of ganttRows(root, input())) assert.equal(r.timed, takesWhen(root, all.find((t) => t.id === r.id)!), r.id);
}

console.log('gantt: ok');
