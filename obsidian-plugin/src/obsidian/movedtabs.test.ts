// The tabs of a map that another program moved are opened again at its new place, with a stand-in for Obsidian's
// workspace (it closes the tabs of a file that went). Run with `npm test`.
import assert from 'node:assert/strict';
import type { App } from 'obsidian';
import { MovedTabs } from './movedtabs';

interface State { type: string; state?: Record<string, unknown>; active?: boolean }
class Leaf {
  constructor(public now: State) {}
  getViewState(): State { return this.now; }
  async setViewState(s: State): Promise<void> { this.now = s; }
}
const map = (file: string, more: Record<string, unknown> = {}): Leaf => new Leaf({ type: 'forma', state: { file, ...more } });

function workspace(leaves: Leaf[], recent: Leaf): { app: App; leaves: Leaf[] } {
  const app = {
    workspace: {
      getLeavesOfType: (t: string) => leaves.filter((l) => l.now.type === t),
      getMostRecentLeaf: () => recent,
      iterateAllLeaves: (f: (l: Leaf) => void) => leaves.forEach(f),
      getLeaf: () => { const l = new Leaf({ type: 'empty' }); leaves.push(l); return l; },
    },
  };
  return { app: app as unknown as App, leaves };
}

async function run(): Promise<void> {
  const here = map('A.forma', { focus: 'n1', formaView: { path: 'A.forma', tx: 1, ty: 2, scale: 1 } }), behind = map('A.forma'), other = map('B.forma');
  const w = workspace([here, behind, other], here);
  let time = 0;
  const tabs = new MovedTabs(w.app, 'forma', () => time);
  tabs.left('A.forma');
  // One tab is closed, one is left empty.
  w.leaves.splice(0, 1);
  behind.now = { type: 'empty' };
  await tabs.moved('A.forma', 'Work/A.forma');
  assert.deepEqual(w.leaves.map((l) => [l.now.state?.file, l.now.active ?? null]), [['Work/A.forma', false], ['B.forma', null], ['Work/A.forma', true]]);
  assert.equal(w.leaves[2].now.state?.focus, 'n1', 'as it was');
  assert.deepEqual(w.leaves[2].now.state?.formaView, { path: 'Work/A.forma', tx: 1, ty: 2, scale: 1 }, 'where it was looking');
  // Asked once only.
  await tabs.moved('A.forma', 'C/A.forma');
  assert.equal(w.leaves.length, 3);
  // A tab used for something else since is left alone, and so is everything when the file was deleted.
  tabs.left('B.forma');
  other.now = { type: 'markdown', state: { file: 'Note.md' } };
  await tabs.moved('B.forma', 'Work/B.forma');
  assert.equal(other.now.state?.file, 'Note.md');
  tabs.left('Work/A.forma');
  tabs.forget('Work/A.forma');
  await tabs.moved('Work/A.forma', 'X.forma');
  // Found late: it is not put in front of what he does by then; a graph in its tab stays.
  const late = map('L.forma'), w2 = workspace([late], late), tabs2 = new MovedTabs(w2.app, 'forma', () => time);
  tabs2.left('L.forma');
  time += 30_000;
  w2.leaves.length = 0;
  await tabs2.moved('L.forma', 'Work/L.forma');
  assert.equal(w2.leaves[0].now.active, false);
  tabs2.left('Work/L.forma');
  w2.leaves[0].now = { type: 'graph', state: {} };
  await tabs2.moved('Work/L.forma', 'L.forma');
  assert.equal(w2.leaves[0].now.type, 'graph');
  assert.ok(w.leaves.every((l) => l.now.state?.file !== 'X.forma'));
}

run().catch((e) => { console.error(e); process.exit(1); });
