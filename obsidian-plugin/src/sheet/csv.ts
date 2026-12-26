// Reads a .csv file into a sheet (docs/design/tables-and-excel.md §10). The words are shown as written. Excel saves CSV
// in several ways: UTF-8 with a mark in front, the computer's own encoding (GBK on a Chinese Windows) without one, and
// UTF-16 with tabs; the sign between fields depends on the computer too (a comma, or a semicolon).

import { MAX_COLS, MAX_ROWS, SheetError } from './model';
import type { SheetCell, SheetTable } from './model';

/**
 * Chinese in GBK is mostly high bytes side by side; the accented letters of Western Windows stand alone between plain
 * ones. GB18030 reads many of those without complaint ("Müller" as "M黮ler"), so it cannot be asked first.
 */
function looksChinese(bytes: Uint8Array): boolean {
  let paired = 0, alone = 0;
  for (let i = 0; i < bytes.length;) {
    let n = 0;
    while (bytes[i + n] >= 0x80) n++;
    if (n === 1) alone++;
    else paired += n;
    i += n || 1;
  }
  return paired >= alone;
}

/** The words of the file, whatever it was saved as. */
export function csvText(bytes: Uint8Array): string {
  const starts = (...m: number[]): boolean => m.every((b, i) => bytes[i] === b);
  const as = (encoding: string): string | null => {
    try { return new TextDecoder(encoding, { fatal: true }).decode(bytes); } catch { return null; }
  };
  if (starts(0xff, 0xfe)) return new TextDecoder('utf-16le').decode(bytes);
  if (starts(0xfe, 0xff)) return new TextDecoder('utf-16be').decode(bytes);
  if (starts(0xef, 0xbb, 0xbf)) return new TextDecoder('utf-8').decode(bytes);
  // A zero byte is in no text of these: this is some other kind of file.
  if (bytes.includes(0)) throw new SheetError('damaged');
  // Not UTF-8: a Chinese Windows' GBK (GB18030 reads that), else Western Windows.
  return as('utf-8') ?? (looksChinese(bytes) ? as('gb18030') : null) ?? new TextDecoder('windows-1252').decode(bytes);
}

/** The records of [text] as fields, up to [most] records; [more] when there are others after them. */
function records(text: string, sep: string, most: number): { out: string[][]; more: boolean; wide: boolean } {
  const out: string[][] = [];
  let row: string[] = [], field = '', i = 0, wide = false;
  const n = text.length;
  const endField = (): void => {
    if (row.length < MAX_COLS) row.push(field);
    else if (field !== '') wide = true;
    field = '';
  };
  while (i < n) {
    // Lines with nothing but signs after the last that is kept do not count as more.
    if (out.length >= most) return { out, more: text.slice(i).split(sep).join('').trim() !== '', wide };
    if (field === '' && text[i] === '"') {
      let j = i + 1;
      for (;;) {
        const q = text.indexOf('"', j);
        if (q < 0) { field += text.slice(j); j = n; break; }
        field += text.slice(j, q);
        if (text[q + 1] !== '"') { j = q + 1; break; }
        field += '"';
        j = q + 2;
      }
      i = j;
      if (i >= n || (text[i] !== sep && text[i] !== '\n' && text[i] !== '\r')) {
        if (i < n) field += text[i++]; // words after the closing quote belong to the field, as in Excel
        continue;
      }
    }
    const c = text[i];
    if (c === sep) { endField(); i++; }
    else if (c === '\n' || c === '\r') {
      endField();
      out.push(row);
      row = [];
      i += c === '\r' && text[i + 1] === '\n' ? 2 : 1;
    } else { field += c; i++; }
  }
  if (field !== '' || row.length) { endField(); out.push(row); }
  return { out, more: false, wide };
}

/** The sign between fields: the one that splits the first lines most alike. */
function separatorOf(text: string): string {
  const head = text.slice(0, 64 * 1024);
  let best = ',', score = 0;
  // Where two split the lines equally well, the comma is the one in the numbers ("1,5;2,3").
  for (const sep of [';', '\t', ',']) {
    const counts = records(head, sep, 20).out.map((r) => r.length).filter((l) => l > 1);
    const same = new Map<number, number>();
    for (const c of counts) same.set(c, (same.get(c) ?? 0) + 1);
    const most = Math.max(0, ...same.values());
    if (most > score) { best = sep; score = most; }
  }
  return best;
}

const NUMBER = /^\s*[-+]?(?:RM|S\$|[$¥￥€£])?\s?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?\s*$/;

export function readCsv(bytes: Uint8Array): SheetTable {
  let text = csvText(bytes).replace(/^﻿/, '');
  // Excel's own line for saying which sign it is.
  const told = /^sep=(.)\r?\n/i.exec(text);
  if (told) text = text.slice(told[0].length);
  const { out, more, wide } = records(text, told ? told[1] : separatorOf(text), MAX_ROWS);
  while (out.length && out[out.length - 1].every((f) => f === '')) out.pop();
  let width = 0;
  for (const r of out) for (let c = r.length; c > width; c--) if (r[c - 1] !== '') { width = c; break; }
  const cell = (s: string | undefined): SheetCell | null => !s ? null : { text: s.replace(/\r\n?/g, '\n'), kind: NUMBER.test(s) ? 'number' : 'text' };
  return {
    cols: Array.from({ length: width }, (_, at) => ({ at })),
    rows: out.map((r, at) => ({ at, cells: Array.from({ length: width }, (_, c) => cell(r[c])) })),
    merges: [],
    cut: more || wide,
  };
}
