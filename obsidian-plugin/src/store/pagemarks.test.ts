// What the page list writes (store/pagemarks.ts, docs/design/page-tree.md PT3): a page's place set in its file, no undo
// step there and kept by undo and redo; several pages all or none; a page deleted the app's own way. Run with `npm test`.

import assert from 'node:assert/strict';
import type { Files } from '../core/files';
import { newFormaPage, readMap, writeMap } from '../forma';
import { TREE_KEY, pageInfoOf } from '../pagetree';
import { MapStores } from './registry';
import { PageMarks } from './pagemarks';
import { setPlace } from './mapstore';
import { namesOf } from './filename';
import { detachedOf } from '../xmind';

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

  // ---------------------------------------------------------------- PT5: moving and copying pages to another folder

  /** A vault whose renames are the app's (the stores follow, as the vault's rename event makes them); [badRename]: those fail. */
  function movable(badRename: string[] = [], badWrite: string[] = []) {
    const v = vault(badWrite);
    const stores = new MapStores(v.files, () => {});
    const renames: string[] = [];
    v.files.rename = async (from, to) => {
      if (badRename.includes(from)) throw new Error('locked');
      if (v.map.has(to)) throw new Error('Destination file already exists!');
      v.map.set(to, v.map.get(from)!);
      v.map.delete(from);
      renames.push(`${from} > ${to}`);
      stores.rename(from, to);
    };
    const created: string[] = [];
    const discarded: string[] = [];
    const made = {
      create: async (path: string, bytes: Uint8Array) => { if (v.map.has(path)) throw new Error('there already'); if (badWrite.includes(path)) throw new Error('disk full'); v.map.set(path, bytes); created.push(path); },
      discard: async (path: string) => { v.map.delete(path); discarded.push(path); },
    };
    let n = 0;
    const told: string[] = [];
    const marks = new PageMarks({ stores, files: v.files, made, settled: () => stores.settled(), newId: () => `new${++n}`, notice: (m) => told.push(m) });
    return { v, stores, renames, created, discarded, marks, told };
  }

  // Moved: the page and its subpages go (Obsidian's rename, so links follow), their places among themselves kept; the page
  // gets its place in the new folder; a conflict copy goes along.
  {
    const w = movable();
    w.v.map.set('P/T.forma', page('t', { rank: 'a' }));
    w.v.map.set('P/H.forma', page('h', { parent: 't', rank: 'a' }));
    w.v.map.set('P/T.sync-conflict-20261215-131200-ABC1234.forma', page('t', { rank: 'a' }));
    const ok = await w.marks.move({
      files: [{ from: 'P/T.forma', to: 'Q/T.forma' }, { from: 'P/H.forma', to: 'Q/H.forma' }],
      along: [{ from: 'P/T.sync-conflict-20261215-131200-ABC1234.forma', to: 'Q/T.sync-conflict-20261215-131200-ABC1234.forma' }],
      top: { parent: 'q', rank: 'm' }, others: [],
    });
    await w.stores.settled();
    assert.equal(ok, true, w.told.join(' | '));
    assert.deepEqual([...w.v.map.keys()].sort(), ['Q/H.forma', 'Q/T.forma', 'Q/T.sync-conflict-20261215-131200-ABC1234.forma']);
    assert.deepEqual(placeIn(w.v, 'Q/T.forma'), { parent: 'q', rank: 'm' }, 'the page has its new place');
    assert.deepEqual(placeIn(w.v, 'Q/H.forma'), { parent: 't', rank: 'a' }, 'the subpage keeps its place under it');
    assert.equal(readMap(w.v.map.get('Q/T.forma')!).sheets[0].rootTopic.id, 't', 'a move keeps the central Node (doors and links find it by its id)');
    console.log('ok - pages moved to another folder');
  }

  // All or none: a file that cannot be moved puts back the ones moved before it.
  {
    const w = movable(['P/H.forma']);
    w.v.map.set('P/T.forma', page('t', { rank: 'a' }));
    w.v.map.set('P/H.forma', page('h', { parent: 't', rank: 'a' }));
    const ok = await w.marks.move({ files: [{ from: 'P/T.forma', to: 'Q/T.forma' }, { from: 'P/H.forma', to: 'Q/H.forma' }], along: [], top: { rank: 'm' }, others: [] });
    await w.stores.settled();
    assert.equal(ok, false);
    assert.deepEqual([...w.v.map.keys()].sort(), ['P/H.forma', 'P/T.forma'], 'the page is put back');
    assert.deepEqual(placeIn(w.v, 'P/T.forma'), { rank: 'a' }, 'its place untouched');
    assert.ok(w.told.some((m) => /could not move H/.test(m) && /nothing was moved/.test(m)), w.told.join(' | '));
    // A conflict copy that cannot go along stays; the move is still done.
    const c = movable(['P/T.sync-conflict-20261215-131200-ABC1234.forma']);
    c.v.map.set('P/T.forma', page('t', { rank: 'a' }));
    c.v.map.set('P/T.sync-conflict-20261215-131200-ABC1234.forma', page('t'));
    assert.equal(await c.marks.move({ files: [{ from: 'P/T.forma', to: 'Q/T.forma' }], along: [{ from: 'P/T.sync-conflict-20261215-131200-ABC1234.forma', to: 'Q/T.sync-conflict-20261215-131200-ABC1234.forma' }], top: { rank: 'm' }, others: [] }), true);
    await c.stores.settled();
    assert.ok(c.v.map.has('Q/T.forma') && c.v.map.has('P/T.sync-conflict-20261215-131200-ABC1234.forma'));
    assert.ok(c.told.some((m) => /conflict copy/.test(m)), c.told.join(' | '));
    // A file that cannot be moved: the places of the other pages there are not written either.
    const o = movable(['P/T.forma']);
    o.v.map.set('P/T.forma', page('t', { rank: 'a' }));
    o.v.map.set('Q/A.forma', page('a'));
    assert.equal(await o.marks.move({ files: [{ from: 'P/T.forma', to: 'Q/T.forma' }], along: [], top: { rank: 'm' }, others: [{ path: 'Q/A.forma', mark: { rank: 'a' } }] }), false);
    await o.stores.settled();
    assert.ok(o.v.map.has('P/T.forma') && !o.v.map.has('Q/T.forma'), 'nothing moved');
    assert.equal(placeIn(o.v, 'Q/A.forma'), undefined, 'and the page there is not written');
    // Moved, the places there written together: the other pages' and the page's.
    const p2 = movable();
    p2.v.map.set('P/T.forma', page('t', { rank: 'a' }));
    p2.v.map.set('Q/A.forma', page('a'));
    assert.equal(await p2.marks.move({ files: [{ from: 'P/T.forma', to: 'Q/T.forma' }], along: [], top: { rank: 'm' }, others: [{ path: 'Q/A.forma', mark: { rank: 'a' } }] }), true);
    await p2.stores.settled();
    assert.deepEqual([placeIn(p2.v, 'Q/A.forma'), placeIn(p2.v, 'Q/T.forma')], [{ rank: 'a' }, { rank: 'm' }]);
    console.log('ok - moving pages: all or none');
  }

  // Copied: new files with new central Node ids (else a door or a subpage would take the copy for the page), the subpages
  // under the copy, the copy's own name list, a page's title its new name; what is typed and not saved yet is copied too.
  {
    const w = movable();
    const t = readMap(page('t', { rank: 'a' }));
    t.sheets[0].rootTopic.title = 'T';
    t.sheets[0].rootTopic.children = { detached: [{ id: 'n1', title: 'See [[#^t|top]] and [[Other.forma#^t|other]]', position: { x: 0, y: 0 } }] };
    t.sheets[0].relationships = [{ id: 'r1', end1Id: 't', end2Id: 'n1' }];
    w.v.map.set('P/T.forma', writeMap(t, 'forma'));
    w.v.map.set('P/H.forma', page('h', { parent: 't', rank: 'a' }));
    w.v.map.set('P/X.forma', page('x', { parent: 'h', rank: 'b' }));
    const open = await w.stores.open('P/T.forma');
    open.edit((d) => { detachedOf(d.sheets[0].rootTopic)[0].title += ' typed'; return true; });
    const made = await w.marks.copy({
      files: [{ from: 'P/T.forma', to: 'P/T 1.forma' }, { from: 'P/H.forma', to: 'P/H 1.forma' }, { from: 'P/X.forma', to: 'P/X 1.forma' }],
      along: [], top: { rank: 'b' }, others: [],
    });
    w.stores.release(open);
    await w.stores.settled();
    assert.ok(made, w.told.join(' | '));
    assert.deepEqual(w.created, ['P/T 1.forma', 'P/H 1.forma', 'P/X 1.forma']);
    const doc = (p: string) => readMap(w.v.map.get(p)!);
    const [t1, h1, x1] = ['P/T 1.forma', 'P/H 1.forma', 'P/X 1.forma'].map((p) => doc(p).sheets[0].rootTopic);
    assert.deepEqual([t1.id, h1.id, x1.id], ['new1', 'new2', 'new3'], 'new central Node ids');
    assert.deepEqual(t1[TREE_KEY], { rank: 'b' }, 'the copy has its place');
    assert.deepEqual(h1[TREE_KEY], { parent: 'new1', rank: 'a' }, 'the copied subpage is under the copy');
    assert.deepEqual(x1[TREE_KEY], { parent: 'new2', rank: 'b' }, 'and its own subpage under its copy');
    assert.equal(t1.title, 'T 1', 'a page is called by its file name');
    assert.equal(detachedOf(t1)[0].title, 'See [[#^new1|top]] and [[Other.forma#^t|other]] typed', 'a link to the page itself follows; one to another file stays; the typing is copied');
    assert.deepEqual(doc('P/T 1.forma').sheets[0].relationships, [{ id: 'r1', end1Id: 'new1', end2Id: 'n1' }]);
    assert.deepEqual(namesOf(doc('P/T 1.forma')), ['T 1.forma'], 'the copy starts its own names (never taken for the page renamed)');
    assert.equal(doc('P/T.forma').sheets[0].rootTopic.id, 't', 'the page itself is as it was');
    assert.deepEqual(made!.map((f) => [f.path, f.id, f.tree?.parent]), [['P/T 1.forma', 'new1', undefined], ['P/H 1.forma', 'new2', 'new1'], ['P/X 1.forma', 'new3', 'new2']], 'what the list shows');
    console.log('ok - pages copied with new ids');
  }

  // A copy that cannot be written: the copies made before it are taken back.
  {
    const w = movable([], ['Q/H.forma']);
    w.v.map.set('P/T.forma', page('t', { rank: 'a' }));
    w.v.map.set('P/H.forma', page('h', { parent: 't', rank: 'a' }));
    w.v.map.set('Q/A.forma', page('a'));
    assert.equal(await w.marks.copy({ files: [{ from: 'P/T.forma', to: 'Q/T.forma' }, { from: 'P/H.forma', to: 'Q/H.forma' }], along: [], top: { rank: 'm' }, others: [{ path: 'Q/A.forma', mark: { rank: 'a' } }] }), null);
    await w.stores.settled();
    assert.deepEqual(w.discarded, ['Q/T.forma']);
    assert.deepEqual([...w.v.map.keys()].sort(), ['P/H.forma', 'P/T.forma', 'Q/A.forma']);
    assert.equal(placeIn(w.v, 'Q/A.forma'), undefined, 'the page there is not written');
    assert.ok(w.told.some((m) => /nothing was copied/.test(m)), w.told.join(' | '));
    console.log('ok - copying pages: all or none');
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
