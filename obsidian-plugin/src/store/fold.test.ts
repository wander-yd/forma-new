// A map that shows .md files: unfolded in memory, folded on disk (docs/design/embedded-markdown.md §7.2, EM2).
// Run with `npm test`.
import assert from 'node:assert/strict';
import { clone } from '../core/ids';
import { type RawSheet, type RawTopic, attached, findTopic } from '../xmind';
import { docOf, openOf } from '../dockey';
import { noteOf, noteText, setNote, setNoteText } from '../note/model';
import { statusOf, setStatus, taskOf } from '../board/model';
import { foldKept, waitingCount } from '../note/keep';
import { branchLines } from '../note/write';
import { NOTE_SAMPLES, RICH_SAMPLES } from '../note.samples';
import { type FoldedDoc, docText, docTopics, expandDoc, foldSheets, placesOf, relinkDocs, seenOf, splitDoc } from './fold';

let rev = 0;
const topic = (id: string, view: string, file = `${id}.md`, more: Partial<RawTopic> = {}): RawTopic =>
  ({ id, title: file.replace(/\.md$/, ''), formaDoc: { file, view }, ...(view === 'note' ? { formaNote: true, position: { x: 5, y: 9 } } : {}), ...more });
const sheet = (...floating: RawTopic[]): RawSheet =>
  ({ id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'n', title: 'A Node' }], detached: floating } } });
/** Unfolds each text into its topic, as when a map is opened. */
function open(folded: RawSheet, texts: Record<string, string>): RawSheet {
  const s = clone(folded);
  const done = new Set<string>();
  for (let more = true; more;) {
    more = false;
    for (const t of docTopics([s])) {
      const file = docOf(t)!.file;
      if (done.has(file) || texts[file] === undefined) continue;
      done.add(file);
      expandDoc(s, t, texts[file], ++rev);
      more = true; // (a file inside it came with it)
      break;
    }
  }
  relinkDocs([s]);
  return s;
}
/** The folded map and the texts of a map as it is in memory. */
function close(live: RawSheet): { sheet: RawSheet; texts: Record<string, string>; docs: FoldedDoc[] } {
  const s = clone(live);
  const docs = foldSheets([s]);
  return { sheet: s, texts: Object.fromEntries(docs.map((d) => [d.file, d.text])), docs };
}
const at = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;
const titled = (t: RawTopic, title: string): RawTopic => {
  const all: RawTopic[] = [];
  const walk = (x: RawTopic): void => { all.push(x); attached(x).forEach(walk); };
  attached(t).forEach(walk);
  const found = all.filter((x) => x.title === title);
  assert.equal(found.length, 1, `one "${title}" in ${all.map((x) => x.title).join(', ')}`);
  return found[0];
};

// What Obsidian notes look like, one of each: none may change by being shown.
const NOTES: Record<string, string> = {
  empty: '',
  blank: '\n\n',
  spaces: '   ',
  'one line': 'Hello',
  'one line, line break': 'Hello\n',
  properties: '---\ntags: [a, b]\nstatus: "x"\n---\n\n# Title\n\nText.\n',
  'properties only': '---\na: 1\n---',
  'empty properties': '---\n---\ntext\n',
  'dots end nothing': '---\na: 1\n...\ntext\n',
  'line, not properties': 'a\n---\nb\n---\n',
  BOM: '\uFEFFHello\nyou\n',
  'BOM and properties': '\uFEFF---\na: 1\n---\nHello\n',
  Windows: '---\r\na: 1\r\n---\r\n# T\r\n\r\n- one\r\n- two\r\n',
  'mixed line breaks': '# T\r\n- one\n- two\r\nend\n',
  'old Mac': 'a\rb\rc',
  callout: '> [!note] Look\n> inside\n> - item\n\nafter\n',
  quote: '> a\n>> b\n',
  math: '$$\na_1 = \\frac{1}{2}\n$$\n\ninline $x$\n',
  comment: '%% hidden %%\n\ntext <!-- html -->\n',
  footnote: 'a[^1]\n\n[^1]: note\n',
  tasks: '- [ ] a\n- [/] b\n- [x] c\n- [-] d\n- [?] e\n\t- [ ] f\n',
  mermaid: '```mermaid\ngraph TD\n  A --> B\n\n  # no heading\n```\n',
  dataview: '```dataview\nTABLE file.mtime\nFROM #tag\n```\n',
  table: '| a | b |\n|:--|--:|\n| 1 | 2 |\n\ntext\n',
  'spaces at line ends': 'a  \nb  \n\n- x  \n- y\t\n  \n',
  'lists of all kinds': '1. a\n1. b\n   - c\n     * d\n+ e\n10) f\n',
  headings: '# A\n## B\ntext\n\n### C ###\n#nospace\n# \nSetext\n===\n',
  'blank lines': '\n\n\nfirst\n\n\n\nsecond\n\n\n',
  'line ids': '- one ^abc123\n- two\n\npara ^xyz789\n',
  embeds: '![[a.png]]\n\ntext ![[b.pdf]] more\n![alt](c.png)\n',
  emphasis: '_a_ __b__ *c* **d** ==e== ~~f~~\n',
  'no last line break': '# A\n- b',
  'empty items': '- \n- a\n-\n1.\n',
  indented: 'a\n\tb\n\t\tc\n\td\n',
  'code by indent': 'text\n\n    code\n    more\n',
  'numbered headings': '1. A\n1.1 B\n1.1.1 C\n2. D\n',
};
for (const s of [...NOTE_SAMPLES, ...RICH_SAMPLES]) NOTES[`sample: ${s.name}`] = s.text;

