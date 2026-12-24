// "Is this Node a box?" is asked in one place (viewbox.ts, docs/design/add-view.md V1). Runs with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { isViewBox } from './viewbox';
import type { RawTopic } from './xmind';

const node = (fields: Record<string, unknown>): RawTopic => ({ id: 'n', title: 'n', ...fields }) as RawTopic;

assert.equal(isViewBox(node({ formaSprintBox: { sprint: 's1' } })), true, 'a Sprint box is a box');
assert.equal(isViewBox(node({ formaSprintBox: {} })), true, 'a damaged field still counts');
assert.equal(isViewBox(node({ formaDaywheel: {} })), true, 'a Daywheel box is a box');
for (const v of [null, 'x', 1, true, []]) assert.equal(isViewBox(node({ formaSprintBox: v })), false, `not a box: ${JSON.stringify(v)}`);
assert.equal(isViewBox(node({})), false, 'a plain Node');
assert.equal(isViewBox(node({ formaKanban: { open: true } })), false, 'a board in place is its own Node, not a box');
assert.equal(isViewBox(null), false);
assert.equal(isViewBox(undefined), false);

// Nothing else asks one kind of box where it means any box: a new kind of box is then added in viewbox.ts only.
{
  const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = `${dir}/${f}`;
    if (statSync(p).isDirectory()) return sources(p);
    return f.endsWith('.ts') && !f.endsWith('.test.ts') ? [p] : [];
  });
  const users = (re: RegExp): string[] => sources('src').filter((f) => re.test(readFileSync(f, 'utf8'))).sort();
  // The Sprint kind itself: what it is (sprintboxkey.ts), what its field says (sprint/box.ts), which floating object it
  // is (floating.ts), its own right-click menu (mapview/menus.ts), and the list of boxes (viewbox.ts).
  assert.deepEqual(users(/\bisSprintBox\b/), ['src/floating.ts', 'src/mapview/menus.ts', 'src/sprint/box.ts', 'src/sprintboxkey.ts', 'src/viewbox.ts'],
    'ask isViewBox (viewbox.ts) whether a Node is a box; isSprintBox is only for what a Sprint box alone does');
  assert.deepEqual(users(/['"]formaSprintBox['"]|\.formaSprintBox\b/), ['src/sprintboxkey.ts'], 'the field is named in one place');
  assert.deepEqual(users(/\bisDaywheelBox\b/), ['src/daywheelboxkey.ts', 'src/floating.ts', 'src/planner/box.ts', 'src/viewbox.ts'], 'and so for a Daywheel box');
  assert.deepEqual(users(/['"]formaDaywheel['"]|\.formaDaywheel\b/), ['src/daywheelboxkey.ts']);
}
