import assert from 'node:assert/strict';
import { parse, render } from 'pele';
import { mergeLines } from '../../store/linemerge';
import { type Flow, type FlowEdit, besideStep, connect, newFlow, nextStep, readFlow, removeLine, removeStep, setDirection, setLineWords, setShape, setStepWords } from './edit';

const flow = (code: string): Flow => { const f = readFlow(code, parse); assert.ok(f, `not read: ${code}`); return f; };
const done = (r: FlowEdit): { code: string; step?: string; line?: number } => { assert.ok('code' in r, `refused: ${JSON.stringify(r)}`); return r; };
/** The new code, with the new step's random name as NEW. */
const code = (r: FlowEdit): string => { const d = done(r); return d.step ? d.code.split(d.step).join('NEW') : d.code; };
const lines = (...l: string[]): string => l.join('\n');
const no = (r: FlowEdit): string => ('no' in r ? r.no : `changed: ${r.code}`);

// ------------------------------------------------------------ what is read

const BASE = lines('flowchart TD', '  A["Draft"] --> B{Approved?}', '  B -->|Yes| C([Done])', '  B -- No --> D', '  D --> B');
{
  const f = flow(BASE);
  assert.equal(f.direction, 'TD');
  assert.deepEqual(f.steps.map((s) => [s.id, s.words, s.shape]), [['A', 'Draft', 'step'], ['B', 'Approved?', 'decision'], ['C', 'Done', 'end'], ['D', 'D', 'step']]);
  assert.deepEqual(f.lines.map((l) => [l.from, l.to, l.words, l.id]), [['A', 'B', '', 'L_A_B_0'], ['B', 'C', 'Yes', 'L_B_C_0'], ['B', 'D', 'No', 'L_B_D_0'], ['D', 'B', '', 'L_D_B_0']]);
  // The drawing calls steps and lines what they are called here: that is how a press finds them.
  const { svg } = render(BASE);
  for (const x of [...f.steps, ...f.lines]) assert.ok(svg.includes(`data-id="${x.id}"`), x.id);
}
assert.equal(flow('graph').direction, 'TD');
assert.equal(flow('flowchart RL\n A').direction, 'RL');
for (const other of ['', 'sequenceDiagram\n A->>B: hi', 'flowchart TD\n A[', 'flowchart TD\n subgraph g\n A', 'words', 'flowchart TD\n A --> B\n linkStyle 7 stroke:red']) assert.equal(readFlow(other, parse), null, other);

// ------------------------------------------------------------ adding

{
  const first = newFlow();
  assert.equal(first.code.replace(first.step, 'NEW'), 'flowchart TD\n  NEW[" "]');
  assert.match(first.step, /^s[a-z0-9]{5}$/);
  assert.deepEqual(flow(first.code).steps.map((s) => [s.words, s.shape]), [['', 'step']]);
  assert.equal(code(setStepWords(flow(first.code), first.step, 'Start')).replace(first.step, 'NEW'), 'flowchart TD\n  NEW["Start"]');
}
assert.equal(code(nextStep(flow(BASE), 'C')), `${BASE}\n  C --> NEW[" "]`);
assert.equal(code(nextStep(flow(BASE), 'C', 'Go "home"', 'end')), `${BASE}\n  C --> NEW(["Go #quot;home#quot;"])`);
assert.equal(code(nextStep(flow(`${BASE}\n\n`), 'C')), `${BASE}\n  C --> NEW[" "]\n\n`);
assert.equal(code(nextStep(flow('graph LR;A-->B'), 'B')), 'graph LR;A-->B\nB --> NEW[" "]');
assert.equal(code(nextStep(flow('flowchart TD\n  A'), 'A')), 'flowchart TD\n  A\n  A --> NEW[" "]');
// Out of a decision: Yes, No, then nothing by itself.
{
  let f = flow('flowchart TD\n  A{"Ok?"}');
  for (const says of ['Yes', 'No', '']) { const r = done(nextStep(f, 'A')); f = flow(r.code); assert.equal(f.lines[r.line!].words, says); }
  const second = (first: string): string => { const g = flow(`flowchart TD\n  A{"Ok?"} -->|${first}| B`), r = done(nextStep(g, 'A')); return flow(r.code).lines[r.line!].words; };
  assert.equal(second('No'), 'Yes');
  assert.equal(second('是'), '否');
  assert.equal(second('Paid'), '', 'answers of its own');
}
assert.equal(done(nextStep(flow('flowchart TD\n  A{x} -->|constructor| B'), 'A')).line, 1);
// Enter: another way out of the step before.
assert.equal(code(besideStep(flow(BASE), 'C')), `${BASE}\n  B --> NEW[" "]`);
assert.equal(code(besideStep(flow(BASE), 'B')), `${BASE}\n  A --> NEW[" "]`);
assert.equal(no(besideStep(flow(BASE), 'A')), 'same', 'nothing before it');
assert.equal(no(besideStep(flow('flowchart TD\n A --> A'), 'A')), 'same');
assert.equal(no(nextStep(flow(BASE), 'nobody')), 'code');

