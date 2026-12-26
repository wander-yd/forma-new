// The rules for changing a flowchart by clicking (docs/design/flowchart.md, M3): each takes the Mermaid code and gives
// the new code. Only the characters concerned change; everything else a person wrote (groups, colours, comments, blank
// lines) stays byte for byte. Nothing is trusted: the new code is read again by the drawer, and is given back only when
// it means the old diagram with exactly that change, or else the answer is that the code must be opened.
// New steps have random names and stand on a line of their own, so that steps added on two devices are both kept.

import { randomId } from '../../core/ids';
import { type Fact, type Facts, type FlowModel, type FlowParser, type Shape, factsOf, sameFacts, shapeOf } from './model';
import { type Edge, type Mention, type Scan, type Span, type Statement, scanFlow } from './scan';
import { labelOf, readLabel, tidy } from './words';

export type { FlowParser, Shape } from './model';

/** A step as shown. [formatted]: its words hold bold, an icon, … that typing over them would lose. */
export interface FlowStep { id: string; words: string; formatted: boolean; shape: Shape | 'other' }
/** A line. [id]: what the drawing calls it (data-id). [hidden]: `~~~`, which only places steps. Its number here is what the edits take. */
export interface FlowLine { id: string; from: string; to: string; words: string; formatted: boolean; hidden: boolean }
export type FlowDirection = 'LR' | 'TD' | 'RL' | 'BT';

/** A flowchart that can be changed by clicking. */
export interface Flow {
  code: string;
  direction: FlowDirection;
  steps: FlowStep[];
  lines: FlowLine[];
  /** For the edits. */
  scan: Scan;
  facts: Facts;
  parse: FlowParser;
}

/**
 * The code after an edit, and the step or line (its number) that is new. Or why there is none: 'same' there is nothing
 * to change; 'formatted' the words hold more than words; 'code' it cannot be done safely. For the last two, open the code.
 */
export type FlowEdit = { code: string; step?: string; line?: number } | { no: 'same' | 'formatted' | 'code' };

const NO = { same: { no: 'same' }, formatted: { no: 'formatted' }, code: { no: 'code' } } as const;
const BRACKETS: Record<Shape, [string, string]> = { step: ['[', ']'], decision: ['{', '}'], end: ['([', '])'] };
/** What a shape is called in @{ shape: … }. */
const NAMES: Record<Shape, string> = { step: 'rect', decision: 'diam', end: 'stadium' };

function read(code: string, parse: FlowParser): FlowModel | null {
  try {
    const m = parse(code) as FlowModel;
    return m.type === 'flowchart' && m.nodes instanceof Map && Array.isArray(m.edges) ? m : null;
  } catch { return null; }
}

/** [code] as a flowchart to click in; null: it is another diagram, wrong, or written in a way only the code can change. */
export function readFlow(code: string, parse: FlowParser): Flow | null {
  const scan = scanFlow(code), model = scan && read(code, parse);
  if (!scan || !model) return null;
  // Both readings must agree on every line, step and group, or an edit would touch the wrong place.
  if (scan.edges.length !== model.edges.length || scan.edges.some((e, i) => e.a.id !== model.edges[i].start || e.b.id !== model.edges[i].end)) return null;
  if (scan.blocks.length !== model.subgraphs.length) return null;
  const names = new Set(model.edges.filter((e) => e.isUserDefinedId).map((e) => e.id));
  if (scan.statements.some((s) => s.mentions.some((m) => !model.nodes.has(m.id) && !names.has(m.id)))) return null;
  const facts = factsOf(model);
  const way = model.direction === 'TB' || model.direction === undefined ? 'TD' : model.direction;
  return {
    code, scan, facts, parse,
    direction: way as FlowDirection,
    steps: [...model.nodes.values()].filter((n) => !facts.steps.get(n.id)!.group).map((n) => ({ id: n.id, shape: shapeOf(n), ...readLabel(n.text ?? '', n.labelType === 'markdown') })),
    lines: model.edges.map((e) => ({ id: e.id ?? '', from: e.start, to: e.end, hidden: e.stroke === 'invisible', ...readLabel(e.text, e.labelType === 'markdown') })),
  };
}

// ------------------------------------------------------------------------------------------------ writing

interface Change extends Span { text: string }

