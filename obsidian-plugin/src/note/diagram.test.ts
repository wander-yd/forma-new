import assert from 'node:assert/strict';
import { parse } from 'pele';
import { textToClipAs } from '../paste';
import { htmlToMarkdown } from './pasted';
import { diagramCodeAt, diagramNumber, followDiagram, setDiagramAt, flowchartsReady, makesFlowcharts, newFlowchart, OLD_APP, asDiagramBlock, looksMermaid, diagramKey, diagramName, drawDiagram, flowOf, isDiagramLang, onDiagrams, provideDiagrams, wholeDiagram, type DiagramEngine } from './diagram';
import { htmlOf } from './htree';
import { diagramNode, noteTree, pictureKey } from './html';
import { textToNote, noteText, noteOf } from './model';
import { turnIntoBoard, turnIntoMap, turnIntoNote } from './convert';
import { textToTree } from './parse';
import { branchText } from './write';
import { attached, type RawSheet } from '../xmind';
import { titleKey } from './titlehtml';

const CODE = 'flowchart LR\n  A[Start] --> B{OK?}';
const NOTE = `\`\`\`mermaid\n${CODE}\n\`\`\``;
const settled = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

// A diagram of a note, by its number among them (the phone's full-screen flowchart, M5): only its block changes.
{
  const two = `Plan\n\n\`\`\`mermaid\n${CODE}\n\`\`\`\n\`\`\`js\nx\n\`\`\`\n  * kept as typed\n\`\`\`mermaid\npie\n\`\`\``;
  assert.equal(diagramCodeAt(two, 0), CODE);
  assert.equal(diagramCodeAt(two, 1), 'pie');
  assert.equal(diagramCodeAt(two, 2), null);
  assert.equal(diagramNumber(two, 2), 0);
  assert.equal(diagramNumber(two, 3), -1, 'a js block is no diagram');
  assert.equal(diagramNumber(two, 5), 1);
  assert.equal(setDiagramAt(two, 1, 'pie\n "a" : 1'), two.replace('pie', 'pie\n "a" : 1'));
  assert.equal(setDiagramAt(two, 0, null), two.replace(`\`\`\`mermaid\n${CODE}\n\`\`\`\n`, ''));
  assert.equal(setDiagramAt(two, 2, 'x'), null);
  assert.equal(setDiagramAt(NOTE, 0, null), '', 'a note that was only the diagram is left empty');
  const note = (...codes: string[]): string => codes.map((c) => `\`\`\`mermaid\n${c}\n\`\`\``).join('\n');
  assert.equal(followDiagram(note('a', 'b', 'c'), `more words\n${note('a', 'b', 'c')}`, 1), 1);
  assert.equal(followDiagram(note('a', 'b', 'c'), note('b', 'c'), 1), 0, 'an earlier one went: the same chart is followed');
  assert.equal(followDiagram(note('a', 'b'), note('x', 'a', 'b'), 1), 2, 'one came before it');
  assert.equal(followDiagram(note('a', 'b'), note('a', 'B2'), 1), 1, 'it was changed where it is');
  assert.equal(followDiagram(note('a', 'b'), note('a'), 1), -1, 'it went');
  assert.equal(followDiagram(note('a', 'b', 'c'), note('b2', 'c'), 1), -1, 'not another chart in its place');
}

assert.ok(isDiagramLang('mermaid'));
assert.ok(!isDiagramLang('js') && !isDiagramLang('') && !isDiagramLang('mermaidx'));

assert.equal(diagramName(CODE), 'Flowchart');
assert.equal(diagramName('graph TD\n A-->B'), 'Flowchart');
assert.equal(diagramName('---\ntitle: T\n---\n%% note\n%%{init: {}}%%\nflowchart TB\n A'), 'Flowchart');
assert.equal(diagramName('sequenceDiagram\n A->>B: hi'), 'Diagram');

// Pasted code that is Mermaid and nothing else (M2).
for (const code of [
  CODE, 'graph TD;\n A-->B', 'graph LR; A-->B', 'flowchart\n  A --> B', '%% why\nflowchart TB\n A', '---\ntitle: T\n---\nflowchart TB\n A',
  'sequenceDiagram\n  A->>B: hi', 'classDiagram\n  A <|-- B', 'stateDiagram-v2\n  [*] --> Still', 'erDiagram\n  A ||--o{ B : has',
  'gantt\n  title Plan\n  section One\n  Task :a1, 2026-01-01, 3d', 'pie title Pets\n  "Dogs" : 386', 'journey\n  title Day\n  section Work\n    Tea: 5: Me',
  'timeline\n  title T\n  2002 : LinkedIn', 'mindmap\n  root((map))\n    a', 'xychart-beta horizontal\n  bar [1,2]',
]) assert.ok(looksMermaid(code), code);
for (const words of [
  'graph', 'graph TD', 'graph of sales\n- up', 'graph\n  buy milk', 'flowchart for the team\nA --> B', 'timeline\n- Monday: start',
  'timeline\n  Monday', 'gantt\n  make one', 'pie\n  apple', 'journey\nto the west', 'mindmap\n  ideas', 'sequenceDiagram',
  'classDiagram is what I mean\nmore', 'Title\nflowchart LR\n A-->B', '',
]) assert.ok(!looksMermaid(words), words);
assert.equal(asDiagramBlock(`\r\n\r\nflowchart LR\r\n  A --> B\r\n\r\n`), '```mermaid\nflowchart LR\n  A --> B\n```');
assert.equal(asDiagramBlock(NOTE), null, 'already a block');
assert.equal(asDiagramBlock('flowchart LR\n A-->B\n```\nmore'), null);
assert.equal(asDiagramBlock('hello'), null);

