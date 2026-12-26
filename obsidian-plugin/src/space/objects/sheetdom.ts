// The frame of a sheet on the map as elements (sheetspots.ts): a small table from the sheet's top left and, when the file
// has more than one sheet, their names under it. A press on the table is the Node's own (it takes none); a tap on a name
// is taken by SheetSpots.tapAt. What the file holds is only ever set as text.

import type { Size } from '../../attach/imagesize';
import { SHEET_ROW, colWidths, moreWidth, sheetGrid, tabWidth, tabsHeight, tabsShown } from '../../attach/sheetgrid';
import { ensureNoteStyles } from '../../note/css';
import type { SheetTable } from '../../sheet/model';

const SVG = 'http://www.w3.org/2000/svg';

/** What the button that lists all sheets says it is (data-sheet-tab). */
export const MORE_SHEETS = 'more';

/** What a frame shows. Without [table]: [words] (the file's name while it is read, or why a sheet cannot be shown). */
export interface SheetView { names?: readonly string[]; at?: number; table?: SheetTable | null; words: string }

export function sheetDom(doc: Document, id: string, view: SheetView, size: Size, phone: boolean): { face: SVGForeignObjectElement; fit(size: Size): void } {
  ensureNoteStyles(doc);
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const face = doc.createElementNS(SVG, 'foreignObject');
  face.setAttribute('class', 'fn-fo');
  const frame = make('div', 'fn-sheet');
  frame.dataset.sheetId = id;
  face.appendChild(frame);
  const widths = view.table ? colWidths(view.table) : [];
  const fit = ({ w, h }: Size): void => {
    const names = view.names ?? [], tabbed = names.length > 1;
    const body = make('div', 'fn-sheet-body');
    const table = view.table;
    if (!table || table.rows.length === 0 || table.cols.length === 0) {
      body.appendChild(make('div', 'fn-sheet-words', table ? 'This sheet is empty.' : view.words));
    } else {
      const grid = sheetGrid(table, widths, { w, h: h - (tabbed ? tabsHeight(phone) : 0) });
      const t = make('table'), cols = make('colgroup'), rows = make('tbody');
      t.style.width = `${grid.cols.reduce((n, x) => n + x, 0)}px`;
      for (const width of grid.cols) {
        const col = make('col');
        col.style.width = `${width}px`;
        cols.appendChild(col);
      }
      for (const cells of grid.rows) {
        const tr = make('tr');
        tr.style.height = `${SHEET_ROW}px`;
        for (const c of cells) {
          // (A row keeps one height: what a cell has on several lines stands on one.)
          const td = make('td', `fn-sheet-${c.kind}`, c.text.replace(/\s*\n\s*/g, ' '));
          if (c.colSpan > 1) td.colSpan = c.colSpan;
          if (c.rowSpan > 1) td.rowSpan = c.rowSpan;
          tr.appendChild(td);
        }
        rows.appendChild(tr);
      }
      t.append(cols, rows);
      body.appendChild(t);
    }
    frame.replaceChildren(body);
    if (!tabbed) return;
    const tabs = make('div', 'fn-sheet-tabs');
    tabs.style.height = `${tabsHeight(phone)}px`;
    const at = view.at ?? 0, shown = tabsShown(names, at, w - 2, phone);
    const tab = (which: string, words: string, width: number, on: boolean): void => {
      const b = make('div', on ? 'fn-sheet-tab fn-sheet-on' : 'fn-sheet-tab', words);
      b.dataset.sheetTab = which;
      b.style.width = `${width}px`;
      tabs.appendChild(b);
    };
    for (let i = shown.from; i < shown.to; i++) tab(`${i}`, names[i], tabWidth(names[i], phone), i === at);
    if (shown.more) tab(MORE_SHEETS, '⋯', moreWidth(phone), false);
    frame.appendChild(tabs);
  };
  fit(size);
  return { face, fit };
}
