// The sheet each Excel file on a space was left at, by its name, on this device only (docs/design/tables-and-excel.md §4,
// spotmemory.ts).

import type { KeyValue } from '../space/viewmemory';
import { SpotMemory } from './spotmemory';

/** The one key all files' sheets are kept under. */
export const SHEETS_KEY = 'forma-sheet-shown';

export class SheetMemory extends SpotMemory<string> {
  constructor(store: KeyValue, now?: () => number) {
    super(SHEETS_KEY, (name) => (typeof name === 'string' ? name : null), store, now);
  }
}