// Pasted on the space: one note with the diagram; "as plain text" keeps the code as it came.
const made = (mode: 'note' | 'separate' | 'plain'): string[] => textToClipAs(CODE, mode).topics.map((t) => noteText(t));
assert.deepEqual(made('note'), [NOTE]);
assert.deepEqual(made('separate'), [NOTE]);
assert.deepEqual(made('plain'), [CODE]);
assert.equal(textToClipAs(CODE, 'map').topics[0].title, 'flowchart LR');
// The block a web page's code box was read as: the same code for "plain text" and "mind map".
assert.deepEqual(textToClipAs(NOTE, 'note').topics.map((t) => noteText(t)), [NOTE]);
assert.deepEqual(textToClipAs(NOTE, 'plain').topics.map((t) => noteText(t)), [CODE]);
assert.equal(textToClipAs(NOTE, 'map').topics[0].title, 'flowchart LR');
// Two diagrams a gap apart: two notes, each its own diagram; together they are not one.
assert.deepEqual(textToClipAs(`${CODE}\n\n\n${CODE}`, 'separate').topics.map((t) => noteText(t)), [NOTE, NOTE]);
assert.equal(asDiagramBlock(`${CODE}\n\n\nMeeting notes`), null);

// A code box of a web page: Mermaid keeps its language, named by the page or plain from its first line.
assert.equal(htmlToMarkdown(`<pre><code class="hljs language-mermaid">${CODE.replace('-->', '--&gt;')}</code></pre>`), NOTE);
assert.equal(htmlToMarkdown(`<pre><div>mermaid<button>Copy code</button></div><div><code class="language-mermaid">info</code></div></pre>`), '```mermaid\ninfo\n```');
assert.equal(htmlToMarkdown(`<pre>${CODE.replace('-->', '--&gt;')}</pre>`), NOTE);
assert.equal(htmlToMarkdown('<pre><code class="language-js">let a;</code></pre>'), '```\nlet a;\n```');
assert.equal(htmlToMarkdown('<pre><code class="language-mermaid">flowchart LR</code>\n<code class="language-mermaid">A</code></pre>'), '```mermaid\nflowchart LR\nA\n```', 'several marked parts: the whole box');

assert.equal(wholeDiagram(NOTE), CODE);
assert.equal(wholeDiagram(`\n\n${NOTE}\n\n`), CODE);
assert.equal(wholeDiagram(`Title\n${NOTE}`), null);
assert.equal(wholeDiagram(`${NOTE}\nafter`), null);
assert.equal(wholeDiagram('```mermaid\nflowchart LR'), null, 'never closed');
assert.equal(wholeDiagram('```js\nx\n```'), null);

// ------------------------------------------------------------ a note that is only a diagram, as a Node

const sheetOf = (text: string): { sheet: RawSheet; id: string } => {
  const note = textToNote(text);
  note.position = { x: 10, y: 10 };
  return { sheet: { id: 's', title: 's', rootTopic: { id: 'r', title: 'Root', children: { detached: [note] } } } as unknown as RawSheet, id: note.id };
};
const only = (sheet: RawSheet) => (sheet.rootTopic.children!.detached as import('../xmind').RawTopic[])[0];