/** The code with [changes], or 'code' when that is not the old diagram with what [expect] does to its facts. */
function written(flow: Flow, changes: Change[], expect: (was: Facts, now: Facts) => boolean, more: { step?: string; line?: number } = {}): FlowEdit {
  const { code } = flow;
  let out = '', at = 0;
  for (const c of [...changes].sort((a, b) => a.from - b.from || a.to - b.to)) {
    // (Two lines that both go share the line break between them.)
    const from = c.text === '' ? Math.min(Math.max(c.from, at), c.to) : c.from;
    // (A change in a line that has a comment or a setting in its middle would lose it.)
    if (from < at || code.slice(from, c.to) !== flow.scan.plain.slice(from, c.to)) return NO.code;
    out += code.slice(at, from) + c.text;
    at = c.to;
  }
  out += code.slice(at);
  if (!/\n\s*$/.test(code)) out = out.trimEnd();
  if (out === code) return NO.same;
  const next = readFlow(out, flow.parse), before = read(code, flow.parse);
  if (!next || !before) return NO.code;
  const was = factsOf(before);
  return expect(was, next.facts) && sameFacts(was, next.facts) ? { code: out, ...more } : NO.code;
}

/** The whole line [at] is in. */
const lineAt = (code: string, at: number): string => code.slice(code.lastIndexOf('\n', at - 1) + 1).split('\n', 1)[0];

/** The blanks at the start of the line [at] is in. */
const indentAt = (code: string, at: number): string => /^[ \t]*/.exec(lineAt(code, at))![0];

/** Takes [s] out, with its whole line when nothing else is on it. */
function without(code: string, s: Span): Change {
  const start = code.lastIndexOf('\n', s.from - 1) + 1;
  let end = code.indexOf('\n', s.to);
  if (end < 0) end = code.length;
  if (code.slice(start, s.from).trim() !== '' || !/^\s*;?\s*$/.test(code.slice(s.to, end))) return { ...s, text: '' };
  // (The last line has no line break after it: the one before it goes.)
  return end < code.length ? { from: start, to: end + 1, text: '' } : { from: Math.max(0, start - 1), to: end, text: '' };
}

/** Is a change that puts lines in at [at] before or after line [index]? The number a line written there gets. */
const numberAt = (scan: Scan, at: number): number => scan.statements.filter((s) => s.from < at).reduce((n, s) => n + s.edges.length, 0);

/** [text] as a new line at the end of group [block] (-1: of the whole). */
function newLine(flow: Flow, block: number, text: string): Change {
  const { code, scan } = flow, last = scan.statements.filter((s) => s.block === block).pop();
  if (block < 0) {
    const end = code.trimEnd().length;
    return { from: end, to: end, text: `\n${last ? indentAt(code, last.from) : '  '}${text}` };
  }
  const { end, from } = scan.blocks[block], start = code.lastIndexOf('\n', end - 1) + 1;
  if (code.slice(start, end).trim() !== '') return { from: end, to: end, text: `${text}; ` };
  return { from: start, to: start, text: `${last ? indentAt(code, last.from) : `${indentAt(code, from)}  `}${text}\n` };
}

/** linkStyle counts the lines: its numbers after some are gone ([to] gives null) or moved. */
function renumbered(flow: Flow, to: (index: number) => number | null): Change[] {
  return flow.scan.linkStyles.flatMap((l) => {
    const old = flow.code.slice(l.numbers.from, l.numbers.to);
    const now = old.split(',').map((n) => to(Number(n))).filter((n) => n !== null).join();
    return now === old ? [] : now === '' ? [without(flow.code, l)] : [{ ...l.numbers, text: now }];
  });
}

/** The group a step is in, as its place in the scan; -1: in none. */
function blockOf(flow: Flow, id: string): number {
  const closing = flow.facts.groups.findIndex((g) => g.holds.has(id));
  return closing < 0 ? -1 : flow.scan.blocks.findIndex((b) => b.closing === closing);
}

/** What the drawer reads of a new line besides its ends and words is taken as it comes (a default look, say). */
function fresh(now: Facts, index: number, from: string, to: string, words: string): Fact | null {
  const l = now.lines[index];
  return l && l.start === from && l.end === to && saidIs(l, words) ? l : null;
}
/** Does a step or line show exactly [words]? */
function saidIs(f: Fact, words: string): boolean {
  const r = readLabel(f.text as string, f.markdown as boolean);
  return !r.formatted && r.words === tidy(words);
}

const arrowTo = (from: string, words: string, to: string): string => `${from} -->${tidy(words) ? `|"${labelOf(words, false, from)}"|` : ''} ${to}`;

