// What the page list writes (store/pagemarks.ts, docs/design/page-tree.md PT3): a page's place set in its file, no undo
// step there and kept by undo and redo; several pages all or none; a page deleted the app's own way. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { newFormaPage, readMap, writeMap } from '../forma';
import { TREE_KEY, pageInfoOf } from '../pagetree';
import { MapStores } from './registry';
import { PageMarks } from './pagemarks';
import { setPlace } from './mapstore';

const page = (id: string, place?: { parent?: string; rank: string }): Uint8Array => {
  const doc = readMap(newFormaPage(new Date('2026-12-19T10:00:00Z')));
  doc.sheets[0].rootTopic.id = id;
  doc.sheets[0].rootTopic.children = { detached: [{ id: `${id}-n`, title: 'N', position: { x: 0, y: 0 } }] };
  if (place) doc.sheets[0].rootTopic[TREE_KEY] = place;
  return writeMap(doc, 'forma');
};

/** A vault in memory; writes to the paths in [broken] fail. */
function vault(broken: string[] = []) {
  const map = new Map<string, Uint8Array>();
  const removed: string[] = [];
  let answer = true;
  const files: Files = {
    exists: async (p) => map.has(p),
    read: async () => '',
    write: async () => {},
    mkdir: async () => {},
    readBytes: async (p) => { const b = map.get(p); if (!b) throw new Error(`no ${p}`); return b; },
    writeBytes: async (p, b) => { if (broken.includes(p)) throw new Error('disk full'); map.set(p, b); },
    modified: async () => 1,
    remove: async (p) => { if (!answer) return false; map.delete(p); removed.push(p); return true; },
  };
  return { map, removed, files, say: (yes: boolean) => { answer = yes; } };
}

const placeIn = (v: ReturnType<typeof vault>, path: string): unknown => readMap(v.map.get(path)!).sheets[0].rootTopic[TREE_KEY];

