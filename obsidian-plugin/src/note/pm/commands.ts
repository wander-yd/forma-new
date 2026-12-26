// What keys and typing do in the note editor (design 2026-12-11, "目标行为"), as plain ProseMirror commands, so they
// are tested without a browser (pm.test.ts).
//
// - Enter: a new line; in a list, the next item (numbered on); in an empty item, one level out, then out of the list.
// - Tab / Shift+Tab: a line one level in / out (as far as the lines above allow); in a table, the next / previous cell,
//   and a new row after the last cell.
// - Backspace at the start of an item takes its marker away; of an indented line, one level out.
// - Ctrl+B / I / U, Ctrl+Alt+H (highlight), Ctrl+/ (numbered), Ctrl+. (bullets), Ctrl+Alt+1-3 (headings): OneNote.
// - Typing "1. ", "a. ", "- ", "* ", "# ", "[] " at a line's start, or **bold**, *italic*, ==highlight==, ~~strike~~,
//   `code`, formats it at once; Backspace right after undoes that, as Word's autocorrect does.

import { Fragment, MarkType, Node, NodeType, ResolvedPos } from 'prosemirror-model';
import { AllSelection, Command, EditorState, NodeSelection, Plugin, Selection, TextSelection, Transaction } from 'prosemirror-state';
import { chainCommands, deleteSelection, joinBackward, newlineInCode, selectNodeBackward, splitBlock, toggleMark } from 'prosemirror-commands';
import { InputRule, inputRules, undoInputRule } from 'prosemirror-inputrules';
import { closeHistory, redo, undo } from 'prosemirror-history';
import { addRowAfter, goToNextCell, isInTable } from 'prosemirror-tables';
import { itemMarker } from '../markers';
import { BlockSrc } from '../markdown';
import { ordinalOf, Style } from '../source';
import { hasDepth, marks, nodes, schema } from './schema';
import { wikiHref, wikiOf } from '../wikilink';
import { TYPED_LINK } from '../syntax/link';
import { reshape } from './lineid';
import { highlightLast } from './selection-tools';

/** A structural change (a new line, an indent, a list) is its own undo step, not part of the typing around it. */
const step = (tr: Transaction): Transaction => closeHistory(tr);

/** How deep a line can go. */
export const MAX_DEPTH = 8;

// ------------------------------------------------------------------ helpers

/**
 * The top-level blocks the selection touches: [node, pos]. A selection that ends at the very start of a line (a drag
 * or Shift+Down to it) does not take that line.
 */
function selectedBlocks(state: { doc: Node; selection: Selection }): { node: Node; pos: number }[] {
  const { from, to, empty } = state.selection;
  const out: { node: Node; pos: number }[] = [];
  state.doc.forEach((node, pos) => {
    const end = pos + node.nodeSize;
    if (empty ? from > pos && from < end : end > from && pos < to) out.push({ node, pos });
  });
  if (!empty && out.length > 1 && to <= out[out.length - 1].pos + 1) out.pop();
  return out;
}

/**
 * The deepest a line at [index] can go: one below the line above it (blank lines do not count; a heading, table or
 * code block above starts again at 0). Deeper would read back shallower (markdown.ts reads depth from the lines above).
 */
export function maxDepthAt(doc: Node, index: number): number {
  for (let i = index - 1; i >= 0; i--) {
    const n = doc.child(i);
    if (n.type === nodes.paragraph && n.content.size === 0) continue;
    if (hasDepth(n)) return Math.min(MAX_DEPTH, (n.attrs.depth as number) + 1);
    return 0;
  }
  return 0;
}

function indexOf(doc: Node, pos: number): number {
  return doc.resolve(pos).index(0);
}

/** A list marker typed at a line's start, as a style and a first number. */
const SRC_FOR = (style: Style, ord: number | undefined, head: string): BlockSrc => ({ raw: '', key: '', style, ord, head });

/** A bullet to-do that shows its bullet (stored as "• [ ] "). */
export const DOT_SRC: BlockSrc = SRC_FOR('bullet', undefined, '• ');
const hasDot = (n: Node): boolean => n.attrs.checked !== null && (n.attrs.src as BlockSrc | null)?.head?.trim() === '•';

// ------------------------------------------------------------------ depth