// ------------------------------------------------------------------------------------------------ making

/** A name no step has, on this device or (as good as surely) another. */
function newName(code: string): string {
  for (;;) {
    const id = `s${randomId(5)}`;
    if (!code.includes(id)) return id;
  }
}

/** What a new step says until it is typed in. */
export const NEW_STEP = 'New step';

/** A flowchart of one step. */
export function newFlow(words = ''): { code: string; step: string } {
  const step = newName('');
  return { code: `flowchart TD\n  ${step}["${labelOf(words)}"]`, step };
}

const OTHER = new Map([['yes', 'No'], ['no', 'Yes'], ['是', '否'], ['否', '是']]);

/** What the next line out of [from] says by itself: Yes, then No, out of a decision; nothing out of any other step. */
function answer(flow: Flow, from: string): string {
  const out = flow.lines.filter((l) => l.from === from && !l.hidden);
  if (flow.steps.find((s) => s.id === from)?.shape !== 'decision' || out.length > 1) return '';
  return out.length === 0 ? 'Yes' : OTHER.get(out[0].words.toLowerCase()) ?? '';
}

/** Puts a new step after [from], in group [block]. */
function addAfter(flow: Flow, from: string, block: number, words: string, shape: Shape): FlowEdit {
  const { code, scan } = flow, id = newName(code), [open, close] = BRACKETS[shape], says = answer(flow, from);
  const step = `${id}${open}"${labelOf(words, false, from)}"${close}`;
  // A line written in a group takes both its steps into it: where the step before is not in this one, two lines.
  const together = block < 0 || blockOf(flow, from) === block;
  const line = newLine(flow, together ? block : -1, arrowTo(from, says, together ? step : id));
  const index = numberAt(scan, line.from);
  const holds = block < 0 ? -1 : scan.blocks[block].closing;
  return written(flow, [line, ...(together ? [] : [newLine(flow, block, step)]), ...renumbered(flow, (n) => (n >= index ? n + 1 : n))], (was, now) => {
    const made = now.steps.get(id), l = fresh(now, index, from, id, says);
    if (!made || !l || !saidIs(made, words)) return false;
    was.steps.set(id, made);
    was.lines.splice(index, 0, l);
    if (holds >= 0) was.groups[holds].holds.add(id);
    return true;
  }, { step: id, line: index });
}

const has = (flow: Flow, id: string): boolean => flow.steps.some((s) => s.id === id);

/** Tab: a new step after [from], in the same group. */
export function nextStep(flow: Flow, from: string, words = '', shape: Shape = 'step'): FlowEdit {
  return has(flow, from) ? addAfter(flow, from, blockOf(flow, from), words, shape) : NO.code;
}

/** Enter: one more way out of the step before [step]. A first step has none before it: 'same'. */
export function besideStep(flow: Flow, step: string, words = '', shape: Shape = 'step'): FlowEdit {
  const before = flow.lines.find((l) => l.to === step && l.from !== step && !l.hidden && has(flow, l.from));
  return before ? addAfter(flow, before.from, blockOf(flow, step), words, shape) : NO.same;
}

/** A line from [from] to [to]. There is one already, or it is the same step: 'same'. */
export function connect(flow: Flow, from: string, to: string): FlowEdit {
  if (!has(flow, from) || !has(flow, to)) return NO.code;
  if (from === to || flow.lines.some((l) => l.from === from && l.to === to && !l.hidden)) return NO.same;
  const says = answer(flow, from), line = newLine(flow, -1, arrowTo(from, says, to)), index = numberAt(flow.scan, line.from);
  return written(flow, [line, ...renumbered(flow, (n) => (n >= index ? n + 1 : n))], (was, now) => {
    const l = fresh(now, index, from, to, says);
    if (l) was.lines.splice(index, 0, l);
    return !!l;
  }, { line: index });
}

// ------------------------------------------------------------------------------------------------ changing

const mentionsOf = (flow: Flow, id: string): Mention[] => flow.scan.statements.flatMap((s) => s.mentions).filter((m) => m.id === id);

/** Where `key: value` is in the @{ } of [m]: the value, with its quotes. */
function valueIn(flow: Flow, m: Mention, key: string): Span | null {
  if (!m.data) return null;
  const all = flow.scan.plain.slice(m.data.from, m.data.to);
  const found = new RegExp(`(?:^@\\{|[,\\n])\\s*${key}\\s*:\\s*("[^"]*"|'[^']*'|[^,}\\n]*[^,}\\s])`).exec(all);
  return found && { from: m.data.from + found.index + found[0].length - found[1].length, to: m.data.from + found.index + found[0].length };
}