for (const view of ['note', 'branch', 'board']) {
  for (const [name, text] of Object.entries(NOTES)) {
    const what = `${view}, ${name}`;
    // Folded for the first time (what is on disk then), opened and closed again: the very same map and the very same text.
    const first = close(open(sheet(topic('d', view)), { 'd.md': text }));
    assert.equal(first.texts['d.md'], text, `${what}: showing a file never changes it`);
    const d = at(first.sheet, 'd');
    assert.equal(JSON.stringify(first.sheet).includes('formaDocOpen'), false, `${what}: what is in memory only is not written`);
    assert.equal(d.title, 'd', `${what}: the .forma has the file's name`);
    assert.deepEqual(attached(d), [], `${what}: and none of its Nodes`);
    assert.equal(d.notes, undefined);
    const live = open(first.sheet, first.texts);
    const again = close(live);
    assert.deepEqual(again.sheet, first.sheet, `${what}: folded, unfolded and folded again is the same map`);
    assert.deepEqual(again.texts, first.texts, `${what}: and the same text`);
    // The ids of the Nodes are the same each time it is opened.
    const ids = (s: RawSheet): string[] => [...placesOf([s]).keys()];
    assert.deepEqual(ids(open(again.sheet, again.texts)), ids(live), `${what}: every Node keeps its id`);
  }
}

// The text is in parts; words typed below properties that were the whole file start on their own line.
{
  assert.deepEqual(splitDoc('---\na: 1\n---\n\nHi\nyou\n\n'), { head: '---\na: 1\n---\n\n', body: 'Hi\nyou', tail: '\n\n' });
  assert.deepEqual(splitDoc('a\r\nb\r\n'), { head: '', body: 'a\nb', tail: '\n', eol: '\r\n' });
  const s = open(sheet(topic('d', 'note')), { 'd.md': '---\na: 1\n---' });
  assert.equal(noteText(at(s, 'd')), '', 'properties are no words of the box');
  setNoteText(at(s, 'd'), 'Hi');
  assert.equal(close(s).texts['d.md'], '---\na: 1\n---\nHi');
  assert.notEqual(seenOf('ab'), seenOf('ba'));
  assert.equal(seenOf('ab'), seenOf('ab'));
}

// One line changed leaves every other line alone, byte for byte, in a note box and as Nodes, also in a file whose line
// breaks are mixed.
{
  const text = '---\nk: v\n---\n# Plan\n\n* one  \n* _two_\n\n> [!tip] keep\n\n1. x\n1. y\n\n';
  const s = open(sheet(topic('d', 'note')), { 'd.md': text });
  setNoteText(at(s, 'd'), noteText(at(s, 'd')).replace('_two_', 'TWO'));
  assert.equal(close(s).texts['d.md'], text.replace('_two_', 'TWO'));

  const b = open(sheet(topic('d', 'branch')), { 'd.md': text });
  titled(at(b, 'd'), '_two_').title = 'TWO';
  assert.equal(close(b).texts['d.md'], text.replace('_two_', 'TWO'));

  const mixed = '- a\r\n- b\n- c\r\n- d\n';
  const m = open(sheet(topic('d', 'branch')), { 'd.md': mixed });
  titled(at(m, 'd'), 'd').title = 'D';
  assert.equal(close(m).texts['d.md'], mixed.replace('- d', '- D'), 'the other lines keep their own line breaks');
  const w = open(sheet(topic('d', 'branch')), { 'd.md': '- a\r\n- b\r\n' });
  titled(at(w, 'd'), 'b').title = 'B';
  assert.equal(close(w).texts['d.md'], '- a\r\n- B\r\n', 'a Windows file stays one');
}

