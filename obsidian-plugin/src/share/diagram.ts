// The Mermaid code of a diagram as a clean copy has it (share/text.ts; docs/design/flowchart.md, M6): what the drawing shows
// stays, and what it does not show goes (comments, the address of a click or a link, words for screen readers). Which words
// those are is not read here: each kind of diagram has its own grammar. A piece is taken out and the diagram drawn again
// (note/diagram.ts diagramSign, the owner's own drawer); it stays out only when the drawing is the same. Only calculates.

import { diagramSign } from '../note/diagram';

export type Sign = (code: string) => string | null | undefined;

/** Words for screen readers: on one line, or between braces over any number of them. */
const FOR_READERS = /^[ \t]*(accDescr\s*\{[^}]*\}|(accTitle|accDescr)[ \t]*:[^\n]*)(\n|$)/gm;
/** Where the end of a line may begin to be a comment. */
const MARKS = /%%|#|\/\/|;/g;
/** An address among quoted words (a C4 element takes one by its place). */
const QUOTED_ADDRESS = /(,\s*\$link\s*=\s*)?"[a-z][a-z0-9+.-]*:\/\/[^"\n]*"/gi;
/** A line that may go on in the next ones (a quote or a brace left open, a directive, the front matter's fence): each try
 * draws the whole diagram, so only from such a line are runs of lines tried. */
const opens = (line: string): boolean => line.split('"').length % 2 === 0 || /^\s*---\s*$|%%\{|\{\s*$/.test(line);
const RUN = 12;

const cleaned = new Map<string, string>();

/** [code] without whatever can go and leave the drawing [sign] gives as it was. */
function withoutUnseen(code: string, want: string, sign: Sign): string {
  let lines = code.split('\n');
  const take = (next: string[]): boolean => {
    if (sign(next.join('\n')) !== want) return false;
    lines = next;
    return true;
  };
  take(code.replace(FOR_READERS, '').split('\n'));
  // Whole lines, last first; then the runs a line opens (a tooltip over two lines, empty front matter).
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].trim() !== '') take([...lines.slice(0, i), ...lines.slice(i + 1)]);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (i >= lines.length || !opens(lines[i])) continue;
    for (let size = 2; size <= RUN && i + size <= lines.length; size++) if (take([...lines.slice(0, i), ...lines.slice(i + size)])) break;
  }
  // Parts of a line: a statement between `;`, what follows a mark, an address.
  for (let i = 0; i < lines.length; i++) {
    const put = (line: string): boolean => line !== lines[i] && take(lines.map((l, j) => (j === i ? line : l)));
    for (let k = lines[i].split(';').length - 1; k >= 0; k--) {
      const parts = lines[i].split(';');
      if (parts.length > 1) put(parts.filter((_, j) => j !== k).join(';'));
    }
    for (const m of [...lines[i].matchAll(MARKS)]) if (put(lines[i].slice(0, m.index).trimEnd())) break;
    for (const m of [...lines[i].matchAll(QUOTED_ADDRESS)]) if (!put(lines[i].replace(m[0], () => ''))) put(lines[i].replace(m[0], () => `${m[1] ?? ''}""`));
  }
  return lines.join('\n').replace(/\n+$/, '');
}

/**
 * [code] of one diagram as a copy has it. A diagram that cannot be drawn shows its code to the owner, so all of it is on the
 * screen and all of it goes. Without a drawer (an old Obsidian, where the owner sees the code too) only the comment lines and
 * clicks are taken out.
 */
export function cleanDiagram(code: string, sign: Sign = diagramSign): string {
  const text = code.replace(/\r\n?/g, '\n');
  const done = sign === diagramSign ? cleaned.get(text) : undefined;
  if (done !== undefined) return done;
  const want = sign(text);
  if (want === undefined) return text.replace(/^[ \t]*(%%(?!\{)|click\s)[^\n]*(\n|$)/gm, '').replace(/\n+$/, '');
  const out = want === null ? text : withoutUnseen(text, want, sign);
  if (sign === diagramSign) {
    if (cleaned.size >= 200) cleaned.clear();
    cleaned.set(text, out);
  }
  return out;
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

/** What stands before the doubled bracket of a flowchart's shape: the start, or the end of a line between steps, and a step's name. */
const BEFORE_SHAPE = /(^|[\n;&|]|>|---|===|-\.-|~~~|--[xo]|==[xo])[ \t]*[\p{L}\p{N}_-]+$/u;

/**
 * [clean] applied to [code] with the doubled bracket of a flowchart's shape (`B[[CI/CD]]`) hidden from it. Anywhere else
 * (`see[[a/b]]` in words) it is a link like any.
 */
export function shapesKept(code: string, clean: (code: string) => string): string {
  const mark = '\u0001', open = '['.repeat(2);
  if (!/^\s*(flowchart|graph|swimlane)/m.test(code)) return clean(code);
  const parts = code.split(open);
  let before = parts[0], hidden = parts[0];
  for (const part of parts.slice(1)) {
    const line = before.slice(before.lastIndexOf('\n') + 1);
    const quoted = line.split('"').length % 2 === 0;
    hidden += `${!quoted && BEFORE_SHAPE.test(before.slice(-80)) ? mark : open}${part}`;
    before += open + part;
  }
  return clean(hidden).split(mark).join(open);
}
