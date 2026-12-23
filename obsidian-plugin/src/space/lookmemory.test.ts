// The Display options kept per file on this device (space/lookmemory.ts). Run with `npm test`.
import { strict as assert } from 'node:assert';
import { LOOKS_KEY, LookMemory, MAX_LOOKS } from './lookmemory';
import { NO_LOOK } from './hide';

const store = () => {
  const m = new Map<string, string>();
  return { m, get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => { m.set(k, v); } };
};
const DONE = { hideDone: true, filter: {} };
const P1 = { hideDone: false, filter: { priorities: [1 as const], statuses: ['wip' as const], tags: ['home'] } };

// Kept per file, read by another instance (the app starting again); nothing on forgets the file.
{
  const s = store();
  new LookMemory(s).set('A.forma', DONE);
  new LookMemory(s).set('B.forma', P1);
  assert.deepEqual(new LookMemory(s).get('A.forma'), DONE);
  assert.deepEqual(new LookMemory(s).get('B.forma'), P1);
  assert.deepEqual(new LookMemory(s).get('C.forma'), NO_LOOK);
  new LookMemory(s).set('A.forma', NO_LOOK);
  assert.deepEqual(new LookMemory(s).get('A.forma'), NO_LOOK);
  assert.deepEqual(Object.keys(JSON.parse(s.m.get(LOOKS_KEY)!) as object), ['B.forma']);
}

// A renamed or moved file, or folder, takes its options along; a file whose name only starts the same does not.
{
  const s = store(), memory = new LookMemory(s);
  memory.set('Work/A.forma', DONE);
  memory.set('Work/Sub/B.forma', P1);
  memory.set('Workshop.forma', DONE);
  memory.renamed('Work/A.forma', 'Work/A2.forma');
  assert.deepEqual(memory.get('Work/A2.forma'), DONE);
  assert.deepEqual(memory.get('Work/A.forma'), NO_LOOK);
  // The folder, then each file in it as Obsidian may also say: the second time nothing is left to move.
  memory.renamed('Work', 'Done/Work');
  memory.renamed('Work/Sub/B.forma', 'Done/Work/Sub/B.forma');
  assert.deepEqual(memory.get('Done/Work/A2.forma'), DONE);
  assert.deepEqual(memory.get('Done/Work/Sub/B.forma'), P1);
  assert.deepEqual(memory.get('Workshop.forma'), DONE);
  // Deleted: a new file of that name starts with everything shown.
  memory.deleted('Done');
  assert.deepEqual(memory.get('Done/Work/A2.forma'), NO_LOOK);
  assert.deepEqual(memory.get('Done/Work/Sub/B.forma'), NO_LOOK);
  assert.deepEqual(memory.get('Workshop.forma'), DONE);
}

// Damaged storage reads as nothing kept and is written over; only so many files are kept, the oldest forgotten first.
{
  const s = store();
  let t = 0;
  const memory = new LookMemory(s, () => ++t);
  s.m.set(LOOKS_KEY, 'not json');
  assert.deepEqual(memory.get('A.forma'), NO_LOOK);
  for (let i = 0; i <= MAX_LOOKS; i++) memory.set(`F${i}.forma`, DONE);
  assert.deepEqual(memory.get('F0.forma'), NO_LOOK);
  assert.deepEqual(memory.get('F1.forma'), DONE);
  assert.deepEqual(memory.get(`F${MAX_LOOKS}.forma`), DONE);
  s.m.set(LOOKS_KEY, JSON.stringify({ 'A.forma': { look: 7, t: 1 } }));
  assert.deepEqual(memory.get('A.forma'), NO_LOOK);
}
