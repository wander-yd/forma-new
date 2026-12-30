// A file that Forma moved is at its old place again, as Syncthing brings it back (moves/cameback.ts), over the real stores
// and mover: the other device changed it there, or moved it back (the new file comes before the old one goes), or it is
// only a copy. Run with `npm test`.
import assert from 'node:assert/strict';
import { type RawTopic, detachedOf } from '../xmind';
import { DAYS_KEPT, MOVES_KEPT, QUIET_MS, alike, bothWords } from './cameback';
import { App, changed, saved, titles } from './cameback.samples';
import { Disk, node, text } from './disk.samples';


/** Plans/Week.forma was moved to Done; [phone]: as the phone, which had not heard of it, has it. */
async function moved(): Promise<{ disk: Disk; app: App; phone: Uint8Array }> {
  const disk = new Disk();
  disk.clock = 1_000_000;
  disk.put('Plans/Week.forma', saved('week', [node('a', 'A'), node('b', 'B')]));
  disk.put('Plans/pic.png', 'png');
  disk.folders.add('Done');
  const phone = disk.map.get('Plans/Week.forma')!.bytes;
  const app = new App(disk);
  await app.move(['Plans/Week.forma'], 'Done');
  assert.ok(disk.map.has('Done/Week.forma') && !disk.map.has('Plans/Week.forma'));
  return { disk, app, phone };
}