// A board: what Markdown has a way to write is in the .md, the rest in the .forma, and both come back.
const BOARD = '## Writing\n- [ ] Papers #home\n- [/] Outline\n\t- [x] Part 1\n\t- [ ] Part 2\n- [x] Topic\n\n## Lab\n- [ ] Book\n';
{
  const s = open(sheet(topic('d', 'board', 'Work/d.md', { formaKanban: { open: true } })), { 'Work/d.md': BOARD });
  const d = at(s, 'd');
  assert.deepEqual(attached(d).map((x) => x.title), ['Writing', 'Lab'], 'headings are the lanes');
  assert.equal(statusOf(titled(d, 'Topic')), 'done');
  const papers = titled(d, 'Papers #home'), book = titled(d, 'Book');
  setStatus(papers, 'done', '2026-12-01');
  papers.markers = [{ markerId: 'priority-1' }];
  setStatus(book, 'wip', '2026-12-02');
  attached(d)[1].branch = 'folded';
  const c = close(s);
  assert.equal(c.texts['Work/d.md'], BOARD.replace('[ ] Papers', '[x] Papers').replace('[ ] Book', '[/] Book'), 'only the characters in the boxes change');
  const back = open(c.sheet, c.texts), b = at(back, 'd');
  assert.equal(taskOf(titled(b, 'Papers #home')).done, '2026-12-01', 'the day it was finished comes back');
  assert.deepEqual(titled(b, 'Papers #home').markers, [{ markerId: 'priority-1' }]);
  assert.equal(titled(b, 'Papers #home').id, papers.id);
  assert.equal(attached(b)[1].branch, 'folded');
  assert.deepEqual(close(back).sheet, c.sheet);

  // The .md was changed elsewhere: lines above, one reworded, one ticked. What was kept finds its lines.
  const other = c.texts['Work/d.md'].replace('## Writing\n', '## Writing\n- [ ] New first\n').replace('Outline', 'The outline').replace('[/] Book', '[x] Book');
  const o = open(c.sheet, { 'Work/d.md': other }), od = at(o, 'd');
  assert.equal(titled(od, 'Papers #home').id, papers.id);
  assert.equal(titled(od, 'Book').id, book.id);
  assert.equal(statusOf(titled(od, 'Book')), 'done', 'the box in the text has the last word');
  assert.equal(titled(od, 'The outline').id, titled(d, 'Outline').id);
  assert.equal(close(o).texts['Work/d.md'], other, 'and showing it changes nothing in it');
}

// All done: the folded Node shows Done with the day of the last task, on whatever day it is folded.
{
  const s = open(sheet(topic('d', 'branch')), { 'd.md': '- [ ] a\n- [ ] b\n' });
  attached(at(s, 'd')).forEach((x, i) => setStatus(x, 'done', `2025-03-0${i + 1}`));
  const c = close(s);
  assert.deepEqual(taskOf(at(c.sheet, 'd')), { status: 'done', done: '2025-03-02' });
  assert.deepEqual(taskOf(at(open(c.sheet, c.texts), 'd')), {}, 'and has no status of its own once it is open');
}

// The .forma came first (Syncthing), the .md is not there: the map is as it is on disk, and closing it changes nothing.
{
  const s = open(sheet(topic('d', 'board')), { 'd.md': BOARD });
  setStatus(titled(at(s, 'd'), 'Papers #home'), 'done', '2026-12-01');
  const c = close(s);
  const waiting = open(c.sheet, {});
  assert.deepEqual(waiting, c.sheet);
  assert.equal(openOf(at(waiting, 'd')), null);
  const same = close(waiting);
  assert.deepEqual(same.docs, [], 'no text to write');
  assert.deepEqual(same.sheet, c.sheet);
  // Nodes put under it meanwhile are not lost when the text comes.
  at(waiting, 'd').children = { attached: [{ id: 'x', title: 'Added' }] };
  const later = open(waiting, c.texts);
  assert.deepEqual(attached(at(later, 'd')).map((x) => x.title), ['Writing', 'Lab', 'Added']);
  assert.match(close(later).texts['d.md'], /Added$/m);
}

