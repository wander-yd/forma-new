// Reading Excel and CSV files (docs/design/tables-and-excel.md §10): files saved by Microsoft Excel (fixtures/, see its
// README), and small ones written here for what those do not have. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { MAX_COLS, MAX_ROWS, SheetError, isSheetName, openSheetFile, sheetTooBig } from './open';
import type { SheetTable, SheetTrouble } from './open';

const file = (name: string): Uint8Array => readFileSync(`src/sheet/fixtures/${name}`);
const open = (name: string): ReturnType<typeof openSheetFile> => openSheetFile(file(name), name, false);
/** The words in the cell named as in Excel ("B3"). */
function at(t: SheetTable, ref: string): string | null {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)!;
  let col = 0;
  for (const c of m[1]) col = col * 26 + c.charCodeAt(0) - 64;
  return t.rows.find((r) => r.at === Number(m[2]) - 1)?.cells[t.cols.findIndex((c) => c.at === col - 1)]?.text ?? null;
}
const why = (f: () => unknown, expected: SheetTrouble, what: string): void => assert.throws(f, (e) => e instanceof SheetError && e.why === expected, what);

// ---------------------------------------------------------------- files saved by Excel

// Chinese, as a Chinese Excel on Windows saved it: words, ￥, dates and times in Chinese, a merged cell.
{
  const book = open('49273.xlsx');
  assert.deepEqual(book.names, ['Sheet1', 'Sheet2', 'Sheet3']);
  const t = book.read(0);
  assert.equal(at(t, 'Q1'), '合并单元格');
  assert.equal(at(t, 'R1'), null, 'the merged cell next to it is empty');
  assert.deepEqual(t.merges, [{ row: 0, col: 16, rows: 1, cols: 2 }]);
  assert.equal(at(t, 'C1'), '￥100.00');
  assert.equal(at(t, 'E1'), 'Sunday, March 21, 2010');
  assert.equal(at(t, 'F1'), '13时20分01秒');
  assert.equal(at(t, 'G1'), '10.00%');
  assert.equal(at(t, 'Z1'), '锁定');
  assert.equal(t.rows[0].cells[4]!.kind, 'date');
  assert.equal(t.rows[0].cells[6]!.kind, 'number');
  assert.equal(t.rows[0].cells[0]!.kind, 'text');
  assert.equal(t.cols[4].width, 153, 'the width of column E');
  assert.equal(t.cut, false);
  assert.deepEqual(book.read(1), { cols: [], rows: [], merges: [], cut: false }, 'an empty sheet');
}

// Japanese with the reading written above: the reading is not part of the words.
{
  const t = open('51519.xlsx').read(0);
  assert.equal(at(t, 'B2'), '豊田');
  assert.equal(at(t, 'C2'), '豊田車会社');
  assert.equal(at(t, 'A2'), '1');
}

// "Strict Open XML", with the second sheet in front.
{
  const book = open('SimpleStrict.xlsx');
  assert.equal(book.active, 1);
  const t = book.read(1);
  assert.equal(at(t, 'A1'), 'This is sheet 2');
  assert.equal(at(t, 'A4'), '1990-01-01');
}

// Money, percentages, merged cells and formulas: what Excel saved as their results.
{
  const t = open('simple-monthly-budget.xlsx').read(0);
  assert.equal(at(t, 'A1'), 'SIMPLE MONTHLY BUDGET');
  assert.equal(at(t, 'B3'), 'MONTHLY INCOME');
  assert.equal(at(t, 'C5'), '$2,500.00');
  assert.equal(at(t, 'H4'), '62%');
  assert.equal(t.merges.length, 5);
}

// A larger one, with thousands of formulas.
{
  const book = open('StructuredRefs-lots-with-lookups.xlsx');
  const t = book.read(0);
  assert.equal(at(t, 'B5'), 'All States Summary by year', 'the result of a formula that makes words');
  let cells = 0;
  for (let i = 0; i < book.names.length; i++) for (const row of book.read(i).rows) for (const c of row.cells) if (c) { cells++; assert.ok(!c.text.startsWith('='), 'Excel saved every result'); }
  assert.ok(cells > 5000, `${cells} cells`);
}

