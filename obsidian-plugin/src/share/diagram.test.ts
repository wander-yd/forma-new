// A diagram's code in a clean copy (src/share/diagram.ts): the real drawer says what is drawn, and what is not is gone.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { render } from 'pele';
import { seenOf } from '../note/diagram';
import { cleanDiagram, shapesKept } from './diagram';
import { cleanNote, cleanTitle } from './text';

const OPTIONS = { autoDirection: false, links: false, fontSize: 13, fontFamily: 'sans-serif', idPrefix: 'fnsign' };
const read = (code: string): string | null => { try { return seenOf(render(code, OPTIONS).svg); } catch { return null; } };
const clean = (code: string): string => cleanDiagram(code, read);

const SECRET = 'zzsecret';
const KINDS: Record<string, string> = {
  flowchart: 'flowchart LR\n  A[Start] --> B{Is 50 %% right?}\n  subgraph s [T]\n  C((c))\n  end\n  style C fill:#ff0000',
  sequence: 'sequenceDiagram\n  participant A as Al\n  A->>B: hi #35; there\n  Note over A: n\n  rect rgb(240, 240, 240)\n  B->>A: yo\n  end',
  class: 'classDiagram\n  class A {\n    #int x\n  }\n  A <|-- B : rel',
  state: 'stateDiagram-v2\n  [*] --> A\n  A --> B : go\n  classDef hot fill:#f00\n  class A hot\n  note right of A : hello',
  er: 'erDiagram\n  A ||--o{ B : has\n  A {\n  string n "c"\n  }',
  gantt: 'gantt\n  dateFormat DD-MM-YYYY\n  title G\n  section S\n  T :a1, 05-02-2026, 3d',
  pie: 'pie title P\n  "a # b" : 5\n  "c %% d" : 6',
  journey: 'journey\n  title J\n  section S\n  do: 5: Me',
  timeline: 'timeline\n  title T\n  2001 : thing',
  mindmap: 'mindmap\n  root((r %% x))\n    a',
  git: 'gitGraph\n  commit\n  branch dev\n  commit id: "x"',
  quadrant: 'quadrantChart\n  title Q\n  x-axis L --> H\n  P: [0.3, 0.6]',
  requirement: 'requirementDiagram\n  requirement r {\n  id: 1\n  text: t\n  }',
  c4: 'C4Context\n  title C\n  Person(a, "A", "d")',
  xy: 'xychart-beta\n  title X\n  x-axis [a, b]\n  bar [1, 2]',
  block: 'block-beta\n  columns 1\n  a["x"] b',
  packet: 'packet-beta\n  0-15: "Src"',
  architecture: 'architecture-beta\n  group api(cloud)[API]\n  service db(database)[DB] in api',
  kanban: 'kanban\n  Todo\n    t1[Write]@{ ticket: T1 }',
  radar: 'radar-beta\n  axis a, b, c\n  curve x{1,2,3}',
  treemap: 'treemap-beta\n"A"\n    "a1": 10',
  venn: 'venn-beta\n  set A\n  set B\n  union A,B',
  wardley: 'wardley-beta\n  title W\n  component A [0.5, 0.5]',
  events: 'eventmodeling\n\ntf 01 ui CartUI\ntf 02 cmd AddItem',
  cynefin: 'cynefin-beta\n  title C\n  complex\n    "x"',
};

