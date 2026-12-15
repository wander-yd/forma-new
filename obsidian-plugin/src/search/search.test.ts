// What the search reads and how it matches (src/search). Run with `npm test`.

import assert from 'node:assert/strict';
import { findTopic, type RawTopic } from '../xmind';
import { NOTE_FLAG, setNote, setNoteText } from '../note/model';
import { placesIn } from '../note/linkindex';
import { entriesIn } from './entries';
import { search, searchAll, spansOf, termsOf } from './match';

const note = (id: string, text: string): RawTopic => { const t: RawTopic = { id, title: '' }; setNoteText(t, text); t[NOTE_FLAG] = true; return t; };
const node = (id: string, title: string, body = '', kids: RawTopic[] = []): RawTopic => {
  const t: RawTopic = { id, title, children: kids.length ? { attached: kids } : undefined };
  if (body) setNote(t, body);
  return t;
};
const tree = (): RawTopic => ({
  id: 'root', title: 'Trip',
  children: {
    attached: [
      node('a', 'Day 1', 'Pick up the **rental car** at gate 4', [node('a1', 'Airport'), node('a2', '')]),
      node('b', 'Day 2', '', [node('b1', '<!--bg:yellow-->Museum | 10:00')]),
      node('c', '预订酒店', '房间要靠近地铁站'),
    ],
    detached: [
      note('n1', '# Packing list\n- socks\n- [[#^a|Day 1]] charger\n\n| Item | Count |\n| --- | --- |\n| <!--bg:red-->Shirts | 5 |'),
      node('f1', 'Floating node'),
    ],
  },
});

// Every note box and node, with the same ids, titles and trails the link box lists; empty nodes are left out.
{
  const entries = entriesIn(tree());
  const links = placesIn(tree());
  assert.deepEqual(entries.filter((e) => e.title !== '').map((e) => [e.id, e.trail]), links.map((p) => [p.id, p.trail]));
  assert.deepEqual(entries.map((e) => e.id), ['root', 'a', 'a1', 'b', 'b1', 'c', 'n1', 'f1']);
  assert.equal(entries.find((e) => e.id === 'n1')!.kind, 'note');
  assert.equal(entries.find((e) => e.id === 'a')!.kind, 'node');
}

// The words are plain: no ** marks, no hidden cell markers, a link shows its text, table cells are words.
{
  const byId = Object.fromEntries(entriesIn(tree()).map((e) => [e.id, e]));
  assert.equal(byId.a.text, 'Pick up the rental car at gate 4');
  assert.equal(byId.b1.title, 'Museum | 10:00');
  assert.ok(byId.n1.text.includes('Day 1 charger'));
  assert.ok(byId.n1.text.includes('Shirts\t5'));
  assert.ok(!byId.n1.text.includes('bg:'));
  assert.ok(!byId.n1.text.includes('#^'));
}

// A word is found in the title, the text of a note box (a table cell too) and the note of a node; nothing typed finds nothing.
{
  const e = entriesIn(tree());
  assert.deepEqual(search(e, 'airport').map((h) => h.id), ['a1']);
  assert.deepEqual(search(e, 'rental').map((h) => h.id), ['a']);
  assert.deepEqual(search(e, 'shirts').map((h) => h.id), ['n1']);
  assert.deepEqual(search(e, 'socks').map((h) => h.id), ['n1']);
  assert.deepEqual(search(e, '   '), []);
  assert.deepEqual(search(e, ''), []);
  assert.deepEqual(search(e, 'zzz'), []);
  assert.deepEqual(search(e, 'bg:yellow'), []);
}

// Every word typed has to be found (in any order, in different places of one entry); case does not matter.
{
  const e = entriesIn(tree());
  assert.deepEqual(search(e, 'car GATE').map((h) => h.id), ['a']);
  assert.deepEqual(search(e, 'day rental').map((h) => h.id), ['a']);
  assert.deepEqual(search(e, 'rental airport'), []);
  assert.deepEqual(termsOf('  Foo   BAR '), ['foo', 'bar']);
}

