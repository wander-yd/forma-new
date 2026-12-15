// A note turned into a map keeps its formatting (note editor PR 6, docs/design/note-editor.md): the text of every
// line goes back unchanged (Back to note), and a Node's title is drawn with its bold, italic, highlight, links and
// check box, without the symbols. Run with `npm test`.

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached } from '../xmind';
import { noteText, textToNote } from './index';
import { turnIntoMap, turnIntoNote } from '../paste';
import { checkOf, lineRuns, titleRuns } from './titletext';

// ---------------------------------------------------------------- note -> map -> note is the same text

/** The note turned into a map: its sheet, the Nodes it became and their ids. */
function toMap(text: string): { sheet: RawSheet; nodes: RawTopic[]; ids: string[] } {
  const note = textToNote(text);
  note.position = { x: 0, y: 0 };
  const root: RawTopic = { id: 'root', title: 'Central', children: { detached: [note] } };
  const sheet = { id: 'sheet', title: 'Sheet', rootTopic: root } as unknown as RawSheet;
  const ids = turnIntoMap(sheet, note.id);
  return { sheet, nodes: (root.children!.detached as RawTopic[]).slice(), ids };
}

/** The note turned into a map (changed there by [edit]), then back: the text of the note box that comes out. */
function roundTrip(text: string, edit?: (nodes: RawTopic[]) => void): string {
  const { sheet, nodes, ids } = toMap(text);
  edit?.(nodes);
  turnIntoNote(sheet, ids);
  return noteText((sheet.rootTopic.children!.detached as RawTopic[])[0]);
}

const SAMPLES: Record<string, string> = {
  inline: '# Plan\n- **Buy** milk\n- *later* eggs\n- ==hot== ~~old~~ <u>u</u> `code`\n- [link](http://x.com) and [[Note|alias]]',
  checks: '# Todo\n- [ ] open task\n- [x] done task\n- plain',
  headings: '## Two\ntext\n# One\n- x\n### Three\n- y',
  table: '# Trip\n- Dates\n| <!--w:120-->a | b |\n|---|---|\n| <!--bg:yellow-->1 | 2 |\n- After',
  pictures: '# P\n- Photo\n![[a.png]]\n- next',
  code: '# C\n- run\n```ts\n# not heading\n- not item\n```\n- after',
  links: '# L\n- see [[#^abc123|the plan]]\n- [[Other note]]',
  nested: '1. **Bold item**\n   - *sub* item\n   - [ ] todo\n   - [x] done\n2. second',
  escaped: '# E\n- 1 \\* 2 \\* 3\n- a_b_c',
  chinese: '# 计划\n- **买**牛奶\n- [ ] 做饭',
  mixed: '# Doc\nintro paragraph with **bold**.\n\n- a\n\n| h1 | h2 |\n|----|----|\n| 1 | 2 |\n\nmore text',
};
for (const [name, text] of Object.entries(SAMPLES)) {
  assert.equal(roundTrip(text), text, `${name}: the note comes back as it was`);
}

// An edit in the map keeps its formatting marks and the line's marker.
{
  const text = '# Plan\n- [x] **Buy** milk\n- eggs';
  const back = roundTrip(text, (nodes) => {
    const kids = attached(nodes[0]);
    kids[0].title = '**Buy** oat milk';
    kids[1].title = 'eggs and *bacon*';
  });
  assert.equal(back, '# Plan\n- [x] **Buy** oat milk\n- eggs and *bacon*', 'a title edited in the map is written back with its marker and check box');
}

// ---------------------------------------------------------------- what a Node title draws

// Nothing to draw: plain text stays on the old path.
for (const plain of ['Hello', '', 'a < b', 'x_y_z', '2 * 3', '| a | b |']) assert.equal(titleRuns(plain), null, `"${plain}" is drawn as it is`);

assert.deepEqual(titleRuns('**Buy** milk'), [{ text: 'Buy', marks: ['bold'] }, { text: ' milk' }]);
assert.deepEqual(titleRuns('*a* ==b== ~~c~~ <u>d</u> `e`')!.map((r) => r.marks?.[0] ?? '-'), ['italic', '-', 'highlight', '-', 'strike', '-', 'underline', '-', 'code']);
assert.deepEqual(titleRuns('see [the plan](http://x.com)'), [{ text: 'see ' }, { text: 'the plan', href: 'http://x.com' }], 'a link shows its words');
assert.deepEqual(titleRuns('[[#^id1|the plan]] and [[Other]]')!.map((r) => r.text), ['the plan', ' and ', 'Other'], 'a link to a note shows its words');
assert.deepEqual(titleRuns('1 \\* 2'), [{ text: '1 * 2' }], 'an escaped sign shows without its backslash');
assert.deepEqual(titleRuns('**bold *both* b**')!.map((r) => r.marks), [['bold'], ['bold', 'italic'], ['bold']]);

// Wrapped lines take their pieces of the runs.
{
  const runs = titleRuns('**Buy** milk and eggs')!;
  assert.deepEqual(lineRuns(runs, ['Buy milk', 'and eggs']), [
    [{ text: 'Buy', marks: ['bold'] }, { text: ' milk' }],
    [{ text: 'and eggs' }],
  ]);
  assert.deepEqual(lineRuns(runs, ['Buy milk and eggs']), [runs], 'one line is all of it');
  assert.deepEqual(lineRuns([{ text: 'ab', marks: ['bold'] }], ['a', 'b']), [[{ text: 'a', marks: ['bold'] }], [{ text: 'b', marks: ['bold'] }]], 'a word cut by letters keeps its mark');
  assert.deepEqual(lineRuns([{ text: 'a' }], ['', 'a']), [[], [{ text: 'a' }]], 'an empty line has no pieces');
}

// The check box comes from the line the Node was read from.
{
  const [open, done, none] = toMap(SAMPLES.checks).nodes.flatMap((n) => attached(n));
  assert.deepEqual([checkOf(open), checkOf(done), checkOf(none)], ['open', 'done', undefined]);
  assert.equal(checkOf({ id: 'x', title: '[ ] typed in the map' }), undefined, 'a Node made in the map has none');
}