/** Tab / Shift+Tab outside a table: the selected lines one level in or out. */
export function shiftDepth(by: 1 | -1): Command {
  return (state, dispatch) => {
    const blocks = selectedBlocks(state).filter((b) => hasDepth(b.node));
    if (!blocks.length) return true; // Tab never leaves the editor
    const tr = state.tr;
    let changed = false;
    for (const b of blocks) {
      const now = tr.doc.nodeAt(b.pos)!;
      const depth = now.attrs.depth as number;
      const limit = maxDepthAt(tr.doc, indexOf(tr.doc, b.pos));
      const next = by > 0 ? Math.min(depth + 1, limit) : Math.max(0, depth - 1);
      if (next === depth) continue;
      tr.setNodeMarkup(b.pos, undefined, { ...now.attrs, depth: next });
      changed = true;
    }
    if (changed && dispatch) dispatch(step(tr).scrollIntoView());
    return true;
  };
}

// A pipe-table cell is one inline textblock. Hard breaks occupy one position,
// so these string offsets also address the original text, including marked runs.
function cellLine($pos: ResolvedPos) {
  const cell = $pos.parent;
  if (cell.type !== nodes.table_cell && cell.type !== nodes.table_header) return null;
  const text = cell.textBetween(0, cell.content.size, '', '\n');
  const from = text.slice(0, $pos.parentOffset).lastIndexOf('\n') + 1;
  const end = text.indexOf('\n', from);
  return { start: $pos.start() + from, text: text.slice(from, end < 0 ? undefined : end) };
}

/** The active list line takes priority over cell navigation, even at a depth limit. */
function shiftCellItem(delta: 1 | -1): Command {
  return (state, dispatch) => {
    const { $from, $to } = state.selection;
    if (!$from.sameParent($to)) return false;
    const line = cellLine($from);
    if (!line) return false;
    const depth = /^\t*/.exec(line.text)![0].length;
    const content = line.text.slice(depth);
    if (!itemMarker(content) && content !== '•') return false;
    if (!dispatch || (delta < 0 ? depth === 0 : depth >= MAX_DEPTH)) return true;
    const tr = state.tr;
    if (delta > 0) tr.insert(line.start, state.schema.text('\t'));
    else tr.delete(line.start, line.start + 1);
    dispatch(step(tr).scrollIntoView());
    return true;
  };
}

/** Tab in a table: the next cell; after the last one, a new row. */
const tabInTable: Command = (state, dispatch, view) => {
  if (!isInTable(state)) return false;
  if (goToNextCell(1)(state, dispatch)) return true;
  if (!dispatch) return true;
  addRowAfter(state, (tr) => {
    const next = state.apply(tr);
    dispatch(tr);
    goToNextCell(1)(next, dispatch, view);
  });
  return true;
};

const shiftTabInTable: Command = (state, dispatch) => {
  if (!isInTable(state)) return false;
  goToNextCell(-1)(state, dispatch);
  return true; // the first cell: stay
};

export const indent: Command = chainCommands(shiftCellItem(1), tabInTable, shiftDepth(1));
export const outdent: Command = chainCommands(shiftCellItem(-1), shiftTabInTable, shiftDepth(-1));

// ------------------------------------------------------------------ Enter

