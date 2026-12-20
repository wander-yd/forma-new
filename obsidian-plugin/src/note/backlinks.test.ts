// Who links to a place (src/note/backlinks.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { NOTE_FLAG, setNoteText } from './model';
import { RefScan, backlinksFor, linksIn, refsIn } from './backlinks';

const note = (id: string, text: string): RawTopic => { const t: RawTopic = { id, title: '' }; setNoteText(t, text); t[NOTE_FLAG] = true; return t; };
const NODE = 'A'.repeat(26);
const root: RawTopic = {
  id: 'root', title: 'Trip',
  children: {
    attached: [{ id: NODE, title: 'Day 1' }, { id: 'b', title: 'Book [[#^' + NODE + '|day one]] today' }],
    detached: [
      note('n1', 'Plan\nBook the flight ^k3x9ab\nsee [[#^' + NODE + '|Day 1]] and [[Other.forma#^zzzzzz|far]]'),
      note('n2', 'Ideas\n- check [[#^k3x9ab|the flight]] first\n- and [[#^n1|the plan]]\n- and [[#^n2|itself]]'),
      note('n3', 'Pictures\n![[pic.png#^k3x9ab]]'),
    ],
  },
};

// The links of a text, with the sentence and where the link's own words are in it.
{
  const l = linksIn('Intro\n- check [[#^k3x9ab|the flight]] first');
  assert.equal(l.length, 1);
  assert.deepEqual([l[0].parts.id, l[0].parts.file], ['k3x9ab', '']);
  assert.equal(l[0].snippet.text, 'check the flight first');
  assert.equal(l[0].snippet.text.slice(l[0].snippet.from, l[0].snippet.to), 'the flight');
  assert.deepEqual(linksIn('no links [[Note]] and ![[pic.png#^abc12]]'), []);
  const long = linksIn(`${'word '.repeat(80)}[[#^abcd12|here]] ${'tail '.repeat(40)}`)[0].snippet;
  assert.ok(long.text.length <= 142);
  assert.equal(long.text.slice(long.from, long.to), 'here', 'the link stays in view when the sentence is cut');
}

const refs = refsIn(root);
assert.deepEqual(refs.map((r) => [r.from, r.file, r.id]), [
  ['b', '', NODE], ['n1', '', NODE], ['n1', 'Other.forma', 'zzzzzz'], ['n2', '', 'k3x9ab'], ['n2', '', 'n1'], ['n2', '', 'n2'],
]);

// Reading again: the same links, and only what changed is worked on. Notes with no link are never parsed or titled.
{
  const det: RawTopic[] = [];
  const many: RawTopic = { id: 'r', title: 'Map', children: { attached: [{ id: 'a', title: 'Leaf' }], detached: det } };
  for (let i = 0; i < 50; i++) det.push(note(`p${i}`, `Plain ${i}\n- a long note\n- with no link`));
  det.push(note('l1', `Link note\nsee [[#^${NODE}|there]]`));
  const scan = new RefScan();
  const first = refsIn(many, scan);
  assert.deepEqual(first, refsIn(many), 'a scan gives what a read with no memory gives');
  assert.equal(scan.parsed, 1, 'only the note with a link is parsed');
  assert.equal(scan.titled, 2, 'only the note with a link and the Node above it are titled (a Node with no link needs no words)');
  const again = refsIn(many, scan);
  assert.deepEqual(again, first);
  assert.equal(scan.parsed, 1, 'a second read of the same text parses nothing');
  assert.equal(scan.titled, 2, 'and works out no title');
  setNoteText(det[50], `Link note\nsee [[#^${NODE}|there again]]`);
  const changed = refsIn(many, scan);
  assert.equal(scan.parsed, 2, 'a note whose text changed is parsed again');
  assert.equal(changed[0].snippet.text, 'see there again', 'the new words, not the remembered ones');
  setNoteText(det[50], 'Link note\nno link now');
  assert.deepEqual(refsIn(many, scan), [], 'a link that is gone is not remembered');
  // A title that changes above a link changes the trail.
  const deep: RawTopic = { id: 'd', title: 'Top', children: { attached: [{ id: 'm', title: 'Mid', children: { attached: [{ id: 'x', title: `See [[#^${NODE}|it]]` }] } }] } };
  const ds = new RefScan();
  assert.equal(refsIn(deep, ds)[0].trail, 'Top › Mid');
  deep.children!.attached![0].title = 'Middle';
  assert.equal(refsIn(deep, ds)[0].trail, 'Top › Middle', 'a renamed Node above is not remembered by its old name');
}

// This space: who links to the Node, the note and the line (counted for its note, naming the line); not itself.
{
  const none = { forma: [], notes: [], resolve: () => null };
  const got = backlinksFor(root, 'Trip.forma', refs, none);
  assert.deepEqual((got.get(NODE) ?? []).map((b) => [b.kind, b.from, b.title]), [['here', 'b', 'Book day one today'], ['here', 'n1', 'Plan']]);
  assert.deepEqual((got.get('n1') ?? []).map((b) => [b.from, b.line]), [['n2', 'Book the flight'], ['n2', undefined]], 'a link to a line counts for its note, and names the line');
  assert.equal(got.get('n2'), undefined, 'a note that links to itself has no backlink');
  assert.equal(got.get('n3'), undefined);
  assert.equal(got.get('b'), undefined);
}

// Two links from one note to the same place are one entry.
{
  const twice: RawTopic = { id: 'root', title: 'T', children: { attached: [{ id: NODE, title: 'Day 1' }], detached: [note('n9', `Go [[#^${NODE}|a]] and [[#^${NODE}|b]]`)] } };
  const got = backlinksFor(twice, 'T.forma', refsIn(twice), { forma: [], notes: [], resolve: () => null });
  assert.equal(got.get(NODE)?.length, 1, 'one note linking twice is one place');
}

// Other Forma files and Obsidian notes: only links that mean this file count.
{
  const others = {
    forma: [{ path: 'Dir/Other.forma', refs: [
      { file: 'Trip.forma', id: 'n1', from: 'x1', title: 'Elsewhere', trail: 'Other', snippet: { text: 'see the plan', from: 4, to: 12 } },
      { file: 'Wrong.forma', id: 'n1', from: 'x2', title: 'Not me', trail: '', snippet: { text: 'x', from: 0, to: 1 } },
      { file: '', id: 'n1', from: 'x3', title: 'Inside it', trail: '', snippet: { text: 'x', from: 0, to: 1 } },
    ] }],
    notes: [{ path: 'Daily/Journal.md', link: 'Dir/Trip.forma#^k3x9ab' }, { path: 'Daily/Other.md', link: 'Elsewhere.forma#^k3x9ab' }],
    resolve: (name: string) => (name === 'Trip.forma' || name === 'Dir/Trip.forma' ? 'Dir/Trip.forma' : null),
  };
  const got = backlinksFor(root, 'Dir/Trip.forma', refs, others);
  assert.deepEqual((got.get('n1') ?? []).map((b) => [b.kind, b.path, b.from]), [['here', '', 'n2'], ['here', '', 'n2'], ['forma', 'Dir/Other.forma', 'x1'], ['note', 'Daily/Journal.md', '']]);
  assert.equal((got.get('n1') ?? []).find((b) => b.kind === 'note')?.line, 'Book the flight', 'an Obsidian note linking to a line');
}
console.log('ok - backlinks');
