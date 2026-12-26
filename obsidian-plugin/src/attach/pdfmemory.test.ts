// The page each PDF was left at on this device (pdfmemory.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { MAX_PAGES, PAGES_KEY, PdfPageMemory } from './pdfmemory';

const storage = () => {
  const kept = new Map<string, string>();
  return { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => { kept.set(k, v); } };
};

{
  const store = storage(), m = new PdfPageMemory(store);
  assert.equal(m.get('a.forma', 'n'), null);
  m.set('a.forma', 'n', 4);
  m.set('a.forma', 'o', 9); // (the same PDF put twice has two places)
  assert.equal(m.get('a.forma', 'n'), 4);
  assert.equal(m.get('a.forma', 'o'), 9);
  assert.equal(new PdfPageMemory(store).get('a.forma', 'n'), 4, 'kept in the storage, not in the object');
}

// A renamed or moved space keeps its pages, also when its folder moved; a deleted one is forgotten.
{
  const m = new PdfPageMemory(storage());
  m.set('dir/a.forma', 'n', 4);
  m.set('dir/b.forma', 'n', 5);
  m.set('dirty.forma', 'n', 6);
  m.renamed('dir/a.forma', 'dir/c.forma');
  assert.equal(m.get('dir/c.forma', 'n'), 4);
  assert.equal(m.get('dir/a.forma', 'n'), null);
  m.renamed('dir', 'new');
  assert.equal(m.get('new/c.forma', 'n'), 4);
  assert.equal(m.get('new/b.forma', 'n'), 5);
  assert.equal(m.get('dirty.forma', 'n'), 6, 'a name that only starts alike stays');
  m.deleted('new');
  assert.equal(m.get('new/b.forma', 'n'), null);
  assert.equal(m.get('dirty.forma', 'n'), 6);
}

// Only so many are kept: the ones turned longest ago go first. Unreadable storage starts empty.
{
  let time = 0;
  const store = storage(), m = new PdfPageMemory(store, () => ++time);
  for (let i = 0; i <= MAX_PAGES; i++) m.set('a.forma', `n${i}`, 2);
  assert.equal(m.get('a.forma', 'n0'), null);
  assert.equal(m.get('a.forma', 'n1'), 2);
  assert.equal(m.get('a.forma', `n${MAX_PAGES}`), 2);
  store.set(PAGES_KEY, '{broken');
  assert.equal(m.get('a.forma', 'n1'), null);
  m.set('a.forma', 'n1', 3);
  assert.equal(m.get('a.forma', 'n1'), 3);
}