/** Gives step [id], written nowhere with brackets, its [brackets]: in the place that says most about it, or (only a style names it) on a new line. */
function dressed(flow: Flow, id: string, brackets: string): Change {
  const all = mentionsOf(flow, id), m = [...all].reverse().find((x) => x.data) ?? all[0];
  return m ? { from: m.from + id.length, to: m.from + id.length, text: brackets } : newLine(flow, -1, id + brackets);
}

/** Types [words] into step [id]. */
export function setStepWords(flow: Flow, id: string, words: string): FlowEdit {
  const step = flow.steps.find((s) => s.id === id);
  if (!step) return NO.code;
  if (step.words === tidy(words)) return NO.same;
  if (step.formatted) return NO.formatted;
  const all = mentionsOf(flow, id), near = all.map((x) => lineAt(flow.code, x.from)).join();
  // Mermaid takes the last words it reads; in one place, those in @{ }.
  const m = [...all].reverse().find((x) => x.shape || valueIn(flow, x, 'label'));
  const inData = m && valueIn(flow, m, 'label');
  const change = inData ? { ...inData, text: `"${labelOf(words, true, near)}"` }
    : m ? { ...m.shape!.inner, text: `"${labelOf(words, false, near)}"` }
      : dressed(flow, id, `["${labelOf(words, false, near)}"]`);
  return written(flow, [change], (was, now) => {
    const old = was.steps.get(id)!, made = now.steps.get(id)!;
    old.text = made.text;
    old.markdown = made.markdown;
    return saidIs(made, words);
  });
}

/** Gives step [id] another shape. */
export function setShape(flow: Flow, id: string, shape: Shape): FlowEdit {
  const step = flow.steps.find((s) => s.id === id);
  if (!step) return NO.code;
  if (step.shape === shape) return NO.same;
  const all = mentionsOf(flow, id), [open, close] = BRACKETS[shape];
  const m = [...all].reverse().find((x) => x.shape || valueIn(flow, x, 'shape'));
  const inData = m && valueIn(flow, m, 'shape');
  let changes: Change[];
  if (inData) changes = [{ ...inData, text: NAMES[shape] }];
  else if (m) {
    const { from, to, inner } = m.shape!;
    changes = [{ from, to: inner.from, text: open }, { from: inner.to, to, text: close }];
  } else changes = [dressed(flow, id, `${open}"${labelOf(id, false, id)}"${close}`)];
  return written(flow, changes, (was, now) => {
    const old = was.steps.get(id)!, made = now.steps.get(id)!;
    old.type = made.type;
    return shapeOf(made as never) === shape;
  });
}

/** Types [words] on line [index]; none takes them off. */
export function setLineWords(flow: Flow, index: number, words: string): FlowEdit {
  const line = flow.lines[index], edge = flow.scan.edges[index];
  if (!line) return NO.code;
  if (line.words === tidy(words)) return NO.same;
  if (line.formatted) return NO.formatted;
  const { arrow } = edge, st = flow.scan.statements.find((s) => s.edges.includes(edge))!;
  const shared = st.edges.some((e) => e !== edge && e.arrow === arrow);
  const change = shared ? rewritten(flow, [st], { says: new Map([[edge, words]]) }) : [{ from: arrow.from, to: arrow.to, text: saying(flow, edge, words) }];
  return written(flow, change, (was, now) => {
    const old = was.lines[index], made = now.lines[index];
    old.text = made.text;
    old.markdown = made.markdown;
    return saidIs(made, words);
  });
}

/** The arrow of [edge] with [words] on it, else as it was. */
function saying(flow: Flow, { arrow }: Edge, words: string): string {
  const { code } = flow, { text, head } = arrow, near = lineAt(code, arrow.from);
  if (text?.close) {
    // `-- yes -->`: without words the two ends are one arrow (`<-- yes -->` is `<-->`).
    if (tidy(words)) return `${text.open} "${labelOf(words, false, near)}" ${text.close}`;
    const start = /^[xo<]/.exec(text.open!)?.[0] ?? '';
    return start + (text.close.startsWith('.') ? '-' : '') + text.close.replace(/^[xo<]/, '');
  }
  return code.slice(head.from, head.to) + (tidy(words) ? `|"${labelOf(words, false, near)}"|` : '');
}