/** Enter in a table cell: a line break in the cell (a cell is one Markdown line; the break is <br>). */
const breakInCell: Command = (state, dispatch) => {
  if (!isInTable(state)) return false;
  if (dispatch) dispatch(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
  return true;
};

/** Enter in a list item: the next item, like it; in an empty one, one level out, then a plain line. */
const enterInItem: Command = (state, dispatch) => {
  const { $from, $to } = state.selection;
  const item = $from.parent;
  if (item.type !== nodes.item || !$from.sameParent($to)) return false;
  if (item.content.size === 0) {
    const pos = $from.before();
    const depth = item.attrs.depth as number;
    if (dispatch) {
      dispatch(step(depth > 0
        ? state.tr.setNodeMarkup(pos, undefined, { ...item.attrs, depth: depth - 1 })
        : reshape(state.tr, pos, nodes.paragraph, { depth: 0, src: null })));
    }
    return true;
  }
  if (dispatch) {
    const tr = state.tr;
    if (!state.selection.empty) tr.deleteSelection();
    const attrs = { style: item.attrs.style, depth: item.attrs.depth, checked: item.attrs.checked === null ? null : false, src: hasDot(item) ? DOT_SRC : null };
    const at = tr.selection.$from;
    // At the item's start: a new empty item above, and this one stays as it is (a ticked to-do stays ticked).
    if (at.parentOffset === 0) tr.insert(at.before(), nodes.item.create(attrs));
    else tr.split(at.pos, 1, [{ type: nodes.item, attrs }]);
    dispatch(step(tr).scrollIntoView());
  }
  return true;
};

/** Enter anywhere else: a new line at the same indent (after a heading, a plain line). */
const splitLine: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.isTextblock || $from.depth !== 1) return false;
  if (dispatch) {
    const tr = state.tr;
    if (!state.selection.empty) tr.deleteSelection();
    const at = tr.selection.$from;
    const block = at.parent;
    if (!block.isTextblock || at.depth !== 1) return false;
    const atEnd = at.parentOffset === at.parent.content.size;
    const type = block.type === nodes.heading && atEnd ? nodes.paragraph : block.type;
    const fresh = block.type === nodes.item && block.attrs.checked !== null ? { checked: false, wip: false } : {};
    const attrs = type === nodes.paragraph ? { depth: block.type === nodes.paragraph ? block.attrs.depth : 0, src: null } : { ...block.attrs, ...fresh, src: null, lid: null };
    // At the start of a line the id goes with the words, to the second half (a link to the line still finds it).
    const lid = at.parentOffset === 0 ? block.attrs.lid : null;
    tr.split(at.pos, 1, [{ type, attrs: { ...attrs, lid } }]);
    if (lid) tr.setNodeMarkup(at.before(), undefined, { ...block.attrs, lid: null, src: null });
    dispatch(step(tr).scrollIntoView());
  }
  return true;
};

export const enter: Command = chainCommands(newlineInCode, breakInCell, enterInItem, splitLine);

// ------------------------------------------------------------------ Backspace

/** Backspace at the start of an item: its marker goes (Word); of an indented line or a heading: one level out. */
const backspaceAtStart: Command = (state, dispatch) => {
  const { $cursor } = state.selection as TextSelection;
  if (!$cursor || $cursor.parentOffset > 0 || $cursor.depth !== 1) return false;
  const n = $cursor.parent;
  const pos = $cursor.before();
  if (n.type === nodes.item) {
    if (dispatch) dispatch(step(reshape(state.tr, pos, nodes.paragraph, { depth: n.attrs.depth, src: null })));
    return true;
  }
  if (n.type === nodes.heading) {
    if (dispatch) dispatch(step(reshape(state.tr, pos, nodes.paragraph, { depth: 0, src: null })));
    return true;
  }
  if (n.type === nodes.paragraph && (n.attrs.depth as number) > 0) {
    if (dispatch) dispatch(step(state.tr.setNodeMarkup(pos, undefined, { ...n.attrs, depth: (n.attrs.depth as number) - 1 })));
    return true;
  }
  return false;
};

export const backspace: Command = chainCommands(undoInputRule, deleteSelection, backspaceAtStart, joinBackward, selectNodeBackward);

// ------------------------------------------------------------------ block formats

/** The textblocks the selection touches (top level only: not table cells or code). */
export function selectedLines(state: { doc: Node; selection: Selection }): { node: Node; pos: number }[] {
  return selectedBlocks(state).filter((b) => b.node.type === nodes.paragraph || b.node.type === nodes.heading || b.node.type === nodes.item);
}

/**
 * Ctrl+. in a table cell: a cell is one inline block whose lines are hard breaks, so a bullet there is the text "• ".
 * Every line the selection touches gets one (after its tabs), or loses it if they all have one.
 */