let hidden = 0;
for (const [kind, code] of Object.entries(KINDS)) {
  assert.notEqual(read(code), null, `${kind}: the sample reads`);
  assert.equal(clean(code), code, `${kind}: nothing is hidden in it, so nothing changes`);
  const lines = code.split('\n');
  const tries: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    for (const mark of ['%%', '#', '//']) {
      tries.push(lines.map((l, j) => (j === i ? `${l} ${mark} ${SECRET}` : l)).join('\n'));
      tries.push(lines.map((l, j) => (j === i ? `${l}${mark}${SECRET}` : l)).join('\n'));
      tries.push([...lines.slice(0, i + 1), `  ${mark} ${SECRET}`, ...lines.slice(i + 1)].join('\n'));
    }
  }
  const drawn = read(code);
  for (const before of tries) {
    const was = read(before);
    // (The code shows, the words are drawn, or what was added changes the drawing: then it is no comment.)
    if (was !== drawn || was === null || was.includes(SECRET)) continue;
    hidden++;
    const after = clean(before);
    assert.ok(!after.includes(SECRET), `${kind}: a comment goes: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
    assert.equal(read(after), was, `${kind}: and the drawing is the same: ${JSON.stringify(after)}`);
  }
}
assert.ok(hidden > 250, `the drawer hid comments to be found (${hidden})`);

// ---- what is said about a click, a link or for screen readers
const same = (before: string, after: string): void => {
  assert.notEqual(read(before), null, `reads: ${JSON.stringify(before)}`);
  assert.equal(clean(before), after, JSON.stringify(before));
  assert.equal(read(after), read(before), `the same drawing: ${JSON.stringify(after)}`);
};
const gone = (before: string): void => {
  assert.notEqual(read(before), null, `reads: ${JSON.stringify(before)}`);
  const after = clean(before);
  assert.ok(!after.includes(SECRET), `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  assert.equal(read(after), read(before), `the same drawing: ${JSON.stringify(after)}`);
};
const stays = (code: string): void => same(code, code);

same('flowchart LR\n  A --> B\n  click A "https://example.com/zzsecret" "zzsecret"\n  click B call zzsecret()', 'flowchart LR\n  A --> B');
gone('flowchart LR\n  A --> B; click A href "https://zzsecret" _blank; B --> C');
gone('flowchart LR\n  A --> B\n  click A "https://x.example.com" "tip\nzzsecret"');
gone('flowchart LR\n  A[6 in. pipe] --> B\n  click A "https://zzsecret"');
gone('flowchart LR\n  accTitle: zzsecret\n  accDescr {\n    one\n    two\n    three\n    four\n    zzsecret\n  }\n  A --> B');
gone('gantt\n  title G\n  section S\n  T :a1, 2026-01-01, 3d\n  click a1 href "https://zzsecret"');
gone('classDiagram\n  class A\n  link A "https://zzsecret" "tip"\n  callback A "zzsecret"\n  click A href "https://zzsecret"');
gone('sequenceDiagram\n  A->>B: hi\n  link A: Dash @ https://zzsecret\n  links B: {"Dash": "https://zzsecret"}\n  properties A: {"note": "zzsecret"}');
gone('sequenceDiagram\n  A->>B: sad :( ; link A: D @ https://zzsecret');
gone('sequenceDiagram\n  A->>B: "a # zzsecret"');
gone('C4Context\n  Person(a, "A", "d", $link="https://zzsecret")');
gone('C4Context\n  Person(a, "A", "d", "s", "t", "https://zzsecret")');
gone('%%{ zzsecret }%%\nflowchart LR\n  A --> B');
gone('---\ntitle: T # zzsecret\n# zzsecret\nauthor: zzsecret\nconfig:\n  zzsecret: zzsecret\n---\nflowchart LR\n  A --> B');
gone('---\nnotes: zzsecret\n---\nflowchart LR\n  A --> B');

// ---- words that only look like what is left out are drawn, so they stay
stays('timeline\n  title T\n  2001 : issue #4');
stays('stateDiagram-v2\n  A --> B : press #1');
stays('requirementDiagram\n  requirement r {\n  id: 1\n  text: issue #4\n  }');
stays('sequenceDiagram\n  A->>B: 100%% sure');
stays('classDiagram\n  class A {\n    link Node next\n  }');
stays('stateDiagram-v2\n  [*] --> A\n  note right of A\n    click here to go\n  end note');
stays('flowchart LR\n  A[one\n  click here\n  two] --> B');
stays('flowchart LR\n  A -->|go; click here| B');
stays('flowchart LR\n  A["x; accTitle: y"] --> B');
stays('mindmap\n  root((r))\n    accTitle: shown');
stays('  ---\n  title: Shown\n  ---\n  flowchart LR\n    A --> B');
stays("---\ntitle: 'a # b'\n---\nflowchart LR\n  A --> B");

// (Code that cannot be drawn shows as code, to the owner too.)
assert.equal(clean('flowchart LR\n  %% kept\n  A --> B['), 'flowchart LR\n  %% kept\n  A --> B[');
// Without a drawer: comment lines and clicks only.
assert.equal(cleanDiagram('flowchart LR\n  %% zzsecret\n  A --> B\n  click A "https://zzsecret"', () => undefined), 'flowchart LR\n  A --> B');

// ---- a step's [[shape]] keeps its words; a link in words loses its folder
const folderless = (s: string): string => s.replace(/\[\[[^\]]*\//g, '[[');
const kept = (code: string): string => shapesKept(code, folderless, read);
for (const shape of ['A[[CI/CD]] --> B[[in/out]]', 'A --x B[[CI/CD]]', 'A -.- D[[a/b]]', 'my-step[[a/b]] ~~~ C & D[[a/b]]', 'A --> B\n  B[[CI/CD]]:::hot']) {
  assert.equal(kept(`flowchart LR\n  ${shape}`), `flowchart LR\n  ${shape}`);
}
for (const words of ['A["see[[zzsecret/Diary]]"]', 'A["x > y[[zzsecret/Diary]]"]', 'A[see[[zzsecret/Diary]]]', 'A -- see[[zzsecret/Diary]] --> B', 'A["参见[[zzsecret/日记]]"]',
  'A -->|see[[zzsecret/Diary]]| B', 'A["Read\n  see[[zzsecret/Diary]]"] --> B', 'A[Q&A[[zzsecret/Diary]]] --> B', 'A[x; see[[zzsecret/Diary]]] --> B', 'A["[[zzsecret/Diary]]"] --> B[[CI/CD]]']) {
  const code = `flowchart LR\n  ${words}`;
  assert.ok(!kept(code).includes(SECRET), words);
}
assert.ok(kept('flowchart LR\n  A["[[zzsecret/Diary]]"] --> B[[CI/CD]]').includes('[[CI/CD]]'));
// Without a drawer every one is taken for a link.
assert.equal(shapesKept('flowchart LR\n  A[[zzsecret/Diary]]', folderless, () => undefined), 'flowchart LR\n  A[[Diary]]');

// ---- what an element is given and does not show goes, under any name; the gantt's "no today line" stays
gone('C4Context\n  Person(a, "A", "d", $tags="zzsecret")');
gone('C4Context\n  Person(a, "A", "d", $sprite="zzsecret", $link="zzsecret")');
stays('gantt\n  todayMarker off\n  dateFormat DD-MM-YYYY\n  section S\n  T :a1, 05-02-2099, 3d');

// ---- in a note and in a title (no drawer here), and no address of this device goes
const noEmbeds = (): string => 'x';
const block = (code: string): string => `\`\`\`mermaid\n${code}\n\`\`\``;
const given = block('flowchart LR\n  %% zzsecret\n  A[[CI/CD]] --> B["see [[Private/Diary]]"]\n  click A "https://zzsecret"');
// (Without a drawer no bracket can be told to be a shape's, so A's words lose their "folder" too.)
const wanted = block('flowchart LR\n  A[[CD]] --> B["see [[Diary]]"]');
assert.equal(cleanNote(`before\n\n${given}\nafter`, noEmbeds), `before\n\n${wanted}\nafter`);
assert.ok(!cleanTitle(`Plan\n${given}`, noEmbeds).includes('zzsecret'), 'in a title too');
assert.ok(!cleanNote('```mermaid {x}\nflowchart LR\n  %% zzsecret\n  A --> B\n```', noEmbeds).includes('zzsecret'));
assert.ok(!cleanNote(block('flowchart LR\n  A["C:/x file:///C:/Users/me/zzsecret"]'), noEmbeds).includes('zzsecret'));
// A code block of another language is left as it was typed.
assert.equal(cleanNote('```js\n%% kept\n```', noEmbeds), '```js\n%% kept\n```');