/** Turns the whole diagram. (A group that has a direction of its own keeps it.) */
export function setDirection(flow: Flow, to: FlowDirection): FlowEdit {
  if (flow.direction === to) return NO.same;
  const { direction, head } = flow.scan;
  return written(flow, [direction ? { ...direction, text: to } : { from: head.to, to: head.to, text: ` ${to}` }], (was, now) => {
    was.rest.direction = to === 'TD' ? 'TB' : to;
    return now.rest.direction === was.rest.direction;
  });
}

// ------------------------------------------------------------------------------------------------ taking away

interface Rewrite {
  /** Lines that go. */
  drop?: Set<Edge>;
  /** Steps (and lines with a name) that go. */
  gone?: Set<string>;
  /** Lines that get other words. */
  says?: Map<Edge, string>;
  /** A line that ends (or begins) at another step. */
  turned?: { edge: Edge; from: string; to: string };
}

/** Writes [statements] again, one line to a line, without what goes. Each step keeps what is written about it. */
function rewritten(flow: Flow, statements: Statement[], { drop, gone, says, turned }: Rewrite): Change[] {
  const { code, scan } = flow, raw = (s: Span): string => code.slice(s.from, s.to);
  const rich = (m: Mention): boolean => m.to - m.from > m.id.length;
  /** Where each step is still named: by group, and the first place of all. */
  const named = new Set<string>(), first = new Map<string, number>();
  const name = (id: string, block: number, at: number): void => { named.add(`${id} ${block}`); first.set(id, Math.min(at, first.get(id) ?? at)); };
  for (const b of scan.blocks) named.add(`${flow.facts.groups[b.closing].fact.id as string} ${b.parent}`);
  for (const s of scan.statements) if (!statements.includes(s)) for (const m of s.mentions) name(m.id, s.block, s.from);
  /** Does the step need its bare name in [s]? Where nothing else says that it is there, or in this group, or before a class or a link is put on it. */
  const needed = (id: string, s: Statement): boolean => {
    const here = named.has(`${id} ${s.block}`), anywhere = [-1, ...scan.blocks.keys()].some((b) => named.has(`${id} ${b}`));
    if (!anywhere || (!here && blockOf(flow, id) === s.block)) return true;
    const about = scan.abouts.find((x) => x.from > s.from && code.slice(x.names.from, x.names.to).split(',').includes(id));
    return !!about && (first.get(id) ?? Infinity) > about.from;
  };

  const parts = statements.map((s) => {
    const shown = new Set<Mention>(), lines: string[] = [];
    const show = (m: Mention): string => { const again = shown.has(m); shown.add(m); return again ? m.id : raw(m); };
    const called = (id: string): string => { const m = s.mentions.find((x) => x.id === id && !shown.has(x)); name(id, s.block, s.from); return m ? show(m) : id; };
    // A step dressed more than once in one statement: the last one counts, so those are written first, in their order.
    for (const m of s.mentions) if (rich(m) && !gone?.has(m.id) && s.mentions.some((x) => x !== m && x.id === m.id && rich(x))) lines.push(show(m));
    for (const e of s.edges) {
      if (drop?.has(e)) continue;
      const arrow = says?.has(e) ? saying(flow, e, says.get(e)!) : raw(e.arrow);
      let a = turned?.edge === e && turned.from !== e.a.id ? called(turned.from) : show(e.a);
      // (`A@{ } e1@-->` is not Mermaid: between the two only an arrow without a name can stand.)
      if (e.named && a.endsWith('}') && a.includes('@{')) { lines.push(a); a = turned?.edge === e ? turned.from : e.a.id; }
      const b = turned?.edge === e && turned.to !== e.b.id ? called(turned.to) : show(e.b);
      lines.push(`${a} ${e.named ? `${e.arrow.name}@` : ''}${arrow} ${b}`);
    }
    const left = s.mentions.filter((m) => !shown.has(m) && !gone?.has(m.id));
    for (const m of left) if (rich(m)) { shown.add(m); lines.push(raw(m)); }
    for (const m of shown) name(m.id, s.block, s.from);
    return { s, lines, left: left.filter((m) => !rich(m)) };
  });
  return parts.map(({ s, lines, left }) => {
    for (const m of left) if (needed(m.id, s)) { name(m.id, s.block, s.from); lines.push(m.id); }
    return lines.length ? { from: s.from, to: s.to, text: lines.join(`\n${indentAt(code, s.from)}`) } : without(code, s);
  });
}

