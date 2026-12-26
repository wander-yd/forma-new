// Quick switch (src/search/quick.ts, recent.ts; docs/design/search.md): what is listed with nothing typed and with part
// of a name. Run with `npm test`.
import assert from 'node:assert/strict';
import type { SearchEntry } from './entries';
import { QuickRow, QuickSources, quickRows, spaceName } from './quick';
import { MAX_RECENT, RECENT_KEY, RecentPlaces } from './recent';

const entry = (id: string, title: string, trail = '', kind: 'node' | 'note' = 'node', text = ''): SearchEntry =>
  ({ id, kind, title, trail, text, tags: [], priority: 0, status: null });

const trip: SearchEntry[] = [entry('root', 'Trip'), entry('d1', 'Day one', 'Trip'), entry('h', 'Hotels', 'Trip › Day one'), entry('n', 'Packing list', 'Trip', 'note', 'Packing list\nvoucher'), entry('e', '', 'Trip')];
const work: SearchEntry[] = [entry('w', 'Central', ''), entry('p', 'Hotel booking', 'Central'), entry('c', '出差酒店', 'Central')];
const src = (over: Partial<QuickSources> = {}): QuickSources => ({
  files: ['Travel/Trip.forma', 'Work.forma', 'Old.xmind'],
  spaces: [{ path: 'Travel/Trip.forma', entries: trip }, { path: 'Work.forma', entries: work }],
  recent: [], here: null, ...over,
});
const keys = (rows: QuickRow[]): string[] => rows.map((r) => (r.id === undefined ? r.path : `${r.path}#${r.id}`));

assert.equal(spaceName('a/b/Trip.forma'), 'Trip');
assert.equal(spaceName('Old.xmind'), 'Old');

// A few letters: spaces and Nodes by name, a start before a word start before the inside; the space before a Node.
assert.deepEqual(keys(quickRows('tri', src())), ['Travel/Trip.forma']); // the central Node repeats the file's name: one row
assert.equal(quickRows('tri', src())[0].detail, 'Space · Travel');
assert.deepEqual(keys(quickRows('HOTEL', src())), ['Travel/Trip.forma#h', 'Work.forma#p']);
assert.equal(quickRows('hotel', src())[0].detail, 'Trip › Day one', 'the file is not named twice');
assert.deepEqual(quickRows('hotel', src())[0].titleMarks, [[0, 5]]);
assert.deepEqual(keys(quickRows('酒店', src())), ['Work.forma#c']);
assert.deepEqual(keys(quickRows('list', src())), ['Travel/Trip.forma#n'], 'a note box by its first line');
assert.deepEqual(keys(quickRows('voucher', src())), [], 'words inside a note are for Search, not Quick switch');
// Words may be shared between the name and where it is, but one must be in the name itself.
assert.deepEqual(keys(quickRows('trip hotels', src())), ['Travel/Trip.forma#h']);
assert.deepEqual(keys(quickRows('work hotel', src())), ['Work.forma#p']);
assert.deepEqual(keys(quickRows('travel', src())), [], 'a folder alone names nothing');
assert.deepEqual(keys(quickRows('travel trip', src())), ['Travel/Trip.forma']);
// The space it was opened from is not offered; its Nodes are, before other files' of the same fit.
assert.deepEqual(keys(quickRows('o', src({ here: { path: 'Work.forma', id: null } }))).slice(0, 1), ['Old.xmind']);
assert.ok(!keys(quickRows('work', src({ here: { path: 'Work.forma', id: null } }))).includes('Work.forma'));
assert.deepEqual(keys(quickRows('hot', src({ here: { path: 'Work.forma', id: null } }))), ['Work.forma#p', 'Travel/Trip.forma#h']);
// A place visited lately comes first within the same fit, not before a better fit.
assert.deepEqual(keys(quickRows('hot', src({ recent: [{ path: 'Work.forma', id: 'p' }] }))), ['Work.forma#p', 'Travel/Trip.forma#h']);
// At most [limit].
assert.equal(quickRows('o', src(), 2).length, 2);
// A file not read yet is found by its name.
assert.deepEqual(keys(quickRows('wor', src({ spaces: [] }))), ['Work.forma']);

// Nothing typed: the places visited lately, newest first, under their names now; what is gone is left out, and so are
// the space and the Node it was opened from.
const recent = [
  { path: 'Work.forma', id: 'p', title: 'Old name' }, { path: 'Work.forma' }, { path: 'Gone.forma' },
  { path: 'Travel/Trip.forma', id: 'deleted', title: 'Deleted' }, { path: 'Travel/Trip.forma', id: 'h', title: 'Hotels' }, { path: 'Travel/Trip.forma' },
  { path: 'Travel/Trip.forma', id: 'root', title: 'Trip' },
];
assert.deepEqual(keys(quickRows('', src({ recent }))), ['Work.forma#p', 'Work.forma', 'Travel/Trip.forma#h', 'Travel/Trip.forma']);
assert.equal(quickRows('', src({ recent }))[0].title, 'Hotel booking');
assert.deepEqual(keys(quickRows('  ', src({ recent, here: { path: 'Work.forma', id: 'p' } }))), ['Travel/Trip.forma#h', 'Travel/Trip.forma'], 'Enter goes back to where you were before');
assert.deepEqual(keys(quickRows('', src({ recent, here: { path: 'Work.forma', id: null } }))).slice(0, 1), ['Work.forma#p']);
// Before the files are read the kept names are shown.
assert.equal(quickRows('', src({ recent, spaces: [] }))[0].title, 'Old name');
assert.deepEqual(quickRows('', src()), []);

// The kept list: newest first, one row a place, no more than MAX_RECENT, renames and deletes followed, rubbish ignored.
const kept = new Map<string, string>();
const places = new RecentPlaces({ get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } });
assert.deepEqual(places.list(), []);
places.visit({ path: 'a/x.forma' });
places.visit({ path: 'a/x.forma', id: '1', title: 'One' });
places.visit({ path: 'b.forma' });
places.visit({ path: 'a/x.forma' });
assert.deepEqual(places.list().map((p) => [p.path, p.id]), [['a/x.forma', undefined], ['b.forma', undefined], ['a/x.forma', '1']]);
places.renamed('a', 'c');
assert.deepEqual(places.list().map((p) => p.path), ['c/x.forma', 'b.forma', 'c/x.forma']);
places.renamed('b.forma', 'bee.forma');
places.deleted('c');
assert.deepEqual(places.list(), [{ path: 'bee.forma' }]);
for (let i = 0; i < MAX_RECENT + 5; i++) places.visit({ path: `${i}.forma` });
assert.equal(places.list().length, MAX_RECENT);
assert.equal(places.list()[0].path, `${MAX_RECENT + 4}.forma`);
kept.set(RECENT_KEY, '{nonsense');
assert.deepEqual(places.list(), []);
kept.set(RECENT_KEY, '[1,{"path":2},{"path":"ok.forma"}]');
assert.deepEqual(places.list(), [{ path: 'ok.forma' }]);
console.log('quick switch: ok');

// The app's window lists every file (web/desk/): one that is no space says so, under its whole name.
assert.deepEqual(quickRows('pic', src({ files: ['Trips/picture.png'], spaces: [], recent: [], here: null })).map((r) => [r.title, r.detail]), [['picture.png', 'File · Trips']]);