void (async () => {
  // Two pages written: each file has its new place, and the pages are let go.
  {
    const v = vault();
    v.map.set('P/A.forma', page('a', { rank: 'a' }));
    v.map.set('P/B.forma', page('b', { rank: 'b' }));
    const stores = new MapStores(v.files, () => {});
    const told: string[] = [];
    const marks = new PageMarks({ stores, notice: (m) => told.push(m) });
    assert.equal(await marks.write([{ path: 'P/B.forma', mark: { parent: 'a', rank: 'i' } }, { path: 'P/A.forma', mark: { rank: 'c' } }]), true);
    await stores.settled();
    assert.deepEqual(placeIn(v, 'P/B.forma'), { parent: 'a', rank: 'i' });
    assert.deepEqual(placeIn(v, 'P/A.forma'), { rank: 'c' });
    assert.deepEqual(pageInfoOf(readMap(v.map.get('P/B.forma')!).sheets[0].rootTopic).tree, { parent: 'a', rank: 'i' }, 'the list reads it back');
    assert.deepEqual(told, []);
    // A mark of null takes the place away (the page is at the top, placed by when it was made).
    assert.equal(await marks.write([{ path: 'P/A.forma', mark: null }]), true);
    await stores.settled();
    assert.equal(placeIn(v, 'P/A.forma'), undefined);
    assert.equal(await marks.write([]), true, 'nothing to write is done');
    console.log('ok - page list places written');
  }

  // All or none: one file cannot be saved, so the other is put back as it was.
  {
    const v = vault(['P/B.forma']);
    v.map.set('P/A.forma', page('a', { rank: 'a' }));
    v.map.set('P/B.forma', page('b', { rank: 'b' }));
    const stores = new MapStores(v.files, () => {});
    const told: string[] = [];
    const marks = new PageMarks({ stores, notice: (m) => told.push(m) });
    assert.equal(await marks.write([{ path: 'P/A.forma', mark: { rank: 'c' } }, { path: 'P/B.forma', mark: { rank: 'd' } }]), false);
    await stores.settled();
    assert.deepEqual(placeIn(v, 'P/A.forma'), { rank: 'a' }, 'the page that was saved is put back');
    assert.deepEqual(placeIn(v, 'P/B.forma'), { rank: 'b' }, 'the one that failed is as it was');
    assert.ok(told.some((m) => /could not save B\b/.test(m) && /nothing was moved/.test(m)), told.join(' | '));
    // A read-only copy (a Syncthing conflict copy): nothing is written anywhere.
    const w = vault();
    w.map.set('P/A.forma', page('a', { rank: 'a' }));
    w.map.set('P/A.sync-conflict-20261215-131200-ABC1234.forma', page('a2', { rank: 'b' }));
    const told2: string[] = [];
    const m2 = new PageMarks({ stores: new MapStores(w.files, () => {}), notice: (m) => told2.push(m) });
    assert.equal(await m2.write([{ path: 'P/A.forma', mark: { rank: 'c' } }, { path: 'P/A.sync-conflict-20261215-131200-ABC1234.forma', mark: { rank: 'd' } }]), false);
    assert.deepEqual(placeIn(w, 'P/A.forma'), { rank: 'a' }, 'nothing written before the read-only one was found');
    assert.ok(told2.some((m) => /read-only copy/.test(m)));
    // A file that is gone: nothing written.
    assert.equal(await m2.write([{ path: 'P/A.forma', mark: { rank: 'c' } }, { path: 'P/Gone.forma', mark: { rank: 'd' } }]), false);
    assert.deepEqual(placeIn(w, 'P/A.forma'), { rank: 'a' });
    console.log('ok - page list places: all or none');
  }

  // The place is no undo step of the page, and an undo or redo of the page's own edits keeps it.
  {
    const v = vault();
    v.map.set('P/A.forma', page('a', { rank: 'a' }));
    const stores = new MapStores(v.files, () => {});
    const store = await stores.open('P/A.forma');
    store.edit((d) => { d.sheets[0].rootTopic.title = 'Typed'; return true; });
    assert.ok(store.history.canUndo);
    const steps = store.history.undoCount;
    assert.equal(setPlace(store, { parent: 'x', rank: 'm' }), true);
    assert.equal(store.history.undoCount, steps, 'no undo step');
    assert.equal(setPlace(store, { parent: 'x', rank: 'm' }), false, 'the same place again changes nothing');
    store.step(false, null);
    assert.equal(store.doc.sheets[0].rootTopic.title, '', 'the title is taken back');
    assert.deepEqual(store.doc.sheets[0].rootTopic[TREE_KEY], { parent: 'x', rank: 'm' }, 'the place stays as it is');
    store.step(true, null);
    assert.equal(store.doc.sheets[0].rootTopic.title, 'Typed');
    assert.deepEqual(store.doc.sheets[0].rootTopic[TREE_KEY], { parent: 'x', rank: 'm' }, 'and stays on redo');
    // A page that had no place and was given one: an undo of an edit from before keeps it too.
    setPlace(store, null);
    store.edit((d) => { d.sheets[0].rootTopic.title = 'Again'; return true; });
    setPlace(store, { rank: 'q' });
    store.step(false, null);
    assert.deepEqual(store.doc.sheets[0].rootTopic[TREE_KEY], { rank: 'q' });
    setPlace(store, null);
    store.step(true, null);
    assert.equal(store.doc.sheets[0].rootTopic[TREE_KEY], undefined, 'taken away stays taken away');
    stores.release(store);
    await stores.settled();
    console.log('ok - a page place is no undo step');
  }

  // Delete: the app's own (it may ask); no answer yes, nothing goes.
  {
    const v = vault();
    v.map.set('P/A.forma', page('a'));
    const told: string[] = [];
    const marks = new PageMarks({ stores: new MapStores(v.files, () => {}), files: v.files, notice: (m) => told.push(m) });
    v.say(false);
    assert.equal(await marks.remove('P/A.forma'), false);
    assert.ok(v.map.has('P/A.forma'), 'the person said no');
    v.say(true);
    assert.equal(await marks.remove('P/A.forma'), true);
    assert.deepEqual(v.removed, ['P/A.forma']);
    const none = new PageMarks({ stores: new MapStores(v.files, () => {}), notice: (m) => told.push(m) });
    assert.equal(await none.remove('P/B.forma'), false, 'no delete here: nothing');
    console.log('ok - a page deleted the app\'s own way');
  }

  // A new page made from the list carries its place from the start.
  {
    const root = readMap(newFormaPage(new Date('2026-12-19T10:00:00Z'), { parent: 'a', rank: 'i' })).sheets[0].rootTopic;
    assert.deepEqual(pageInfoOf(root).tree, { parent: 'a', rank: 'i' });
    assert.equal(pageInfoOf(root).kind, 'page');
    assert.equal(readMap(newFormaPage(new Date(), { rank: 'b' })).sheets[0].rootTopic[TREE_KEY] && (readMap(newFormaPage(new Date(), { rank: 'b' })).sheets[0].rootTopic[TREE_KEY] as { parent?: string }).parent, undefined, 'a page at the top names no upper page');
    console.log('ok - a new page with its place');
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
