// The page each PDF on a space was left at, on this device only (docs/design/read-pdf.md section 6, spotmemory.ts).

import type { KeyValue } from '../space/viewmemory';
import { MAX_SPOTS, SpotMemory } from './spotmemory';

/** The one key all files' pages are kept under. */
export const PAGES_KEY = 'forma-pdf-pages';
/** How many PDFs' pages are remembered. */
export const MAX_PAGES = MAX_SPOTS;

export class PdfPageMemory extends SpotMemory<number> {
  constructor(store: KeyValue, now?: () => number) {
    super(PAGES_KEY, (page) => (typeof page === 'number' && page >= 1 ? Math.floor(page) : null), store, now);
  }
}
