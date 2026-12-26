// Random flowcharts in many ways of writing, and random edits on them, with a fixed seed. What an edit should do is kept
// apart, as plain lists of steps and lines, and compared with what the drawer reads from the new code; lines of code
// that have nothing to do with the edit must still be there as they were. And random words: a step shows what was typed.
import assert from 'node:assert/strict';
import { parse, render } from 'pele';
import { type Flow, type FlowEdit, type Shape, besideStep, connect, newFlow, nextStep, readFlow, removeLine, removeStep, setDirection, setLineWords, setShape, setStepWords } from './edit';
import { tidy } from './words';

/** How much is tried: `FUZZ=20 npm test` after a change of the rules (another seed: SEED=7). */
const MUCH = Number(process.env.FUZZ ?? 1);
let seed = Number(process.env.SEED ?? 20261226);
const rnd = (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ri = (n: number): number => Math.floor(rnd() * n);
const pick = <T>(l: readonly T[]): T => l[ri(l.length)];

// ------------------------------------------------------------ words

const BITS = ['a', 'B', ' ', '  ', '\n', '1', '1. ', '- ', '"', "'", '#', '#35;', '#quot;', '&', '&amp;', '<', '>', '<b>', '</b>', '<br>', '-->', '--', '==', '`', '``', '*', '**x**', '_', '~~', '[', ']', '(', ')', '{', '}', '|', ';', ':', ':::', '%', '%%', '%%{init: {}}%%', '\\', '\\n', '$', '$$', '$$x$$', 'fa:fa-car', '@', '@{', 'end', 'style: ', 'classDef x:', 'subgraph', '中文', '，', '。', '🙂', '\u00b6\u00df', '\ufb02\u00b0', '\t', '/', '=', '?', 'http://x.y/z?a=1&b=2#c', '```', '---', 'click A'];
/** What a drawing shows, line by line put together, without blanks (a long line is wrapped at them). */
const shown = (svg: string, id: string, what: 'node' | 'edge-label'): string => {
  const g = new RegExp(`<g class="pele-${what}[^"]*" data-id="${id}"[\\s\\S]*?</g>`).exec(svg)?.[0] ?? '';
  const names: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", '#39': "'", '#x27': "'" };
  assert.ok(!/font-(weight|style)=|text-decoration|<image|pele-icon/.test(g), `only words: ${g}`);
  return g.replace(/<[^>]*>/g, '').replace(/&([#\w]+);/g, (all, n: string) => names[n] ?? all).replace(/\s/g, '');
};
for (let round = 0; round < 400 * MUCH; round++) {
  const words = Array.from({ length: 1 + ri(7) }, () => pick(BITS)).join('');
  const start = newFlow(words), why = JSON.stringify({ round, words, code: start.code });
  let f = readFlow(start.code, parse);
  assert.ok(f, why);
  assert.deepEqual([f.steps[0].words, f.steps[0].formatted], [tidy(words), false], why);
  const r = setStepWords(readFlow('flowchart TD\n  A@{ shape: rect, label: "x" } -->|y| B', parse)!, 'A', words);
  assert.ok('code' in r || (r.no === 'same' && tidy(words) === 'x'), `${why} ${JSON.stringify(r)}`);
  f = readFlow('code' in r ? r.code : '', parse) ?? f;
  const r2 = f.lines.length ? setLineWords(f, 0, words) : { no: 'same' };
  assert.ok('code' in r2 || r2.no === 'same', `${why} ${JSON.stringify(r2)}`);
  const flat = words.replace(/\s/g, '');
  assert.equal(shown(render(start.code).svg, start.step, 'node'), flat, why);
  if ('code' in r2) {
    const { svg } = render(r2.code);
    assert.equal(shown(svg, 'A', 'node'), flat, `${why} ${r2.code}`);
    assert.equal(shown(svg, 'L_A_B_0', 'edge-label'), flat, `${why} ${r2.code}`);
  }
}

// ------------------------------------------------------------ edits

interface Plain { steps: Map<string, { words: string; shape: string; group: string }>; lines: { from: string; to: string; words: string; hidden: boolean }[] }
const group = (f: Flow, id: string): string => (f.facts.groups.find((g) => g.holds.has(id))?.fact.id as string | undefined) ?? '';
const plain = (f: Flow): Plain => ({
  steps: new Map(f.steps.map((s) => [s.id, { words: s.words, shape: s.shape, group: group(f, s.id) }])),
  lines: f.lines.map(({ from, to, words, hidden }) => ({ from, to, words, hidden })),
});
const sorted = (p: Plain): unknown => ({ steps: [...p.steps].sort(([a], [b]) => (a < b ? -1 : 1)), lines: p.lines });

const NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'step1', 'x', 'o2', '开始', 'my-step', 'n_3', 'v', 'Send'];
const DRESS = ['', '', '', '[Plain words]', '["Quoted (words)"]', '{Ok?}', '([Done])', '(Round)', '((Circle))', '[(Store)]', '[[Sub]]', '[/Lean/]', '[\\Trap/]', '{{Six}}', '>Flag]', '(((Twice)))', '["two<br>lines"]', '["`md`"]', '["two\n   lines"]', '@{ shape: diam }', '@{ shape: doc, label: "Data; words" }', '[Both]@{ shape: circle }'];
const ARROWS = ['-->', '-->', '---', '-.->', '==>', '--x', '--o', '<-->', '---->', '-->|yes|', '-->|"a | b"|', '-- no -->', '-. maybe .->', '== sure ==>', '-- "q -- q" -->', '~~~'];
const GAP = [' ', ' ', ''];

function chart(): string {
  const eol = rnd() < 0.15 ? '; ' : '\n', out: string[] = [], names = NAMES.slice(0, 3 + ri(NAMES.length - 3));
  if (eol === '\n' && rnd() < 0.2) out.push('---', 'title: A title', '---');
  if (eol === '\n' && rnd() < 0.2) out.push('%%{init: {"theme": "base"}}%%');
  out.push(pick(['flowchart TD', 'flowchart LR', 'graph TB', 'graph RL', eol === '\n' ? 'flowchart' : 'graph LR']));
  let edges = 0, named = 0, groups = 0;
  const step = (name = pick(names)): string => `${name}${eol === '\n' ? pick(DRESS) : pick(DRESS).replace('\n', ' ')}${rnd() < 0.1 ? ':::big' : ''}`.replace(/(@\{[^}]*\})(:::big)/, '$2$1');
  const statement = (pad: string): void => {
    let s = '';
    // (One step twice in `A & A`: nobody writes it, and Mermaid reads the @{ } of the first after the second.)
    const more = (): number => {
      const all = new Set([pick(names)]);
      while (rnd() < 0.15) all.add(pick(names));
      if (s.endsWith('-') && /^[xo]/.test([...all][0])) s += ' '; // (`---x` is an arrow)
      s += [...all].map((n) => step(n)).join(' & ');
      return all.size;
    };
    let left = more();
    for (let n = ri(4); n > 0; n--) {
      // (`x-- no -->` at the start of a line is an arrow out of the line above.)
      const gap = /(^|\s)x$/.test(s) ? ' ' : pick(GAP), name = rnd() < 0.08 ? `e${named++}@` : '';
      s += `${name ? ' ' : gap}${name}${pick(ARROWS)}${gap}`;
      const right = more();
      edges += left * right;
      left = right;
    }
    out.push(pad + s);
  };
  const block = (pad: string, deep: number): void => {
    for (let n = 1 + ri(4); n > 0; n--) {
      const r = rnd();
      if (deep < 2 && r < 0.15) {
        out.push(`${pad}subgraph ${pick([`g${groups}`, `g${groups} [Group ${groups}]`, `"Group ${groups}"`, `Many words ${groups}`])}`);
        groups++;
        if (rnd() < 0.3 && eol === '\n') out.push(`${pad}  direction LR`);
        block(`${pad}  `, deep + 1);
        out.push(`${pad}end`);
      } else if (r < 0.22 && eol === '\n') out.push(pick(['', `${pad}%% a note ${out.length}`, `   %% --> [ " ${out.length}`]));
      else statement(pad);
    }
  };
  block('  ', 0);
  if (rnd() < 0.4) block('  ', 0);
  if (rnd() < 0.3) out.push('  classDef big font-size:20px,color:#f00');
  for (let n = ri(3); n > 0; n--) out.push(pick([`  style ${pick(names)} fill:#f9f,stroke-width:2px`, `  class ${pick(names)},${pick(names)} big`, `  click ${pick(names)} "https://example.org/a;b" "Tip"`]));
  if (edges && rnd() < 0.4) out.push(`  linkStyle ${[...new Set([ri(edges), ri(edges)])].join()} stroke:red`);
  if (edges && rnd() < 0.2) out.push('  linkStyle default stroke:blue');
  if (named && rnd() < 0.5) out.push('  e0@{ animate: true }');
  // (All on one line, Mermaid itself takes the ; after a style with a # away.)
  return out.map((l) => (eol === '\n' ? l : l.replace(/^(\s*(?:style|classDef) .*)#f\w+/, '$1red'))).join(eol) + (rnd() < 0.2 ? '\n' : '');
}

let read = 0, edited = 0;
for (let round = 0; round < 500 * MUCH; round++) {
  let code = chart();
  let f = readFlow(code, parse);
  if (!f) {
    // Not every random chart is right Mermaid; one the drawer can draw should be one that can be clicked in.
    let right = true;
    try { parse(code); } catch { right = false; }
    assert.ok(!right, `round ${round}: drawn but not read\n${code}`);
    continue;
  }
  read++;
  for (let n = 0; n < 6 && f.steps.length; n++) {
    const was: Plain = plain(f), id: string = pick(f.steps).id, index = ri(f.lines.length), words = pick(['', 'New words', 'Say "hi" #1', '好的']);
    const shape: Shape = pick(['step', 'decision', 'end'] as const);
    const what = pick(['next', 'beside', 'connect', 'words', 'shape', 'line', 'cut', 'remove', 'remove', 'turn'] as const);
    let r: FlowEdit, touched: string[] = [id];
    if (what === 'next') r = nextStep(f, id, words, shape);
    else if (what === 'beside') r = besideStep(f, id, words, shape);
    else if (what === 'connect') { const to = pick(f.steps).id; r = connect(f, id, to); touched = []; if ('code' in r) was.lines.push({ from: id, to, words: '?', hidden: false }); }
    else if (what === 'words') { r = setStepWords(f, id, words); was.steps.get(id)!.words = words; }
    else if (what === 'shape') { r = setShape(f, id, shape); was.steps.get(id)!.shape = shape; }
    else if (what === 'line' || what === 'cut') {
      if (!f.lines.length) continue;
      const l = was.lines[index];
      touched = [l.from, l.to];
      if (what === 'line') { r = setLineWords(f, index, words); l.words = words; } else { r = removeLine(f, index); was.lines.splice(index, 1); }
    } else if (what === 'turn') { r = setDirection(f, pick(['LR', 'TD', 'RL', 'BT'] as const)); touched = []; }
    else {
      r = removeStep(f, id);
      const into = was.lines.filter((l) => l.to === id && !l.hidden), out = was.lines.filter((l) => l.from === id && !l.hidden);
      was.steps.delete(id);
      was.lines = was.lines.filter((l) => l.from !== id && l.to !== id);
      if (into.length === 1 && out.length === 1 && into[0] !== out[0] && into[0].from !== out[0].to) {
        const join = { from: into[0].from, to: out[0].to, words: into[0].words || out[0].words, hidden: false };
        if (!was.lines.some((l) => l.from === join.from && l.to === join.to && l.words === join.words && !l.hidden)) was.lines.push(join);
        touched.push(join.from, join.to);
      }
    }
    const why = `round ${round}, ${what} ${id} ${index} ${JSON.stringify(words)} ${shape}\n${code}\n=>\n${'code' in r ? r.code : r.no}`;
    if ('no' in r) {
      // (The one edit left to the code: a line with a name or colour of its own that would have to leave its group.)
      if (!(what === 'remove' && /subgraph/.test(code) && /e\d@|linkStyle \d/.test(code))) assert.notEqual(r.no, 'code', why);
      continue;
    }
    const g: Flow | null = readFlow(r.code, parse);
    assert.ok(g, why);
    const now = plain(g);
    if (what === 'next' || what === 'beside') {
      const l = g.lines[r.line!], added = now.steps.get(r.step!);
      assert.deepEqual(added, { words, shape, group: was.steps.get(id)!.group }, why);
      assert.equal(l.to, r.step, why);
      if (what === 'next') assert.equal(l.from, id, why); else assert.ok(was.lines.some((x) => x.from === l.from && x.to === id), why);
      now.steps.delete(r.step!);
      now.lines.splice(r.line!, 1);
      touched = [];
    }
    if (what === 'connect') was.lines[was.lines.length - 1].words = now.lines[now.lines.length - 1].words;
    if (what === 'remove') for (const p of [was, now]) p.lines.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    assert.deepEqual(sorted(now), sorted(was), why);
    // Comments, blank lines and whatever has nothing to do with it are as they were, and in the same order.
    // (A label with a line break in it is one line here.)
    const whole = (c: string): string[] => c.trimEnd().replace(/"two\n\s*lines"/g, '"two lines"').split('\n');
    const kept = whole(r.code);
    let at = 0;
    for (const line of whole(code)) {
      if (!/^\s*(%%|$|---|title|direction|subgraph|end|classDef)/.test(line) && (touched.some((t) => line.includes(t)) || /linkStyle|flowchart|graph|;/.test(line) || /^ {2,}e\d@/.test(line))) continue;
      const i = kept.indexOf(line, at);
      if (i < 0 && line === '') continue; // (at the end)
      assert.ok(i >= 0, `${why}\nlost: ${line}`);
      at = i + 1;
    }
    edited++;
    code = r.code;
    f = g;
  }
}
assert.ok(read > 400 * MUCH && edited > 1500 * MUCH, `enough was tried: ${read} charts, ${edited} edits`);
