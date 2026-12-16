import assert from 'node:assert/strict';
import { CULL_MARGIN, STROKE_PAD, KEEP_MARGIN, additions, drawRange, lineBounds, meets, needsRefill, needsTrim, plan, stale, type CullBox } from './cull';

const box = (id: string, parentId: string | null, x: number, y: number, over: Partial<CullBox> = {}): CullBox => ({ id, parentId, x, y, w: 100, h: 20, depth: 1, side: 1, ...over });
const view = { x: 0, y: 0, w: 1000, h: 800 };

// The range: the screen and half a screen on each side, the number the notes use.
assert.equal(CULL_MARGIN, 0.5);
assert.deepEqual(drawRange(view), { x: -500, y: -400, w: 2000, h: 1600 });
assert.deepEqual(drawRange(view, 0), view);

// Meeting: overlap counts, touching does not.
assert.ok(meets(view, { x: 999, y: 0, w: 10, h: 10 }));
assert.ok(!meets(view, { x: 1000, y: 0, w: 10, h: 10 }));
assert.ok(!meets(view, { x: 0, y: -10, w: 10, h: 10 }));

// Boxes: on screen, in the margin, and far away.
const root = box('r', null, 400, 390, { depth: 0 });
const boxes = [
  root,
  box('near', 'r', 600, 100),
  box('margin', 'r', 1400, 100), // inside the half screen margin
  box('far', 'r', 3000, 100),
  box('above', 'r', 100, -5000),
];
const p = plan(boxes, drawRange(view), new Set(), 0);
assert.deepEqual(p.boxes, ['r', 'near', 'margin']);

// No range (the view has no size yet): everything, lines too.
const all = plan(boxes, null, new Set(), 0);
assert.deepEqual(all.boxes, boxes.map((b) => b.id));
assert.deepEqual(all.lines, ['near', 'margin', 'far', 'above']);

// The always list is drawn wherever it is; its lines still follow the line rule.
const pinned = plan(boxes, drawRange(view), new Set(['far']), 0);
assert.deepEqual(pinned.boxes, ['r', 'near', 'margin', 'far']);
assert.ok(pinned.lines.includes('far'), 'this line runs across the range');
const lonely = [box('p', null, 5000, 5000, { depth: 0 }), box('c', 'p', 5200, 5100)];
assert.deepEqual(plan(lonely, drawRange(view), new Set(['c']), 0), { boxes: ['c'], lines: [] }, 'always: the box, not its line');
// An id on the list that is not in the layout does nothing.
assert.deepEqual(plan(boxes, drawRange(view), new Set(['gone']), 0).boxes, ['r', 'near', 'margin']);

// A line that crosses the screen with both ends off screen is drawn.
const tall = [box('p', null, -3000, 5000, { depth: 0 }), box('c', 'p', 3000, -5000)];
const crossing = plan(tall, drawRange(view), new Set(), 0);
assert.deepEqual(crossing.boxes, [], 'neither end is near');
assert.deepEqual(crossing.lines, ['c'], 'but the line passes over the screen');
// ... and a line that runs wholly off screen is not.
const away = [box('p', null, 5000, 5000, { depth: 0 }), box('c', 'p', 5200, 5100)];
assert.deepEqual(plan(away, drawRange(view), new Set(), 0), { boxes: [], lines: [] });

// A 1,000 row branch, the parent far below the screen: only the rows in reach have a line.
const rows: CullBox[] = [box('p', null, 0, 10000, { depth: 0 })];
for (let i = 0; i < 1000; i++) rows.push(box(`row${i}`, 'p', 300, i * 20));
const col = plan(rows, drawRange(view), new Set(), 0);
assert.equal(col.boxes.length, 60, 'rows 0 to 59 are in the range');
assert.equal(col.lines.length, 60);
// The parent among the rows: every line leaves it, so every line crosses the screen (the bundle in the design, section 6).
rows[0] = box('p', null, 0, 400, { depth: 0 });
const bundle = plan(rows, drawRange(view), new Set(), 0);
assert.equal(bundle.lines.length, 1000);
assert.equal(bundle.boxes.length, 61, 'the parent and the 60 rows');

// Order: boxes keep the order of the layout, so a refill puts them in the same stacking order.
const shuffled = [boxes[3], boxes[1], boxes[0], boxes[2]];
assert.deepEqual(plan(shuffled, drawRange(view), new Set(['far']), 0).boxes, ['far', 'near', 'r', 'margin']);

