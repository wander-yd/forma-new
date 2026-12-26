// The line, the frame and the memory of an Excel or CSV file shown on the space (docs/design/tables-and-excel.md E2).
import assert from 'node:assert/strict';
import { parseEmbedLine } from '../note/syntax/embed';
import { type SheetTable, openSheetFile } from '../sheet/open';
import { canResize, fileBox } from './free';
import { resizeFrame } from './resize';
import { SHEET_ROW, colName, colStarts, colWidths, inSight, sheetBox, sheetGrid, tabsShown, textUnits } from './sheetgrid';
import { showsSheet, sheetSize, startSheet } from './sheetline';
import { SheetMemory, SHEETS_KEY } from './sheetmemory';

const e = (line: string) => parseEmbedLine(line)!;

// The line: a size that is not a card's shows the sheet; a card stays a card; "#name" is where it starts.
{
  assert.equal(showsSheet(e('![[a/账.xlsx]]')), false, 'no size: the card');
  assert.equal(showsSheet(e('![[账.xlsx|260x64]]')), false, "a card's shape: the card");
  assert.equal(showsSheet(e('![[账.xlsx|600x300]]')), true);
  assert.equal(showsSheet(e('![[b.CSV#x|400x200]]')), true);
  assert.equal(showsSheet(e('![[old.xls|400x200]]')), true, 'an old .xls says what to do with it');
  assert.equal(showsSheet(e('![[a.pdf|400x200]]')), false);
  assert.equal(canResize('账.xlsx'), false, 'its card has a fixed size');
  assert.equal(startSheet('账.xlsx'), null);
  assert.equal(startSheet('账.xlsx#'), null);
  assert.equal(startSheet('Files/账.xlsx#Sheet 2'), 'Sheet 2');
  assert.deepEqual(fileBox(e('![[账.xlsx|600x300]]'), null), { w: 600, h: 300 });
  assert.deepEqual(fileBox(e('![[账.xlsx|20x10]]'), null), { w: 160, h: 66 }, 'never smaller than a column and a row');
  assert.deepEqual(fileBox(e('![[账.xlsx]]'), null), { w: 260, h: 64 });
  assert.equal(showsSheet({ target: 'a.csv', width: sheetSize(260, 66).w, height: sheetSize(260, 66).h }), true, 'a frame never takes a card shape');
}

// The frame shows the top left of the sheet: as many columns and rows as it has room for.
const cell = (text: string) => ({ text, kind: 'text' as const });
const table = (rows: string[][], extra: Partial<SheetTable> = {}): SheetTable => ({
  cols: rows[0].map((_, at) => ({ at })), rows: rows.map((r, at) => ({ at, cells: r.map(cell) })), merges: [], cut: false, ...extra,
});
{
  assert.equal(textUnits('ab'), 2);
  assert.equal(textUnits('午餐'), 4, 'a CJK character is twice as wide');
  assert.equal(textUnits('abc\nde'), 3, 'the longest line');
  const t = table([['项目', '单价', ''], ['a long name of a thing', '1', '']]);
  assert.deepEqual(colWidths(t), [166, 40, 40], 'a file without widths: each column takes its words, within limits');
  assert.deepEqual(colWidths({ ...t, cols: [{ at: 0, width: 100 }, { at: 1 }, { at: 2, width: 2 }] }), [100, 64, 8], "the file's own widths");

  const big = table(Array.from({ length: 50 }, (_, r) => Array.from({ length: 10 }, (_, c) => `${r}:${c}`)));
  const grid = sheetGrid(big, big.cols.map(() => 100), { w: 250, h: 100 });
  assert.deepEqual(grid.cols, [100, 100, 100], 'the third column is cut by the edge');
  assert.equal(grid.rows.length, Math.ceil(100 / SHEET_ROW));
  assert.equal(grid.rows[1][2].text, '1:2');
  assert.equal(sheetGrid(big, big.cols.map(() => 100), { w: 5000, h: 5000 }).rows.length, 50);

  const merged = table([['title', '', ''], ['a', 'b', 'c'], ['d', '', 'f']], { merges: [{ row: 0, col: 0, rows: 1, cols: 3 }, { row: 1, col: 1, rows: 2, cols: 1 }] });
  const m = sheetGrid(merged, [50, 50, 50], { w: 100, h: 200 });
  assert.deepEqual(m.rows.map((r) => r.map((c) => `${c.text}/${c.colSpan}x${c.rowSpan}`)), [['title/2x1'], ['a/1x1', 'b/1x2'], ['d/1x1']], 'a merged cell is one cell, clipped to what is drawn');

  assert.deepEqual(sheetBox(table([['a', 'b']]), ['A'], false), { w: 160, h: 66 }, 'a tiny sheet');
  const names = ['One', 'Two', 'Three'];
  const box = sheetBox(big, names, false);
  assert.deepEqual(box, { w: 402, h: 320 }, 'a big one: its top left');
  assert.ok(sheetBox(big, names, true).w <= 340, 'narrower on a phone');
  assert.equal(sheetBox(table([['a']]), ['Quarter one', 'Quarter two'], true).w, 192, 'a small sheet is as wide as its names need');
}