// A password, the old format, a damaged file.
why(() => open('protected_passtika.xlsx'), 'locked', 'a password');
why(() => open('SampleSS.xls'), 'oldxls', 'an old .xls');
why(() => open('clusterfuzz-testcase-minimized-POIXSSFFuzzer-5265527465181184.xlsx').read(0), 'damaged', 'a file a fuzzer damaged');
// Cut off anywhere, or with bytes changed, a good file gives its sheets or one of the reasons, never anything else.
{
  const good = file('simple-monthly-budget.xlsx');
  const tryIt = (bytes: Uint8Array): void => {
    try {
      const book = openSheetFile(bytes, 'a.xlsx', true);
      for (let i = 0; i < book.names.length; i++) book.read(i);
    } catch (e) {
      assert.ok(e instanceof SheetError, `a SheetError, not ${(e as Error).stack}`);
    }
  };
  for (let n = 0; n < good.length; n += 997) tryIt(good.subarray(0, n));
  for (let n = 40; n < good.length; n += 211) { const b = Uint8Array.from(good); b[n] ^= 0x55; tryIt(b); }
  why(() => openSheetFile(good.subarray(0, good.length >> 1), 'a.xlsx', false), 'damaged', 'half a file');
}

// ---------------------------------------------------------------- what is written here