// Chinese has no word breaks: a word is found anywhere inside.
{
  const e = entriesIn(tree());
  assert.deepEqual(search(e, '酒店').map((h) => h.id), ['c']);
  assert.deepEqual(search(e, '地铁').map((h) => h.id), ['c']);
  assert.equal(search(e, '地铁')[0].snippet, '房间要靠近地铁站');
  assert.deepEqual(search(e, '地铁')[0].snippetMarks, [[5, 7]]);
}

// The trail counts too, so a branch's name finds what is below it; best fit first (title start, word start, inside, text, trail).
{
  const e = entriesIn(tree());
  assert.deepEqual(search(e, 'trip').map((h) => h.id), ['root', 'a', 'a1', 'b', 'b1', 'c', 'n1', 'f1']);
  const order = [
    { id: 't', kind: 'node' as const, title: 'My car', trail: '', text: '', tags: [] },
    { id: 'u', kind: 'node' as const, title: 'carpet', trail: '', text: '', tags: [] },
    { id: 'v', kind: 'node' as const, title: 'scar', trail: '', text: '', tags: [] },
    { id: 'w', kind: 'node' as const, title: 'Garage', trail: '', text: 'a car inside', tags: [] },
    { id: 'x', kind: 'node' as const, title: 'Tyres', trail: 'Car ›', text: '', tags: [] },
  ];
  assert.deepEqual(search(order, 'car').map((h) => h.id), ['u', 't', 'v', 'w', 'x']);
  assert.deepEqual(search(order, 'car', 2).map((h) => h.id), ['u', 't']);
}

// What is shown: the title with its marks, the line with the match (cut when long), not a note's first line when the title has the words.
{
  const e = entriesIn(tree());
  const day = search(e, 'rental')[0];
  assert.equal(day.title, 'Day 1');
  assert.deepEqual(day.titleMarks, []);
  assert.equal(day.snippet, 'Pick up the rental car at gate 4');
  assert.deepEqual(day.snippetMarks, [[12, 18]]);
  const air = search(e, 'air')[0];
  assert.deepEqual(air.titleMarks, [[0, 3]]);
  assert.equal(air.snippet, '');
  const pack = search(e, 'packing')[0];
  assert.equal(pack.id, 'n1');
  assert.equal(pack.snippet, ''); // the first line is the title, shown already
  const socks = search(e, 'socks')[0];
  assert.equal(socks.snippet, '- socks');
  const long = entriesIn({ id: 'r', title: 'r', children: { detached: [note('l', `Title\n${'x '.repeat(80)}needle ${'y '.repeat(80)}`)] } });
  const cut = search(long, 'needle')[0];
  assert.ok(cut.snippet.length <= 94 && cut.snippet.startsWith('…') && cut.snippet.endsWith('…'));
  assert.equal(cut.snippet.slice(cut.snippetMarks[0][0], cut.snippetMarks[0][1]), 'needle');
}

// Marks: overlapping stretches join, case is kept as written.
{
  assert.deepEqual(spansOf('Foo food', ['foo', 'oo']), [[0, 3], [4, 7]]);
  assert.deepEqual(spansOf('abc', ['x']), []);
}

// A folded branch is read too (a jump opens it); a note box inside a node is a plain node.
{
  const t = tree();
  t.children!.attached![0].branch = 'folded';
  assert.ok(entriesIn(t).some((e) => e.id === 'a1'));
}

// A letter that grows when lowered (the dotted İ) does not stop the rest of the text being found; the text still matches.
{
  const e = entriesIn({ id: 'r', title: 'İstanbul Trip notes' });
  assert.deepEqual(search(e, 'trip').map((h) => h.id), ['r']);
  assert.deepEqual(search(e, 'TRIP')[0].titleMarks, [[9, 13]]);
}