function toggleCellBullets(state: EditorState, dispatch?: (tr: Transaction) => void): boolean {
  const { $from, $to, empty } = state.selection;
  if (!$from.sameParent($to) || !cellLine($from)) return false;
  const cell = $from.parent;
  const text = cell.textBetween(0, cell.content.size, '', '\n');
  const base = $from.start();
  const lines: { start: number; tabs: number; body: string }[] = [];
  let at = 0;
  for (const raw of text.split('\n')) {
    const end = at + raw.length;
    // A selection that stops at the very start of a line, or starts at the very end of one, does not take that line.
    const touched = empty ? $from.parentOffset >= at && $from.parentOffset <= end : at <= $to.parentOffset && end >= $from.parentOffset && !(at === $to.parentOffset && at > $from.parentOffset) && !(end === $from.parentOffset && end < $to.parentOffset);
    if (touched) {
      const tabs = /^\t*/.exec(raw)![0].length;
      lines.push({ start: base + at + tabs, tabs, body: raw.slice(tabs) });
    }
    at = end + 1;
  }
  if (!lines.length) return false;
  // Blank lines between others stay blank (they would never toggle off); a lone blank line is an empty cell and gets a bullet.
  if (lines.some((l) => l.body !== '')) lines.splice(0, lines.length, ...lines.filter((l) => l.body !== ''));
  const bulleted = (body: string): boolean => body === '•' || /^•\s/.test(body);
  const all = lines.every((l) => bulleted(l.body));
  if (dispatch) {
    const tr = state.tr;
    for (const l of [...lines].reverse()) {
      if (all) {
        tr.delete(l.start, l.start + (l.body === '•' ? 1 : /^•\s*/.exec(l.body)![0].length));
        continue;
      }
      if (bulleted(l.body)) continue;
      // Another marker ("1. ", "- ") becomes the bullet.
      const other = itemMarker(l.body);
      if (other) tr.delete(l.start, l.start + other.len);
      tr.insert(l.start, state.schema.text('• ')); // no marks: a bold line does not make its bullet bold
    }
    dispatch(step(tr).scrollIntoView());
  }
  return true;
}

/**
 * The lines a block command (bullets, numbers, headings) works on, in a transaction to dispatch. A line break inside a
 * block (Shift+Enter, a pasted break) is a line of its own: such a block is split there first (saving does the same, as
 * a note's lines are its blocks), so the command takes the lines the selection touches, one by one. A caret takes its own line.
 */
function linesToChange(state: EditorState): { tr: Transaction; lines: { node: Node; pos: number }[] } {
  const tr = state.tr;
  // Last block first, last break first: the positions still to do stay as they were.
  for (const { node: block, pos } of selectedLines(state).reverse()) {
    const at: number[] = [];
    block.forEach((c, off) => { if (c.type === nodes.hard_break) at.push(pos + 1 + off); });
    if (!at.length) continue;
    // Every piece is a new line: none keeps the text this block was read from (its first piece would, split alone).
    tr.setNodeMarkup(pos, undefined, { ...block.attrs, src: null });
    const attrs = { ...block.attrs, src: null, ...(block.type === nodes.item && block.attrs.checked !== null ? { checked: false, wip: false } : {}) };
    for (const p of at.reverse()) {
      // Split after the break, then take the break away: a position before it stays at the end of its line.
      tr.split(p + 1, 1, [{ type: block.type, attrs }]);
      tr.delete(p, p + 1);
    }
  }
  return { tr, lines: selectedLines({ doc: tr.doc, selection: tr.selection }) };
}

/** Ctrl+/ and Ctrl+. : the lines become a list of [style], or plain lines if they all are one already. */
export function toggleList(style: Style): Command {
  return (state, dispatch) => {
    const { tr, lines } = linesToChange(state);
    if (!lines.length) return style === 'bullet' ? toggleCellBullets(state, dispatch) : false;
    const all = lines.every((l) => l.node.type === nodes.item && l.node.attrs.style === style);
    if (dispatch) {
      for (const l of lines) {
        const depth = l.node.type === nodes.heading ? 0 : (l.node.attrs.depth as number);
        if (all) reshape(tr, l.pos, nodes.paragraph, { depth, src: null });
        else reshape(tr, l.pos, nodes.item, { style, depth, checked: l.node.type === nodes.item ? l.node.attrs.checked : null, wip: l.node.type === nodes.item && l.node.attrs.wip, src: null });
      }
      dispatch(step(tr).scrollIntoView());
    }
    return true;
  };
}

/** Ctrl+Alt+1-3: the lines become headings of [level], or plain lines if they are already. */
export function toggleHeading(level: number): Command {
  return (state, dispatch) => {
    const { tr, lines } = linesToChange(state);
    if (!lines.length) return false;
    const all = lines.every((l) => l.node.type === nodes.heading && l.node.attrs.level === level);
    if (dispatch) {
      for (const l of lines) {
        if (all) reshape(tr, l.pos, nodes.paragraph, { depth: 0, src: null });
        else reshape(tr, l.pos, nodes.heading, { level, src: null });
      }
      dispatch(step(tr).scrollIntoView());
    }
    return true;
  };
}

