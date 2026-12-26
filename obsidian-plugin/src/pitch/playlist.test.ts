// What is opened during a Pitch, between its steps (src/pitch/playlist.ts): the order, the way back, and what stays of it
// when the space changes. The steps are written by hand; steps.test.ts checks the real ones.

import assert from 'node:assert/strict';
import { type PitchSource, Playlist } from './playlist';
import type { PitchStep, PitchStop } from './steps';

const step = (path: string, stops: PitchStop[] = [], turn = 0): PitchStep => {
  const ids = path.split('/'), at = ids[ids.length - 1];
  return { at, turn, path: ids, view: { id: at }, head: [at], items: [[`${at}1`]], stops, scale: 1 };
};
const fold = (id: string): PitchStop => ({ id, kind: 'fold', count: 2 });
const door = (id: string): PitchStop => ({ id, kind: 'door', count: null });
const later = (id: string): PitchStop => ({ id, kind: 'later', count: 2 });

/** A space whose steps can be changed. */
class Space implements PitchSource {
  constructor(public all: PitchStep[], public folds: Record<string, PitchStep[]> = {}) {}
  steps(): PitchStep[] { return this.all.map((s) => ({ ...s })); }
  into(opened: readonly string[]): PitchStep[] { return (this.folds[opened.join('+')] ?? []).map((s) => ({ ...s })); }
}

const trip = (): Space => new Space(
  [step('r', [later('a'), fold('f'), later('c'), fold('g')]), step('r/a', [door('d'), fold('f2')]), step('r/c', [], 0), step('r/c', [fold('h')], 1)],
  { f: [step('r/f', [fold('i')]), step('r/f/k')], 'f+i': [step('r/f/i')], g: [step('r/g')], f2: [step('r/a/f2')], h: [step('r/c/h')] },
);
const names = (p: Playlist<Space>): string => p.list.map((x) => x.step.path.join('/') + (x.step.turn || '')).join(' ');

{
  const gone: Space[] = [], space = trip(), p = new Playlist(space, (s) => gone.push(s));
  assert.equal(names(p), 'r r/a r/c r/c1');
  // A fold opened: its steps come right after the one it was clicked in, in the order of the numbers there.
  assert.equal(p.openFold(0, 'g'), 1);
  assert.equal(p.openFold(0, 'f'), 1);
  assert.equal(names(p), 'r r/f r/f/k r/g r/a r/c r/c1');
  assert.equal(p.openFold(1, 'i'), 2, 'a fold in a fold');
  assert.equal(names(p), 'r r/f r/f/i r/f/k r/g r/a r/c r/c1');
  assert.equal(p.openFold(0, 'f'), 1, 'opened already: there');
  assert.equal(names(p), 'r r/f r/f/i r/f/k r/g r/a r/c r/c1');
  assert.equal(p.openFold(0, 'nothing'), -1);
  assert.deepEqual([p.up(3), p.up(2), p.up(1), p.up(4), p.up(0), p.up(7)], [1, 1, 0, 0, -1, 0], '↑: the level above, or where it was clicked');

  // A door: another file, with a path that goes on from where it was opened.
  const other = new Space([step('x', [later('y')]), step('x/y', [fold('z')])], { z: [step('x/y/z')] });
  const a = p.list.findIndex((x) => x.step.at === 'a');
  assert.equal(p.opened(a, 'd', 'door'), -1);
  assert.equal(p.openDoor(a, 'd', other), a + 1);
  assert.equal(p.openFold(a + 2, 'z'), a + 3);
  assert.equal(names(p), 'r r/f r/f/i r/f/k r/g r/a x x/y x/y/z r/c r/c1');
  assert.equal(p.path(a + 3).map((x) => `${x.source === other ? '*' : ''}${x.id}`).join(' '), 'r a *x *y *z');
  assert.equal(p.path(2).map((x) => x.id).join(' '), 'r f i', 'a fold\'s own path has all of it');
  assert.deepEqual([p.up(a + 1), p.up(a + 2), p.up(a + 3)], [a, a + 1, a + 2]);
  // What is looked for is looked for in the same file.
  assert.deepEqual([p.find(a + 1, 'y'), p.find(a + 1, 'c'), p.find(a, 'y'), p.find(a, 'c'), p.find(a, 'k1')], [a + 2, -1, -1, a + 4, 3]);
  assert.deepEqual([p.holds(a, 'h'), p.holds(a, 'z'), p.holds(a + 1, 'z')], [a + 5, -1, a + 2]);

  // ‹ on a step a click led to goes back there; past it, as ever.
  p.jumped(0, a + 4);
  assert.deepEqual([p.back(a + 5), p.back(a + 4), p.back(a + 4)], [a + 4, 0, a + 3]);
  p.jumped(0, a + 4);
  p.forget();
  assert.equal(p.back(a + 4), a + 3);

  // Changed: what was opened stays open, at the first step that has its number now.
  const at = p.list[a + 3], deep = p.list[2];
  p.jumped(4, a + 3);
  space.all = [step('r', [later('a'), fold('f')]), step('r/a'), step('r/b', [door('d')])];
  p.refresh();
  assert.equal(names(p), 'r r/f r/f/i r/f/k r/a r/b x x/y x/y/z');
  assert.deepEqual([p.same(at), p.same(deep), gone.length], [8, 2, 0]);
  assert.equal(p.back(8), 0, 'where the click was is gone (g): the step it was opened in');
  // The door is gone, and the fold in it with it: the step it was opened in, or the one above that.
  space.all = [step('r', [fold('f')]), step('r/a')];
  space.folds['f+i'] = [];
  p.refresh();
  assert.equal(names(p), 'r r/f r/f/k r/a');
  assert.deepEqual([p.same(at), p.same(deep)], [0, 1]);
  assert.deepEqual(gone, [other], 'the file is told to go');
  space.all = [];
  p.refresh();
  assert.deepEqual([p.list.length, p.same(at)], [0, -1]);
}

{
  // A link to something folded away: what is over it is opened, the outer one first; when it is not there after all, nothing stays open.
  const p = new Playlist(trip());
  assert.equal(p.reach(1, 'a', ['f']), 1, 'in sight already');
  assert.equal(names(p), 'r r/a r/c r/c1');
  assert.equal(p.reach(1, 'nobody', ['f', 'i', 'g']), -1);
  assert.equal(names(p), 'r r/a r/c r/c1', 'closed again');
  assert.equal(p.reach(1, 'i', ['f', 'i']), 2);
  assert.equal(names(p), 'r r/f r/f/i r/f/k r/a r/c r/c1');
  assert.equal(p.reach(0, 'nobody', ['f', 'i', 'g']), -1);
  assert.equal(names(p), 'r r/f r/f/i r/f/k r/a r/c r/c1', 'what was open before stays');
}