// A connection from the map to a card, and one between the cards of two files: gone while folded, back when both are open.
{
  const s = open(sheet(topic('d', 'branch'), topic('e', 'branch')), { 'd.md': '- a\n- b\n', 'e.md': '- c\n' });
  const a = titled(at(s, 'd'), 'a').id, b = titled(at(s, 'd'), 'b').id, c = titled(at(s, 'e'), 'c').id;
  s.relationships = [{ id: 'r0', end1Id: 'n', end2Id: 'root' }, { id: 'r1', end1Id: 'n', end2Id: a }, { id: 'r2', end1Id: b, end2Id: c }];
  const f = close(s);
  assert.deepEqual((f.sheet.relationships as { id: string }[]).map((r) => r.id), ['r0']);
  const both = open(f.sheet, f.texts);
  assert.deepEqual((both.relationships as { id: string }[]).map((r) => r.id).sort(), ['r0', 'r1', 'r2']);
  assert.deepEqual(close(both).texts, f.texts);
  const one = open(f.sheet, { 'd.md': f.texts['d.md'] });
  assert.deepEqual((one.relationships as { id: string }[]).map((r) => r.id), ['r0', 'r1'], 'the one to the file that is missing waits');
  const kept = open(close(one).sheet, f.texts);
  assert.equal((kept.relationships as unknown[]).length, 3, 'and is not lost by saving meanwhile');
}

// A card of a board that is a file of its own (its own properties): each text in its own file, both back.
{
  const s = open(sheet(topic('d', 'board')), { 'd.md': BOARD });
  const book = titled(at(s, 'd'), 'Book');
  book.title = 'Inner';
  book.formaDoc = { file: 'Inner.md', view: 'branch' };
  expandDoc(s, book, '---\nk: 1\n---\n- [ ] step\n- [x] other\n', ++rev);
  setStatus(titled(book, 'step'), 'wip', '2026-12-01');
  titled(book, 'step').markers = [{ markerId: 'flag' }];
  const c = close(s);
  assert.deepEqual(c.texts, { 'd.md': BOARD.replace('[ ] Book', '[/] Inner'), 'Inner.md': '---\nk: 1\n---\n- [/] step\n- [x] other\n' });
  assert.equal(waitingCount(at(c.sheet, 'd')), 0);
  const back = open(c.sheet, c.texts);
  assert.deepEqual(titled(at(back, 'd'), 'step').markers, [{ markerId: 'flag' }]);
  assert.equal(titled(at(back, 'd'), 'step').id, titled(book, 'step').id);
  assert.deepEqual(close(back).sheet, c.sheet);
  assert.deepEqual(close(back).texts, c.texts);
  assert.equal(placesOf([back]).get(titled(at(back, 'd'), 'step').id), 'Inner.md');
  assert.equal(placesOf([back]).get(titled(at(back, 'd'), 'Papers #home').id), 'd.md');
  assert.equal(placesOf([back]).get('n'), '');
}

// The last card left in a file keeps its box and marker, and a card moved out of a lane its own.
{
  const s = open(sheet(topic('d', 'board')), { 'd.md': '## L\n- [ ] a\n- [ ] b\n' });
  const d = at(s, 'd'), a = titled(d, 'a');
  d.children!.attached = [a];
  assert.match(close(s).texts['d.md'], /\ba$/m);
  const c = close(s);
  assert.equal(titled(at(open(c.sheet, c.texts), 'd'), 'a').id, a.id);
}

// However Nodes are dragged about, added and taken away, the file reads back as the same tree, with the same ids and status.
{
  let seed = 5;
  const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const PLAN = '# Plan\nabout it\n## Goals\n- one\n- two\n  - deep\n## Later\n1. first\n2. second\n### Even\n- [ ] task\n';
  const LIST = '- a\n- b\n\t- c\n\t- [x] d\n- e\n';
  const shape = (t: RawTopic): unknown => attached(t).map((c) => [c.id, c.title, noteText(c), statusOf(c), shape(c)]);
  for (const [view, text] of [['board', BOARD], ['branch', BOARD], ['branch', PLAN], ['board', PLAN], ['branch', LIST], ['board', LIST]] as const) for (let round = 0; round < 150; round++) {
    const s = open(sheet(topic('d', view)), { 'd.md': text });
    const d = at(s, 'd');
    const log: string[] = [];
    for (let i = 0; i < 6; i++) {
      const all: [RawTopic, RawTopic][] = [];
      const walk = (t: RawTopic): void => attached(t).forEach((c) => { all.push([c, t]); walk(c); });
      walk(d);
      if (!all.length) break;
      const [t, from] = all[rnd(all.length)];
      const what = rnd(6);
      const kids = (p: RawTopic): RawTopic[] => ((p.children ??= {}).attached ??= []);
      if (what < 3) {
        kids(from).splice(kids(from).indexOf(t), 1);
        const to = [d, ...all.map(([c]) => c)].filter((c) => findTopic(d, c.id));
        const p = to[rnd(to.length)];
        kids(p).splice(rnd(kids(p).length + 1), 0, t);
        log.push(`${t.title} into ${p.title}`);
      } else if (what === 3) { kids(t).splice(rnd(kids(t).length + 1), 0, { id: `n${round}-${i}`, title: `new ${i}` }); log.push(`new in ${t.title}`); }
      else if (what === 4) { const x = rnd(2) ? d : t, n = ['about', 'a\n\nb', '- list', ''][rnd(4)]; setNote(x, n); log.push(`note ${n} on ${x.title}`); }
      else { setStatus(t, (['backlog', 'wip', 'done'] as const)[rnd(3)], '2026-12-01'); log.push(`status ${t.title}`); }
    }
    const { sheet: disk, texts } = close(s);
    const back = open(disk, texts);
    assert.equal(noteOf(at(back, 'd')), noteOf(d), log.join('; '));
    assert.deepEqual(shape(at(back, 'd')), shape(d), `${view} ${round}: ${log.join('; ')}\n${texts['d.md']}`);
  }
}

