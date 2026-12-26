// Number and date formats against what Excel itself wrote: in the workbooks of fixtures/ made for this, each row has the
// expected words (saved by Excel from TEXT()), the format and the value. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Zip } from '../books/zip';
import { openSheetFile } from './open';
import { builtInFormat, formatNumber, formatText, general } from './numfmt';
import { attrsOf, decode, scanXml } from './xml';

/** The cells of a sheet as the file has them: the numbers as written, not as shown. */
function written(xml: string): Map<string, { t: string; v: string }> {
  const out = new Map<string, { t: string; v: string }>();
  let cell = { t: '', v: '' }, inV = false;
  scanXml(xml, {
    open(tag, rest, shut) {
      if (tag === 'c') { const a = attrsOf(rest); cell = { t: a.get('t') ?? 'n', v: '' }; out.set(a.get('r')!, cell); }
      else if (tag === 'v') inV = !shut;
    },
    close(tag) { if (tag === 'v') inV = false; },
    text(words) { if (inV) cell.v += decode(words); },
  });
  return out;
}

// Fraction formats made to break things, with "=/=" for the slash line and words on both sides of it: Forma writes them
// otherwise than Excel does. Nobody writes such a format; the list is exact, so that nothing else can slip in.
const KNOWN = new Set([
  '#\\:#=/=0', '?\\:?0=/=#', '#\\:0=/=#', '#\\:0=/=?', '#\\:0=/=0', '?\\:#=/=#', '?\\:0=/=#', '?\\:0=/=?', '?\\:0=/=0',
  '0\\:#=/=0', '0\\:0=/=#', '0\\:0=/=?', '0\\:0=/=0', '#\\:?=/=#', '#\\:?=/=?', '#\\:?=/=0', '?\\:#=/=?', '?\\:#=/=0', '?\\:?=/=#',
  '?\\:?=/=?', '?\\:?=/=0', '0\\:#=/=#', '0\\:#=/=?', '0\\:?=/=#', '0\\:?=/=?', '0\\:?=/=0',
].map((f) => `|${f}|`).concat('|#\\:? ?0#/000'));

{
  const otherwise = new Set<string>();
  const counts: Record<string, number> = {};
  for (const file of ['NumberFormatTests', 'NumberFormatApproxTests', 'DateFormatTests', 'DateFormatNumberTests', 'GeneralFormatTests', 'ElapsedFormatTests', 'FormatChoiceTests', 'FormatConditionTests', 'TextFormatTests']) {
    const bytes = readFileSync(`src/sheet/fixtures/${file}.xlsx`);
    const book = openSheetFile(bytes, `${file}.xlsx`, false);
    const zip = new Zip(bytes, false), part = (n: string): string => new TextDecoder().decode(zip.read(n)!);
    const date1904 = /date1904="(1|true)"/.test(part('xl/workbook.xml'));
    book.names.forEach((_, i) => {
      const table = book.read(i);
      if (!/expected/i.test(table.rows[0]?.cells[0]?.text ?? '')) return;
      const raw = written(part(`xl/worksheets/sheet${i + 1}.xml`));
      for (const row of table.rows.slice(1)) {
        const expected = row.cells[0]?.text ?? '', format = row.cells[1]?.text, value = raw.get(`C${row.at + 1}`);
        if (format === undefined || !value || !row.cells[2]) continue;
        const got = value.t === 'n' ? formatNumber(Number(value.v), format, date1904).text : formatText(row.cells[2].text, format);
        counts[file] = (counts[file] ?? 0) + 1;
        if (got === expected) continue;
        assert.ok(KNOWN.has(format), `${file} row ${row.at + 1}: ${JSON.stringify(format)} of ${value.v}: Excel writes ${JSON.stringify(expected)}, not ${JSON.stringify(got)}`);
        otherwise.add(format);
      }
    });
  }
  assert.deepEqual([...KNOWN].filter((f) => !otherwise.has(f)), [], 'these come out as in Excel now: take them off the list');
  assert.deepEqual(counts, { NumberFormatTests: 325, NumberFormatApproxTests: 248, DateFormatTests: 45, DateFormatNumberTests: 10, GeneralFormatTests: 70, ElapsedFormatTests: 50, FormatChoiceTests: 24, FormatConditionTests: 48, TextFormatTests: 27 }, 'every row of Excel\'s was compared');
}

// What those workbooks do not ask.
const is = (value: number, format: string, expected: string, date1904 = false): void => assert.equal(formatNumber(value, format, date1904).text, expected, `${format} of ${value}`);
is(0.125, '0%', '13%');
is(1234567.891, '#,##0.00', '1,234,567.89');
is(1.005, '0.00', '1.01'); // half goes up, as in Excel, though the number is a hair under
is(-1234.5, '"RM"#,##0.00;[Red]-"RM"#,##0.00', '-RM1,234.50');
is(-5, builtInFormat(37), '(5)');
// The 1900 way of counting, with the 29 February 1900 that never was.
is(1, 'yyyy-mm-dd', '1900-01-01');
is(59, 'yyyy-mm-dd', '1900-02-28');
is(60, 'yyyy-mm-dd', '1900-02-29');
is(61, 'yyyy-mm-dd', '1900-03-01');
is(46380, 'yyyy-mm-dd dddd', '2026-12-24 Thursday');
is(46380, 'yyyy"年"m"月"d"日" aaaa', '2026年12月24日 星期四');
is(46380.6875, '上午/下午h"时"mm"分"', '下午4时30分');
is(46380, builtInFormat(14), '2026-12-24');
is(46380, builtInFormat(31), '2026年12月24日');
is(-1, 'yyyy-mm-dd', '-1'); // no such day: the number, not ####
assert.equal(formatNumber(46380, 'd-mmm').date, true);
assert.equal(formatNumber(12, '0 "days"').date, false, 'a d in quotes is no date');
assert.equal(general(1234.5678901234), '1234.56789');
assert.equal(general(123456789012), '1.23457E+11');
assert.equal(general(0.1 + 0.2), '0.3');
assert.equal(builtInFormat(999), 'General');
// Words that are no format do no harm.
for (const format of ['', ';;;', '[', '"', '\\', '_', '*', '0.0.0', '/', '?/', 'E+', '[<]0', '@@', 'yyyy-mm-dd [h]']) {
  assert.equal(typeof formatNumber(-1234.5, format).text, 'string', format);
  assert.equal(typeof formatText('x', format), 'string', format);
}
