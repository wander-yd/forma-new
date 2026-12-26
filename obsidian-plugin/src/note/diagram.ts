// A ```mermaid block of a note shown as a diagram (docs/design/flowchart.md, M1). The app draws it (in Obsidian its own
// Pele, obsidian/diagrams.ts); where the app cannot (web, a friend's page) the code shows as before. Plain data and no
// page, so it is tested without a browser.

import { type Flow, type FlowParser, NEW_STEP, newFlow, readFlow } from './flow/edit';
import { type MdDoc, readMarkdown, writeMarkdown } from './markdown';

/** What an app's diagram drawer gives: an SVG, or it throws with the line (from 1, 0: unknown) that is wrong. */
export interface DiagramEngine {
  render(code: string, options: Record<string, unknown>): { svg: string };
  /** What the code means, or it throws. Not given: diagrams are only looked at. */
  parse?: FlowParser;
  /** What drawn sizes depend on besides the code (the app's version): sizes kept on the device are per stamp. */
  stamp: string;
}

/** Gets the app's drawer ready; 'old' when this app is too old to have one. */
export type DiagramLoader = () => Promise<DiagramEngine | 'old'>;

/** How a block shows: its drawing, or its code (with a line under it that says why, when there is something to say). */
export type Drawn = { svg: string } | { message?: string };

export const OLD_APP = 'Update Obsidian to see this diagram';

let loader: DiagramLoader | null = null;
let engine: DiagramEngine | 'old' | null = null;
let loading: Promise<void> | null = null;
/** A new drawer (or none): what was drawn and what was asked of the one before is out of date. */
let round = 0;
const listeners = new Set<() => void>();
const drawn = new Map<string, Drawn>();

/** The app's way to draw diagrams (null: it has none). */
export function provideDiagrams(load: DiagramLoader | null): void {
  if (load === loader) return;
  loader = load;
  engine = null;
  loading = null;
  round++;
  drawn.clear();
}

/** Starts getting the drawer ready (once); those who listen hear when it is. */
export function loadDiagrams(): void {
  if (!loader || engine || loading) return;
  const mine = round;
  loading = loader().then(
    (got) => {
      if (mine !== round) return;
      engine = got;
      drawn.clear();
      for (const f of [...listeners]) f();
    },
    (e: unknown) => { console.error('Forma: diagrams could not be loaded', e); }, // the code stays; not asked again
  );
}

/** Gets the drawer ready, where there is one. */
export async function diagramsReady(): Promise<void> {
  loadDiagrams();
  await loading;
}

/** May a flowchart be made by clicking here? (Known for sure once the drawer is ready: flowchartsReady.) */
export const makesFlowcharts = (): boolean => !!loader && engine !== 'old' && (engine === null || !!engine.parse);

/** Gets the drawer ready; can a flowchart be made by clicking with it? null: it had not come when [late] did (a web page that
 * lost its signal asks again and again), so whoever pressed is told now and not surprised by a chart much later. */
export async function flowchartsReady(late?: Promise<unknown>): Promise<boolean | null> {
  loadDiagrams();
  const ready = Promise.resolve(loading).then(() => true);
  if (late && !(await Promise.race([ready, late.then(() => false)]))) return null;
  await ready;
  return engine !== null && makesFlowcharts();
}

/** A new flowchart of one step, as the block of a note. */
export const newFlowchart = (): string => `\`\`\`mermaid\n${newFlow(NEW_STEP).code}\n\`\`\``;