const touching = (flow: Flow, what: (e: Edge) => boolean, name: (id: string) => boolean): Statement[] =>
  flow.scan.statements.filter((s) => s.edges.some(what) || s.mentions.some((m) => name(m.id)));

/** What is said by name (style, class, click) about the names in [gone], taken away. */
const unsaid = (flow: Flow, gone: Set<string>): Change[] => flow.scan.abouts.flatMap((a) => {
  const old = flow.code.slice(a.names.from, a.names.to);
  if (a.word === 'style') return gone.has(old) ? [without(flow.code, a)] : [];
  const now = old.split(',').filter((n) => !gone.has(n)).join();
  return now === old ? [] : now === '' ? [without(flow.code, a)] : [{ ...a.names, text: now }];
});

/** Takes line [index] away; both its steps stay. */
export function removeLine(flow: Flow, index: number): FlowEdit {
  const edge = flow.scan.edges[index];
  if (!edge) return NO.code;
  const gone = new Set(edge.named ? [edge.arrow.name!] : []);
  return written(flow, [
    ...rewritten(flow, touching(flow, (e) => e === edge, (id) => gone.has(id)), { drop: new Set([edge]), gone }),
    ...unsaid(flow, gone),
    ...renumbered(flow, (n) => (n === index ? null : n > index ? n - 1 : n)),
  ], (was) => { was.lines.splice(index, 1); return true; });
}

/** Takes step [id] and its lines away. With one step before it and one after, those two are joined. */
export function removeStep(flow: Flow, id: string): FlowEdit {
  if (!has(flow, id)) return NO.code;
  const { scan, lines } = flow, touch = scan.edges.filter((e) => e.a.id === id || e.b.id === id);
  const seen = touch.filter((e) => !lines[e.index].hidden), into = seen.filter((e) => e.b.id === id), out = seen.filter((e) => e.a.id === id);
  // The line that stays is the one with words (the Yes of a decision); with none, or both, the one that came in.
  let join: Rewrite['turned'];
  if (into.length === 1 && out.length === 1 && into[0] !== out[0] && into[0].a.id !== out[0].b.id) {
    const edge = !lines[into[0].index].words && lines[out[0].index].words ? out[0] : into[0];
    const from = into[0].a.id, to = out[0].b.id, { words } = lines[edge.index];
    if (!lines.some((l) => l.from === from && l.to === to && l.words === words && !l.hidden)) {
      const other = edge === into[0] ? to : from, { block } = scan.statements.find((s) => s.edges.includes(edge))!;
      if (block >= 0 && blockOf(flow, other) !== block) {
        // A name written in a group takes its step into it: the two are joined outside first, and then the step goes.
        // (A name or a colour of its own could not go along: Mermaid wants those below the line they are about.)
        if (edge.named || scan.linkStyles.some((l) => flow.code.slice(l.numbers.from, l.numbers.to).split(',').includes(String(edge.index)))) return NO.code;
        const line = newLine(flow, -1, `${from} ${flow.code.slice(edge.arrow.from, edge.arrow.to)} ${to}`);
        const joined = written(flow, [line], (was, now) => {
          const l = now.lines[lines.length];
          was.lines.push(l);
          return l?.start === from && l.end === to && l.text === was.lines[edge.index].text;
        });
        return 'code' in joined ? removeStep(readFlow(joined.code, flow.parse)!, id) : joined;
      }
      join = { edge, from, to };
    }
  }
  const drop = new Set(touch.filter((e) => e !== join?.edge));
  const gone = new Set([id, ...[...drop].filter((e) => e.named).map((e) => e.arrow.name!)]);
  const left = scan.edges.filter((e) => !drop.has(e)).map((e) => e.index);
  return written(flow, [
    ...rewritten(flow, touching(flow, (e) => touch.includes(e), (name) => gone.has(name)), { drop, gone, turned: join }),
    ...unsaid(flow, gone),
    ...renumbered(flow, (n) => { const i = left.indexOf(n); return i < 0 ? null : i; }),
  ], (was) => {
    if (join) { was.lines[join.edge.index].start = join.from; was.lines[join.edge.index].end = join.to; }
    was.lines = was.lines.filter((_, i) => left.includes(i));
    was.steps.delete(id);
    was.tips.delete(id);
    for (const g of was.groups) g.holds.delete(id);
    return true;
  });
}
