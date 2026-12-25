// The connectors of the map from one layout to the next (docs/design/connectors.md, C2): a line that did not move and has nothing new
// near it is not worked out again, and it is then exactly what a layout from nothing gives. Run with `npm test`.
import assert from 'node:assert/strict';
import type { InSight } from '../connectorends';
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
