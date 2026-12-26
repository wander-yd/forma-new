// The Mermaid code of a diagram as a clean copy has it (share/text.ts; docs/design/flowchart.md, M6): what the drawing shows
// stays, and what the drawing does not show goes: comments, the address of a click or link, and the words for screen readers.
// Each kind of diagram writes a comment its own way; which way, share/diagram.test.ts asks the real drawer. Only calculates.

/** Kinds where `%%` after words on a line is not a comment (there it is words, or a mistake that shows the code). */
const NO_TRAILING = /^(flowchart|graph|swimlane|erDiagram|classDiagram|block|treeView|agentflow)/;
/** Kinds where `#` starts a comment too. */
const HASH = /^(sequenceDiagram|stateDiagram|journey|timeline|requirement)/;
/** Kinds where `//` starts a comment too. */
const SLASHES = /^(eventmodeling|sankey)/;

/** What a line says about a step or person that is not drawn, by kind: the whole statement goes. */
const UNSEEN: [RegExp, RegExp][] = [
  [/^(flowchart|graph|swimlane|gantt|stateDiagram)/, /^click\s/],
  [/^classDiagram/, /^(click\s|(link|callback)\s+\S+\s+(?=["a-zA-Z]))/],
  // (Not `link ->>B: hi`: a person may be called link.)
  [/^sequenceDiagram/, /^(links?|properties|details)\s+(?![-<])/i],
];
/** Kinds where `;` ends a statement, so that one line holds several. */
const SEMICOLONS = /^(flowchart|graph|swimlane|sequenceDiagram|classDiagram|stateDiagram)/;

/** A colour in a state's `classDef` or `style` is no comment. (In a sequence diagram it is one, after `rect` too.) */
const COLOUR = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![\w;])/i;
const COLOURED = /^(style|classDef)(?!\w)/;

/** Kinds where `accTitle:` is words like any other (they are drawn). */
const NO_ACC = /^(mindmap|kanban|treeView)/;

/** Where the "string" that opens at [i] ends, or -1. (The `"` of `6" pipe` opens none: a string starts and ends between words.) */
function stringEnd(s: string, i: number): number {
  if (s[i] !== '"' || !(i === 0 || /[\s[({|/\\>:,=]/.test(s[i - 1]))) return -1;
  const end = s.indexOf('"', i + 1);
  return end >= 0 && (end + 1 === s.length || /[\s\])}|/\\;,:&"<=-]/.test(s[end + 1])) ? end : -1;
}

/** Kinds where a "string" may run over lines. */
const LONG_STRINGS = /^(flowchart|graph|swimlane|classDiagram)/;
/** Kinds with `|words|` on their lines, and brackets that hold words. */
const PIPES = /^(flowchart|graph|swimlane)/;
const BRACKETS = /^(flowchart|graph|swimlane|mindmap)/;
/** Kinds where what follows a `:` is words as typed: a quote there opens no string. */
const WORDS_AFTER_COLON = /^(stateDiagram|gantt|journey|timeline)/;
/** `-- words -->`, `== words ==>`, `-. words .->`: words on a line, with whatever they hold. */
const EDGE_WORDS = /^(-- [^\n]*?--[->xo]|== [^\n]*?==[=>xo]|-\. [^\n]*?\.-[->xo]?)/;
const CLOSER: Record<string, string> = { '[': ']', '(': ')', '{': '}' };

/**
 * Where the part of [s] ends that opens at [i] and holds words as they are ("…", |…|, a shape's brackets, an init block),
 * or -1. Only a pair counts: a single quote or bracket is a word like any other, so what follows it is still read.
 */
function pairEnd(s: string, i: number, kind: string): number {
  const c = s[i];
  if (s.startsWith('%%{', i)) { const end = s.indexOf('}%%', i + 3); return end < 0 ? -1 : end + 2; }
  // (In a sequence diagram quotes and brackets are words of a message.)
  if (/^sequenceDiagram/.test(kind)) return -1;
  const onLine = (end: number): number => (end < 0 || s.slice(i, end).includes('\n') ? -1 : end);
  if (c === '"') {
    if (WORDS_AFTER_COLON.test(kind) && s.slice(s.lastIndexOf('\n', i) + 1, i).includes(':')) return -1;
    return LONG_STRINGS.test(kind) ? stringEnd(s, i) : onLine(stringEnd(s, i));
  }
  const words = PIPES.test(kind) && (c === '-' || c === '=') ? EDGE_WORDS.exec(s.slice(i, i + 300)) : null;
  if (words) return i + words[0].length - 1;
  const close = c === '|' && PIPES.test(kind) ? '|' : BRACKETS.test(kind) ? CLOSER[c] : undefined;
  if (close === undefined) return -1;
  for (let j = i + 1, depth = 1; j < s.length && s[j] !== '\n'; j++) {
    const end = stringEnd(s, j);
    if (end >= 0) { j = end; continue; }
    if (s[j] === close && --depth === 0) return j;
    if (s[j] === c) depth++;
  }
  return -1;
}

/** Does a comment start at [i] of [s], as kind [kind] reads one? */
function commentAt(s: string, i: number, kind: string): boolean {
  if (s.startsWith('%%', i)) return !NO_TRAILING.test(kind) && !s.startsWith('%%{', i);
  if (s.startsWith('//', i)) return SLASHES.test(kind) && s[i - 1] !== ':';
  if (s[i] !== '#' || !HASH.test(kind)) return false;
  // (`#35;` and `#quot;` are how a mark is written.)
  if (/^#\w+;/.test(s.slice(i, i + 40))) return false;
  const line = s.slice(s.lastIndexOf('\n', i) + 1, i).trim();
  return !(COLOURED.test(line) && COLOUR.test(s.slice(i, i + 10)));
}

/** [body] statement by statement, without its comments and what is never drawn. A line with nothing left goes. */
function statements(body: string, kind: string): string {
  const unseen = UNSEEN.find(([of]) => of.test(kind))?.[1];
  const semicolons = SEMICOLONS.test(kind);
  const lines: string[] = [];
  let parts: string[] = [], cut = false;
  const endOfLine = (): void => {
    const line = parts.join(';');
    if (!cut || line.trim() !== '') lines.push(cut ? line.trimEnd() : line);
    parts = [];
    cut = false;
  };
  const lineEnd = (from: number): number => { const at = body.indexOf('\n', from); return at < 0 ? body.length : at; };
  let start = 0, i = 0;
  for (;;) {
    // What a statement begins with says whether all of it, and the rest of its line, is for screen readers only.
    if (i === start && !NO_ACC.test(kind)) {
      const rest = body.slice(start, lineEnd(start));
      const braced = /^[ \t]*accDescr\s*\{[^}]*\}/.exec(body.slice(start));
      if (braced || /^[ \t]*(accTitle|accDescr)[ \t]*:/.test(rest)) {
        cut = true;
        i = braced ? start + braced[0].length : lineEnd(start);
        start = i;
        if (i >= body.length) break;
        if (body[i] === '\n') { endOfLine(); start = ++i; }
        else if (body[i] === ';') start = ++i;
        continue;
      }
    }
    const c = body[i];
    const comment = i < body.length && commentAt(body, i, kind);
    if (!comment && i < body.length) {
      const end = pairEnd(body, i, kind);
      if (end >= 0) { i = end + 1; continue; }
      if (c !== '\n' && !(c === ';' && semicolons && !/#\w+$/.test(body.slice(Math.max(start, i - 12), i)))) { i++; continue; }
    }
    const statement = body.slice(start, i);
    const drop = !!unseen?.test(statement.trim());
    if (drop) cut = true;
    else parts.push(comment ? statement.trimEnd() : statement);
    // (In a sequence diagram the rest of a line of links is theirs: it is a list, with `;` in its words.)
    if (comment || (drop && /^sequenceDiagram/.test(kind))) { cut = true; i = lineEnd(i); }
    if (i >= body.length) break;
    if (body[i] === '\n') endOfLine();
    start = ++i;
  }
  endOfLine();
  return lines.join('\n');
}

/** The front matter with what it draws (a title, a layout) and how (config), without comments. '' when nothing is left. */
function cleanFront(body: string): string {
  const out: string[] = [];
  let kept = false;
  for (const line of body.split('\n')) {
    const key = /^([^\s:#][^:]*):/.exec(line)?.[1].trim();
    if (key !== undefined) kept = key === 'title' || key === 'displayMode' || key === 'config';
    else if (!/^\s/.test(line)) continue;
    if (!kept || /^\s*#/.test(line)) continue;
    // (A comment has a space before it, and a # in 'quotes' or "quotes" is a word.)
    const quoted = /^(\s*[^'"#]*?:\s*)?("(\\.|[^"\\])*"|'(''|[^'])*')/.exec(line)?.[0] ?? '';
    out.push(`${quoted}${line.slice(quoted.length).replace(/(^|\s)#.*$/, '')}`.trimEnd());
  }
  return out.length ? `---\n${out.join('\n')}\n---\n` : '';
}

/** [code] of one diagram as a copy has it. */
export function cleanDiagram(code: string): string {
  let body = code.replace(/\r\n?/g, '\n'), front = '';
  const top = /^\s*---[ \t]*\n([\s\S]*?)\n[ \t]*---[ \t]*(?:\n|$)/.exec(body);
  if (top) {
    front = cleanFront(top[1]);
    body = body.slice(top[0].length);
  }
  // %%{init: …}%% sets how it is drawn and stays; any other such block is a comment.
  body = body.replace(/%%\{[\s\S]*?\}%%/g, (d) => (/^%%\{\s*(init|initialize|wrap)\b/.test(d) ? d : ''));
  body = body.replace(/^[ \t]*%%(?!\{)[^\n]*(\n|$)/gm, '');
  const kind = body.replace(/%%\{[\s\S]*?\}%%/g, '').trim().split(/\s/)[0] ?? '';
  let out = statements(body, kind);
  // A link of a C4 element, by name or by its place among the words.
  if (/^C4/.test(kind)) out = out.replace(/,\s*\$link\s*=\s*"[^"]*"/g, '').replace(/"[a-z][a-z0-9+.-]*:\/\/[^"\n]*"/gi, '""');
  return `${front}${out}`.replace(/\n+$/, '');
}

const OPENING = /^( {0,3})(`{3,}|~{3,})[ \t]*mermaid(?![\w-])[^\n]*$/;

/** [text] (a title) with the code of each ```mermaid block in it cleaned. */
export function cleanDiagramsIn(text: string): string {
  if (!text.includes('mermaid')) return text;
  const lines = text.split('\n'), out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = OPENING.exec(lines[i]);
    out.push(lines[i]);
    if (!open) continue;
    const close = new RegExp(`^ {0,3}${open[2][0]}{${open[2].length},}[ \\t]*$`);
    let j = i + 1;
    while (j < lines.length && !close.test(lines[j])) j++;
    const code = cleanDiagram(lines.slice(i + 1, j).join('\n'));
    if (code !== '') out.push(code);
    if (j < lines.length) out.push(lines[j]);
    i = j;
  }
  return out.join('\n');
}

/**
 * [clean] applied to [code] with the doubled bracket of a flowchart's shape (`B[[CI/CD]]`) hidden from it: only one right
 * after a step's name where a step is written. Anywhere else (`see[[a/b]]` in words) it is a link like any.
 */
export function shapesKept(code: string, clean: (code: string) => string): string {
  const mark = '\u0001', open = '['.repeat(2);
  const kind = code.replace(/^\s*---[\s\S]*?\n\s*---/, '').replace(/%%\{[\s\S]*?\}%%/g, '').trim().split(/\s/)[0] ?? '';
  if (!PIPES.test(kind)) return clean(code);
  let hidden = '', from = 0;
  for (let i = 0; i < code.length; i++) {
    if (code.startsWith(open, i) && /(^|[\n;&>|]|---|===)[ \t]*[\p{L}\p{N}_]+$/u.test(code.slice(Math.max(0, i - 80), i))) {
      hidden += code.slice(from, i) + mark;
      from = i + 2;
    }
    const end = pairEnd(code, i, kind);
    if (end >= 0) i = end;
  }
  return clean(hidden + code.slice(from)).split(mark).join(open);
}