// A parent that is not in the layout: no line, no error.
const orphan = [box('o', 'missing', 100, 100)];
assert.deepEqual(plan(orphan, drawRange(view), new Set(), 0), { boxes: ['o'], lines: [] });

// The outline of a line: parent edge facing the child to the child's inner edge, and the folding point.
const P = STROKE_PAD;
const par = box('a', null, 0, 0, { w: 100, h: 20, depth: 1 });
assert.deepEqual(lineBounds(box('b', 'a', 300, 200, { h: 40 }), par, 0), { x: 100 - P, y: 10 - P, w: 200 + 2 * P, h: 210 + 2 * P });
assert.deepEqual(lineBounds(box('b', 'a', -300, 200, { h: 40, side: -1 }), par, 0), { x: -200 - P, y: 10 - P, w: 200 + 2 * P, h: 210 + 2 * P }, 'to the left: from the parent left edge to the child right edge');
// A fold distance longer than the gap widens the outline; below the central Node (depth 0) there is no folding point.
assert.deepEqual(lineBounds(box('b', 'a', 110, 0, {}), par, 40), { x: 100 - P, y: 10 - P, w: 40 + 2 * P, h: 2 * P });
assert.deepEqual(lineBounds(box('b', 'a', 110, 0, {}), { ...par, depth: 0 }, 40), { x: 100 - P, y: 10 - P, w: 10 + 2 * P, h: 2 * P });

// When to draw more: the screen is inside what was drawn with a quarter screen to spare.
const drawn = drawRange(view);
assert.ok(!needsRefill(view, drawn));
assert.ok(!needsRefill({ ...view, x: 200 }, drawn), '0.2 screen moved, 0.3 left');
assert.ok(needsRefill({ ...view, x: 300 }, drawn), '0.3 moved, 0.2 left');
assert.ok(needsRefill({ ...view, y: -300 }, drawn));
assert.ok(needsRefill({ ...view, w: 1500 }, drawn), 'zoomed out');
assert.ok(!needsRefill({ x: 9e9, y: 9e9, w: 1, h: 1 }, null), 'everything was drawn');

// What to add: the new plan without what is on the page, in the same order.
const wanted = plan(boxes, drawRange(view), new Set(), 0);
const onPage = { boxes: new Set(['r', 'near']), lines: new Set(['near']) };
assert.deepEqual(additions(wanted, onPage), { boxes: ['margin'], lines: ['margin', 'far', 'above'] }, 'the long lines that cross the range are new too');

// What to take away: only past one screen from the view, never the always list, nothing while held, gone ids go.
assert.equal(KEEP_MARGIN, 1);
const page = { boxes: new Set(['r', 'near', 'margin', 'far', 'gone']), lines: new Set(['near', 'far', 'gone']) };
assert.deepEqual(stale(boxes, page, view, new Set(), false, 0), { boxes: ['far', 'gone'], lines: ['gone'] });
assert.deepEqual(stale(boxes, page, view, new Set(['far']), false, 0).boxes, ['gone'], 'on the always list');
assert.deepEqual(stale(boxes, page, view, new Set(), true, 0), { boxes: [], lines: [] }, 'a pointer is down: only add');
assert.deepEqual(stale(boxes, { boxes: new Set(['margin']), lines: new Set() }, view, new Set(), false, 0).boxes, [], 'between half and one screen out is kept');
// A line that still crosses the screen is not taken away.
assert.deepEqual(stale(tall, { boxes: new Set(), lines: new Set(['c']) }, view, new Set(), false, 0).lines, []);

// A flat line (child at the parent's height) sitting on the edge of the range still counts: the stroke has a width.
const flat = [box('p', null, 1300, 1200, { depth: 0, h: 0 }), box('c', 'p', 1450, 1200, { h: 0, w: 10 })];
assert.deepEqual(plan(flat, drawRange(view), new Set(), 0).lines, ['c']);

// Q5: a view that zoomed in is nowhere near an edge of what was drawn, but the drawn range is far larger than needed.
{
  const view = { x: 0, y: 0, w: 100, h: 100 };
  assert.ok(!needsTrim(view, null), 'everything drawn: nothing to trim');
  assert.ok(!needsTrim(view, drawRange(view)), 'the range for this view is just right');
  assert.ok(!needsTrim(view, drawRange({ x: 0, y: 0, w: 150, h: 150 })), 'a bit larger is kept');
  assert.ok(needsTrim(view, drawRange({ x: -400, y: -400, w: 1000, h: 1000 })), 'ten times larger goes');
  assert.ok(needsTrim(view, { x: 0, y: 0, w: 200, h: 700 }), 'too tall alone is enough');
}