// A note that would be read back as Nodes (under a heading, or a line that starts like a list), or without its spaces in front, is no line of the file: the .forma keeps it.
{
  const note = (t: RawTopic, text: string): void => { t.notes = { plain: { content: text } }; };
  for (const [text, title, words, inFile] of [
    ['# a\n- b\n', 'a', 'para one', false], ['# a\n- b\n', 'b', 'about b', true], ['- a\n- b\n', 'a', '- z\n1. y', false], ['- a\n- b\n', 'a', 'x\ny \n\nz', true], ['- a\n- b\n', 'a', 'x\n  y\nz', false], [BOARD, 'Lab', 'where', false],
  ] as const) {
    const s = open(sheet(topic('d', 'board')), { 'd.md': text });
    note(titled(at(s, 'd'), title), words);
    const { sheet: disk, texts } = close(s);
    assert.equal(texts['d.md'] !== text, inFile, `${title}: ${words}`);
    const back = open(disk, texts), tree = (t: RawTopic): unknown => attached(t).map((c) => [c.id, c.title, tree(c)]);
    assert.deepEqual(tree(at(back, 'd')), tree(at(s, 'd')));
    const got = noteOf(titled(at(back, 'd'), title));
    if (inFile) assert.equal(got.replace(/\s+/g, ' '), words.replace(/\s+/g, ' '));
    else assert.equal(got, words);
    assert.deepEqual(close(back), { ...close(s), docs: close(back).docs });
  }
  // A lane's title with a second line, too.
  const s = open(sheet(topic('d', 'board')), { 'd.md': BOARD });
  titled(at(s, 'd'), 'Lab').title = 'Lab\nroom 2';
  const { sheet: disk, texts } = close(s);
  assert.equal(texts['d.md'], BOARD);
  assert.equal(attached(titled(at(open(disk, texts), 'd'), 'Lab\nroom 2')).length, 1);
}

