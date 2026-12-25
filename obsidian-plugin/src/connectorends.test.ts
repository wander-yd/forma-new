// Which lines between two things are drawn and what they go to (docs/design/connectors.md section 4, C2): an end put
// away in something in sight goes there, dashed; one that is hidden takes its line along; dashed ones between the same
// two things are one. The map is laid out as the app does. Run with `npm test`.
import assert from 'node:assert/strict';
import type { Box } from './layout';
import { type Connector, connectorsIn } from './connectorends';
import { layoutTree } from './layout';
import { frameSpecs, framesIn, type TreeFrame } from './treeframes';
import { type LookOptions, NO_LOOK, hideView } from './space/hide';
import { focusView } from './space/focus';
import { addFrame, foldedAway, freeFrames, savedArea, setFolded } from './frame';
import { setStatus } from './board/model';
import { type RawSheet, type RawTopic, findTopic } from './xmind';

type Json = Record<string, unknown>;
const node = (id: string, ...kids: RawTopic[]): RawTopic => ({ id, title: id.toUpperCase(), ...(kids.length ? { children: { attached: kids } } : {}) });
const line = (id: string, end1Id: string, end2Id: string, more: Json = {}): Json => ({ id, end1Id, end2Id, ...more });

/** p has a (a1 a2) b c, with Boundary "f" round a b; q has x (x1); n and m float. */
function sheetOf(...lines: Json[]): RawSheet {
  const p = node('p', node('a', node('a1'), node('a2')), node('b'), node('c'));
  p.boundaries = [{ id: 'f', range: '(0,1)', title: 'F' }];
  const root = node('root', p, node('q', node('x', node('x1'))));
  root.children!.detached = [{ id: 'n', title: 'words', position: { x: 0, y: 300 } }, { id: 'm', title: 'more', position: { x: 300, y: 300 } }];
  return { id: 'sheet', rootTopic: root, relationships: lines };
}
const at = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const fold = (s: RawSheet, ...ids: string[]): RawSheet => { for (const id of ids) at(s, id).branch = 'folded'; return s; };

/** The lines of [s] as they are drawn: with [panels] shown as boards, only the branch of [look] in sight, and [options] on. */
function drawn(s: RawSheet, o: { panels?: string[]; look?: string; options?: LookOptions } = {}): Connector[] {
  const root = s.rootTopic, shown = o.look ? focusView(root, o.look)! : root;
  const hid = hideView(shown, root, o.options ?? NO_LOOK);
  const panels = { measure: (t: RawTopic) => (o.panels?.includes(t.id) ? { w: 200, h: 100 } : undefined), right: null };
  const specs = frameSpecs(root, (w) => w.length * 7, null, o.look ?? null);
  const all = layoutTree(hid.tree, () => ({ w: 60, h: 20, lines: ['x'] }), undefined, panels, undefined, specs);
  const away = foldedAway(shown), boxes = all.filter((b) => !away.has(b.id));
  const free: TreeFrame[] = freeFrames(shown).filter((f) => !away.has(f.id)).map((f) => ({ key: f.id, parent: null, ids: [], words: '', line: false, nameW: 0, free: true, pieces: [{ ...savedArea(f), side: 1, ids: [], named: true }] }));
  return connectorsIn(s, {
    root, shown, boxes: new Map(boxes.map((b) => [b.id, b])), frames: [...free, ...framesIn(specs, boxes).frames],
    hidden: (id) => hid.hidden.has(id) || hid.away.has(id) || hid.behindFolds().has(id),
  });
}
const say = (list: Connector[]): string[] => list.map((c) => `${c.from.id} ${c.dashed ? '- -' : '---'} ${c.to.id}${c.count > 1 ? ` (${c.count})` : ''}`);

// In sight: to the Node, the note and the Boundary; not to something that is not there (behind a door), nor to itself.
{
  const s = sheetOf(line('1', 'x1', 'n'), line('2', 'f', 'x'), line('3', 'x', 'gone'), line('4', 'x', 'x'), line('5', 'root', 'n'), { id: '6', end1Id: 'x' });
  assert.deepEqual(say(drawn(s)), ['x1 --- n', 'f --- x', 'root --- n']);
  const f = drawn(s)[1].from;
  assert.ok(f.frame && f.areas.length === 1, 'a Boundary is where it is drawn');
  assert.deepEqual(drawn({ ...s, relationships: undefined }), []);
}