// Lines between steps.
assert.equal(code(connect(flow(BASE), 'D', 'C')), `${BASE}\n  D --> C`);
assert.equal(no(connect(flow(BASE), 'A', 'B')), 'same');
assert.equal(no(connect(flow(BASE), 'A', 'A')), 'same');

// ------------------------------------------------------------ groups, styles, comments

const RICH = lines(
  '---', 'title: Plan', '---', '%% why we do this', 'flowchart LR', '', '    A[Start] --> B & C', '    subgraph work [The work]', '        direction TB', '        %% inside',
  '        B(Write) --> E[/Read/]', '        E e1@==> F', '    end', '    C --> work', '    C --> G', '    F -.-> G:::big', '',
  '    linkStyle 0,2 stroke:red', '    linkStyle 6 stroke:blue', '    linkStyle default fill:none', '    style A fill:#f9f,stroke:#333', '    classDef big font-size:20px;', '    class A,F big', '    e1@{ animate: true }', '    click A "https://example.org" "Go"',
);
const swap = (from: string, to: string, all = RICH): string => { assert.ok(all.includes(from), from); return all.replace(from, to); };
{
  const f = flow(RICH);
  assert.deepEqual(f.steps.map((s) => s.id).sort(), ['A', 'B', 'C', 'E', 'F', 'G'], 'a group is no step');
  assert.equal(f.steps.find((s) => s.id === 'E')!.shape, 'other');
  // A step after one in a group goes into it, and linkStyle still means the same lines.
  assert.equal(code(nextStep(f, 'F')), swap('    end', '        F --> NEW[" "]\n    end').replace('linkStyle 6', 'linkStyle 7'));
  assert.equal(code(nextStep(f, 'G')), `${RICH}\n    G --> NEW[" "]`);
  // Beside one in a group, after one outside it: the step in the group, the line outside.
  assert.equal(code(besideStep(f, 'B')), `${swap('    end', '        NEW[" "]\n    end')}\n    A --> NEW`);
  assert.ok(flow(done(besideStep(f, 'B')).code).facts.groups[0].holds.has('B'));

  assert.equal(code(setStepWords(f, 'A', 'Begin')), swap('A[Start]', 'A["Begin"]'));
  assert.equal(code(setStepWords(f, 'C', 'See')), swap('B & C', 'B & C["See"]'));
  assert.equal(code(setStepWords(f, 'G', 'End')), swap('G\n    F', 'G["End"]\n    F'));
  assert.equal(code(setShape(f, 'B', 'decision')), swap('B(Write)', 'B{Write}'));
  assert.equal(code(setShape(f, 'C', 'end')), swap('B & C', 'B & C(["C"])'));
  assert.equal(code(setShape(f, 'E', 'step')), swap('E[/Read/]', 'E[Read]'));
  assert.equal(no(setShape(f, 'A', 'step')), 'same');
  assert.equal(code(setDirection(f, 'TD')), swap('flowchart LR', 'flowchart TD'));
  assert.equal(code(setDirection(flow('graph\n A'), 'LR')), 'graph LR\n A');

  // Words on one of two lines written as one: they become two lines of code.
  assert.equal(code(setLineWords(f, 1, 'also')), swap('A[Start] --> B & C', 'A[Start] --> B\n    A -->|"also"| C'));
  assert.equal(code(setLineWords(f, 3, 'x')), swap('e1@==> F', 'e1@==>|"x"| F'));

  assert.equal(code(removeLine(f, 0)), swap('A[Start] --> B & C', 'A[Start] --> C').replace('linkStyle 0,2', 'linkStyle 1').replace('linkStyle 6', 'linkStyle 5'));
  // e1 goes with all that is said about it, or it would come back as a step. F stays in its group.
  assert.equal(code(removeLine(f, 3)), swap('        E e1@==> F', '        F').replace('linkStyle 6', 'linkStyle 5').replace('    e1@{ animate: true }\n', ''));
  assert.equal(code(removeLine(f, 6)), swap('    F -.-> G:::big', '    G:::big').replace('    linkStyle 6 stroke:blue\n', ''));

  // A step goes with its style, class and link. (One before it, one after it: they are joined.)
  assert.equal(code(removeStep(f, 'A')), swap('    A[Start] --> B & C\n', '').replace('0,2', '0').replace('linkStyle 6', 'linkStyle 4').replace('    style A fill:#f9f,stroke:#333\n', '').replace('class A,F', 'class F').replace('\n    click A "https://example.org" "Go"', ''));
  // E is in the group and G is not, so they are joined by a new line outside: the name and colour of the old one cannot go along.
  assert.equal(no(removeStep(f, 'F')), 'code');
  assert.equal(no(removeStep(flow('flowchart TD\n  subgraph g\n    A --> B\n  end\n  B --> C\n  linkStyle 0 stroke:red'), 'B')), 'code');
  assert.equal(code(removeStep(flow('flowchart TD\n  subgraph g\n    A ==> B\n  end\n  B --> C\n  linkStyle 1 stroke:red'), 'B')), 'flowchart TD\n  subgraph g\n    A\n  end\n  A ==> C');
  const calm = RICH.replace('e1@==>', '==>').replace('    e1@{ animate: true }\n', '');
  assert.equal(code(removeStep(flow(calm), 'F')), swap('        E ==> F\n', '', calm).replace('    F -.-> G:::big\n', '    G:::big\n').replace('class A,F', 'class A').replace('    linkStyle 6 stroke:blue\n', '').concat('\n    E ==> G'));
}

