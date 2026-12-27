// Which file goes where (moves/plan.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import type { PageFile } from '../pagetree';
import { type Found, movedBy, nameProblem, planMove, planRename, reversed, spelled } from './plan';

const items = (...paths: string[]): Found[] => paths.map((p) => (p.endsWith('/') ? { path: p.slice(0, -1), dir: true } : { path: p, dir: false }));
const page = (path: string, id: string, parent?: string): PageFile => ({ path, id, kind: 'page', created: '', tree: { rank: 'a', ...(parent ? { parent } : {}) } });
const told = (plan: ReturnType<typeof planMove>): string[] => plan.groups.map((g) => g.map((m) => `${m.from}>${m.to}${m.dir ? '/' : ''}`).join(' '));

// ---- names that are taken, whatever their case; what is there already stays
{
  const all = items('a/', 'b/', 'a/Plan.md', 'a/x.png', 'b/plan.md', 'b/Plan 1.md', 'Plan.md');
  assert.deepEqual(told(planMove(['a/Plan.md', 'a/x.png', 'b/plan.md', 'Plan.md'], 'b', all, [])), ['a/Plan.md>b/Plan 2.md', 'a/x.png>b/x.png', 'Plan.md>b/Plan 3.md']);
  assert.deepEqual(told(planMove(['a'], '', items('a/', 'b/', 'b/a/'), [])), [], 'it is there');
  assert.deepEqual(told(planMove(['b/a'], '', items('a/', 'b/', 'b/a/'), [])), ['b/a>a 1/']);
}

// ---- a folder and what is in it: once; never into itself
{
  const all = items('a/', 'a/x.md', 'a/b/', 'c/');
  assert.deepEqual(told(planMove(['a/x.md', 'a', 'a/b'], 'c', all, [])), ['a>c/a/']);
  for (const into of ['a', 'a/b']) assert.deepEqual(planMove(['a', 'a/x.md'], into, all, []).refused, into === 'a' ? [{ path: 'a', why: 'a folder cannot go into itself' }] : [{ path: 'a', why: 'a folder cannot go into itself' }]);
}

// ---- subpages go with their page, together or not at all; a subpage may go alone
{
  const all = items('a/', 'b/', 'a/Up.forma', 'a/Kid.forma', 'a/Grandkid.forma', 'a/Else.forma', 'b/Kid.forma');
  const pages = [page('a/Up.forma', 'u'), page('a/Kid.forma', 'k', 'u'), page('a/Grandkid.forma', 'g', 'k'), page('a/Else.forma', 'e')];
  const whole = 'a/Up.forma>b/Up.forma a/Kid.forma>b/Kid 1.forma a/Grandkid.forma>b/Grandkid.forma';
  assert.deepEqual(told(planMove(['a/Up.forma'], 'b', all, pages)), [whole]);
  assert.deepEqual(told(planMove(['a/Grandkid.forma', 'a/Kid.forma', 'a/Up.forma'], 'b', all, pages)), [whole], 'picked beside it: still one group');
  assert.deepEqual(told(planMove(['a/Kid.forma'], 'b', all, pages)), ['a/Kid.forma>b/Kid 1.forma a/Grandkid.forma>b/Grandkid.forma']);
  const syncing = planMove(['a/Up.forma', 'a/Else.forma'], 'b', [...all, ...items('a/~syncthing~Kid.forma.tmp')], pages);
  assert.deepEqual([told(syncing), syncing.refused], [['a/Else.forma>b/Else.forma'], [{ path: 'a/Up.forma', why: 'it is being synced now' }]]);
}

// ---- conflict copies go with their file, under its new name
{
  const copy = 'Life.sync-conflict-20261215-131200-ABC1234.forma', ours = 'Life (conflict 2026-12-19 1031).forma';
  const all = items('a/', 'b/', 'a/Life.forma', `a/${copy}`, `a/${ours}`, 'b/Life.forma');
  const plan = told(planMove([`a/${copy}`, 'a/Life.forma'], 'b', all, []));
  assert.deepEqual(plan.sort(), [`a/${copy}>b/${copy}`, `a/Life.forma>b/Life 1.forma a/${ours}>b/${ours.replace('Life', 'Life 1')}`].sort(), 'one picked itself goes as it was picked');
  assert.deepEqual(told(planMove(['a/Life.forma'], 'b', all, [])), [`a/Life.forma>b/Life 1.forma a/${copy}>b/${copy.replace('Life', 'Life 1')} a/${ours}>b/${ours.replace('Life', 'Life 1')}`]);
  assert.deepEqual(planRename('a/Life.forma', 'Year', all), [
    { from: 'a/Life.forma', to: 'a/Year.forma', dir: false }, { from: `a/${copy}`, to: `a/${copy.replace('Life', 'Year')}`, dir: false }, { from: `a/${ours}`, to: `a/${ours.replace('Life', 'Year')}`, dir: false },
  ]);
}