// The names under the table: all of them when they fit, else a run of them with the current one in it, and a button for all.
{
  const names = ['Sheet1', 'Sheet2', 'Sheet3', 'Sheet4', 'Sheet5'];
  assert.deepEqual(tabsShown(names, 0, 1000, false), { from: 0, to: 5, more: false });
  const first = tabsShown(names, 0, 160, false);
  assert.deepEqual([first.from, first.more, first.to < 5], [0, true, true]);
  for (let at = 0; at < names.length; at++) {
    const s = tabsShown(names, at, 160, false);
    assert.ok(s.from <= at && at < s.to, `the current sheet ${at} is among them`);
  }
  assert.deepEqual(tabsShown(names, 4, 20, true), { from: 4, to: 5, more: true }, 'no room: the current one alone');
}

// Each side of a frame goes its own way.
{
  const r = { x: 10, y: 20, w: 300, h: 200 }, least = { w: 160, h: 66 };
  assert.deepEqual(resizeFrame(r, 'se', 50, -20, least), { x: 10, y: 20, w: 350, h: 180 });
  assert.deepEqual(resizeFrame(r, 'nw', 50, 30, least), { x: 60, y: 50, w: 250, h: 170 });
  assert.deepEqual(resizeFrame(r, 'se', -900, -900, least), { x: 10, y: 20, w: 160, h: 66 });
}

// The sheet left shown is kept by its name, per space and Node, on this device.
{
  const kept = new Map<string, string>();
  const memory = new SheetMemory({ get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } });
  assert.equal(memory.get('a.forma', 'n'), null);
  memory.set('a.forma', 'n', '支出');
  assert.equal(memory.get('a.forma', 'n'), '支出');
  assert.equal(memory.get('b.forma', 'n'), null);
  kept.set(SHEETS_KEY, '{"a.forma":{"n":[3,1]}}');
  assert.equal(memory.get('a.forma', 'n'), null, 'something else under the key is not a name');
}

// Real files: a CSV is one sheet.
{
  const file = openSheetFile(new TextEncoder().encode('a,b\n1,2\n'), 'x.csv', false);
  const t = file.read(0);
  assert.deepEqual(sheetGrid(t, colWidths(t), { w: 300, h: 100 }).rows.map((r) => r.map((c) => c.text)), [['a', 'b'], ['1', '2']]);
}
console.log('attach/sheet: ok');

// Full screen: Excel's column letters, and which columns are in sight.
{
  assert.deepEqual([0, 25, 26, 51, 52, 701, 702].map(colName), ['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
  const starts = colStarts([100, 50, 200, 10]);
  assert.deepEqual(starts, [0, 100, 150, 350, 360]);
  assert.deepEqual(inSight(starts, 0, 100), { from: 0, to: 2 });
  assert.deepEqual(inSight(starts, 120, 10), { from: 1, to: 2 });
  assert.deepEqual(inSight(starts, -50, 1000), { from: 0, to: 4 });
  assert.deepEqual(inSight(starts, 9999, 100), { from: 3, to: 4 });
  assert.deepEqual(inSight([0], 0, 100), { from: 0, to: 0 });
}