// Tags (T1): an entry carries its tags; a tag is a word of the Node for plain search (ranked like its text); a tag filter
// keeps the entries that have every chosen tag (case does not matter), alone or with words.
{
  const t = tree();
  const by = (id: string): RawTopic => findTopic(t, id)!;
  by('a1').labels = ['Urgent', 'home'];
  by('b1').labels = ['urgent'];
  by('c').labels = ['等回复'];
  by('n1').labels = ['home'];
  const e = entriesIn(t);
  assert.deepEqual(e.find((x) => x.id === 'a1')!.tags, ['Urgent', 'home']);
  assert.deepEqual(e.find((x) => x.id === 'a')!.tags, []);
  // As a word of the Node.
  assert.deepEqual(search(e, 'urgent').map((h) => h.id), ['a1', 'b1']);
  assert.equal(search(e, 'urgent')[0].rank, 3, 'a tag hit ranks like a hit in the text');
  assert.equal(search(e, 'urgent')[0].snippet, '');
  assert.deepEqual(search(e, 'urgent')[0].tags, ['Urgent', 'home']);
  assert.deepEqual(search(e, '等回').map((h) => h.id), ['c'], 'a word inside a Chinese tag');
  assert.deepEqual(search(e, 'airport urgent').map((h) => h.id), ['a1'], 'a title word and a tag word');
  // As a filter.
  assert.deepEqual(search(e, '', 50, { tags: ['URGENT'] }).map((h) => h.id), ['a1', 'b1'], 'tags alone list every Node with it, in document order');
  assert.deepEqual(search(e, '', 50, { tags: ['#urgent', 'home'] }).map((h) => h.id), ['a1'], 'several tags: all of them');
  assert.deepEqual(search(e, '', 50, { tags: ['urgent', 'nothing'] }), []);
  assert.deepEqual(search(e, 'museum', 50, { tags: ['urgent'] }).map((h) => h.id), ['b1'], 'words and tags together');
  assert.deepEqual(search(e, 'airport', 50, { tags: ['home'] }).map((h) => h.id), ['a1']);
  assert.deepEqual(search(e, 'museum', 50, { tags: ['home'] }), [], 'the words match but the tag does not');
  assert.deepEqual(search(e, '', 50, { tags: ['2024'] }), [], 'a name that is no tag matches nothing');
  assert.deepEqual(search(e, '', 50, { tags: [] }), [], 'no words and no tags: nothing');
  assert.deepEqual(search(e, '', 50), []);
  assert.deepEqual(search(e, '', 1, { tags: ['home'] }).map((h) => h.id), ['a1'], 'the limit counts');
  assert.deepEqual(search(e, '', 50, { tags: ['home'] })[0].titleMarks, []);
  // Other files too.
  const all = searchAll(e.filter((x) => x.id === 'n1'), [{ path: 'Other.forma', entries: e.filter((x) => x.id === 'a1') }], '', 50, 30, { tags: ['home'] });
  assert.deepEqual(all.map((h) => [h.id, h.file]), [['n1', undefined], ['a1', 'Other.forma']]);
}

// A Node's tags do not change what an untagged entry finds.
{
  const e = entriesIn(tree());
  assert.ok(e.every((x) => x.tags.length === 0));
  assert.deepEqual(search(e, 'airport').map((h) => h.id), ['a1']);
}

// A Node with no words adds nothing to the trail below it (no "Trip ›  › X").
{
  const e = entriesIn({ id: 'r', title: 'Trip', children: { attached: [{ id: 'u', title: '', children: { attached: [{ id: 'k', title: 'Kid' }] } }] } });
  assert.equal(e.find((x) => x.id === 'k')!.trail, 'Trip');
}

// A note box whose first line is longer than its title is cut: a word beyond the cut still shows its line.
{
  const first = `${'long '.repeat(20)}needle`;
  const e = entriesIn({ id: 'r', title: 'r', children: { detached: [note('l', `${first}\nsecond`)] } });
  const hit = search(e, 'needle')[0];
  assert.ok(hit.snippet.includes('needle'));
}