// ------------------------------------------------------------ taking away

const CHAIN = 'flowchart TD\n  A[One] --> B[Two] -->|then| C[Three] --> D';
assert.equal(code(removeLine(flow(CHAIN), 1)), 'flowchart TD\n  A[One] --> B[Two]\n  C[Three] --> D');
assert.equal(code(removeStep(flow(CHAIN), 'B')), 'flowchart TD\n  A[One] -->|then| C[Three]\n  C --> D', 'the words stay on the line');
assert.equal(code(removeStep(flow(CHAIN), 'D')), 'flowchart TD\n  A[One] --> B[Two]\n  B -->|then| C[Three]');
assert.equal(code(removeStep(flow(CHAIN), 'A')), 'flowchart TD\n  B[Two] -->|then| C[Three]\n  C --> D');
assert.equal(code(removeStep(flow('flowchart TD\n  A --> B\n  B --> C'), 'B')), 'flowchart TD\n  A --> C');
assert.equal(code(removeStep(flow('flowchart TD\n  A{x} -->|Yes| B\n  B -->|next| C'), 'B')), 'flowchart TD\n  A{x} -->|Yes| C');
assert.equal(code(removeStep(flow('flowchart TD\n  A --> B\n  B --> C\n  A --> C'), 'B')), 'flowchart TD\n  A --> C', 'joined already');
assert.equal(code(removeStep(flow('flowchart TD\n  A --> B\n  B --> A'), 'B')), 'flowchart TD\n  A');
assert.equal(code(removeStep(flow('flowchart TD\n  A --> B\n  B --> C\n  B --> D'), 'B')), 'flowchart TD\n  A\n  C\n  D', 'two after it: not joined');
assert.equal(code(removeStep(flow('flowchart TD\n  A'), 'A')), 'flowchart TD');
assert.equal(code(removeStep(flow('graph LR; A-->B; B-->C; C-->D'), 'D')), 'graph LR; A-->B; B-->C;');
assert.equal(code(removeLine(flow('flowchart TD\n  A --> B\n  B --> C'), 1)), 'flowchart TD\n  A --> B\n  C');

// A class counts only for steps named above it: the name stays there.
assert.equal(code(removeLine(flow('flowchart TD\n  A --> B\n  class A big\n  A --> C'), 0)), 'flowchart TD\n  A\n  B\n  class A big\n  A --> C');