/**
 * The Style box at the top of the space: the lines become heading [level] (1 to 3), or body text for 0 (a heading only:
 * a list line stays as it is). It sets the style, where Ctrl+Alt+1-3 toggle it.
 */
export function setHeading(level: number): Command {
  return (state, dispatch) => {
    const lines = selectedLines(state);
    if (!lines.length) return false;
    if (dispatch) {
      const tr = state.tr;
      for (const l of lines) {
        const n = l.node;
        if (level === 0) {
          if (n.type === nodes.heading) reshape(tr, l.pos, nodes.paragraph, { depth: 0, src: null });
        } else if (!(n.type === nodes.heading && n.attrs.level === level)) reshape(tr, l.pos, nodes.heading, { level, src: null });
      }
      // Nothing to change (the style is the line's already): no empty undo step.
      if (tr.docChanged) dispatch(step(tr).scrollIntoView());
    }
    return true;
  };
}

// ------------------------------------------------------------------ links

/** The range of the link around [pos] (the run of text with that one link that holds pos), or null. */
export function linkRange(state: EditorState, pos: number): { from: number; to: number; href: string } | null {
  const $pos = state.doc.resolve(pos);
  const parent = $pos.parent;
  const link = (n: Node | null | undefined): string | null => (n ? (marks.link.isInSet(n.marks)?.attrs.href as string | undefined) ?? null : null);
  // The runs of neighbouring pieces with the same link; the first one that holds pos.
  let off = $pos.start();
  let run: { from: number; to: number; href: string } | null = null;
  let hit: { from: number; to: number; href: string } | null = null;
  parent.forEach((c) => {
    const end = off + c.nodeSize;
    const href = link(c);
    if (href !== null && run && run.href === href) run.to = end;
    else run = href !== null ? { from: off, to: end, href } : null;
    // The same object as [run]: if the run goes on past this piece, the hit grows with it.
    if (!hit && run && run.from <= pos && pos <= run.to) hit = run;
    off = end;
  });
  return hit;
}

/** The link the selection is in, or the selection as a range to link. */
export function linkTarget(state: EditorState): { from: number; to: number; href: string; text: string } {
  const { from, to, empty } = state.selection;
  const r = empty ? linkRange(state, from) : null;
  if (r) return { ...r, text: state.doc.textBetween(r.from, r.to) };
  const href = empty ? '' : ((marks.link.isInSet(state.doc.resolve(from + 1).marks())?.attrs.href as string | undefined) ?? '');
  return { from, to, href, text: state.doc.textBetween(from, to) };
}

/**
 * Sets the link on [from, to] to [href]; an empty href takes the link off. With nothing selected, [text] (else the
 * address) goes in as linked text; with a selection, [text] (when it is other words) replaces the selected words.
 */
export function setLink(from: number, to: number, href: string, text?: string | null): Command {
  return (state, dispatch) => {
    if (!dispatch) return true;
    const tr = state.tr;
    const h = href.trim();
    if (from === to) {
      if (h === '') return false;
      const shown = text || (wikiOf(h) ?? h); // a link to a note shows its text, else its target
      tr.insert(from, state.schema.text(shown, [marks.link.create({ href: h })]));
      tr.setSelection(TextSelection.create(tr.doc, from + shown.length));
    } else if (text && text !== state.doc.textBetween(from, to)) {
      // Other words than the selected ones (Text to display): they take the place of the selection, with its marks.
      const keep = marks.link.removeFromSet(state.doc.resolve(from + 1).marks());
      const shown = state.schema.text(text, h === '' ? keep : marks.link.create({ href: h }).addToSet(keep));
      tr.replaceWith(from, to, shown);
      tr.setSelection(TextSelection.create(tr.doc, from + text.length));
    } else {
      tr.removeMark(from, to, marks.link);
      if (h !== '') tr.addMark(from, to, marks.link.create({ href: h }));
      tr.setSelection(TextSelection.create(tr.doc, to));
    }
    dispatch(step(tr).scrollIntoView());
    return true;
  };
}

/** Does pasted text look like one address (it becomes a link)? */
export const isAddress = (text: string): boolean => /^(https?:\/\/|mailto:|obsidian:\/\/)\S+$/i.test(text.trim());

// ------------------------------------------------------------------ typing shortcuts