// The lines above the first heading or list are the note of the Node or board itself (EM4), and no card.
{
  const s = open(sheet(topic('d', 'board')), { 'd.md': `---\na: 1\n---\nWhat it is about.\n\n| a |\n|---|\n\n${BOARD}` });
  const d = at(s, 'd');
  assert.equal(noteOf(d), 'What it is about.\n\n| a |\n|---|');
  assert.deepEqual(attached(d).map((x) => x.title), ['Writing', 'Lab']);
  setStatus(titled(d, 'Book'), 'done', '2026-12-01');
  const c = close(s);
  assert.equal(at(c.sheet, 'd').notes, undefined, 'it is in the .md only');
  assert.equal(c.texts['d.md'], `---\na: 1\n---\nWhat it is about.\n\n| a |\n|---|\n\n${BOARD.replace('[ ] Book', '[x] Book')}`);
  const again = close(open(c.sheet, c.texts));
  assert.deepEqual([again.sheet, again.texts], [c.sheet, c.texts]);

  const text = (note: string, body = BOARD, more: Partial<RawTopic> = {}): { text: string; back: RawTopic; silent: string[] } => {
    const x = open(sheet(topic('d', 'branch', 'd.md', more)), { 'd.md': body });
    setNote(at(x, 'd'), note);
    const f = close(x);
    return { text: f.texts['d.md'], back: at(open(f.sheet, f.texts), 'd'), silent: f.docs[0].silent };
  };
  assert.equal(text('About it').text, `About it\n\n${BOARD}`);
  assert.equal(noteOf(text('About it\n\n```\n- no list\n```').back), 'About it\n\n```\n- no list\n```');
  assert.equal(text('Only words', '').text, 'Only words', 'a Node with nothing under it');
  assert.equal(noteOf(text('Only words', '').back), 'Only words');
  // One that would be read as Nodes stays in the .forma, and is said.
  for (const note of ['see\n- a\n- b', '# Big', '1. x', 'open\n```\ncode']) {
    const r = text(note);
    assert.deepEqual([r.text, noteOf(r.back), r.silent], [BOARD, note, ['d']], note);
    assert.deepEqual(attached(r.back).map((x) => x.title), ['Writing', 'Lab']);
  }
  // A first Node with no marker would be a line of that note: it becomes a list item.
  const p = open(sheet(topic('d', 'branch')), { 'd.md': '# h\n\npara\n' });
  const h = titled(at(p, 'd'), 'h');
  at(p, 'd').children!.attached = attached(h);
  const f = close(p);
  assert.equal(attached(at(open(f.sheet, f.texts), 'd'))[0].title, 'para');
  // A note that the .forma still has is written into the file, below what is there.
  const old = open(sheet(topic('d', 'branch', 'd.md', { notes: { plain: { content: 'old' } } })), { 'd.md': 'new\n\n- a\n' });
  assert.equal(noteOf(at(old, 'd')), 'new\n\nold');
  assert.equal(close(old).texts['d.md'], 'new\n\nold\n\n- a\n');
  // Xmind's rich copy of it comes back while the words are the same.
  const rich = open(sheet(topic('d', 'branch')), { 'd.md': '- a\n' });
  at(rich, 'd').notes = { plain: { content: 'x' }, realHTML: { content: '<b>x</b>' } };
  const rc = close(rich);
  assert.deepEqual(at(open(rc.sheet, rc.texts), 'd').notes, { plain: { content: 'x' }, realHTML: { content: '<b>x</b>' } });
}

// New cards in a board's file get a box, new lanes a heading; Reference material gets none. A card with subtasks shows their status.
{
  const card = (id: string, more: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, ...more });
  const made = (text: string, view: string, edit: (d: RawTopic) => void, more: Partial<RawTopic> = {}): string => {
    const s = open(sheet(topic('d', view, 'd.md', more)), { 'd.md': text });
    edit(at(s, 'd'));
    return close(s).texts['d.md'];
  };
  const add = (t: RawTopic, ...c: RawTopic[]): void => { t.children = { ...t.children, attached: [...attached(t), ...c] }; };
  assert.equal(made('', 'board', (d) => add(d, card('a', { children: { attached: [card('b')] } })), { formaKanban: { open: true, grouping: 'all' } }), '## a\n- [ ] b');
  assert.equal(made('', 'board', (d) => add(d, card('a'), card('r', { formaTask: { kind: 'reference' } }))), '- [ ] a\n- r');
  assert.equal(made('## L\n', 'board', (d) => { add(attached(d)[0], card('a', { formaTask: { status: 'wip' } })); add(d, card('M')); }), '## L\n- [/] a\n\n## M\n');
  assert.equal(made('- [ ] a\n', 'board', (d) => add(d, card('r', { formaTask: { kind: 'reference' } }))), '- [ ] a\n- r\n');
  assert.equal(made('- r\n', 'board', (d) => { attached(d)[0].formaTask = { kind: 'reference' }; add(d, card('a')); }), '- r\n- [ ] a\n', 'a card beside Reference material');
  assert.equal(made('', 'branch', (d) => add(d, card('a'), card('b'))), '- a\n- b');
  // Nodes have a box only when one of them has a status (what was typed as a box counts).
  assert.equal(made('- a\n- b\n', 'branch', (d) => setStatus(titled(d, 'a'), 'wip', '2026-12-01')), '- [/] a\n- b\n');
  assert.equal(made('', 'branch', (d) => { add(d, card('a', { formaTask: { status: 'done' } }), card('b')); }), '- [x] a\n- [ ] b');
  assert.equal(made('- [ ] a\n\t- [ ] b\n\t- [ ] c\n', 'board', (d) => setStatus(titled(d, 'b'), 'done', '2026-12-01')), '- [/] a\n\t- [x] b\n\t- [ ] c\n');
  // A card that is dragged to another lane keeps the id that links go by; a copy of it gets none.
  const lids = '## L\n- [ ] a ^abc123\n- [ ] b\n\n## M\n- [ ] c\n';
  assert.equal(made(lids, 'board', (d) => { const [l, m] = attached(d); add(m, attached(l)[0]); l.children!.attached = attached(l).slice(1); }), '## L\n- [ ] b\n\n## M\n- [ ] c\n- [ ] a ^abc123\n');
  assert.equal(made(lids, 'board', (d) => { const [l, m] = attached(d); add(m, { ...clone(attached(l)[0]), id: 'copy' }); }).match(/\^abc123/g)!.length, 1);
  // A box that another program ticked on such a card is no status here, and stays as it is until its subtasks change.
  assert.equal(made('- [x] a\n\t- [ ] b\n- [ ] c\n', 'board', (d) => setStatus(titled(d, 'c'), 'done', '2026-12-01')), '- [x] a\n\t- [ ] b\n- [x] c\n');
}