// A page's title is no end; the central Node of a mind map is.
{
  const s = sheetOf(line('1', 'root', 'n'), line('2', 'n', 'm'));
  const boxes = new Map(layoutTree(s.rootTopic, () => ({ w: 60, h: 20, lines: ['x'] })).map((b) => [b.id, b]));
  boxes.get('root')!.page = { created: '', textH: 20 };
  assert.deepEqual(say(connectorsIn(s, { root: s.rootTopic, shown: s.rootTopic, boxes, frames: [], hidden: () => false })), ['n --- m']);
}

// Folded: to the Node that holds it, dashed, however deep it is; opened it is back where it was.
{
  const s = sheetOf(line('1', 'a1', 'n'), line('2', 'f', 'n'), line('3', 'a1', 'c'), line('4', 'a1', 'a2'));
  assert.deepEqual(say(drawn(s)), ['a1 --- n', 'f --- n', 'a1 --- c', 'a1 --- a2']);
  assert.deepEqual(say(drawn(fold(s, 'a'))), ['a - - n', 'f --- n', 'a - - c'], 'both ends in one folded Node: no line');
  // (The Boundary is put away in P too, so two lines are one there.)
  assert.deepEqual(say(drawn(fold(s, 'p'))), ['p - - n (2)'], 'the nearest one in sight, not the folded one in it');
  delete at(s, 'p').branch;
  delete at(s, 'a').branch;
  assert.deepEqual(say(drawn(s)), ['a1 --- n', 'f --- n', 'a1 --- c', 'a1 --- a2']);
}

// A card of a board: to the board. One that is hidden there is the board's own matter.
{
  const s = sheetOf(line('1', 'a1', 'n'), line('2', 'f', 'x'), line('3', 'p', 'x'));
  assert.deepEqual(say(drawn(s, { panels: ['p'] })), ['p - - n', 'p - - x', 'p --- x'], 'a dashed one and a plain one between the same two are two');
  setStatus(at(s, 'a1'), 'done', '2026-12-25');
}

// Several lines that are the same line now are one, with how many; an arrow each way when they go both ways. Each has its words again when opened.
{
  const s = fold(sheetOf(line('1', 'a1', 'n', { title: 'one' }), line('2', 'a2', 'n', { title: 'two' }), line('3', 'n', 'a1'), line('4', 'a1', 'm', { title: ' in \n two lines ' })), 'a');
  const [one, alone, ...rest] = drawn(s);
  assert.deepEqual([say([one, alone]), rest.length], [['a - - n (3)', 'a - - m'], 0]);
  assert.deepEqual([one.arrows, one.key, one.lane], [[true, true], '1', 0]);
  assert.deepEqual([alone.words, alone.arrows], ['in two lines', [false, true]]);
  delete at(s, 'a').branch;
  assert.deepEqual(drawn(s).map((c) => c.words), ['one', 'two', '', 'in two lines']);
}

// Two lines between the same two things, in sight, are both drawn, beside each other, whichever way each goes.
{
  const s = sheetOf(line('1', 'x', 'n'), line('2', 'n', 'x'), line('3', 'x', 'm'));
  assert.deepEqual(drawn(s).map((c) => c.lane), [-0.5, 0.5, 0]);
  s.relationships = [line('1', 'x', 'n'), line('1', 'x', 'm'), { end1Id: 'n', end2Id: 'm' }];
  assert.equal(new Set(drawn(s).map((c) => c.key)).size, 3, 'each has a name of its own, whatever its id');
}