/** At a plain line's start: "1. ", "a) ", "- ", "# ", "[] " ... make it a list item, a heading or a to-do. */
function lineRule(re: RegExp, make: (m: RegExpMatchArray, line: Node) => { type: NodeType; attrs: Record<string, unknown> } | null): InputRule {
  return new InputRule(re, (state, match, start, end) => {
    const $start = state.doc.resolve(start);
    if ($start.depth !== 1) return null; // not in a table cell
    const line = $start.parent;
    const to = make(match, line);
    if (!to) return null;
    const tr = state.tr.delete(start, end);
    reshape(tr, $start.before(), to.type, to.attrs);
    return tr;
  });
}

const fromPlain = (line: Node): boolean => line.type === nodes.paragraph;

/** The rules for line starts. */
export const lineRules: InputRule[] = [
  // A real bullet and tab indentation survive the Markdown cell's inline-only format.
  new InputRule(/- $/, (state, _match, start, end) => {
    const line = cellLine(state.doc.resolve(start));
    if (!line || start !== line.start) return null;
    return state.tr.insertText('• ', start, end);
  }),
  lineRule(/^(#{1,3})\s$/, (m, line) => (fromPlain(line) || line.type === nodes.heading ? { type: nodes.heading, attrs: { level: m[1].length, src: null } } : null)),
  lineRule(/^([-*+•])\s$/, (m, line) => (fromPlain(line) ? { type: nodes.item, attrs: { style: 'bullet', depth: line.attrs.depth, checked: null, src: null } } : null)),
  lineRule(/^(\d{1,3})([.)])\s$/, (m, line) => (fromPlain(line)
    ? { type: nodes.item, attrs: { style: 'num', depth: line.attrs.depth, checked: null, src: SRC_FOR('num', Number(m[1]), `1${m[2]} `) } } : null)),
  lineRule(/^([ivx]{1,4}|[IVX]{1,4}|[a-zA-Z])([.)])\s$/, (m, line) => {
    if (!fromPlain(line)) return null;
    const roman = /^[ivx]+$/.test(m[1]) && (m[1] !== 'v' && m[1] !== 'x') ? 'roman' : /^[IVX]+$/.test(m[1]) && m[1] !== 'V' && m[1] !== 'X' ? 'ROMAN' : null;
    if (m[1].length > 1 && !roman) return null;
    const style: Style = roman ?? (m[1] === m[1].toLowerCase() ? 'alpha' : 'ALPHA');
    return { type: nodes.item, attrs: { style, depth: line.attrs.depth, checked: null, src: SRC_FOR(style, ordinalOf(m[1], style), `a${m[2]} `) } };
  }),
  // A to-do: "[] " or "[ ] " on a plain line, or in a bullet item ("- [ ] ").
  // On a bullet item ("- [] ") the bullet stays in front of the box; on a numbered one the number does.
  lineRule(/^\[([ xX/]?)\]\s$/, (m, line) => {
    const box = { checked: /x/i.test(m[1]), wip: m[1] === '/' };
    if (fromPlain(line)) return { type: nodes.item, attrs: { style: 'bullet', depth: line.attrs.depth, ...box, src: null } };
    if (line.type === nodes.item && line.attrs.checked === null) {
      const src = line.attrs.style === 'bullet' ? DOT_SRC : null;
      return { type: nodes.item, attrs: { ...line.attrs, ...box, src } };
    }
    return null;
  }),
];

/** **x**, *x*, ==x==, ~~x~~, `x`: the text gets the mark and the symbols go. */
function markRule(re: RegExp, type: MarkType): InputRule {
  return new InputRule(re, (state, match, start, end) => {
    const inner = match[2];
    if (!inner || /^\s|\s$/.test(inner)) return null;
    const $start = state.doc.resolve(start);
    if ($start.parent.type.spec.code) return null;
    // A formula being typed keeps its "*" (12*3*5 is not italic).
    if (($start.parent.type === nodes.table_cell || $start.parent.type === nodes.table_header) && /^\s*=(?!=)/.test($start.parent.textContent)) return null;
    const lead = match[1].length;
    const textStart = start + lead;
    const tr = state.tr;
    // The typed closing symbols are not in the document yet (the rule runs before the last character goes in).
    const opening = match[0].length - lead - inner.length - (match[3]?.length ?? 0);
    const closingTyped = end - (textStart + opening + inner.length);
    tr.delete(textStart + opening + inner.length, textStart + opening + inner.length + closingTyped);
    tr.delete(textStart, textStart + opening);
    tr.addMark(textStart, textStart + inner.length, type.create());
    tr.removeStoredMark(type);
    return tr;
  });
}

