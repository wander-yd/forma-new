// The connectors of the map from one layout to the next (docs/design/connectors.md, C2): a line that did not move and has nothing new
// near it is not worked out again, and it is then exactly what a layout from nothing gives. Run with `npm test`.
import assert from 'node:assert/strict';
import type { InSight } from '../connectorends';
import { pointOn } from '../connectorpath';
import type { Box } from '../layout';
import type { RawSheet, RawTopic } from '../xmind';
import { ConnectorLayer, type LaidConnector } from './connectorlayer';

const widthOf = (words: string): number => words.length * 7;
let seed = 7;
const rnd = (n: number): number => { seed = (seed * 48271) % 2147483647; return seed % n; };
interface Thing { id: string; x: number; y: number; w: number; h: number; page?: boolean }
const sheetOf = (lines: { id: string; from: string; to: string; title: string }[]): RawSheet =>
  ({ relationships: lines.map((l) => ({ id: l.id, end1Id: l.from, end2Id: l.to, title: l.title })) }) as unknown as RawSheet;
/** [things] as floating Nodes laid out where they say. */
function sight(things: readonly Thing[]): InSight {
  const root = { id: 'root', title: '', children: { detached: things.map((t) => ({ id: t.id, title: t.id })) } } as RawTopic;
  const boxes = new Map(things.map((t) => [t.id, { ...t, depth: 0, side: 1, parentId: null, floating: true, foldable: false } as unknown as Box]));
  return { root, shown: root, boxes, frames: [], hidden: () => false };
}
const near = (_k: string, v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 1e5 + 1e-2) / 1e5 + 0 : v);
const plain = (l: readonly LaidConnector[]): unknown => JSON.parse(JSON.stringify(l.map((x) => [x.connector.key, x.way, x.words, x.wide, x.area]), near));

// Random maps changed step by step: things moved, added, taken away, lines and their words too; the page's edge as well.
{
  const layer = new ConnectorLayer(widthOf);
  let things: Thing[] = Array.from({ length: 40 }, (_, i) => ({ id: `t${i}`, x: rnd(1500), y: rnd(1500), w: 40 + rnd(120), h: 30 }));
  let lines = Array.from({ length: 25 }, (_, i) => ({ id: `l${i}`, from: `t${rnd(40)}`, to: `t${rnd(40)}`, title: i % 2 ? `words ${i}` : '' }));
  let n = 100, kept = 0, drawn = 0;
  for (let step = 0; step < 1500; step++) {
    const i = rnd(things.length), j = rnd(lines.length);
    const was = new Map(layer.laid.map((l) => [l.connector.key, l.way]));
    switch (rnd(11)) {
      case 0: case 1: things[i] = { ...things[i], x: rnd(1500), y: rnd(1500) }; break;
      case 2: things[i] = { ...things[i], w: 40 + rnd(120) }; break;
      case 3: things.push({ id: `t${n++}`, x: rnd(1500), y: rnd(1500), w: 60, h: 30 }); break;
      case 4: if (things.length > 30) things = things.filter((_, k) => k !== i); break;
      case 5: lines.push({ id: `l${n++}`, from: things[i].id, to: things[rnd(things.length)].id, title: rnd(2) ? 'new words' : '' }); break;
      case 6: if (lines.length > 15) lines = lines.filter((_, k) => k !== j); break;
      case 7: lines[j] = rnd(4) ? { ...lines[j], title: ['', 'a', 'longer words'][rnd(3)] } : lines[j]; if (!rnd(6)) lines.reverse(); break;
      case 8: things[i] = { ...things[i], page: !rnd(5) }; break;
      // As a map does when a Node is added: all below it goes down by the same; or everything moves.
      case 9: { const by = rnd(80) / 3; things = things.map((t) => (t.y > things[i].y ? { ...t, y: t.y + by } : t)); break; }
      case 10: { const x = rnd(90) / 7 - 5, y = rnd(90) / 7 - 5; things = things.map((t) => ({ ...t, x: t.x + x, y: t.y + y })); break; }
    }
    const sheet = sheetOf(lines), now = sight(things), fresh = new ConnectorLayer(widthOf);
    layer.lay(sheet, now);
    fresh.lay(sheet, sight(things));
    assert.deepEqual(plain(layer.laid), plain(fresh.laid), `step ${step}`);
    drawn += layer.laid.length;
    kept += layer.laid.filter((l) => was.get(l.connector.key) === l.way).length;
  }
  assert.ok(drawn > 15000, `lines laid out: ${drawn}`);
  assert.ok(kept > drawn * 0.5, `most are kept: ${kept} of ${drawn}`);
}

