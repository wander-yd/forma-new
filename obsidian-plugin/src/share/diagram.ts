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

/** Is [at] of [line] inside "quotes", or (with [brackets]) inside a shape's brackets? Asked of each place in turn. */
function places(line: string, brackets: boolean, visit: (at: number) => boolean): number {
  let quote = false, depth = 0;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quote = !quote;
    if (quote) continue;
    if (brackets && (c === '[' || c === '(' || c === '{')) depth++;
    else if (brackets && (c === ']' || c === ')' || c === '}')) depth = Math.max(0, depth - 1);
    if (depth === 0 && visit(i)) return i;
  }
  return -1;
}

/** [line] without the comment at its end, as kind [kind] reads one. */
function uncommented(line: string, kind: string): string {
  const percent = !NO_TRAILING.test(kind), hash = HASH.test(kind), slashes = SLASHES.test(kind);
  if (!percent && !hash && !slashes) return line;
  const cut = places(line, /^mindmap/.test(kind), (i) => {
    if (percent && line.startsWith('%%', i)) return true;
    if (slashes && line.startsWith('//', i) && line[i - 1] !== ':') return true;
    // (`#35;` and `#quot;` are how a mark is written.)
    return hash && line[i] === '#' && !/^#\w+;/.test(line.slice(i)) && !(COLOURED.test(line.trim()) && COLOUR.test(line.slice(i)));
  });
  return cut < 0 ? line : line.slice(0, cut).trimEnd();
}

/** The statements of [line] (split at `;` outside quotes and shapes) without those that are never drawn. */
function seen(line: string, kind: string): string | null {
  const unseen = UNSEEN.find(([of]) => of.test(kind))?.[1];
  if (!unseen) return line;
  const parts: string[] = [];
  let from = 0, rest = line;
  if (SEMICOLONS.test(kind)) {
    for (;;) {
      const at = places(rest, true, (i) => rest[i] === ';' && !/#\w+$/.test(rest.slice(0, i)));
      if (at < 0) break;
      parts.push(line.slice(from, from + at));
      from += at + 1;
      rest = line.slice(from);
    }
  }
  parts.push(rest);
  const kept = parts.filter((p) => !unseen.test(p.trim()));
  return kept.length === parts.length ? line : kept.join(';').trim() === '' ? null : kept.join(';');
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
    const at = places(line, false, (i) => line[i] === '#' && /\s/.test(line[i - 1] ?? ''));
    out.push(at < 0 ? line : line.slice(0, at).trimEnd());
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
  // Words for screen readers: on one line, or between braces.
  body = body.replace(/(^|[\n;])[ \t]*accDescr\s*\{[^}]*\}/g, '$1').replace(/(^|[\n;])[ \t]*(accTitle|accDescr)[ \t]*:[^\n]*/g, '$1');
  const kind = body.replace(/%%\{[\s\S]*?\}%%/g, '').trim().split(/\s/)[0] ?? '';
  const out: string[] = [];
  // (An init block may run over lines: it is left as it is.)
  body.split(/(%%\{[\s\S]*?\}%%)/).forEach((part, i) => {
    if (i % 2) { out.push(part); return; }
    const lines: string[] = [];
    for (const line of part.split('\n')) {
      const t = line.trim();
      if (HASH.test(kind) && t.startsWith('#')) continue;
      if (SLASHES.test(kind) && t.startsWith('//')) continue;
      const bare = uncommented(line, kind);
      if (bare.trim() === '' && t !== '') continue;
      const s = seen(bare, kind);
      if (s !== null) lines.push(/^C4/.test(kind) ? s.replace(/,\s*\$link\s*=\s*"[^"]*"/g, '') : s);
    }
    out.push(lines.join('\n'));
  });
  return `${front}${out.join('')}`.replace(/\n+$/, '');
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

/** [clean] applied to [code] with the doubled bracket of a shape (`B[[CI/CD]]`, right after a step's name) hidden from it. */
export function shapesKept(code: string, clean: (code: string) => string): string {
  const mark = '\u0001', open = '['.repeat(2);
  const parts = code.split(open);
  const hidden = parts.reduce((all, part) => `${all}${/[\p{L}\p{N}_]$/u.test(all) ? mark : open}${part}`);
  return clean(hidden).split(mark).join(open);
}
