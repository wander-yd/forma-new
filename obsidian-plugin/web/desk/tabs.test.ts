// The tabs of the app's window (web/desk/tabs.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { restoreTabs, Tabs } from './tabs';

const paths = (t: Tabs): string => t.all.map((x) => (x === t.front ? `[${x.path ?? '-'}]` : x.path ?? '-')).join(' ');

const t = new Tabs();
assert.equal(paths(t), '[-]');
t.open('a', 'here');
assert.equal(paths(t), '[a]', 'the empty tab takes the file');
t.open('b', 'here');
assert.equal(paths(t), '[b]', 'a press in the list: the tab in front shows it');
t.open('c', 'new');
assert.equal(paths(t), 'b [c]');
t.open('b', 'here');
assert.equal(paths(t), '[b] c', 'a file that is in a tab already is shown there');
t.open('d', 'new');
assert.equal(paths(t), 'b [d] c', 'a new tab comes after the one in front');
t.add();
assert.equal(paths(t), 'b d c [-]');
t.show(t.all[0].id);
t.add();
assert.equal(paths(t), 'b d c [-]', 'one empty tab is enough');
t.open('e', 'new');
assert.equal(paths(t), 'b d c [e]', 'an empty tab in front is used');

t.turn(1);
assert.equal(paths(t), '[b] d c e', 'round the end');
t.turn(-1);
assert.equal(paths(t), 'b d c [e]');
t.nth(2);
assert.equal(paths(t), 'b [d] c e');
t.nth(9);
assert.equal(paths(t), 'b d c [e]', 'Ctrl+9: the last');
t.nth(7);
assert.equal(paths(t), 'b d c [e]', 'there is no seventh');

t.close(t.front.id);
assert.equal(paths(t), 'b d [c]', 'the last one closed: the one before it');
t.show(t.all[0].id);
t.close(t.front.id);
assert.equal(paths(t), '[d] c', 'else the one that takes its place');
t.close(t.all[1].id);
assert.equal(paths(t), '[d]', 'closing one behind leaves the front one');
t.close(t.front.id);
assert.equal(paths(t), '[-]', 'the last gives way to an empty tab');

// A name and the branch shown alone go with the tab's file.
const n = new Tabs();
const tab = n.open('a', 'here');
tab.name = 'Mine';
tab.focus = 'x';
n.open('a', 'here');
assert.deepEqual([tab.name, tab.focus], ['Mine', 'x']);
n.open('b', 'here');
assert.deepEqual([tab.name, tab.focus], ['', null], 'another file in the tab starts afresh');

// Kept and brought back.
const k = new Tabs();
k.open('a', 'here');
k.open('gone', 'new');
k.open('c', 'new').name = 'See';
k.add();
k.show(k.of('c')!.id);
const kept = k.kept();
assert.deepEqual(kept, { tabs: [{ path: 'a' }, { path: 'gone' }, { path: 'c', name: 'See' }], front: 2 });
const back = Tabs.from(JSON.parse(JSON.stringify(kept)), (p) => p !== 'gone');
assert.equal(paths(back), 'a [c]');
assert.equal(back.front.name, 'See');
assert.equal(paths(Tabs.from(kept, () => false)), '[-]');
assert.equal(paths(Tabs.from({ tabs: [{ path: 'a' }, { path: 'a' }, null, { path: 3 }], front: 9 }, () => true)), '[a]', 'rubbish is left out');
for (const rubbish of [undefined, null, 'x', {}]) assert.equal(paths(Tabs.from(rubbish, () => true)), '[-]');

// A file renamed, a folder moved: the tabs go on with them, with their names and branches.
const m = new Tabs();
m.open('a/x', 'here').focus = 'n1';
m.open('b', 'new');
assert.equal(m.moved('a', 'c/a'), true);
assert.equal(m.moved('b', 'b2'), true);
assert.equal(m.moved('c', 'c'), false);
assert.equal(paths(m), 'c/a/x [b2]');
assert.equal(m.all[0].focus, 'n1');

console.log('app tabs ok');

// The tabs of last time when the folder could not be read, or not all of it: a tab goes only when its file is surely gone.
export const restored = (async () => {
  const kept = { tabs: [{ path: 'a' }, { path: 'far' }, { path: 'gone' }], front: 1 };
  const back = await restoreTabs(kept, (p) => p === 'a', async (p) => { if (p === 'far') throw new Error('the drive is not there'); return false; });
  assert.equal(paths(back), 'a [far]');
})();
restored.catch((e) => { console.error(e); process.exit(1); });