// Words between two "---" at the top of a note are words, not the file's properties.
for (const text of ['one\n', '\uFEFFone\n', '---\na: 1\n---\none\n']) {
  const s = open(sheet(topic('d', 'note')), { 'd.md': text });
  setNoteText(at(s, 'd'), '---\nsecret\n---\nrest');
  const { sheet: disk, texts } = close(s);
  assert.equal(noteText(at(open(disk, texts), 'd')), '---\nsecret\n---\nrest', JSON.stringify(text));
}

// A Node or lane with no words is still there afterwards, with what is under it.
{
  const s = open(sheet(topic('d', 'board')), { 'd.md': BOARD });
  titled(at(s, 'd'), 'Outline').title = '';
  titled(at(s, 'd'), 'Lab').title = '';
  const { sheet: disk, texts } = close(s);
  const back = at(open(disk, texts), 'd');
  assert.deepEqual(attached(back).map((t) => [t.title, attached(t).map((c) => [c.title, attached(c).length])]), [['Writing', [['Papers #home', 0], ['Untitled', 2], ['Topic', 0]]], ['Untitled', [['Book', 0]]]]);
}

// Titles that look like Markdown come back as they were typed, whatever their line is, and give no Node a status.
for (const text of ['- a\n- mid\n\t- c\n- z\n', '1. a\n2. mid\n\t1. c\n3. z\n', '## a\n\n## mid\n- c\n\n## z\n', '# h\n\na\n\nmid\n\nz\n']) {
  for (const title of ['[x] b', '[ ] b', '[/] b', '\\[x] b', '\\\\[x] b', 'b #', 'b \\##', '#', 'C#', '[x] b #', '# b', '## b #', '- b', '1. b', '> b', '---', '```', '| b |', '\\- b', 'b\\']) {
    const s = open(sheet(topic('d', 'branch')), { 'd.md': text });
    const all = (t: RawTopic): unknown => [t.title, taskOf(t).status, attached(t).map(all)];
    titled(at(s, 'd'), 'mid').title = title;
    const was = all(at(s, 'd'));
    const { sheet: disk, texts } = close(s);
    assert.deepEqual(all(at(open(disk, texts), 'd')), was, `${JSON.stringify(title)} in ${JSON.stringify(text)}: ${JSON.stringify(texts['d.md'])}`);
  }
}

// Nodes dragged about: a heading branch under the smallest heading, and lines that begin a code block.
{
  const tree = (t: RawTopic): unknown => [t.title, noteOf(t), attached(t).map(tree)];
  const moved = (text: string, name: string, to: string, front = false): void => {
    const s = open(sheet(topic('d', 'board')), { 'd.md': text });
    const d = at(s, 'd'), t = titled(d, name), p = to === '' ? d : titled(d, to);
    const cut = (x: RawTopic): void => { if (x.children?.attached) x.children.attached = attached(x).filter((c) => c !== t); attached(x).forEach(cut); };
    cut(d);
    p.children = { ...p.children, attached: front ? [t, ...attached(p)] : [...attached(p), t] };
    const was = tree(d);
    const { sheet: disk, texts } = close(s);
    assert.deepEqual(tree(at(open(disk, texts), 'd')), was, JSON.stringify(texts['d.md']));
  };
  moved('##### Five\n###### x\n\n# Top\n## Sub\n- b\n', 'Top', 'Five');
  moved('###### Six\n- x\n\n# Top\n## Sub\n- b\n', 'Top', 'Six');
  moved('- a\n- b\n\n- ```5\n\t- deep\n', '```5', '', true);
  moved('- one\n- ```\n\t- in\n- two\n- ```x\n\t- deep\n', '```x', '', true);
}