/** Calls [f] when diagrams can be drawn (what shows their code is then drawn again). Returns how to stop. */
export function onDiagrams(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

/** Is a code block of language [lang] a diagram? */
export const isDiagramLang = (lang: string): boolean => /^mermaid(\s|$)/.test(lang);

/** What besides its text decides how [text] is drawn: whether its diagrams can be drawn, and by what. '' with none. */
export function diagramKey(text: string): string {
  if (!loader || !text.includes('mermaid')) return '';
  return `mermaid:${engine === null ? 'code' : engine === 'old' ? 'old' : engine.stamp}|`;
}

/** A short number for [s], so that ids inside two different drawings on one page differ. */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** What to say when the drawer could not draw: which line is wrong, where it knows. */
function why(e: unknown): string {
  const { code, line } = (e ?? {}) as { code?: string; line?: number };
  if (code === 'limit') return 'Diagram too large to draw';
  if (code === 'unsupported-diagram') return 'Unknown kind of diagram';
  return line && line > 0 ? `Diagram error on line ${line}` : 'Diagram error';
}

/** The same layout on every device (no turning by the screen's width); a note's own text size and font; a link in a diagram is not followed yet (it would leave Forma's own way of opening links). */
const look = (idPrefix: string): Record<string, unknown> => ({ autoDirection: false, links: false, fontSize: 13, fontFamily: 'sans-serif', idPrefix });

/** A drawing without what only a pointer or a screen reader gets, so that two of them can be told the same or not. */
export const seenOf = (svg: string): string => svg.replace(/<g class="pele-today">[\s\S]*?<\/g>/g, '<today/>').replace(/<(title|desc)\b[^>]*>[\s\S]*?<\/\1>/g, '').replace(/ aria-(labelledby|describedby)="[^"]*"/g, '').replace(/ (pele-)?clickable(?=[ "])/g, '');

/** What [code] draws (seenOf); null: it cannot be drawn; undefined: there is no drawer (or it is not ready: diagramsReady). */
export function diagramSign(code: string): string | null | undefined {
  if (!engine || engine === 'old') return undefined;
  try {
    return seenOf(engine.render(code, look('fnsign')).svg);
  } catch { return null; }
}

/** How the diagram [code] shows now (the first ask also starts loading the drawer). */
export function drawDiagram(code: string): Drawn {
  if (!loader || code.trim() === '') return {};
  if (engine === null) { loadDiagrams(); return {}; }
  if (engine === 'old') return { message: OLD_APP };
  let d = drawn.get(code);
  if (!d) {
    try {
      d = { svg: engine.render(code, look(`fn${hash(code)}`)).svg };
    } catch (e) {
      d = { message: why(e) };
    }
    if (drawn.size >= 200) drawn.clear();
    drawn.set(code, d);
  }
  return d;
}

/** [code] as a flowchart to change by clicking (flow/edit.ts); null when only its code can be changed. */
export function flowOf(code: string): Flow | null {
  return engine && engine !== 'old' && engine.parse ? readFlow(code, engine.parse) : null;
}

/** Where the diagram blocks of a note are, among its blocks. */
const diagramBlocks = (doc: MdDoc): number[] => doc.blocks.flatMap((b, i) => (b.type === 'code' && isDiagramLang(b.lang) ? [i] : []));

/** Which diagram of note [text] its block [index] is (from 0); -1 when that block is none. */
export const diagramNumber = (text: string, index: number): number => diagramBlocks(readMarkdown(text)).indexOf(index);

/** The Mermaid code of diagram [nth] of note [text]; null when it has no such one. */
export function diagramCodeAt(text: string, nth: number): string | null {
  const doc = readMarkdown(text), b = doc.blocks[diagramBlocks(doc)[nth]];
  return b?.type === 'code' ? b.text : null;
}

/**
 * [text] with diagram [nth] holding [code] (null: the diagram is taken out; a note that was only it is then empty).
 * Only that block changes: the other lines stay as they were typed. null when there is no such diagram.
 */
export function setDiagramAt(text: string, nth: number, code: string | null): string | null {
  const doc = readMarkdown(text), at = diagramBlocks(doc)[nth], b = doc.blocks[at];
  if (b?.type !== 'code') return null;
  if (code === null) doc.blocks.splice(at, 1); else b.text = code;
  return doc.blocks.every((x) => x.type === 'blank') ? '' : writeMarkdown(doc);
}

/**
 * Note [before] is now [after] (changed from elsewhere): which of its diagrams is the one that was number [nth]? The one
 * with the same code, wherever it went; else the one in its place, when there are as many as before; else -1.
 */
export function followDiagram(before: string, after: string, nth: number): number {
  const codes = (text: string): string[] => { const doc = readMarkdown(text); return diagramBlocks(doc).map((i) => (doc.blocks[i] as { text: string }).text); };
  const was = codes(before), now = codes(after), same = now.indexOf(was[nth]);
  if (now[nth] !== undefined && (now[nth] === was[nth] || (same < 0 && now.length === was.length))) return nth;
  return same;
}

