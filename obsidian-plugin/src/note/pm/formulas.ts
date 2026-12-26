// Keeps a table's formula cells saying their answers while the note is edited (design tables-and-excel.md section 3).
// The change goes into the same undo step as the typing that caused it. A cell someone typed into is no formula any
// more: their words stay.

import { Plugin } from 'prosemirror-state';
import { runsText, withResult } from '../calc';
import { formulaCells, inlineNodes } from './convert';
import { nodes } from './schema';

export function tableFormulas(): Plugin {
  return new Plugin({
    appendTransaction(trs, _old, state) {
      if (!trs.some((t) => t.docChanged)) return null;
      // While an input method is composing (Chinese, a phone's keyboard), the cell being typed in is left alone:
      // drawing it again would cut the word off. It is put right by the next change, and written right either way.
      const composing = trs.some((t) => t.getMeta('composition') !== undefined);
      const tr = state.tr;
      const tables: number[] = [];
      state.doc.forEach((block, pos) => { if (block.type === nodes.table) tables.push(pos); });
      // From the end, so the positions before stay where they are.
      for (const tablePos of tables.reverse()) {
        const table = state.doc.nodeAt(tablePos)!;
        let any = false;
        table.descendants((n) => { any ||= n.attrs.formula != null; return n.type === nodes.table_row; });
        if (!any) continue;
        for (const cell of formulaCells(table).flat().reverse()) {
          const pos = tablePos + cell.offset;
          const node = state.doc.nodeAt(pos)!;
          if (node.attrs.formula === null) continue;
          if (composing && state.selection.from > pos && state.selection.from < pos + node.nodeSize) continue;
          if (cell.answer === null) {
            tr.setNodeMarkup(pos, null, { ...node.attrs, formula: null, shown: null });
            continue;
          }
          if (node.attrs.shown !== cell.answer) tr.setNodeMarkup(pos, null, { ...node.attrs, shown: cell.answer });
          if (runsText(cell.runs) !== cell.answer) tr.replaceWith(pos + 1, pos + node.nodeSize - 1, inlineNodes(withResult(cell.runs, cell.answer)));
        }
      }
      return tr.docChanged ? tr : null;
    },
  });
}