const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
/** A small workbook: the XML inside each sheet's <worksheet>. */
function workbook(sheets: { name: string; xml: string; state?: string }[], extra: { shared?: string; styles?: string; pr?: string } = {}): Uint8Array {
  const files: Record<string, string> = {
    '_rels/.rels': `<Relationships><Relationship Id="r1" Type="${RELS}/officeDocument" Target="/xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns:r="${RELS}">${extra.pr ?? ''}<sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="s${i}"${s.state ? ` state="${s.state}"` : ''}/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${sheets.map((_, i) => `<Relationship Id="s${i}" Type="${RELS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet>${s.xml}</worksheet>`; });
  if (extra.shared !== undefined) files['xl/sharedStrings.xml'] = `<sst>${extra.shared}</sst>`;
  if (extra.styles !== undefined) files['xl/styles.xml'] = `<styleSheet>${extra.styles}</styleSheet>`;
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}
const sheet = (xml: string, extra?: Parameters<typeof workbook>[1]): SheetTable => openSheetFile(workbook([{ name: 'A', xml }], extra), 'a.xlsx', false).read(0);
const data = (rows: string): string => `<sheetData>${rows}</sheetData>`;
const words = (s: string): string => `<c t="inlineStr"><is><t>${s}</t></is></c>`;

// Hidden sheets, rows and columns are not shown; a merged cell keeps its words when its first row is hidden.
{
  const xml = `<cols><col min="2" max="2" hidden="1"/><col min="3" max="3" width="20"/></cols>${data(
    `<row r="1">${words('a')}${words('b')}${words('c')}</row><row r="2" hidden="1">${words('merged')}${words('e')}</row><row r="3"><c r="C3" t="b"><v>1</v></c></row>`,
  )}<mergeCells><mergeCell ref="A2:A3"/><mergeCell ref="A1:C1"/></mergeCells>`;
  const book = openSheetFile(workbook([{ name: 'no', xml: data(''), state: 'hidden' }, { name: 'yes &amp; 中', xml }]), 'a.xlsm', false);
  assert.deepEqual(book.names, ['yes & 中']);
  const t = book.read(0);
  assert.deepEqual(t.cols, [{ at: 0, width: 64 }, { at: 2, width: 140 }]);
  assert.deepEqual(t.rows.map((r) => r.at), [0, 2]);
  assert.deepEqual(t.rows.map((r) => r.cells.map((c) => c?.text ?? null)), [['a', null], ['merged', 'TRUE']]);
  assert.deepEqual(t.merges, [{ row: 0, col: 0, rows: 1, cols: 2 }], 'A2:A3 has one cell left to show, which is no merge');
}

// Shared words, a format for words, an error, a formula without a saved result, and one whose result is empty.
{
  const t = sheet(data('<row r="1"><c r="A1" t="s"><v>1</v></c><c r="B1" t="s" s="1"><v>0</v></c><c r="C1" t="e"><v>#DIV/0!</v></c><c r="D1"><f>SUM(A1:A2)</f></c><c r="E1" t="str"><f>""</f><v></v></c><c r="F1" t="d" s="0"><v>2026-12-24</v></c><c r="G1" s="2"><v>0.5</v></c></row>'), {
    shared: '<si><t>Ann</t></si><si><r><t xml:space="preserve">Bo </t></r><r><t>&#x4E2D;_x000D_\nx</t></r></si>',
    styles: '<numFmts><numFmt numFmtId="164" formatCode="&quot;To: &quot;@"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="9"/></cellXfs><dxfs><numFmt numFmtId="164" formatCode="0"/></dxfs>',
  });
  assert.deepEqual(t.rows[0].cells.map((c) => c?.text ?? null), ['Bo 中\nx', 'To: Ann', '#DIV/0!', '=SUM(A1:A2)', null, '2026-12-24', '50%']);
  assert.equal(t.cols.length, 7);
}
// Words that are pointed at and not there are a damaged file, not an empty cell; so is a sheet that breaks off.
why(() => sheet(data('<row><c t="s"><v>7</v></c></row>'), { shared: '<si><t>a</t></si>' }), 'damaged', 'shared words that are not there');
why(() => openSheetFile(zipSync({ 'xl/workbook.xml': strToU8(`<workbook xmlns:r="${RELS}"><sheets><sheet name="a" r:id="s"/></sheets></workbook>`), 'xl/_rels/workbook.xml.rels': strToU8(`<Relationships><Relationship Id="s" Type="${RELS}/worksheet" Target="s.xml"/></Relationships>`), 'xl/s.xml': strToU8('<worksheet><sheetData><row><c><v>1</v></c>') }), 'a.xlsx', false).read(0), 'damaged', 'a sheet that breaks off');

// 1904 dates.
assert.equal(sheet(data('<row><c s="0"><v>0</v></c></row>'), { pr: '<workbookPr date1904="1"/>', styles: '<cellXfs><xf numFmtId="14"/></cellXfs>' }).rows[0].cells[0]!.text, '1904-01-01');

// Other zips are no workbooks.
why(() => openSheetFile(zipSync({ 'word/document.xml': strToU8('<a/>') }), 'a.xlsx', false), 'damaged', 'a zip with no workbook');
why(() => openSheetFile(zipSync({ 'xl/workbook.bin': strToU8('x') }), 'a.xlsx', false), 'notsheet', 'a binary workbook (.xlsb) under another name');
why(() => openSheetFile(strToU8('name,amount'), 'a.xlsx', false), 'damaged', 'words called .xlsx');
why(() => openSheetFile(new Uint8Array(0), 'a.xlsx', false), 'damaged', 'an empty file');

// Very large: only the first rows and columns are read, and that is said.
{
  const row = (n: number): string => `<row r="${n}"><c r="A${n}"><v>${n}</v></c></row>`;
  const many = sheet(data(Array.from({ length: 60_000 }, (_, i) => row(i + 1)).join('')) + '<mergeCells><mergeCell ref="B4999:C6000"/></mergeCells>');
  assert.equal(many.rows.length, MAX_ROWS);
  assert.equal(many.rows[MAX_ROWS - 1].cells[0]!.text, '5000');
  assert.deepEqual(many.merges, [{ row: 4998, col: 1, rows: 2, cols: 2 }], 'merged cells are still found past the rows that are not read');
  assert.equal(many.cut, true);
  const wide = sheet(data(`<row>${words('x').repeat(MAX_COLS + 1)}</row>`));
  assert.equal(wide.cols.length, MAX_COLS);
  assert.equal(wide.cut, true);
  const styled = sheet(data(`${row(1)}<row r="900000"><c r="XFD900000" s="3"/></row>`));
  assert.deepEqual([styled.rows.length, styled.cols.length, styled.cut], [1, 1, false], 'far cells with a style and nothing in them are not more');
  // Merged cells that say they cover everything, and overlap, cost no time.
  const merged = sheet(data(row(1)) + `<mergeCells>${'<mergeCell ref="A1:CV5000"/>'.repeat(50_000)}</mergeCells>`);
  assert.equal(merged.merges.length, 1);
}
// A small file made to cost a lot: merged cells that are refused only after a long look, a format longer than Excel
// allows, and one long text shown in very many cells.
{
  const start = Date.now();
  const merged = sheet(data('<row><c><v>1</v></c></row>') + `<mergeCells><mergeCell ref="CU5000:CV5000"/>${'<mergeCell ref="A1:CV5000"/>'.repeat(59_000)}</mergeCells>`);
  assert.equal(merged.merges.length, 1);
  assert.ok(Date.now() - start < 5_000, `${Date.now() - start} ms`);
  const styles = `<numFmts><numFmt numFmtId="164" formatCode="&quot;${'x'.repeat(100_000)}&quot;0"/></numFmts><cellXfs><xf numFmtId="164"/></cellXfs>`;
  assert.equal(sheet(data('<row><c s="0"><v>5</v></c></row>'), { styles }).rows[0].cells[0]!.text, '5', 'a format too long to be one counts as none');
  const row = `<row>${'<c t="s"><v>0</v></c>'.repeat(100)}</row>`;
  why(() => sheet(data(row.repeat(40)), { shared: `<si><t>${'长'.repeat(10_000)}</t></si>` }), 'toobig', 'more words than any real sheet shows');
}
// Files over the limit are not read at all, a phone's sooner.
assert.equal(sheetTooBig(6 * 1024 * 1024, true), true);
assert.equal(sheetTooBig(6 * 1024 * 1024, false), false);
why(() => openSheetFile(new Uint8Array(5 * 1024 * 1024 + 1), 'a.csv', true), 'toobig', 'too big for a phone');
// A small file that unpacks to more than the limit is not unpacked.
why(() => openSheetFile(zipSync({ 'xl/workbook.xml': new Uint8Array(41 * 1024 * 1024) }, { level: 1 }), 'a.xlsx', true), 'toobig', 'a zip bomb');

// ---------------------------------------------------------------- CSV (no file from Excel to be had: written as Excel writes them)

const csv = (bytes: Uint8Array | number[] | string, name = 'a.csv'): SheetTable => openSheetFile(typeof bytes === 'string' ? strToU8(bytes) : Uint8Array.from(bytes), name, false).read(0);
const grid = (t: SheetTable): string[][] => t.rows.map((r) => r.cells.map((c) => c?.text ?? ''));
const BOM = [0xef, 0xbb, 0xbf];

// "CSV UTF-8": a mark in front, CRLF, quotes around what needs them.
assert.deepEqual(grid(csv([...BOM, ...strToU8('名字,金额,备注\r\n张三,"1,200.50","他说 ""好""\n第二行"\r\n李四,8%,\r\n')])),
  [['名字', '金额', '备注'], ['张三', '1,200.50', '他说 "好"\n第二行'], ['李四', '8%', '']]);
// "CSV" on a Chinese Windows: GBK, no mark. ("姓名,金额" / "张三,￥1,000")
assert.deepEqual(grid(csv([208, 213, 195, 251, 44, 189, 240, 182, 238, 13, 10, 213, 197, 200, 253, 44, 34, 163, 164, 49, 44, 48, 48, 48, 34, 13, 10])),
  [['姓名', '金额'], ['张三', '￥1,000']]);
// The same on a Western Windows: "café;£5" in Windows-1252.
assert.deepEqual(grid(csv([99, 97, 102, 233, 59, 163, 53, 13, 10])), [['café', '£5']]);
// Western letters that GBK would read as Chinese ones: "Müller,Zoë Ång" in Windows-1252.
assert.deepEqual(grid(csv([77, 252, 108, 108, 101, 114, 44, 90, 111, 235, 32, 197, 110, 103, 13, 10])), [['Müller', 'Zoë Ång']]);
// "Unicode Text": UTF-16 with tabs.
{
  const s = '名\t数\r\n甲\t1\r\n';
  assert.deepEqual(grid(csv([0xff, 0xfe, ...[...s].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])])), [['名', '数'], ['甲', '1']]);
}
// Every line has one comma and one semicolon: the semicolon parts the fields, the comma is in the numbers.
assert.deepEqual(grid(csv('1,5;2,3\r\n4,1;5,2\r\n')), [['1,5', '2,3'], ['4,1', '5,2']]);
assert.deepEqual(grid(csv('a,b\r\n1,x; y\r\n2,z\r\n')), [['a', 'b'], ['1', 'x; y'], ['2', 'z']]);
// Where the comma is the decimal sign, Excel parts the fields with semicolons; "sep=" says so outright.
assert.deepEqual(grid(csv('a;b;c\r\n1,5;2,5;3\r\n')), [['a', 'b', 'c'], ['1,5', '2,5', '3']]);
assert.deepEqual(grid(csv('sep=|\r\na|b,c\r\n')), [['a', 'b,c']]);
{
  const t = csv('Item,RM 12.50,12x,2026-12-24\n\n,,,\n', '/folder/账单.csv');
  assert.deepEqual(t.rows[0].cells.map((c) => c!.kind), ['text', 'number', 'text', 'text']);
  assert.equal(t.rows.length, 1, 'empty lines at the end are no rows');
  assert.deepEqual(openSheetFile(strToU8('a'), '/folder/账单.csv', false).names, ['账单']);
  assert.deepEqual(csv(''), { cols: [], rows: [], merges: [], cut: false });
}
{
  const t = csv('a\n'.repeat(MAX_ROWS + 5));
  assert.deepEqual([t.rows.length, t.cut], [MAX_ROWS, true]);
  assert.deepEqual([csv(`${'a\n'.repeat(MAX_ROWS)}\n,\n`).cut, csv(`${'x,'.repeat(MAX_COLS)}y`).cut], [false, true]);
}
why(() => csv([1, 2, 0, 3]), 'damaged', 'some other kind of file called .csv');

assert.equal(isSheetName('账单.XLSX'), true);
assert.equal(isSheetName('a.csv'), true);
assert.equal(isSheetName('a.xlsx.md'), false);
