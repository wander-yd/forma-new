// Where things are written in a flowchart's Mermaid code: every step, line, group and style, with its place in the text,
// so that an edit touches those characters and no others (docs/design/flowchart.md, M3). What the code means is asked of
// the drawer (model.ts); this only finds places, and edit.ts uses them only when both agree. Follows the grammar of
// Mermaid 12.1. A way of writing it does not know: null.

export interface Span { from: number; to: number }

/** A step as written in one place: `A`, `A["Start"]`, `A:::big`, `A@{ shape: diam }`. */
export interface Mention extends Span {
  id: string;
  /** Its brackets and what is in them. */
  shape?: Span & { open: string; close: string; inner: Span };
  /** Its @{ } part. */
  data?: Span;
}

/** An arrow as written: `-->`, `-->|yes|`, `-- yes -->`. */
export interface Arrow extends Span {
  /** `e1` of `e1@-->`. */
  name?: string;
  /** Only the arrow itself of `-->|yes|`. */
  head: Span;
  /** `|yes|` with its bars; or, in `-- yes -->`, what is between, and then [open] and [close]. */
  text?: Span & { open?: string; close?: string };
}

/** One line from a step to a step. [index]: its number, as linkStyle counts. */
export interface Edge { index: number; arrow: Arrow; a: Mention; b: Mention; named: boolean }

/** `A --> B --> C & D`: steps, and what joins them. */
export interface Statement extends Span { block: number; mentions: Mention[]; edges: Edge[] }

/** `style A …`, `class A,B …`, `click A …`: what is said about steps by name. */
export interface About extends Span { word: string; names: Span }
/** `linkStyle 0,2 …`. */
export interface LinkStyle extends Span { numbers: Span }

/** A group (`subgraph … end`). [end]: where its `end` is. [closing]: which `end` it is, counted from the first. */
export interface Block extends Span { parent: number; end: number; closing: number }

export interface Scan {
  /** The code with comments, settings and front matter blanked out, everything else at its place. */
  plain: string;
  /** The word flowchart or graph, and the direction after it. */
  head: Span;
  direction: Span | null;
  statements: Statement[];
  abouts: About[];
  linkStyles: LinkStyle[];
  /** Groups in the order they open. A statement's block is its place here, -1: in none. */
  blocks: Block[];
  edges: Edge[];
}

const blank = (s: string): string => s.replace(/[^\n]/g, ' ');