// A line that is not drawn (~~~ only places steps) is no line to whoever clicks.
{
  const f = flow('flowchart TD\n  A{x} ~~~ B\n  B --> C');
  assert.deepEqual(f.lines.map((l) => l.hidden), [true, false]);
  assert.equal(code(connect(f, 'A', 'B')), 'flowchart TD\n  A{x} ~~~ B\n  B --> C\n  A -->|"Yes"| B');
  assert.equal(code(nextStep(f, 'A')), 'flowchart TD\n  A{x} ~~~ B\n  B --> C\n  A -->|"Yes"| NEW[" "]');
  assert.equal(no(besideStep(f, 'B')), 'same');
  assert.equal(code(removeStep(f, 'B')), 'flowchart TD\n  A{x}\n  C');
  assert.equal(code(removeStep(flow('flowchart TD\n  A --> B --> C\n  B ~~~ D\n  A ~~~ C'), 'B')), 'flowchart TD\n  A --> C\n  D\n  A ~~~ C');
}

// Words of a line, however it is written.
const words = (l: string, w: string): string => code(setLineWords(flow(`flowchart TD\n  ${l}`), 0, w)).slice(15);
assert.equal(words('A --> B', 'Yes'), 'A -->|"Yes"| B');
assert.equal(words('A-->B', 'Yes'), 'A-->|"Yes"|B');
assert.equal(words('A -->|No| B', 'Yes'), 'A -->|"Yes"| B');
assert.equal(words('A -->|No| B', ''), 'A --> B');
assert.equal(words('A -- No --> B', 'Yes'), 'A -- "Yes" --> B');
assert.equal(words('A <-- No --> B', ''), 'A <--> B');
assert.equal(words('A -. No .-> B', ''), 'A -.-> B');
assert.equal(words('A == No ==> B', ''), 'A ==> B');

// Words in @{ }.
const DATA = 'flowchart TD\n  A@{ shape: diam, label: "Ok, then?" } --> B@{ shape: doc }';
assert.equal(code(setStepWords(flow(DATA), 'A', '*Fine*: 1')), DATA.replace('Ok, then?', '#42;Fine#42;: 1'));
assert.equal(code(setStepWords(flow(DATA), 'B', 'Paper')), DATA.replace('B@', 'B["Paper"]@'));
assert.equal(code(setShape(flow(DATA), 'A', 'step')), DATA.replace('diam', 'rect'));
assert.equal(code(setShape(flow(DATA), 'B', 'end')), DATA.replace('doc', 'stadium'));

// Words that hold more than words are not typed over.
for (const label of ['"<b>Bold</b> one"', '"`**Bold** one`"', '"fa:fa-car Car"', '"$$x^2$$"']) {
  const f = flow(`flowchart TD\n  A[${label}] -->|${label}| B`);
  assert.equal(no(setStepWords(f, 'A', 'x')), 'formatted', label);
  assert.equal(no(setLineWords(f, 0, 'x')), 'formatted', label);
}
assert.deepEqual(flow('flowchart TD\n  A["one<br/>two &amp; #35;3 #9829;"]').steps[0].words, 'one\ntwo & #3 ♥');
assert.deepEqual(flow('flowchart TD\n  A["a &rarr; b"]').steps[0], { id: 'A', shape: 'step', words: 'a → b', formatted: false });
assert.equal(no(setStepWords(flow('flowchart TD\n  A["a &Omega; b"]'), 'A', 'x')), 'formatted', 'a character by a name not known here');
assert.equal(code(setStepWords(flow('flowchart TD\n  A["`plain`"]'), 'A', 'x')), 'flowchart TD\n  A["x"]');
// A comment in the middle of what would be written again: left to the code.
assert.equal(no(removeLine(flow('flowchart TD\n  A -->\n %% why\n  B --> C'), 0)), 'code');

// ------------------------------------------------------------ two devices

{
  // Both add a step (from the same step too): both are there after the merge of the two texts, each with its line.
  for (const [start, a, b] of [[BASE, 'C', 'D'], [BASE, 'C', 'C'], [RICH, 'F', 'F']]) {
    const mine = done(nextStep(flow(start), a, 'Mine')), theirs = done(nextStep(flow(start), b, 'Theirs'));
    const merged = mergeLines(start, mine.code, theirs.code, 'mine');
    assert.equal(merged.lost, null);
    const f = flow(merged.text);
    for (const [r, from, w] of [[mine, a, 'Mine'], [theirs, b, 'Theirs']] as const) {
      assert.equal(f.steps.find((s) => s.id === r.step)?.words, w);
      assert.ok(f.lines.some((l) => l.from === from && l.to === r.step));
    }
  }
}