for (const text of [NOTE, '```mermaid\nflowchart LR\n\n  A-->B\n```', '~~~mermaid\nsequenceDiagram\n  A->>B: hi\n~~~']) {
  // Turn each paragraph into a node: one Node named for the diagram, the whole block its note.
  const a = sheetOf(text);
  assert.equal(turnIntoMap(a.sheet, a.id, true).length, 1);
  assert.equal(only(a.sheet).title, text.includes('flowchart') ? 'Flowchart' : 'Diagram');
  assert.equal(noteOf(only(a.sheet)), text);
  assert.equal(attached(only(a.sheet)).length, 0, 'its lines are no Nodes');
  assert.equal(turnIntoNote(a.sheet, a.id).length, 1);
  assert.equal(noteText(only(a.sheet)), text);

  // Turn into Kanban and back: the very same text.
  const b = sheetOf(text);
  assert.equal(turnIntoBoard(b.sheet, b.id).length, 1);
  assert.equal(only(b.sheet).title, text.includes('flowchart') ? 'Flowchart' : 'Diagram');
  assert.equal(turnIntoNote(b.sheet, b.id).length, 1);
  assert.equal(noteText(only(b.sheet)), text);
}
{
  // A renamed one keeps its new name as the note's first line.
  const a = sheetOf(NOTE);
  turnIntoBoard(a.sheet, a.id);
  only(a.sheet).title = 'Login';
  turnIntoNote(a.sheet, a.id);
  assert.equal(noteText(only(a.sheet)), `Login\n${NOTE}`);
}
{
  // Its note replaced by plain words: the name stays, or nothing would say what the Node was.
  const a = sheetOf(NOTE);
  turnIntoBoard(a.sheet, a.id);
  (only(a.sheet).notes as { plain: { content: string } }).plain.content = 'just words';
  turnIntoNote(a.sheet, a.id);
  assert.equal(noteText(only(a.sheet)), 'Flowchart\njust words');
}
{
  // A card added to it, or a Node beside it: the name is written, or the text would not read back as the same Nodes.
  const a = sheetOf(NOTE);
  turnIntoBoard(a.sheet, a.id);
  only(a.sheet).children = { attached: [{ id: 'k', title: 'New card' }] };
  turnIntoNote(a.sheet, a.id);
  assert.match(noteText(only(a.sheet)), /^Flowchart\n```mermaid\n/);
  const back = textToTree(noteText(only(a.sheet)), true);
  assert.deepEqual([back[0].title, attached(back[0]).map((t) => t.title)], ['Flowchart', ['New card']]);
}
for (const before of [true, false]) {
  const node = textToTree(NOTE, true)[0], other = { id: 'o', title: 'Other' };
  const text = branchText(before ? [other, node] : [node, other]);
  assert.ok(text.includes('Flowchart') && text.includes('Other'), text);
}
// Text pasted from elsewhere is read as before.
assert.equal(textToTree(NOTE)[0].title, '```mermaid');

// ------------------------------------------------------------ drawing

void (async () => {
  // No drawer (web, a friend's page): the code, as ever.
  provideDiagrams(null);
  assert.equal(diagramKey(NOTE), '');
  assert.equal(htmlOf(diagramNode(CODE)), htmlOf(noteTree('```js\n' + CODE + '\n```')).replace(/^<div class="fn-note">|<\/div>$/g, ''));

  let asked = 0, drawn = 0;
  const engine: DiagramEngine = {
    stamp: '1.15.0',
    render: (code) => {
      drawn++;
      if (code.includes('[')  && !code.includes(']')) throw Object.assign(new Error('bad'), { code: 'syntax', line: 2 });
      return { svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' };
    },
  };
  provideDiagrams(async () => { asked++; return engine; });
  let heard = 0;
  const off = onDiagrams(() => heard++);
  assert.match(htmlOf(noteTree(NOTE)), /<pre class="fn-code">/, 'the code while the drawer loads');
  assert.equal(diagramKey(NOTE), 'mermaid:code|');
  assert.equal(diagramKey('no diagrams'), '');
  drawDiagram(CODE);
  await settled();
  assert.equal(asked, 1, 'loaded once');
  assert.equal(heard, 1);
  off();
  assert.equal(diagramKey(NOTE), 'mermaid:1.15.0|');
  assert.ok(pictureKey(NOTE, undefined).startsWith('mermaid:1.15.0|'));
  assert.ok(titleKey(NOTE, undefined).startsWith('mermaid:1.15.0|'));
  assert.equal(htmlOf(noteTree(NOTE)), '<div class="fn-note"><div class="fn-diagram"><svg xmlns="http://www.w3.org/2000/svg"></svg></div></div>');
  drawDiagram(CODE);
  assert.equal(drawn, 1, 'the same code is drawn once');
  assert.equal(htmlOf(diagramNode('flowchart LR\n A[')),
    '<div class="fn-diagram-bad"><pre class="fn-code"><code>flowchart LR\n A[</code></pre><div class="fn-diagram-why">Diagram error on line 2</div></div>');

  // Clicking in a flowchart needs a drawer that also says what the code means.
  assert.equal(flowOf(CODE), null);
  assert.equal(await flowchartsReady(), false);
  provideDiagrams(async () => ({ ...engine, parse }));
  assert.equal(makesFlowcharts(), true, 'offered before the drawer is ready');
  assert.equal(await flowchartsReady(), true);
  assert.deepEqual(flowOf(wholeDiagram(newFlowchart())!)?.steps.map((x) => x.words), ['New step']);
  drawDiagram(CODE);
  await settled();
  assert.deepEqual(flowOf(CODE)?.steps.map((x) => x.words), ['Start', 'OK?']);
  assert.equal(flowOf('sequenceDiagram\n A->>B: hi'), null);

  // An app too old to have the drawer.
  provideDiagrams(async () => 'old');
  drawDiagram(CODE);
  await settled();
  assert.deepEqual(drawDiagram(CODE), { message: OLD_APP });
  assert.equal(makesFlowcharts(), false);
  provideDiagrams(null);
  assert.equal(makesFlowcharts(), false);

  // A drawer that does not come (the web version offline, asked again and again): New flowchart is not left waiting.
  provideDiagrams(() => new Promise<DiagramEngine>(() => {}));
  assert.equal(await flowchartsReady(new Promise((done) => setTimeout(done, 10))), null);
  provideDiagrams(null);
  console.log('diagrams ok');
})();
