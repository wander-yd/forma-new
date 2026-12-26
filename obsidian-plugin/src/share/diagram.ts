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
/** Quoted words, with the name they are given by (`$tags="x"` of a C4 element, which draws few of them). */
const QUOTED = /(,\s*\$\w+\s*=\s*)?"[^"\n]+"/g;
/** Draws the same today and not tomorrow: "no today line" shows only once today is among the chart's days. */
const LATER = /^\s*todayMarker\s/;
/** A line that may go on in the next ones (a quote or a brace left open, a directive, the front matter's fence): each try
 * draws the whole diagram, so only from such a line are runs of lines tried. */
const opens = (line: string): boolean => line.split('"').length % 2 === 0 || /^\s*---\s*$|%%\{|\{\s*$/.test(line);
const RUN = 12;

const cleaned = new Map<string, string>();

/** [code] without whatever can go and leave the drawing [sign] gives as it was. */
function withoutUnseen(code: string, want: string, sign: Sign): string {
  let lines = code.split('\n');
  const later = (list: string[]): number => list.filter((l) => LATER.test(l)).length;
  const take = (next: string[]): boolean => {
    if (later(next) < later(lines) || sign(next.join('\n')) !== want) return false;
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
  // Parts of a line: a statement between `;`, what follows a mark, quoted words.
  for (let i = 0; i < lines.length; i++) {
    const put = (line: string): boolean => line !== lines[i] && take(lines.map((l, j) => (j === i ? line : l)));
    for (let k = lines[i].split(';').length - 1; k >= 0; k--) {
      const parts = lines[i].split(';');
      if (parts.length > 1) put(parts.filter((_, j) => j !== k).join(';'));
    }
    for (const m of [...lines[i].matchAll(MARKS)]) if (put(lines[i].slice(0, m.index).trimEnd())) break;
    for (const m of [...lines[i].matchAll(QUOTED)]) if (!put(lines[i].replace(m[0], () => ''))) put(lines[i].replace(m[0], () => `${m[1] ?? ''}""`));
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

/**
 * [clean] applied to [code] with the doubled bracket of a flowchart's shape (`B[[CI/CD]]`) hidden from it. Which `[[` is a
 * shape is asked of the drawer: a word is put behind it, and of a shape the drawing has the word without the brackets.
 * Where that cannot be told, it is a link like any (and loses its folder).
 */
export function shapesKept(code: string, clean: (code: string) => string, sign: Sign = diagramSign): string {
  const mark = '\u0001', open = '['.repeat(2), probe = 'zq0';
  if (!/^\s*(flowchart|graph|swimlane)/m.test(code)) return clean(code);
  const parts = code.split(open);
  let hidden = parts[0];
  for (let i = 1; i < parts.length; i++) {
    const drawn = sign(`${parts.slice(0, i).join(open)}${open}${probe}${parts.slice(i).join(open)}`)?.replace(/<[^>]*>/g, '');
    hidden += `${drawn?.includes(probe) && !drawn.includes(open + probe) ? mark : open}${parts[i]}`;
  }
  return clean(hidden).split(mark).join(open);
}