// Notes with lines further in, and titles with blank lines, come back as they were.
for (const text of ['- a\n- mid\n\t- c\n- z\n', '## a\n\n## mid\n- c\n\n## z\n']) {
  for (const [title, words] of [['mid', 'if x:\n    y\nz'], ['mid', 'a\n\nb'], ['T\n\nmore\nlines', ''], ['T\n\nmore\n\n\nlines', 'a\n\nb'], ['T\nmore', 'a']]) {
    const s = open(sheet(topic('d', 'branch')), { 'd.md': text });
    const t = titled(at(s, 'd'), 'mid');
    t.title = title;
    if (words) setNote(t, words);
    const { sheet: disk, texts } = close(s);
    const back = attached(at(open(disk, texts), 'd'))[1];
    assert.deepEqual([back.title, noteOf(back).trim()], [title, words], JSON.stringify(texts['d.md']));
  }
}

// Hundreds of lanes with a note each (Markdown cannot say whose it is): folded in a moment, not in seconds.
{
  const s = open(sheet(topic('d', 'board')), { 'd.md': Array.from({ length: 400 }, (_, i) => `## Lane ${i}\n- card ${i}\n`).join('\n') });
  for (const t of attached(at(s, 'd'))) setNote(t, `about ${t.title}`);
  const from = performance.now();
  const { sheet: disk, texts } = close(s);
  assert.ok(performance.now() - from < 1500, `${performance.now() - from} ms`);
  assert.equal(noteOf(titled(at(open(disk, texts), 'd'), 'Lane 399')), 'about Lane 399');
}

// A box ticked elsewhere was ticked on the day the file was changed.
{
  const s = sheet(topic('d', 'branch'));
  expandDoc(s, at(s, 'd'), '- [x] a\n- b\n', 1, '2026-01-02');
  assert.equal(taskOf(titled(at(s, 'd'), 'a')).done, '2026-01-02');
}

// One Node renamed in a file that Forma writes another way (numbers right after bullets): the tree stays, and lines that can stay as they are do.
{
  const s = open(sheet(topic('d', 'branch')), { 'd.md': '- milk\n- eggs\n\n1. go\n2. pay\n3. eat\n' });
  titled(at(s, 'd'), 'pay').title = 'pay cash';
  const { sheet: disk, texts } = close(s);
  assert.deepEqual(attached(at(open(disk, texts), 'd')).map((t) => [t.title, attached(t).length]), attached(at(s, 'd')).map((t) => [t.title, attached(t).length]));
  assert.match(texts['d.md'], /pay cash/);
}

// Turned into a note, a branch has a copy of the words: the Nodes in it that showed a file do not any more.
{
  const s = open(sheet({ id: 'p', title: 'P', children: { attached: [topic('d', 'branch')] } }), { 'd.md': '- a\n- b\n' });
  const { text, at: lines } = branchLines([at(s, 'p')]);
  const kept = foldKept(s, [at(s, 'p')], at(s, 'p'), text, lines, true);
  assert.doesNotMatch(JSON.stringify(kept), /formaDoc/);
}

// The same file twice in one map (a pasted copy): one of them has the file, the other is written as a copy of its own.
{
  const s = open(sheet(topic('d', 'note')), { 'd.md': 'Hello\nyou\n' });
  const copy = { ...clone(at(s, 'd')), id: 'copy' };
  setNoteText(copy, 'Changed');
  (s.rootTopic.children!.detached as RawTopic[]).unshift(copy);
  const mine = clone(s);
  const docs = foldSheets([mine], () => 'd');
  assert.deepEqual(docs.map((d) => [d.id, d.text]), [['d', 'Hello\nyou\n']]);
  assert.equal(docOf(at(mine, 'copy')), null);
  assert.equal(noteText(at(mine, 'copy')), 'Changed', 'its words are in the .forma');
  assert.equal(foldSheets([clone(s)])[0].id, 'copy', 'no owner known: the first');
}

// Damaged or unknown data is left as it is.
for (const bad of [1, 'x', null, {}, { file: '' , view: 'note' }, { file: 'a.md', view: 'later' }, []]) {
  const s = sheet({ id: 'd', title: 'T', formaDoc: bad });
  assert.equal(docTopics([s]).length, 0);
  assert.deepEqual(close(s).sheet, s);
}
assert.deepEqual(docOf({ id: 'd', formaDoc: { file: 'a.md', view: 'note', draft: { text: 'x', base: 3 }, later: 1 } }), { file: 'a.md', view: 'note', draft: { text: 'x' } });
{
  const s = open(sheet({ ...topic('d', 'note'), formaDoc: { file: 'd.md', view: 'note', later: 1 } }), { 'd.md': 'x' });
  assert.equal(docText(at(s, 'd')), 'x');
  assert.equal((at(close(s).sheet, 'd').formaDoc as { later: number }).later, 1, 'what a newer Forma keeps there stays');
}

console.log('fold and unfold .md files ok');
