// A diagram's code in a clean copy (src/share/diagram.ts): the real drawer reads the code before and after, and what it
// does not show is gone. Run with `npm test`.

import assert from 'node:assert/strict';
import { parse } from 'pele';
import { cleanDiagram } from './diagram';
import { cleanNote, cleanTitle } from './text';

/** What the drawer reads in [code], or null when it cannot. Left out: what is said for screen readers and where a click goes, which are not drawn. */
function read(code: string): string | null {
  try {
    return JSON.stringify(parse(code), (k, v: unknown) => (['accTitle', 'accDescr', 'links', 'link', 'linkTarget', 'tooltips', 'tooltip', 'callback', 'haveCallback', 'haveClickEvents', 'clickEvents', 'properties', 'details', 'config'].includes(k) ? undefined : v instanceof Map || v instanceof Set ? [...v] : typeof v === 'function' ? undefined : typeof v === 'string' ? v.trim() : v)).split('"clickable"').join(''); // (the mark of a step that could be clicked)
  } catch { return null; }
}

const SECRET = 'zzsecret';
const KINDS: Record<string, string> = {
  flowchart: 'flowchart LR\n  A[Start] --> B{Is 50 %% right?}\n  subgraph s [T]\n  C((c))\n  end\n  style C fill:#ff0000',
  sequence: 'sequenceDiagram\n  participant A as Al\n  A->>B: hi #35; there\n  Note over A: n\n  rect rgb(240, 240, 240)\n  B->>A: yo\n  end',
  class: 'classDiagram\n  class A {\n    #int x\n  }\n  A <|-- B : rel',
  state: 'stateDiagram-v2\n  [*] --> A\n  A --> B : go\n  classDef hot fill:#f00\n  note right of A : hello',
  er: 'erDiagram\n  A ||--o{ B : has\n  A {\n  string n "c"\n  }',
  gantt: 'gantt\n  dateFormat YYYY-MM-DD\n  title G\n  section S\n  T :a1, 2026-01-01, 3d',
  pie: 'pie title P\n  "a # b" : 5\n  "c %% d" : 6',
  journey: 'journey\n  title J\n  section S\n  do: 5: Me',
  timeline: 'timeline\n  title T\n  2001 : thing',
  mindmap: 'mindmap\n  root((r %% x))\n    a',
  git: 'gitGraph\n  commit\n  branch dev\n  commit id: "x"',
  quadrant: 'quadrantChart\n  title Q\n  x-axis L --> H\n  P: [0.3, 0.6]',
  requirement: 'requirementDiagram\n  requirement r {\n  id: 1\n  text: t\n  }',
  c4: 'C4Context\n  title C\n  Person(a, "A", "d")',
  xy: 'xychart-beta\n  title X\n  x-axis [a, b]\n  bar [1, 2]',
  block: 'block-beta\n  columns 2\n  a["x"] b',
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
  assert.equal(cleanDiagram(code), code, `${kind}: nothing is hidden in it, so nothing changes`);
  const lines = code.split('\n');
  const tries: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    for (const mark of ['%%', '#', '//']) {
      tries.push(lines.map((l, j) => (j === i ? `${l} ${mark} ${SECRET}` : l)).join('\n'));
      tries.push(lines.map((l, j) => (j === i ? `${l}${mark}${SECRET}` : l)).join('\n'));
      tries.push([...lines.slice(0, i + 1), `  ${mark} ${SECRET}`, ...lines.slice(i + 1)].join('\n'));
    }
  }
  for (const before of tries) {
    const was = read(before);
    if (was === null || was.includes(SECRET)) continue; // (the code shows, or the words are drawn: nothing is hidden)
    hidden++;
    const after = cleanDiagram(before);
    assert.ok(!after.includes(SECRET), `${kind}: a comment goes: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
    assert.equal(read(after), was, `${kind}: and the drawing is the same: ${JSON.stringify(after)}`);
  }
}
assert.ok(hidden > 250, `the drawer hid comments to be found (${hidden})`);

// ---- what is said about a click, a link or for screen readers
const same = (before: string, after: string): void => {
  assert.equal(cleanDiagram(before), after, JSON.stringify(before));
  assert.equal(read(after), read(before), `the same drawing: ${JSON.stringify(after)}`);
};
same('flowchart LR\n  A --> B\n  click A "https://example.com/zzsecret" "zzsecret"\n  click B call zzsecret()', 'flowchart LR\n  A --> B');
same('flowchart LR\n  A --> B; click A href "https://zzsecret" _blank; B --> C', 'flowchart LR\n  A --> B; B --> C');
same('flowchart LR\n  A["x; click here"] --> click2', 'flowchart LR\n  A["x; click here"] --> click2');
same('flowchart LR\n  accTitle: zzsecret\n  accDescr {\n    zzsecret\n  }\n  A --> B', 'flowchart LR\n  A --> B');
same('gantt\n  title G\n  section S\n  T :a1, 2026-01-01, 3d\n  click a1 href "https://zzsecret"', 'gantt\n  title G\n  section S\n  T :a1, 2026-01-01, 3d');
assert.equal(cleanDiagram('classDiagram\n  class A\n  link A "https://zzsecret" "tip"\n  callback A "zzsecret"\n  click A href "https://zzsecret"'), 'classDiagram\n  class A'); // (the drawer marks a clicked class in several places)
same('sequenceDiagram\n  A->>B: hi\n  link A: Dash @ https://zzsecret\n  links B: {"Wiki": "https://zzsecret"}\n  properties A: {"class": "zzsecret"}', 'sequenceDiagram\n  A->>B: hi');
same('sequenceDiagram\n  link->>B: hi\n  link -->> B: yo', 'sequenceDiagram\n  link->>B: hi\n  link -->> B: yo');
same('C4Context\n  Person(a, "A", "d", $link="https://zzsecret")', 'C4Context\n  Person(a, "A", "d")');

// ---- settings stay (they change what is drawn), other blocks and front matter keys go
same('%%{init: {"theme":"dark"}}%%\nflowchart LR\n  A --> B', '%%{init: {"theme":"dark"}}%%\nflowchart LR\n  A --> B');
same('%%{ zzsecret }%%\nflowchart LR\n  A --> B', '\nflowchart LR\n  A --> B');
same('---\ntitle: T # zzsecret\n# zzsecret\nauthor: zzsecret\nconfig:\n  theme: dark\n---\nflowchart LR\n  A --> B', '---\ntitle: T\nconfig:\n  theme: dark\n---\nflowchart LR\n  A --> B');
same('---\nnotes: zzsecret\n---\nflowchart LR\n  A --> B', 'flowchart LR\n  A --> B');

// ---- in a note and in a title; a step's [[shape]] keeps its words, and no address of this device goes
const noEmbeds = (): string => 'x';
const block = (code: string): string => `\`\`\`mermaid\n${code}\n\`\`\``;
const given = block('flowchart LR\n  %% zzsecret\n  A[[CI/CD]] --> B["see [[Private/Diary]]"]\n  click A "https://zzsecret"');
const wanted = block('flowchart LR\n  A[[CI/CD]] --> B["see [[Diary]]"]');
assert.equal(cleanNote(`before\n\n${given}\nafter`, noEmbeds), `before\n\n${wanted}\nafter`);
assert.ok(!cleanTitle(`Plan\n${given}`, noEmbeds).includes('zzsecret'), 'in a title too');
assert.ok(!cleanNote('```mermaid {x}\nflowchart LR\n  %% zzsecret\n  A --> B\n```', noEmbeds).includes('zzsecret'));
assert.ok(!cleanNote(block('flowchart LR\n  A["C:/x file:///C:/Users/me/zzsecret"]'), noEmbeds).includes('zzsecret'));
// A code block of another language is left as it was typed.
assert.equal(cleanNote('```js\n%% kept\n```', noEmbeds), '```js\n%% kept\n```');

// ---- found by the review of M6
const shared = (code: string): string => cleanNote(block(code), noEmbeds);
const gone = (code: string, what: string): void => assert.ok(!shared(code).includes(SECRET), `${what}: ${JSON.stringify(shared(code))}`);
// (A folder's name goes out of a label, also with a letter right before the link, as in Chinese.)
gone('flowchart LR\n  A["参见[[zzsecret/日记]]"]', 'a link in quotes');
gone('flowchart LR\n  A[see[[zzsecret/Diary]]]', 'a link in a shape');
gone('flowchart LR\n  A -->|see[[zzsecret/Diary]]| B', 'a link on a line');
gone('flowchart LR\n  A -- see[[zzsecret/Diary]] --> B', 'a link among the words of a line');
gone('sequenceDiagram\n  A->>B: see[[zzsecret/Diary]]', 'a link in a message');
assert.ok(shared('flowchart LR\n  A[[CI/CD]] --> B[[in/out]]; C & D[[a/b]]').includes('A[[CI/CD]] --> B[[in/out]]; C & D[[a/b]]'));
// A tooltip over two lines goes whole.
same('flowchart LR\n  A --> B\n  click A "https://x.example.com" "tip\nzzsecret"', 'flowchart LR\n  A --> B');
// A quote or a bracket with no pair is words: what follows it is still found.
gone('sequenceDiagram\n  A->>B: 6" pipe # zzsecret', 'after a quote');
gone('sequenceDiagram\n  A->>B: sad :( ; link A: D @ https://zzsecret', 'after a bracket');
gone('sequenceDiagram\n  A->>B: "a # zzsecret"', 'quotes are no strings in a message');
gone('gantt\n  title 6" pipe %% zzsecret\n  section S\n  T :a1, 2026-01-01, 3d', 'after a quote in a title');
gone('sequenceDiagram\n  A->>B: hi\n  links B: {"a;b": "https://zzsecret"}', 'a ; inside a list of links');
// Words that only look like what is left out stay, and the drawing with them.
const stays = (code: string): void => { assert.notEqual(read(code), null, code); same(code, code); };
stays('flowchart LR\n  A -->|go; click here| B');
stays('flowchart LR\n  A["x; accTitle: y"] --> B');
stays('flowchart LR\n  A["one\ntwo; click here"] --> B');
stays("---\ntitle: 'a # b'\n---\nflowchart LR\n  A --> B");
same("---\ntitle: 'a # b' # zzsecret\n---\nflowchart LR\n  A --> B", "---\ntitle: 'a # b'\n---\nflowchart LR\n  A --> B");
stays('flowchart LR\n  A -- yes; click here --> B');
gone('stateDiagram-v2\n  A --> B : 6" %%; " # zzsecret', 'quotes among the words of a state');
gone('flowchart LR\n  A[6" pipe] --> B\n  click A "https://zzsecret"', 'a click under a label with one quote');
gone('flowchart LR\n  A -->|";)|"| B\n  click A "https://zzsecret"', 'a click under a bar among quotes');
stays('mindmap\n  root((r))\n    accTitle: shown');
// A C4 link given by its place, not its name.
gone('C4Context\n  Person(a, "A", "d", "s", "t", "https://zzsecret")', 'a link by place');