async function run(): Promise<void> {
  // The phone changed the space at its old place while the computer moved it, and changed it at the new one: one space.
  {
    const { disk, app, phone } = await moved();
    await app.edit('Done/Week.forma', (n) => { n[1].title = 'B from here'; });
    disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    await app.pass(QUIET_MS - 1000);
    assert.ok(disk.map.has('Plans/Week.forma'), 'not before Syncthing had time to send the rest');
    await app.pass();
    assert.deepEqual(titles(disk, 'Done/Week.forma'), ['A from the phone', 'B from here'], 'both changes are in');
    assert.ok(!disk.map.has('Plans/Week.forma'), 'the old one is gone');
    assert.deepEqual(app.trashed, ['Plans/Week.forma'], 'to the trash');
    assert.equal(app.told.length, 1, app.told.join(' | '));
    assert.match(app.told[0], /Week\.forma.*moved from \(Plans\/Week\.forma\).*trash/);
    assert.deepEqual(app.both, []);
    // It comes once more, from a phone that went on there.
    disk.put('Plans/Week.forma', changed(changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }), 'phone2', (n) => { n.push(node('c', 'C')); }));
    await app.pass();
    assert.deepEqual(titles(disk, 'Done/Week.forma'), ['A from the phone', 'B from here', 'C']);
    assert.ok(!disk.map.has('Plans/Week.forma'));
  }

  // Only the phone changed it, while the app was closed: known from what the device kept.
  {
    const { disk, app, phone } = await moved();
    disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    const again = new App(disk, { text: app.kept.text });
    await again.pass();
    assert.deepEqual(titles(disk, 'Done/Week.forma'), ['A from the phone', 'B']);
    assert.ok(!disk.map.has('Plans/Week.forma'));
  }

  // Both changed the same thing: the later one is kept, the other is in a conflict copy beside the space, and nothing stays at the old place.
  for (const later of ['phone', 'here'] as const) {
    const { disk, app, phone } = await moved();
    const put = { phone: async () => disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'phone'; })), here: () => app.edit('Done/Week.forma', (n) => { n[0].title = 'here'; }) };
    await put[later === 'phone' ? 'here' : 'phone']();
    disk.clock += 5000;
    await put[later]();
    await app.pass();
    assert.deepEqual(titles(disk, 'Done/Week.forma'), [later, 'B']);
    const copies = [...disk.map.keys()].filter((p) => /^Done\/Week \(conflict .*\)\.forma$/.test(p));
    assert.equal(copies.length, 1, [...disk.map.keys()].join(' | '));
    assert.equal(titles(disk, copies[0])[0], later === 'phone' ? 'here' : 'phone');
    assert.ok(!disk.map.has('Plans/Week.forma'));
  }

  // Changed at the new place by a third device: this one never had what both began with. Nothing is lost all the same.
  {
    const { disk, app, phone } = await moved();
    disk.put('Done/Week.forma', changed(phone, 'tablet', (n) => { n[1].title = 'B from the tablet'; }));
    disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    await app.pass();
    const all = [...disk.map.keys()].filter((p) => p.endsWith('.forma')).flatMap((p) => titles(disk, p));
    assert.ok(all.includes('A from the phone') && all.includes('B from the tablet'), all.join(' | '));
    assert.ok(!disk.map.has('Plans/Week.forma'));
  }

  // The phone moved it back: the new file comes first, the other one goes a minute later. Then it is at its old place, and nothing else happens.
  for (const edited of [false, true]) {
    const { disk, app, phone } = await moved();
    const bytes = edited ? changed(phone, 'phone', (n) => { n[0].title = 'A after it was moved back'; }) : phone;
    disk.put('Plans/Week.forma', bytes);
    await app.pass(70_000);
    disk.map.delete('Done/Week.forma');
    await app.pass();
    assert.deepEqual(disk.map.get('Plans/Week.forma')!.bytes, bytes, 'as the phone has it');
    assert.ok(!disk.map.has('Done/Week.forma'));
    assert.deepEqual([app.told, app.both, app.trashed], [[], [], []]);
  }

  // Moved back by a device that had what was saved at the new place, and changed there: the other one is still here after a long time. Both stay.
  {
    const { disk, app, phone } = await moved();
    const here = changed(phone, 'here', (n) => { n[1].title = 'B from here'; });
    disk.put('Done/Week.forma', here);
    disk.put('Plans/Week.forma', changed(here, 'phone', (n) => { n[0].title = 'A'; }));
    await app.pass();
    assert.deepEqual(app.both, [{ old: 'Plans/Week.forma', now: 'Done/Week.forma', same: false }]);
    assert.ok(disk.map.has('Plans/Week.forma') && disk.map.has('Done/Week.forma'));
    await app.pass();
    assert.equal(app.both.length, 1, 'said once');
    disk.put('Plans/Week.forma', changed(here, 'phone2', (n) => { n[0].title = 'more'; }));
    await new App(disk, { text: app.kept.text }).pass();
    assert.equal(titles(disk, 'Plans/Week.forma')[0], 'more', 'and it is a file of its own from then on, after the next start too');
  }

  // The same file, or an older version (a copy put there on purpose looks just so): both stay.
  {
    const { disk, app, phone } = await moved();
    disk.put('Plans/Week.forma', phone);
    await app.pass();
    assert.deepEqual(app.both, [{ old: 'Plans/Week.forma', now: 'Done/Week.forma', same: true }]);
    disk.put('Plans/Week.forma', changed(phone, 'x', (n) => { n[0].title = 'my second version'; }));
    await app.pass();
    assert.deepEqual([titles(disk, 'Plans/Week.forma')[0], titles(disk, 'Done/Week.forma')[0], app.trashed], ['my second version', 'A', []]);
    const o = await moved();
    o.disk.put('Done/Week.forma', changed(o.phone, 'here', (n) => { n[0].title = 'newer'; }));
    o.disk.put('Plans/Week.forma', o.phone);
    await o.app.pass();
    assert.deepEqual([o.app.both.length, o.app.trashed], [1, []]);
  }

  // Another space at the old place, made there since: nothing to say.
  {
    const { disk, app } = await moved();
    disk.put('Plans/Week.forma', saved('other', [node('z', 'Z')]));
    await app.pass();
    assert.deepEqual([app.told, app.both, app.trashed, titles(disk, 'Plans/Week.forma')], [[], [], [], ['Z']]);
  }

  // Taken back with Undo: the file at its first place is where it belongs; one that comes to the place it was at for a moment is merged into it.
  {
    const { disk, app, phone } = await moved();
    await app.mover.undo();
    await app.pass();
    assert.deepEqual([app.both, app.told], [[], []]);
    disk.put('Done/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    await app.pass();
    assert.deepEqual([titles(disk, 'Plans/Week.forma')[0], disk.map.has('Done/Week.forma')], ['A from the phone', false]);
  }

  // Open here: not under the person's hands. It is merged when it is closed.
  {
    const { disk, app, phone } = await moved();
    disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    app.open.add('Plans/Week.forma');
    await app.pass(QUIET_MS * 3);
    assert.ok(disk.map.has('Plans/Week.forma'));
    app.open.clear();
    await app.pass(QUIET_MS * 2);
    assert.ok(!disk.map.has('Plans/Week.forma'));
    assert.equal(titles(disk, 'Done/Week.forma')[0], 'A from the phone');
  }

  // The space is open at its new place, with something changed in it that is not saved yet.
  {
    const { disk, app, phone } = await moved();
    const store = await app.stores.open('Done/Week.forma');
    store.edit((doc) => { detachedOf(doc.sheets[0].rootTopic)[1].title = 'B from here'; return true; });
    disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    await app.pass();
    assert.deepEqual(detachedOf(store.doc.sheets[0].rootTopic).map((n) => n.title), ['A from the phone', 'B from here'], 'it shows both');
    assert.deepEqual(titles(disk, 'Done/Week.forma'), ['A from the phone', 'B from here']);
  }

  // Syncthing is still writing in one of the two folders: it is waited for.
  for (const tmp of ['Plans/~syncthing~x.md.tmp', 'Done/.syncthing.Week.forma.tmp']) {
    const { disk, app, phone } = await moved();
    disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    disk.put(tmp, 'x');
    await app.pass(QUIET_MS * 3);
    assert.ok(disk.map.has('Plans/Week.forma'));
    disk.map.delete(tmp);
    await app.pass(QUIET_MS * 2);
    assert.ok(!disk.map.has('Plans/Week.forma'));
  }

  // A whole folder was moved, and then again; the phone changed a space in it and put a picture beside it. The links it wrote lead to the pictures where they are now.
  {
    const disk = new Disk();
    disk.clock = 1_000_000;
    disk.put('A/Trip/Map.forma', saved('trip', [node('a', '![](../pics/one.png)'), node('b', 'B')]));
    disk.put('A/pics/one.png', '1');
    disk.put('A/pics/two.png', '2');
    disk.put('B/C/x.md', 'x');
    const phone = disk.map.get('A/Trip/Map.forma')!.bytes;
    const app = new App(disk);
    await app.move(['A/Trip'], 'B');
    await app.move(['B/Trip'], 'B/C');
    assert.equal(titles(disk, 'B/C/Trip/Map.forma')[0], '![](../../../A/pics/one.png)');
    disk.put('A/Trip/Map.forma', changed(phone, 'phone', (n) => { n[1].title = 'B ![](../pics/two.png)'; }));
    disk.put('A/Trip/new.png', 'new');
    await app.pass();
    assert.deepEqual(titles(disk, 'B/C/Trip/Map.forma'), ['![](../../../A/pics/one.png)', 'B ![](../../../A/pics/two.png)']);
    assert.ok(!disk.map.has('A/Trip/Map.forma') && disk.map.has('A/Trip/new.png'), 'a new file there is left alone');
    assert.deepEqual([app.both, [...disk.map.keys()].filter((p) => p.includes('conflict'))], [[], []]);
  }

  // Syncthing's conflict copy at the old place belongs to the space that was moved.
  {
    const { disk, app, phone } = await moved();
    disk.put('Plans/Week.sync-conflict-20261230-101010-ABC1234.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    disk.put('Plans/Week.forma', changed(phone, 'tablet', (n) => { n[1].title = 'B from the tablet'; }));
    await app.pass();
    assert.deepEqual(titles(disk, 'Done/Week.forma'), ['A from the phone', 'B from the tablet']);
    assert.deepEqual([...disk.map.keys()].sort(), ['Done/Week.forma', 'Plans/pic.png']);
  }

  // Notes and other files: they have nothing that says which came first, so both stay; a new note that only has the same name is nothing to speak of.
  {
    const disk = new Disk();
    disk.clock = 1_000_000;
    for (const n of ['same', 'other', 'new']) disk.put(`P/${n}.md`, `# ${n}\none\ntwo\nthree\n`);
    disk.put('P/a.pdf', 'pdf');
    disk.folders.add('Q');
    const app = new App(disk);
    await app.move(['P/same.md', 'P/other.md', 'P/new.md', 'P/a.pdf'], 'Q');
    disk.put('P/same.md', '# same\none\ntwo\nthree\n');
    disk.put('P/other.md', '# other\none\ntwo\nfour\n');
    disk.put('P/new.md', 'something else\n');
    disk.put('P/a.pdf', 'pdf with marks');
    await app.pass();
    assert.deepEqual(app.both.map((b) => [b.old, b.same]).sort(), [['P/a.pdf', false], ['P/other.md', false], ['P/same.md', true]]);
    assert.deepEqual([app.trashed, text(disk.map.get('Q/other.md')!.bytes)], [[], '# other\none\ntwo\nthree\n']);
    assert.match(bothWords(app.both), /^3 files are again where they were/);
    assert.match(bothWords([{ old: 'P/a.md', now: 'Q/a.md', same: true }]), /^a\.md is in "P" again, where it was before it was moved to "Q"\. The two are the same\./);
    assert.match(bothWords([{ old: 'a.md', now: 'b.md', same: false }]), /in the top folder again, where it was before it was moved to b\.md\. The two are not/);
  }

  // A conflict copy that stays at the old place, with the file itself not there: said once, also after the next start.
  {
    const disk = new Disk();
    disk.clock = 1_000_000;
    disk.put('P/Plan.md', 'one\ntwo\n');
    disk.folders.add('Q');
    const app = new App(disk);
    await app.move(['P/Plan.md'], 'Q');
    disk.put('P/Plan.sync-conflict-20261230-101010-ABC1234.md', 'one\ntwo\nthree\n');
    await app.pass();
    await app.pass();
    const again = new App(disk, app.kept);
    await again.pass();
    assert.deepEqual([app.both.length, again.both.length], [1, 0]);
  }

  // One file cannot be read for a moment: the other one is told about, and it has its turn later.
  {
    const disk = new Disk();
    disk.clock = 1_000_000;
    for (const n of ['a', 'b', 'c']) disk.put(`P/${n}.md`, n);
    disk.folders.add('Q');
    const app = new App(disk);
    await app.move(['P/a.md', 'P/b.md', 'P/c.md'], 'Q');
    for (const n of ['a', 'b', 'c']) disk.put(`P/${n}.md`, n);
    app.locked.add('P/b.md');
    await app.pass();
    assert.deepEqual(app.both.map((b) => b.old), ['P/a.md', 'P/c.md']);
    app.locked.clear();
    await app.pass();
    assert.deepEqual(app.both.map((b) => b.old), ['P/a.md', 'P/c.md', 'P/b.md']);
  }

  // Two spaces had that place one after the other: the one that comes back is merged into its own.
  {
    const { disk, app, phone } = await moved();
    disk.folders.add('Work');
    disk.put('Plans/Week.forma', saved('second', [node('z', 'Z')]));
    await app.move(['Plans/Week.forma'], 'Work');
    disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    await app.pass();
    assert.deepEqual([titles(disk, 'Done/Week.forma')[0], titles(disk, 'Work/Week.forma'), disk.map.has('Plans/Week.forma')], ['A from the phone', ['Z'], false]);
  }

  // Something is typed in the open space: not under the person's hands, but after that.
  {
    const { disk, app, phone } = await moved();
    const store = await app.stores.open('Done/Week.forma');
    const view = { typing: true, changed: () => {}, settle: () => {} } as unknown as Parameters<typeof store.attach>[0];
    store.attach(view);
    disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    await app.pass();
    assert.deepEqual([detachedOf(store.doc.sheets[0].rootTopic)[0].title, disk.map.has('Plans/Week.forma')], ['A', true]);
    (view as { typing: boolean }).typing = false;
    await app.pass();
    assert.deepEqual([detachedOf(store.doc.sheets[0].rootTopic)[0].title, disk.map.has('Plans/Week.forma')], ['A from the phone', false]);
  }

  // A conflict copy that Forma made moved along: it is only looked at, so nothing is merged into it. Said once.
  {
    const { disk, app } = await moved();
    const name = 'Week (conflict 2026-12-30 1010).forma', bytes = saved('week', [node('a', 'A')]);
    disk.put(`Plans/${name}`, bytes);
    await app.move([`Plans/${name}`], 'Done');
    disk.put(`Plans/${name}`, changed(bytes, 'phone', (n) => { n[0].title = 'x'; }));
    await app.pass();
    await app.pass();
    assert.equal(app.both.length, 1);
    assert.ok(disk.map.has(`Plans/${name}`));
  }

  // A move that a crash made known twice, with another one after it.
  {
    const { disk, app, phone } = await moved();
    disk.rename('Done/Week.forma', 'Done/Trip.forma');
    app.back.moved({ from: 'Done/Week.forma', to: 'Done/Trip.forma', dir: false });
    app.back.moved({ from: 'Plans/Week.forma', to: 'Done/Week.forma', dir: false }, true);
    disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    await app.pass();
    assert.deepEqual([titles(disk, 'Done/Trip.forma')[0], disk.map.has('Plans/Week.forma')], ['A from the phone', false]);
  }

  // A large file is not read when its size says enough, nor when it is too large to compare.
  {
    const disk = new Disk();
    disk.clock = 1_000_000;
    disk.put('P/talk.mp4', 'long');
    disk.put('P/big.mp4', new Uint8Array(50_000_001));
    disk.folders.add('Q');
    const app = new App(disk);
    await app.move(['P/talk.mp4', 'P/big.mp4'], 'Q');
    disk.put('P/talk.mp4', 'longer');
    disk.put('P/big.mp4', new Uint8Array(50_000_001));
    await app.pass();
    assert.deepEqual([app.reads, app.both.map((b) => b.same).sort()], [[], [false, null]]);
    assert.doesNotMatch(bothWords(app.both.filter((b) => b.same === null)), /The two are/);
  }

  // A copy was put at the old place, and taken away again: what sync brings there later is not that copy.
  {
    const { disk, app, phone } = await moved();
    disk.put('Plans/Week.forma', phone);
    app.back.own('Plans/Week.forma');
    await app.pass();
    disk.map.delete('Plans/Week.forma');
    await app.pass();
    disk.put('Plans/Week.forma', changed(phone, 'phone', (n) => { n[0].title = 'A from the phone'; }));
    await app.pass();
    assert.deepEqual([app.both, titles(disk, 'Done/Week.forma')[0], disk.map.has('Plans/Week.forma')], [[], 'A from the phone', false]);
  }

  // Forgotten after 30 days; put there on purpose; no more kept than there is room for; and what cannot be read of it is no harm.
  {
    const { disk, app, phone } = await moved();
    const kept = app.kept.text;
    const mark = (n: RawTopic[]): void => { n[0].title = 'x'; };
    app.back.own('Plans/Week.forma');
    disk.put('Plans/Week.forma', changed(phone, 'phone', mark));
    await app.pass();
    assert.ok(disk.map.has('Plans/Week.forma'), 'put there on purpose');
    disk.clock += DAYS_KEPT * 24 * 3600_000;
    const late = new App(disk, { text: kept });
    await late.pass();
    assert.ok(disk.map.has('Plans/Week.forma'), 'a month later');
    for (const bad of ['{', '{"a":1}', '[1,null,{"at":"x"}]']) await new App(disk, { text: bad }).pass();
    const full = new App(disk);
    for (let i = 0; i < MOVES_KEPT + 50; i++) full.back.moved({ from: `a${i}`, to: `b${i}`, dir: false });
    assert.equal((JSON.parse(full.kept.text!) as unknown[]).length, MOVES_KEPT);
  }

  assert.ok(alike('a\nb\nc', 'a\nx\ny') && !alike('a\nb\nc\nd', 'a\nx\ny\nz') && !alike('', 'a'));
  console.log('moves/cameback: all checks passed');
}
void run().catch((e) => { console.error(e); process.exit(1); });
