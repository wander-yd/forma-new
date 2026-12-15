// The ids of the lines in the editor (note/syntax/lineid.ts). A line is the same line when its words change, when it
// becomes a list item or a heading, and when it moves; an id is on one line only. So after every change: a line made
// by splitting or pasting that carries an id another line has loses it (the line that was there before keeps it).

import { Node, NodeType } from 'prosemirror-model';
import { Plugin, Transaction } from 'prosemirror-state';

/** setNodeMarkup for a line that becomes another kind of line (a list item, a heading, a plain line): it is the same line, so it keeps its id. */
export function reshape(tr: Transaction, pos: number, type: NodeType, attrs: Record<string, unknown>): Transaction {
  return tr.setNodeMarkup(pos, type, { ...attrs, lid: attrs.lid ?? tr.doc.nodeAt(pos)?.attrs.lid ?? null });
}

/** The top-level lines of [doc] that carry an id, with where they are. */
function carriers(doc: Node): Map<string, { pos: number; node: Node }[]> {
  const out = new Map<string, { pos: number; node: Node }[]>();
  doc.forEach((node, pos) => {
    const lid = node.attrs.lid as string | null | undefined;
    if (typeof lid !== 'string') return;
    const list = out.get(lid) ?? [];
    list.push({ pos, node });
    out.set(lid, list);
  });
  return out;
}

/**
 * Which of the lines [group] that carry one id keeps it. One that was in the document before (the very same node: a
 * paste, or a copy made some other way, puts a second one in) keeps it; else the first with words in it (a line split
 * in two: the id stays with the first half, and with the words when Enter was pressed at the start).
 */
function keeper(group: { pos: number; node: Node }[], before: Set<Node>): number {
  const old = group.findIndex((c) => before.has(c.node));
  if (old >= 0) return old;
  const words = group.findIndex((c) => c.node.content.size > 0);
  return words >= 0 ? words : 0;
}

/** The plugin: no id is on two lines. */
export function lineIds(): Plugin {
  return new Plugin({
    appendTransaction(trs, oldState, newState) {
      if (!trs.some((t) => t.docChanged)) return null;
      const now = carriers(newState.doc);
      let tr: Transaction | null = null;
      let before: Set<Node> | null = null;
      for (const group of now.values()) {
        if (group.length < 2) continue;
        if (!before) { before = new Set<Node>(); oldState.doc.forEach((n) => { before!.add(n); }); }
        const keep = keeper(group, before);
        tr ??= newState.tr;
        group.forEach((c, i) => { if (i !== keep) tr!.setNodeMarkup(c.pos, undefined, { ...c.node.attrs, lid: null }); });
      }
      return tr;
    },
  });
}