/** The diagram's code when [text] is one diagram block and nothing else (but blank lines), else null. */
export function wholeDiagram(text: string): string | null {
  if (!text.includes('mermaid')) return null;
  const blocks = readMarkdown(text).blocks.filter((b) => b.type !== 'blank');
  const b = blocks[0];
  if (blocks.length !== 1 || b.type !== 'code' || !isDiagramLang(b.lang)) return null;
  // A block that is never closed is no code block to the conversions (parse.ts): a line as typed.
  const lines = b.src!.raw.split('\n');
  const fence = /^ {0,3}(`{3,}|~{3,})/.exec(lines[0])?.[1];
  return lines.length > 1 && !!fence && lines[lines.length - 1].trim().startsWith(fence) ? b.text : null;
}

/** The code's lines that say something: its front matter, settings and comments left out. */
function said(code: string): string[] {
  const rest = code.replace(/^\s*---\s*\n[\s\S]*?\n\s*---[ \t]*\n/, '').replace(/%%\{[\s\S]*?\}%%/g, '');
  return rest.split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('%%'));
}

/** What a Node made of a note that is only this diagram is called. */
export function diagramName(code: string): 'Flowchart' | 'Diagram' {
  return /^(flowchart(-elk)?|graph)\b/.test(said(code)[0]?.trim() ?? '') ? 'Flowchart' : 'Diagram';
}

/** First lines that no ordinary text begins with. */
const OWN_WORD = /^(sequenceDiagram|classDiagram(-v2)?|stateDiagram(-v2)?|erDiagram|requirementDiagram|gitGraph|quadrantChart|xychart(-beta)?|sankey(-beta)?|block-beta|packet-beta|architecture-beta|C4(Context|Container|Component|Dynamic|Deployment))( +(horizontal|LR|TB|BT):?)?;?$/;

/** Diagrams named by an everyday word: the lines under it must look like that diagram too. */
const EVERYDAY: [RegExp, RegExp][] = [
  [/^(flowchart(-elk)?|graph)$/, /(-->|---|-\.->|==>)/],
  [/^gantt$/, /^\s*dateFormat\s+\S|^\s+(title|section|axisFormat)\s/],
  [/^pie( +showData)?( +title .*)?$/, /^\s*"[^"]*"\s*:\s*\d/],
  [/^journey$/, /^\s*[^:]+:\s*\d+\s*:/],
  [/^timeline$/, /^\s+\S.*\s:\s/],
  [/^mindmap$/, /^\s+(root\b|\S*(\(\(|\{\{))/],
];

/**
 * Is [code], with no ``` around it, Mermaid? Asked of pasted text, so it says yes only when the first line can hardly
 * be anything else: a note that merely begins with "graph" or "timeline" stays words.
 */
export function looksMermaid(code: string): boolean {
  const lines = said(code.replace(/\r\n?/g, '\n'));
  const first = lines[0]?.trim() ?? '';
  const under = lines.slice(1);
  // ("graph TD" with nothing to draw stays words.)
  if (/^(flowchart(-elk)?|graph) +(TB|TD|BT|RL|LR) *(;.*)?$/.test(first)) return under.length > 0 || /;\s*\S/.test(first);
  if (OWN_WORD.test(first)) return under.length > 0;
  return EVERYDAY.some(([word, line]) => word.test(first) && under.some((l) => line.test(l)));
}

/** Pasted [text] that is Mermaid code and nothing else, as the block that shows it as a diagram; else null. */
export function asDiagramBlock(text: string): string | null {
  const code = text.replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '');
  // (A ``` or ~~~ line: it is Markdown already, or would close the block early. The gap of two blank lines that tells
  // notes apart: it is more than one thing.)
  if (/^ {0,3}(```|~~~)/m.test(code) || /\n([ \t\u00a0]*\n){2,}/.test(code) || !looksMermaid(code)) return null;
  return `\`\`\`mermaid\n${code}\n\`\`\``;
}