// Hidden (Hide Done, a filter, a look at one branch): the line goes too, not to the Node above it. Also in a folded branch.
{
  const s = sheetOf(line('1', 'a1', 'n'), line('2', 'a2', 'n'), line('3', 'x', 'c'));
  setStatus(at(s, 'a1'), 'done', '2026-12-25');
  const options: LookOptions = { hideDone: true, filter: {} };
  assert.deepEqual(say(drawn(s, { options })), ['a2 --- n', 'x --- c']);
  assert.deepEqual(say(drawn(fold(s, 'a'), { options })), ['a - - n', 'x --- c'], 'only the one that would show when it is opened');
  assert.deepEqual(say(drawn(fold(s, 'p'), { options })), ['p - - n', 'x - - p'], 'two folds deep');
  delete at(s, 'p').branch;
  assert.deepEqual(say(drawn(s, { look: 'p' })), [], 'what is not in the branch looked at is not in sight');
  s.relationships = [line('1', 'a1', 'c'), line('2', 'f', 'c'), line('3', 'x', 'c')];
  assert.deepEqual(say(drawn(s, { look: 'p' })), ['a - - c', 'f --- c']);
  assert.deepEqual(say(drawn(s, { look: 'a' })), [], 'the Boundary round the branch looked at is not drawn, nor a line to it');
}

// In a folded free frame, and in one that is in another.
{
  const s = sheetOf(line('1', 'n', 'x'), line('2', 'n', 'm'), line('3', 'g', 'x'));
  addFrame(s.rootTopic, 'g', { x: -100, y: 200, w: 200, h: 200 });
  assert.deepEqual(say(drawn(s)), ['n --- x', 'n --- m', 'g --- x']);
  setFolded(at(s, 'g'), ['n']);
  assert.deepEqual(say(drawn(s)), ['g - - x', 'g - - m', 'g --- x']);
  addFrame(s.rootTopic, 'h', { x: -200, y: 100, w: 400, h: 400 });
  setFolded(at(s, 'h'), ['n', 'g']);
  assert.deepEqual(say(drawn(s)), ['h - - x (2)', 'h - - m']);
}

// The look XMind wrote: an arrow at either end or none, and a colour; anything else is as Forma draws it.
{
  const style = (properties: Json): Json => ({ style: { id: 's', properties } });
  const s = sheetOf(
    line('1', 'a', 'n', style({ 'arrow-begin-class': 'org.xmind.arrowShape.none', 'arrow-end-class': 'org.xmind.arrowShape.triangle', 'line-color': '#77933C', 'line-pattern': 'dash' })),
    line('2', 'b', 'n', style({ 'arrow-begin-class': 'org.xmind.arrowShape.dot', 'arrow-end-class': 'org.xmind.arrowShape.none', 'line-color': 'inherited' })),
    line('3', 'c', 'n', { style: null }), line('4', 'x', 'n', { style: { properties: null }, title: 7 }),
  );
  assert.deepEqual(drawn(s).map((c) => [c.arrows, c.colour, c.dashed]), [[[false, true], '#77933C', false], [[true, false], null, false], [[false, true], null, false], [[false, true], null, false]]);
}

// A colour in any of the ways it can be written.
for (const c of ['#E32', '#E32C2D', '#E32C2DFF']) {
  const root = { id: 'root', title: '', children: { detached: [{ id: 'p', title: 'p' }, { id: 'q', title: 'q' }] } } as RawTopic;
  const boxes = new Map(['p', 'q'].map((id, i) => [id, { id, x: i * 200, y: 0, w: 50, h: 30, depth: 0, side: 1, parentId: null, floating: true, foldable: false } as unknown as Box]));
  const sheet = { relationships: [{ id: 'l', end1Id: 'p', end2Id: 'q', style: { properties: { 'line-color': c } } }] } as unknown as RawSheet;
  assert.equal(connectorsIn(sheet, { root, shown: root, boxes, frames: [], hidden: () => false })[0].colour, c);
}

// Sides with a line of the tree or a fold count on them.
{
  const s = fold(sheetOf(line('1', 'a1', 'x1'), line('2', 'n', 'q')), 'a');
  const [one, two] = drawn(s);
  assert.equal(one.from.sides!.right!.gap! > 20, true, 'past the count of a folded Node');
  assert.ok(one.from.sides!.left!.cost! > 0 && one.to.sides!.left!.cost! > 0 && !one.to.sides!.right, 'where its own line comes in');
  assert.ok(two.to.sides!.left!.cost! > 0 && two.to.sides!.right!.cost! > 0 && !two.to.sides!.top, 'and where its branches go out');
}