export const markRules: InputRule[] = [
  markRule(/(^|[^*\\])\*\*([^*]+)(\*\*)$/, marks.bold),
  markRule(/(^|[^*\\])\*([^*]+)(\*)$/, marks.italic),
  markRule(/(^|[^=\\])==([^=]+)(==)$/, marks.highlight),
  markRule(/(^|[^~\\])~~([^~]+)(~~)$/, marks.strike),
  markRule(/(^|[^`\\])`([^`]+)(`)$/, marks.code),
];

/**
 * A link typed in a Node's title (syntax/link.ts TYPED_LINK) is one, as the same text is on a phone (it was kept as plain words,
 * with its brackets escaped). Not after "!" (a picture's line).
 */
export const linkRule = new InputRule(TYPED_LINK, (state, match, start, end) => {
  const from = start + match[1].length, target = match[2].trim();
  if (target === '' || state.doc.resolve(from).parent.type.spec.code || state.doc.rangeHasMark(from, end, marks.code)) return null;
  // Code being typed (its closing backtick is not there yet) keeps its brackets.
  const before = state.doc.textBetween(state.doc.resolve(from).start(), from, undefined, '\ufffc');
  if ((before.match(/`/g) ?? []).length % 2 === 1) return null;
  const words = match[3]?.trim() || target;
  // Bold that was on goes on after the link (the link itself takes no other mark, wikiPlain).
  const on = (state.storedMarks ?? state.doc.resolve(end).marks()).filter((m) => m.type !== marks.link);
  return state.tr.replaceWith(from, end, schema.text(words, [marks.link.create({ href: wikiHref(target) })])).setStoredMarks(on);
});

/** What typing turns into formatting. [lines] false (a Node's title): only the words' marks and links, no lists or headings. */
export const typingRules = (lines = true): ReturnType<typeof inputRules> => inputRules({ rules: [...(lines ? lineRules : [linkRule]), ...markRules] });

// ------------------------------------------------------------------ keys

/** ☐: the lines become to-dos (a box in front), or lose their box if they all have one; a bullet to-do becomes a plain line. */
export const toggleTodo: Command = (state, dispatch) => {
  const lines = selectedLines(state);
  if (!lines.length) return false;
  const all = lines.every((l) => l.node.type === nodes.item && l.node.attrs.checked !== null);
  if (dispatch) {
    const tr = state.tr;
    for (const l of lines) {
      const n = l.node;
      if (all) {
        // A bullet to-do goes back to a plain line; a numbered one keeps its number.
        if (n.attrs.style === 'bullet') reshape(tr, l.pos, nodes.paragraph, { depth: n.attrs.depth, src: null });
        else tr.setNodeMarkup(l.pos, undefined, { ...n.attrs, checked: null, wip: false, src: null });
      } else if (n.type === nodes.item) {
        if (n.attrs.checked === null) tr.setNodeMarkup(l.pos, undefined, { ...n.attrs, checked: false, src: null });
      } else {
        const depth = n.type === nodes.heading ? 0 : (n.attrs.depth as number);
        reshape(tr, l.pos, nodes.item, { style: 'bullet', depth, checked: false, src: null });
      }
    }
    dispatch(closeHistory(tr).scrollIntoView());
  }
  return true;
};

/** The editor's keys, by ProseMirror's key names ("Mod" is Ctrl, or Cmd on a Mac). */
export const keys: Record<string, Command> = {
  Enter: enter,
  'Shift-Enter': chainCommands(newlineInCode, (state, dispatch) => {
    if (dispatch) dispatch(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
    return true;
  }),
  'Mod-Enter': enter,
  'Ctrl-Enter': enter, // the Mac's Ctrl+Enter too (Mod is Cmd there)
  Backspace: backspace,
  Tab: indent,
  'Shift-Tab': outdent,
  'Mod-b': toggleMark(marks.bold),
  'Mod-i': toggleMark(marks.italic),
  'Mod-u': toggleMark(marks.underline),
  'Mod-Alt-h': highlightLast,
  'Mod-1': toggleTodo,
  'Mod-/': toggleList('num'),
  'Mod-.': toggleList('bullet'),
  'Mod-Alt-1': toggleHeading(1),
  'Mod-Alt-2': toggleHeading(2),
  'Mod-Alt-3': toggleHeading(3),
  'Mod-z': undo,
  'Mod-y': redo,
  'Mod-Shift-z': redo,
};

/**
 * A Node's title (design node-title-editing.md, A2): Enter is [enter] (it ends the title, as in XMind), Shift+Enter and
 * Ctrl+Enter start a new line, and the keys that make lists, to-dos, headings or indents do nothing (a title has none).
 */
export function titleKeys(enter: Command): Record<string, Command> {
  // The whole title picked (it opens so): the line break takes its place, as in the text box (splitBlock leaves an
  // AllSelection alone).
  const newLine: Command = (state, dispatch) => {
    // After a picture (the caret in the gap beside it, or the picture picked): a new line of words below it.
    const sel = state.selection;
    if (!(sel instanceof AllSelection) && !(sel instanceof TextSelection)) {
      if (dispatch) {
        const at = sel instanceof NodeSelection ? sel.to : sel.from;
        const tr = state.tr.insert(at, nodes.paragraph.create());
        dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView());
      }
      return true;
    }
    // The new line is new: it does not take the line it came from as written (convert.ts titleTextOf).
    if (!(state.selection instanceof AllSelection)) {
      return splitBlock(state, dispatch && ((tr: Transaction) => {
        const $at = tr.selection.$from;
        if ($at.depth > 0) {
          // The words that moved down keep it when the line was split at its start (the empty line above is the new one).
          const second = $at.node(1), at = $at.before(1);
          const first = tr.doc.resolve(at).nodeBefore;
          const fresh = first && first.content.size === 0 ? { node: first, pos: at - first.nodeSize } : { node: second, pos: at };
          if (fresh.node.attrs.src) tr.setNodeMarkup(fresh.pos, undefined, { ...fresh.node.attrs, src: null });
        }
        dispatch(tr);
      }));
    }
    if (dispatch) {
      const tr = state.tr.replaceWith(0, state.doc.content.size, [nodes.paragraph.create(), nodes.paragraph.create()]);
      dispatch(tr.setSelection(TextSelection.atEnd(tr.doc)).scrollIntoView());
    }
    return true;
  };
  const nothing: Command = () => true;
  return {
    ...keys, Enter: enter, 'Shift-Enter': newLine, 'Mod-Enter': newLine, 'Ctrl-Enter': newLine,
    Tab: nothing, 'Shift-Tab': nothing, 'Mod-1': nothing, 'Mod-/': nothing, 'Mod-.': nothing,
    'Mod-Alt-1': nothing, 'Mod-Alt-2': nothing, 'Mod-Alt-3': nothing,
  };
}

/**
 * Add link… on a Node (A3): a title of one line of words is picked whole, so the link box shows its words and the link
 * goes on all of them; any other title (two lines, a picture, nothing yet) gets the caret at its end, where the link goes in.
 */
export const titleLinkSelection: Command = (state, dispatch) => {
  const only = state.doc.childCount === 1 ? state.doc.firstChild! : null;
  const words = only?.isTextblock && only.content.size > 0 && only.textContent.length === only.content.size;
  if (dispatch) dispatch(state.tr.setSelection(words ? TextSelection.create(state.doc, 1, 1 + only.content.size) : Selection.atEnd(state.doc)));
  return true;
};

/** Runs [cmd] on [state] and returns the state after it (tests). */
export function run(state: EditorState, cmd: Command): EditorState {
  let next = state;
  cmd(state, (tr: Transaction) => { next = next.apply(tr); });
  return next;
}

export { Fragment };

/**
 * Text that is a link to a note keeps no bold, italic or other marks: the [[target|text]] form has no room for them,
 * so they would show now and be gone when the note is saved and opened again.
 */
export function wikiPlain(): Plugin {
  return new Plugin({
    appendTransaction(trs, _old, state) {
      if (!trs.some((t) => t.docChanged)) return null;
      let tr: Transaction | null = null;
      state.doc.descendants((node, pos) => {
        if (!node.isText) return;
        const link = marks.link.isInSet(node.marks);
        if (!link || wikiOf(link.attrs.href as string) === null) return;
        for (const m of node.marks) if (m.type !== marks.link) (tr ??= state.tr).removeMark(pos, pos + node.nodeSize, m.type);
      });
      return tr;
    },
  });
}