// ---- only the case of a name: its conflict copies keep belonging to it
{
  const copy = 'plan.sync-conflict-20261201-101010-ABCDEFG.forma';
  assert.deepEqual(planRename('a/plan.forma', 'Plan', items('a/', 'a/plan.forma', `a/${copy}`)), [
    { from: 'a/plan.forma', to: 'a/Plan.forma', dir: false }, { from: `a/${copy}`, to: `a/${copy.replace('plan', 'Plan')}`, dir: false },
  ]);
}

// ---- a folder typed in another case is the folder that is there
assert.deepEqual(['trips/new/x', 'Trips', 'other', 'TRIPS/old/New'].map((d) => spelled(d, items('Trips/', 'Trips/Old/', 'trips.md'))), ['Trips/new/x', 'Trips', 'other', 'Trips/Old/New']);

// ---- what stays where it is, and why
{
  const all = items('planner/', 'planner/2026-12-26.json', 'Forma search copies/', 'v/', 'v/w/', 'v/w/.stfolder/', 'g/', 'g/.git/', 'g/.git/HEAD', 'k/', 'k/.hidden', '.obsidian/', 'to/', 's/', 's/t/', 's/t/~syncthing~big.zip.tmp');
  const { groups, refused } = planMove(['planner', 'planner/2026-12-26.json', 'Forma search copies', 'v', 'g', 'k', '.obsidian', 's', 'gone.md'], 'to', all, []);
  assert.deepEqual(told({ groups, refused }), ['k>to/k/'], 'a hidden file goes along');
  assert.deepEqual(refused.map((r) => r.path), ['planner', 'Forma search copies', 'v', 'g', '.obsidian', 's', 'gone.md']);
  assert.match(refused[2].why, /\.stfolder/);
  assert.match(String(planRename('planner', 'days', all)), /by its name/);
}

// ---- renaming
{
  const all = items('a/', 'a/plan.md', 'a/Other.md', 'a/sub/', 'a/none');
  assert.deepEqual(planRename('a/plan.md', ' Plan. ', all), [{ from: 'a/plan.md', to: 'a/Plan.md', dir: false }], 'only its case');
  assert.deepEqual(planRename('a/plan.md', 'plan', all), []);
  assert.deepEqual(planRename('a/none', 'v1.2', all), [{ from: 'a/none', to: 'a/v1.2', dir: false }]);
  assert.deepEqual(planRename('a/sub', 'v1.2', all), [{ from: 'a/sub', to: 'a/v1.2', dir: true }]);
  assert.match(String(planRename('a/plan.md', 'other', all)), /already/);
  for (const bad of ['', '  ', 'a/b', 'a:b', 'x#y', '[x]', '.x', 'con', 'NUL.txt', '...']) assert.ok(typeof planRename('a/plan.md', bad, all) === 'string', bad);
  assert.equal(nameProblem('旅行 (2) & Co.'), null);
}

// ---- Forma's own folders and those of other programs are no place for a file: it could not be moved again
for (const into of ['planner', 'planner/2026', 'Forma search copies', '.obsidian', 'a/.git']) {
  const { groups, refused } = planMove(['a.md', 'b.md'], into, items('a.md', 'b.md', `${into}/`), []);
  assert.deepEqual([groups, refused.map((x) => x.path)], [[], ['a.md', 'b.md']], into);
}

// ---- there and back
{
  const moves = [{ from: 'a', to: 'c/a', dir: true }, { from: 'a.md', to: 'c/a.md', dir: false }];
  assert.deepEqual(['a/x.md', 'a.md', 'ab.md', 'a'].map((p) => movedBy(p, moves)), ['c/a/x.md', 'c/a.md', 'ab.md', 'c/a']);
  assert.deepEqual(['a/x.md', 'a.md'].map((p) => movedBy(movedBy(p, moves), reversed(moves))), ['a/x.md', 'a.md']);
}

console.log('moves/plan: ok');
