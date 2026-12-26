// The one way into an Excel or CSV file (docs/design/tables-and-excel.md §10): its bytes and its name in, the sheets
// out, or one SheetError that says why not. Nothing here writes: Forma never changes such a file.

import { BookError, Zip } from '../books/zip';
import { readCsv } from './csv';
import { SheetError, sheetTooBig } from './model';
import type { SheetFile, SheetTable } from './model';
import { openXlsx } from './xlsx';

export * from './model';

/** The files that can be shown as sheets. An old .xls is one too: it says what to do with it. */
export const isSheetName = (name: string): boolean => /\.(?:xlsx|xlsm|xls|csv)$/i.test(name);

/** Whatever went wrong, as one of the reasons there are words for. */
function sure<T>(f: () => T): T {
  try { return f(); } catch (e) {
    if (e instanceof SheetError) throw e;
    throw new SheetError(e instanceof BookError ? e.why : 'damaged');
  }
}

/** An old Excel file and a locked new one are both kept the old Microsoft way; only the locked one has this in it. */
function oldOrLocked(bytes: Uint8Array): SheetError {
  const name = 'EncryptedPackage';
  for (let i = bytes.indexOf(69); i >= 0 && i + name.length * 2 <= bytes.length; i = bytes.indexOf(69, i + 1)) {
    let n = 0;
    while (n < name.length && bytes[i + n * 2] === name.charCodeAt(n) && bytes[i + n * 2 + 1] === 0) n++;
    if (n === name.length) return new SheetError('locked');
  }
  return new SheetError('oldxls');
}

export function openSheetFile(bytes: Uint8Array, name: string, phone: boolean): SheetFile {
  return sure(() => {
    if (sheetTooBig(bytes.length, phone)) throw new SheetError('toobig');
    const starts = (...m: number[]): boolean => m.every((b, i) => bytes[i] === b);
    if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw oldOrLocked(bytes);
    if (/\.csv$/i.test(name)) {
      const table = readCsv(bytes);
      return { names: [name.replace(/^.*[\\/]/, '').replace(/\.csv$/i, '')], active: 0, read: (): SheetTable => table };
    }
    // (an .xls that is really an .xlsx under another name opens like one)
    if (!starts(0x50, 0x4b)) throw new SheetError(/\.xls$/i.test(name) ? 'oldxls' : 'damaged');
    const book = openXlsx(new Zip(bytes, phone));
    return { names: book.names, active: book.active, read: (i: number) => sure(() => book.read(i)) };
  });
}
