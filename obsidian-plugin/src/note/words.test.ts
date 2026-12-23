// Plain words (note/words.ts): what cards, the outline, the path and search show of a Node or a note's text.
// None of the symbols the file stores it with. Run with `npm test`.

import assert from 'node:assert/strict';
import { plainNote, plainTitle, titleWords } from './words';
import { labelOf } from '../outline/rows';
import { entriesIn } from '../search/entries';
import { sprintColumns, sprintRows } from '../sprint/cards';
import { projectColumns } from '../board/projection';
import { findCard, findTerms } from '../sprint/find';
import { branchList } from '../branchpick';
import type { RawSheet, RawTopic } from '../xmind';

const ID = '01KCTESTID0000000000000000';

// A Node's title: marks, escapes, line breaks and tags go.
assert.equal(plainTitle('**Grant** *draft* ~~old~~ ==new== `code`'), 'Grant draft old new code');
assert.equal(plainTitle('<u>under</u> <b>bold</b>'), 'under bold');
assert.equal(plainTitle('2\\*3 \\[x\\]'), '2*3 [x]');
assert.equal(plainTitle('first<br>second'), 'first\nsecond');
assert.equal(plainTitle('**a**\n*b*'), 'a\nb');
assert.equal(plainTitle('2 * 3 and my_file_name'), '2 * 3 and my_file_name', 'what the map draws as typed stays');
assert.equal(plainTitle('`**kept**`'), '**kept**', 'code is words as written');
// Links show their words.
assert.equal(plainTitle('see [the site](https://example.com) now'), 'see the site now');
assert.equal(plainTitle(`**Book [[#^${ID}|the **hotel]]**`), 'Book the **hotel', "a link's own words are as written");
assert.equal(plainTitle('[[Trip.forma#^abc]]'), 'abc');
assert.equal(plainTitle('[[Trip]] day'), 'Trip day');
// Pictures: left out beside words, named when there are none. No "!300x90".
assert.equal(plainTitle('Plan ![[pic.png|300x90]] here'), 'Plan here');
assert.equal(plainTitle('![[pic.png|300x90]]'), 'pic.png');
assert.equal(plainTitle('![[a/b/pic.png]] ![[c.jpg|40]]'), 'pic.png c.jpg');
assert.equal(plainTitle('![[pic.png|Harbour|300]]'), 'Harbour');
assert.equal(plainTitle('see ![[doc.pdf]]'), 'see doc.pdf', 'a file among words is named: the Node shows it as words');
assert.equal(plainTitle('`![[pic.png]]`'), '![[pic.png]]');
// A table title: its rows, no delimiter row, cell markers and <br> gone.
assert.equal(plainTitle('| <!--bg:yellow-->**Day** | a<br>b |\n| --- | :-: |\n| 1 | x \\| y |'), 'Day | a b\n1 | x | y');

// A "!" that is words stays; a web picture with no words of its own leaves none.
assert.equal(plainTitle('[Stop!**now**](http://a)'), 'Stop!now');
assert.equal(plainTitle('a ![](http://x/a.png) b'), 'a b');
assert.equal(plainTitle('see ![map](http://x/a.png)'), 'see map');
// Only the line under a table's header is no row.
assert.equal(plainTitle('| a | b |\n| - | - |\n| - | - |\n| 1 | 2 |'), 'a | b\n- | -\n1 | 2');

// A note's text: list numbers and bullets stay, the symbols go.
assert.equal(plainNote('# **Head**\n- a ![[p.png|30]] b\n1. [ ] *c*'), 'Head\n- a b\n1. [ ] c');
assert.equal(plainNote('| <!--bg:green-->**a** | b |\n| - | - |'), 'a\tb');
assert.equal(plainNote(''), '');

// The places that show a Node say the same words.
const node: RawTopic = { id: 'n', title: '**Big** \\* ![[p.png|300x90]] day' };
assert.equal(labelOf(node, false), 'Big * day', 'outline');

const branch: RawTopic = { id: 'a', title: '**Life**', children: { attached: [{ id: 'b', title: '*Health*', children: { attached: [
  { id: 'c', title: '==Run==<br>daily', formaTask: { sprint: 's' }, children: { attached: [{ id: 'd', title: '**warm** up' }] } },
] } }] } };
const root: RawTopic = { id: 'r', title: 'Root', children: { attached: [branch] } };

