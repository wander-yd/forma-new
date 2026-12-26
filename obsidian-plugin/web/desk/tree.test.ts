// The file list of the app's window (web/desk/tree.ts): kinds, lines, what is hidden and said so, and selecting. Run with `npm test`.

import assert from 'node:assert/strict';
import { type Item, NOTHING, byFolder, isSystem, kindOf, kindsIn, lineOf, opensHere, pressed, rowsOf, type Show, stepped, stillThere, wholeFolder } from './tree';

const file = (path: string): Item => ({ path, dir: false, mtime: 1, size: 1 });
const dir = (path: string): Item => ({ path, dir: true, mtime: 0, size: 0 });

assert.equal(kindOf('Trip.forma').key, 'forma');
assert.equal(kindOf('Old.xmind').key, 'forma');
assert.equal(kindOf('Temple.JPG').key, 'pictures');
assert.deepEqual(kindOf('Plan.docx'), { key: 'docx', label: 'docx' });
assert.equal(kindOf('LICENSE').key, 'other');
assert.ok(opensHere('a/Trip.forma') && opensHere('Old.xmind') && !opensHere('Trip.md') && !opensHere('forma'));
for (const p of ['.obsidian', '.trash/a.md', 'a/.stfolder', 'desktop.ini', 'x/Thumbs.db', '~syncthing~a.forma.tmp', '.syncthing.a.forma.tmp']) assert.ok(isSystem(p), p);
assert.ok(!isSystem('a/Trip.forma') && !isSystem('planner/filters.json'));

assert.deepEqual(lineOf('a/Japan trip.forma', false), { title: 'Japan trip', badge: '' });
assert.deepEqual(lineOf('a/Metro tips.md', false), { title: 'Metro tips', badge: 'md' });
assert.deepEqual(lineOf('Trip.sync-conflict-20261215-131200-ABC1234.forma', false).badge, 'conflict copy');
assert.deepEqual(lineOf('2 Areas', true), { title: '2 Areas', badge: '' });
assert.deepEqual(lineOf('LICENSE', false), { title: 'LICENSE', badge: '' });

const items: Item[] = [
  file('b.forma'), file('a 10.md'), file('a 9.md'), dir('2 Areas'), dir('10 Old'), dir('1 Todo'), dir('1 Todo/Empty'),
  file('1 Todo/Master.forma'), file('2 Areas/t.jpg'), file('2 Areas/u.png'), file('2 Areas/Trip.forma'), dir('.obsidian'), file('.obsidian/app.json'), file('desktop.ini'),
];
const folders = byFolder(items);
const show = (over: Partial<Show> = {}): Show => ({ open: new Set(), hidden: new Set(), system: false, revealed: new Set(), ...over });
const said = (s: Show): string[] => rowsOf(folders, s).map((r) => `${'  '.repeat(r.depth)}${r.title}${r.kind === 'folder' ? '/' : r.kind === 'file' && r.badge ? ` [${r.badge}]` : ''}`);

assert.deepEqual(said(show()), ['1 Todo/', '2 Areas/', '10 Old/', 'a 9 [md]', 'a 10 [md]', 'b'], 'folders first, numbers as numbers, no system files');
assert.deepEqual(said(show({ open: new Set(['1 Todo', '2 Areas']) })).slice(0, 8), ['1 Todo/', '  Empty/', '  Master', '2 Areas/', '  t [jpg]', '  Trip', '  u [png]', '10 Old/'], 'an empty folder shows too');
const hidden = show({ open: new Set(['2 Areas']), hidden: new Set(['pictures', 'md']) });
assert.deepEqual(said(hidden), ['1 Todo/', '2 Areas/', '  Trip', '  2 pictures hidden', '10 Old/', 'b', '2 notes hidden'], 'what is hidden is said under its folder');
assert.deepEqual(said({ ...hidden, revealed: new Set(['2 Areas']) }).slice(2, 5), ['  t [jpg]', '  Trip', '  u [png]'], 'Show brings the folder’s own back');
assert.deepEqual(said(show({ hidden: new Set(['md', 'forma']) })).slice(-1), ['3 files hidden'], 'several kinds: files');
const system = rowsOf(folders, show({ system: true, hidden: new Set(['other', 'ini', 'json']) }));
assert.deepEqual(system.filter((r) => r.kind !== 'hidden' && r.system).map((r) => r.path), ['.obsidian', 'desktop.ini'], 'System files shows them, whatever is hidden');

assert.deepEqual(kindsIn(items).map((k) => `${k.label} ${k.count}`), ['Forma spaces 3', 'Notes 2', 'Pictures 2'], 'system files are not counted');
assert.deepEqual(kindsIn([file('z.zip'), file('a.docx'), file('README'), file('x.pdf'), file('n.md')]).map((k) => k.key), ['md', 'pdf', 'docx', 'zip', 'other']);

// ---- selecting ----
const rows = rowsOf(folders, show({ open: new Set(['2 Areas']), hidden: new Set(['md']) }));
const picked = (s: { picked: ReadonlySet<string> }): string[] => [...s.picked].sort();
let sel = pressed(NOTHING, rows, '1 Todo', {});
assert.deepEqual(picked(sel), ['1 Todo']);
sel = pressed(sel, rows, '2 Areas/Trip.forma', { ctrl: true });
assert.deepEqual(picked(sel), ['1 Todo', '2 Areas/Trip.forma']);
sel = pressed(sel, rows, '1 Todo', { ctrl: true });
assert.deepEqual(picked(sel), ['2 Areas/Trip.forma'], 'Ctrl again takes it out');
sel = pressed(pressed(NOTHING, rows, '2 Areas/t.jpg', {}), rows, '10 Old', { shift: true });
assert.deepEqual(picked(sel), ['10 Old', '2 Areas/Trip.forma', '2 Areas/t.jpg', '2 Areas/u.png'], 'Shift takes all between');
sel = pressed(sel, rows, '2 Areas/Trip.forma', { shift: true });
assert.deepEqual(picked(sel), ['2 Areas/Trip.forma', '2 Areas/t.jpg'], 'and starts from the same line again');
sel = stepped(sel, rows, 1, true);
assert.deepEqual(picked(sel), ['2 Areas/Trip.forma', '2 Areas/t.jpg', '2 Areas/u.png']);
sel = stepped(sel, rows, 1, false);
assert.deepEqual(picked(sel), ['10 Old']);
assert.equal(stepped(NOTHING, rows, 1, false).cursor, '1 Todo');
assert.equal(stepped(NOTHING, rows, -1, false).cursor, 'b.forma');
assert.equal(stepped(pressed(NOTHING, rows, 'b.forma', {}), rows, 1, false).cursor, 'b.forma', 'stops at the end');
assert.deepEqual(picked(wholeFolder(pressed(NOTHING, rows, '2 Areas/t.jpg', {}), rows)), ['2 Areas/Trip.forma', '2 Areas/t.jpg', '2 Areas/u.png'], 'Ctrl+A: the folder of the line');
assert.deepEqual(picked(wholeFolder(NOTHING, rows)), ['1 Todo', '10 Old', '2 Areas', 'b.forma']);
const shut = rowsOf(folders, show());
assert.deepEqual(picked(stillThere(sel, shut)), ['10 Old']);
assert.deepEqual(stillThere(pressed(NOTHING, rows, '2 Areas/t.jpg', {}), shut), NOTHING, 'what is not listed is not selected');

console.log('app file list ok');
