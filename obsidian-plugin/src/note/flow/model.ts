// What a flowchart's code means, as the app's diagram drawer reads it, in a form two versions can be compared in: an edit
// is only kept when the new code means the old one with that one thing changed (docs/design/flowchart.md, M3).

/** The parts of the drawer's (Pele's) reading of a flowchart that are used here. */
export interface FlowModel {
  type: string;
  direction?: string;
  nodes: Map<string, ModelNode>;
  edges: ModelEdge[];
  subgraphs: { id: string; nodes: string[] }[];
  tooltips?: Map<string, string>;
}
export interface ModelNode { id: string; text?: string; labelType?: string; type?: string; [more: string]: unknown }
export interface ModelEdge { start: string; end: string; text: string; labelType?: string; id?: string; isUserDefinedId?: boolean; [more: string]: unknown }

/** Reads code as the drawer does, or throws where it could not draw it. */
export type FlowParser = (code: string) => unknown;

export type Shape = 'step' | 'decision' | 'end';

const KIND: Record<string, Shape> = {
  square: 'step', rect: 'step', rectangle: 'step', proc: 'step', process: 'step',
  diamond: 'decision', diam: 'decision', decision: 'decision', question: 'decision',
  stadium: 'end', pill: 'end', terminal: 'end', round: 'end', rounded: 'end', event: 'end',
};
/** Which of the three shapes a step has; 'other' for any more that Mermaid knows. */
export const shapeOf = (n: ModelNode): Shape | 'other' => (n.img || n.icon ? 'other' : n.type === undefined ? 'step' : KIND[n.type] ?? 'other');

/** One thing (a step or a line) as plain values that can be compared. */
export type Fact = Record<string, unknown>;
export interface Facts {
  steps: Map<string, Fact>;
  lines: Fact[];
  /** Everything else that is said: direction, title, classes, … */
  rest: Fact;
  /** The groups in order: which steps each holds. */
  groups: { fact: Fact; holds: Set<string> }[];
  tips: Map<string, string>;
}

const isMarkdown = (label: string | undefined): boolean => label === 'markdown';
/** Left out: how the drawer keeps its books, all of it derived from what is compared. */
const BOOKS = new Set(['nodes', 'edges', 'subgraphs', 'tooltips', 'subgraphLookup', 'members', 'edgeById', 'pairCount', 'subCount', 'options']);

export function factsOf(m: FlowModel): Facts {
  const groups = new Set(m.subgraphs.map((g) => g.id)), steps = new Map<string, Fact>();
  for (const n of m.nodes.values()) {
    const { labelType, type, ...more } = n;
    const fact: Fact = { ...more, markdown: isMarkdown(labelType), type: type ?? 'square' };
    // A group named in a line is a node to the drawer too; only what is said about it counts.
    if (groups.has(n.id)) { fact.group = true; delete fact.text; delete fact.type; delete fact.markdown; }
    steps.set(n.id, fact);
  }
  return {
    steps,
    lines: m.edges.map(({ labelType, id, ...more }) => ({ ...more, markdown: isMarkdown(labelType), name: more.isUserDefinedId ? id : undefined })),
    rest: Object.fromEntries(Object.entries(m).filter(([k]) => !BOOKS.has(k))),
    // (A ; in a group is counted as something it holds.)
    groups: m.subgraphs.map(({ nodes, ...fact }) => ({ fact, holds: new Set(nodes.filter((n) => n !== ';')) })),
    tips: new Map(m.tooltips ?? []),
  };
}

/** [v] as text that is equal for equal values, whatever the order of keys. */
function flat(v: unknown): string {
  if (v instanceof Map) return `{${[...v].map(([k, x]) => `${JSON.stringify(k)}:${flat(x)}`).sort().join()}}`;
  if (v instanceof Set) return `<${[...v].map(flat).sort().join()}>`;
  if (Array.isArray(v)) return `[${v.map(flat).join()}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${JSON.stringify(k)}:${flat(x)}`).sort().join()}}`;
  return JSON.stringify(v) ?? 'undefined';
}

/** Do [a] and [b] mean the same diagram? (The order in which steps were first named is not a difference.) */
export function sameFacts(a: Facts, b: Facts): boolean {
  // A group with nothing said about it is the same whether a line names it or not.
  const silent = (s: Fact): boolean => !!s.group && [s.styles, s.classes].every((x) => !(x as unknown[] | undefined)?.length);
  const plain = (f: Facts): Facts => ({ ...f, steps: new Map([...f.steps].filter(([, s]) => !silent(s))) });
  return flat(plain(a)) === flat(plain(b));
}