// A drag: a line between two things that are both carried keeps its shape, round what is carried with them; one to something that
// stays goes round what is carried too.
{
  const layer = new ConnectorLayer(widthOf);
  const things: Thing[] = [{ id: 'a', x: 0, y: 0, w: 100, h: 30 }, { id: 'm', x: 200, y: -20, w: 100, h: 60 }, { id: 'b', x: 400, y: 0, w: 100, h: 30 }, { id: 'far', x: 400, y: 600, w: 100, h: 30 }];
  layer.lay(sheetOf([{ id: 'in', from: 'a', to: 'b', title: '' }, { id: 'out', from: 'a', to: 'far', title: '' }]), sight(things));
  const all = ['a', 'm', 'b'], by = { x: 30, y: 600 }, { way } = layer.laid[0], over = (w: typeof way, r: Thing, d = { x: 0, y: 0 }): boolean =>
    Array.from({ length: 101 }, (_, i) => pointOn(w, i / 100)).some((p) => p.x > r.x + d.x && p.x < r.x + r.w + d.x && p.y > r.y + d.y && p.y < r.y + r.h + d.y);
  assert.ok(!over(way, things[1]), 'round M where it is laid out');
  const [inside] = layer.carried(all, new Set(all), by, false);
  assert.deepEqual(inside.way, { a: { x: way.a.x + 30, y: way.a.y + 600 }, c1: { x: way.c1.x + 30, y: way.c1.y + 600 }, c2: { x: way.c2.x + 30, y: way.c2.y + 600 }, b: { x: way.b.x + 30, y: way.b.y + 600 }, words: { x: way.words.x + 30, y: way.words.y + 600 } });
  const [, beside] = layer.carried(all, new Set(all), { x: -300, y: 610 }, false);
  assert.ok(!over(beside.way, things[1], { x: -300, y: 610 }), `round M where it is carried: ${JSON.stringify(beside.way)}`);
}

// A branch is dragged: the lines from Nodes in it, which the preview does not show, are one dashed line from its top that says how many
// they are, as when it is folded; a line of the summary of dragged Nodes goes to one of them, and never to nothing.
{
  const box = (id: string, x: number, y: number, more: Partial<Box> = {}): Box => ({ id, x, y, w: 60, h: 30, depth: 1, side: 1, parentId: null, floating: false, foldable: false, ...more }) as unknown as Box;
  const node = (id: string, kids: RawTopic[] = []): RawTopic => ({ id, title: id, children: { attached: kids } }) as RawTopic;
  const root = node('root', [node('A', [node('A1'), node('A2')]), node('N'), node('S')]);
  const boxes = new Map([box('root', 0, 0, { depth: 0 }), box('A', 100, 0, { parentId: 'root' }), box('A1', 200, -20, { parentId: 'A' }), box('A2', 200, 20, { parentId: 'A' }), box('S', 320, 0, { sum: { key: 'k', of: 'A', ids: ['A1', 'A2'] } }), box('N', 100, 400, { parentId: 'root' })].map((b) => [b.id, b]));
  const layer = new ConnectorLayer(widthOf);
  layer.lay(sheetOf([{ id: 'one', from: 'A1', to: 'N', title: 'buy first' }, { id: 'two', from: 'A2', to: 'N', title: 'later' }, { id: 'sum', from: 'S', to: 'N', title: '' }]), { root, shown: root, boxes, frames: [], hidden: () => false });
  assert.equal(layer.laid.length, 3);
  const by = { x: 200, y: 50 };
  const whole = layer.carried(['A'], new Set(['A', 'A1', 'A2', 'S']), by, false);
  assert.deepEqual(whole.map((l) => [l.key, l.words, l.dashed]), [['one', '3', true]]);
  const two = layer.carried(['A1', 'A2'], new Set(['A1', 'A2', 'S']), by, false), sum = two.filter((l) => l.dashed);
  assert.deepEqual(two.map((l) => l.words).filter(Boolean).sort(), ['buy first', 'later']);
  assert.equal(sum.length, 1);
  assert.ok(sum[0].way.a.x < 470 && sum[0].way.a.x > 390, `from a Node that is carried: ${JSON.stringify(sum[0].way.a)}`);
}

// What a press is on (C3): the nearest line within reach, its words as well; and the end of a line at a thing.
{
  const layer = new ConnectorLayer(widthOf);
  layer.lay(sheetOf([{ id: 'up', from: 'a', to: 'b', title: 'some words' }, { id: 'down', from: 'c', to: 'd', title: '' }]),
    sight([{ id: 'a', x: 0, y: 0, w: 100, h: 30 }, { id: 'b', x: 400, y: 0, w: 100, h: 30 }, { id: 'c', x: 0, y: 40, w: 100, h: 30 }, { id: 'd', x: 400, y: 40, w: 100, h: 30 }, { id: 'title', x: 0, y: -90, w: 80, h: 30, page: true }]));
  const key = (p: { x: number; y: number }, reach: number): string | null => layer.at(p, reach)?.connector.key ?? null, [up, down] = layer.laid;
  for (let i = 0; i <= 20; i++) for (const l of layer.laid) assert.equal(key(pointOn(l.way, i / 20), 0.5), l.connector.key);
  const q = pointOn(up.way, 0.25);
  assert.equal(key({ x: q.x, y: q.y - 5 }, 6), 'up');
  assert.equal(key({ x: q.x, y: q.y - 7 }, 6), null);
  assert.equal(key({ x: up.way.words.x + up.wide / 2 - 2, y: up.way.words.y + 7 }, 1), 'up', 'on its words');
  const r = pointOn(down.way, 0.25);
  assert.equal(key({ x: r.x, y: r.y - 10 }, 22), 'down', 'of two in reach the nearer one');
  assert.equal(layer.end('a')!.box!.id, 'a');
  assert.equal(layer.end('nothing'), null);
  assert.equal(layer.end('title'), null, 'no line ends at the title of a page');
  assert.ok(layer.wayBetween(layer.end('a')!, layer.end('d')!)!.b.x <= 400);
  // The selected look is part of what an element is drawn from.
  const look = (mark: 'selected' | 'typed' | 'lifted' | null) => layer.look(up, new Set(), false, mark);
  assert.deepEqual([look(null).selected, look('selected').selected, look('typed').words, look('lifted').faded], [false, true, '', true]);
}