const SHAPES: [string, string[]][] = [
  ['(((', [')))']], ['((', ['))']], ['([', ['])']], ['(-', ['-)']], ['(', [')']],
  ['[[', [']]']], ['[(', [')]']], ['[/', ['/]', '\\]']], ['[\\', ['\\]', '/]']], ['[|', [']']], ['[', [']']],
  ['{{', ['}}']], ['{', ['}']], ['>', [']']],
];
const ID = /(?:[A-Za-z0-9!#$%'*+.`?\\_/&,]|:(?!::)|-(?![->.])|[^\x00-\x7f\s])+/y;
const ARROW = /\s*(?:[xo<]?--+[-xo>]|[xo<]?==+[=xo>]|[xo<]?-?\.+-[xo>]?|~~~+)\s*/y;
const OPEN = /\s*[xo<]?(--|==|-\.)\s*/y;
const CLOSE: Record<string, RegExp> = { '--': /\s*[xo<]?--+[-xo>]\s*/y, '==': /\s*[xo<]?==+[=xo>]\s*/y, '-.': /\s*[xo<]?-?\.+-[xo>]?\s*/y };

export function scanFlow(code: string): Scan | null {
  const plain = code
    .replace(/^\s*---\s*\n[\s\S]*?\n\s*---[ \t]*(?=\n)/, blank)
    .replace(/^\s*%%(?!\{)[^\n]+/gm, blank)
    .replace(/%%\{[\s\S]*?\}%%/g, blank);
  const top = /^\s*(flowchart-elk|flowchart|graph)(?!\w)/.exec(plain);
  if (!top) return null;
  let at = top[0].length;
  const out: Scan = { plain, head: { from: at - top[1].length, to: at }, direction: null, statements: [], abouts: [], linkStyles: [], blocks: [], edges: [] };

  /** What [re] (sticky) matches here, and goes past it. */
  const take = (re: RegExp): RegExpExecArray | null => {
    re.lastIndex = at;
    const m = re.exec(plain);
    if (m) at = re.lastIndex;
    return m;
  };
  /** The first of [marks] from [i] on, outside quotes; -1: none. */
  const find = (i: number, marks: string[]): number => {
    for (; i < plain.length; i++) {
      if (plain[i] === '"') { i = plain.indexOf('"', i + 1); if (i < 0) return -1; continue; }
      if (marks.some((m) => plain.startsWith(m, i))) return i;
    }
    return -1;
  };
  /** Goes to the end of this statement. */
  const rest = (): number => { const i = find(at, ['\n', ';']); at = i < 0 ? plain.length : i; return trimmed(at); };
  const trimmed = (to: number): number => { while (to > 0 && /\s/.test(plain[to - 1])) to--; return to; };

  const dir = take(/[ \t]*(LR|RL|TB|BT|TD|BR|[<>^]|v)(?!\w)/y);
  if (dir) out.direction = { from: at - dir[1].length, to: at };
  if (!/^[ \t\r]*(?:[\n;]|$)/.test(plain.slice(at))) return null;

  const mention = (): Mention | null => {
    const from = at, id = take(ID);
    if (!id) return null;
    const m: Mention = { id: id[0], from, to: at };
    const kind = SHAPES.find(([open]) => plain.startsWith(open, at));
    if (kind) {
      const [open, closes] = kind, start = at;
      // `[|key:value|words]`
      const inside = open === '[|' ? plain.indexOf('|', at + 2) + 1 : at + open.length;
      const end = inside ? find(inside, closes) : -1;
      if (end < 0) return null;
      const close = closes.find((c) => plain.startsWith(c, end))!;
      at = end + close.length;
      m.shape = { from: start, to: at, open: plain.slice(start, inside), close, inner: { from: inside, to: end } };
    }
    if (plain.startsWith(':::', at)) { at += 3; if (!take(ID)) return null; }
    if (plain.startsWith('@{', at)) {
      const end = find(at + 2, ['}']);
      if (end < 0) return null;
      m.data = { from: at, to: end + 1 };
      at = end + 1;
    }
    m.to = at;
    return m;
  };

  const group = (): Mention[] | null => {
    const all: Mention[] = [];
    for (;;) {
      const m = mention();
      if (!m) return null;
      all.push(m);
      if (!take(/[^\S\n]+&[^\S\n]+/y)) return all;
    }
  };

  const arrow = (): Arrow | null => {
    const start = at;
    const name = take(/[^\S\n]*([^\s"|]+)@(?=\s*[xo<]?[-=.~])/y)?.[1];
    const lead = (): number => at + /^\s*/.exec(plain.slice(at))![0].length;
    const from = lead();
    if (take(ARROW)) {
      const head = { from, to: trimmed(at) };
      if (plain[at] !== '|') return { name, from, to: head.to, head };
      const bar = find(at + 1, ['|']);
      if (bar < 0) return null;
      const text = { from: at, to: bar + 1 };
      at = bar + 1;
      take(/[^\S\n]*/y);
      return { name, from, to: text.to, head, text };
    }
    const open = take(OPEN);
    if (open) {
      const words = at, close = CLOSE[open[1]];
      for (let i = at; i < plain.length; i++) {
        if (plain[i] === '"') { i = plain.indexOf('"', i + 1); if (i < 0) return null; continue; }
        at = i;
        const end = take(close);
        if (!end) continue;
        return { name, from, to: trimmed(at), head: { from, to: trimmed(at) }, text: { from: words, to: i, open: open[0].trim(), close: end[0].trim() } };
      }
      return null;
    }
    at = start;
    return null;
  };

  const open: number[] = [];
  let closed = 0;
  for (;;) {
    take(/[\s;]*/y);
    if (at >= plain.length) break;
    const from = at, block = open.length ? open[open.length - 1] : -1;
    if (take(/subgraph(?!\w)/y)) {
      open.push(out.blocks.length);
      out.blocks.push({ from, to: rest(), parent: block, end: -1, closing: -1 });
    } else if (take(/end(?!\w)/y)) {
      const b = out.blocks[open.pop() ?? -1];
      if (!b) return null;
      b.end = from;
      b.closing = closed++;
    } else if (take(/direction\s+(?:TB|BT|RL|LR|TD)[^\n]*|accTitle\s*:[^\n]*|accDescr\s*:[^\n]*|accDescr\s*\{[^}]*\}/y)) {
      // Said once, about the whole: never touched.
    } else if (take(/classDef(?=\s)/y)) {
      rest();
    } else {
      const about = take(/(style|class|click)\s+([^\s;]+)/y);
      if (about) {
        const names = { from: at - about[2].length, to: at };
        out.abouts.push({ word: about[1], names, from, to: rest() });
        continue;
      }
      const styled = take(/linkStyle\s+([\d,]+|default)(?!\w)/y);
      if (styled) {
        const numbers = { from: at - styled[1].length, to: at }, to = rest();
        if (styled[1] !== 'default') out.linkStyles.push({ from, to, numbers });
        continue;
      }
      const st: Statement = { from, to: from, block, mentions: [], edges: [] };
      let left = group();
      if (!left) return null;
      st.mentions.push(...left);
      for (let a = arrow(); a; a = arrow()) {
        const right = group();
        if (!right) return null;
        st.mentions.push(...right);
        for (const x of left) for (const y of right) {
          const e: Edge = { index: out.edges.length, arrow: a, a: x, b: y, named: !!a.name && x === left[left.length - 1] && y === right[0] };
          st.edges.push(e);
          out.edges.push(e);
        }
        left = right;
      }
      st.to = trimmed(at);
      if (!/^[^\S\n]*(?:[\n;]|$)/.test(plain.slice(at, plain.indexOf('\n', at) + 1 || undefined))) return null;
      out.statements.push(st);
    }
  }
  return open.length ? null : out;
}