assert.deepEqual(entriesIn(branch).map((e) => e.title), ['Life', 'Health', 'Run\ndaily', 'warm up'], 'search');
assert.equal(entriesIn(branch)[3].trail, 'Life › Health › Run\ndaily', 'search trail');
assert.deepEqual(branchList(root, []).map((b) => b.path).slice(1, 3), ['Root › Life', 'Root › Life › Health'], 'the path of a branch pick');

const columns = projectColumns([branch], true);
assert.equal(columns.backlog[0].path, 'Life › Health › Run daily', 'the path of a board card');
const nested = projectColumns([branch], false, true);
assert.equal(nested.backlog[1].parent, 'Life', 'the Node a subtask card sits under');

const sheet = { id: 's1', rootTopic: root, formaSprints: [{ id: 's', name: 'S', start: '2026-12-21', end: '2026-12-27' }] } as unknown as RawSheet;
assert.equal(sprintColumns(sheet, 's').backlog[0]?.path, 'Life › Health', 'Sprint card path');
assert.equal(sprintRows(sheet, 's')[0]?.title, 'Life', 'Sprint row name');

// One line where one line is shown, and the search still finds a picture's file name written among words.
const broken: RawTopic = { id: 'b', title: 'Call<br>Sam', formaTask: { sprint: 's' } };
const withBreak = { ...sheet, rootTopic: { id: 'r', title: 'Root', children: { attached: [{ id: 'a', title: 'x<br>y', children: { attached: [broken] } }] } } } as unknown as RawSheet;
assert.equal(sprintColumns(withBreak, 's').backlog[0]?.title, 'Call Sam');
assert.equal(sprintColumns(withBreak, 's').backlog[0]?.path, 'x y');
const receipt = entriesIn({ id: 'k', title: 'receipt ![[taxi-2026.png]]' })[0];
assert.equal(receipt.title, 'receipt');
assert.ok(receipt.text.includes('taxi-2026.png'), 'search finds the picture by its name');

const withPicture = sprintColumns({ ...sheet, rootTopic: { id: 'r', title: 'Root', children: { attached: [{ id: 'p', title: 'receipt ![[taxi-2026.png]]', formaTask: { sprint: 's' } }] } } } as unknown as RawSheet, 's').backlog[0];
assert.ok(findCard(withPicture, findTerms('taxi-2026')), 'the box\'s own search finds it too');

console.log('words ok');

// Refactor step 6: a card draws the same words with their formatting. The runs say what plainTitle says, and keep the marks.
const runs = (title: string) => titleWords(title).map((r) => [r.text, ...(r.marks ?? []), ...(r.href === undefined ? [] : [r.href])]);
assert.deepEqual(runs('**Grant** *draft* ~~old~~'), [['Grant', 'bold'], [' '], ['draft', 'italic'], [' '], ['old', 'strike']]);
assert.deepEqual(runs('see [the site](https://example.com) now'), [['see '], ['the site', 'https://example.com'], [' now']]);
assert.deepEqual(runs('**Plan ![[pic.png|300x90]] here** ok'), [['Plan here', 'bold'], [' ok']]);
assert.deepEqual(runs('**a** ![[pic.png]]'), [['a', 'bold']], 'a picture at the end leaves no space behind, and no empty piece');
assert.deepEqual(runs('**a**<br>b'), [['a', 'bold'], ['\nb']]);
assert.deepEqual(runs('| **Day** | Plan |\n| --- | --- |'), [['Day', 'bold'], [' | '], ['Plan']]);
assert.deepEqual(runs('![[pic.png]]'), [['pic.png']]);
for (const t of ['**x** y', '  ==a== ![[f.pdf]] b ', 'a ![[p.png]] ![[q.png]] **c**', '**a **![[d.pdf]]', '`code` \\*x\\*', '| a | |\n|--|--|\n| | b |', '', '**  **']) {
  assert.equal(titleWords(t).map((r) => r.text).join(''), plainTitle(t), `titleWords says what plainTitle says: ${JSON.stringify(t)}`);
}
// A line's link id is no words on any line of a title (a Node made from a note has its lines there).
assert.equal(plainTitle('Trip\nBook the flight ^k3x9ab\nPack'), 'Trip\nBook the flight\nPack');
