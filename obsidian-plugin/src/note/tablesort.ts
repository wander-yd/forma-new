// The order a table's rows take when it is sorted by a column (design tables-and-excel.md section 2). Only calculates.
//
// Numbers go by size, dates (2026-12-24) by day, anything else as words; going A→Z numbers come first, then dates, then
// words. Empty cells are last both ways, and equal ones keep the order they had. Total rows at the bottom do not move.

/** A number with at most one unit (RM 9, -$8, 1,234.50, 12%, 30元), or null. */
function numberOf(s: string): number | null {
  const m = /^([+\-−])?\s*(RM|S\$|\$|¥|￥|€|£|元)?\s*([+\-−])?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)\s*(%|RM|S\$|\$|¥|￥|€|£|元)?$/i.exec(s);
  if (!m || (m[1] && m[3]) || (m[2] && m[5] && m[5] !== '%')) return null;
  const n = Number(m[4].replace(/,/g, ''));
  const sign = (m[1] ?? m[3] ?? '+') === '+' ? 1 : -1;
  return (sign * n) / (m[5] === '%' ? 100 : 1);
}

/** A date written year first (2026-12-24, 2026/2/3) as a number that grows with the day, or null. */
function dateOf(s: string): number | null {
  const m = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/.exec(s);
  if (!m || +m[3] < 1 || +m[3] > 12 || +m[4] < 1 || +m[4] > 31) return null;
  return +m[1] * 10000 + +m[3] * 100 + +m[4];
}

interface Key { kind: number; n: number; s: string }

function keyOf(cell: string): Key | null {
  const s = cell.trim();
  if (s === '') return null;
  const n = numberOf(s);
  if (n !== null) return { kind: 0, n, s };
  const d = dateOf(s);
  return d !== null ? { kind: 1, n: d, s } : { kind: 2, n: 0, s };
}

/** The rows' new order, as their old places: [cells] are the sort column's, one per row. */
export function sortOrder(cells: readonly string[], descending: boolean): number[] {
  const words = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const keys = cells.map(keyOf);
  const sign = descending ? -1 : 1;
  return cells.map((_, i) => i).sort((i, j) => {
    const a = keys[i], b = keys[j];
    if (!a || !b) return a ? -1 : b ? 1 : 0;
    return sign * (a.kind - b.kind || (a.kind === 2 ? words.compare(a.s, b.s) : a.n - b.n));
  });
}

// A total of the column above ("=sum", not "=sum left", which totals its own row), or a hand-written total's label.
const FORMULA = /^=(sum|avg|count|min|max)(\s+above)?$/i;
const LABEL = /^(合计|合計|总计|總計|总和|總和|合共|共计|共計|小计|小計|total|grand total|subtotal|sum)\s*[:：]?$/i;

function isTotalRow(cells: readonly string[]): boolean {
  const trimmed = cells.map((c) => c.trim());
  return trimmed.some((c) => FORMULA.test(c)) || LABEL.test(trimmed.find((c) => c !== '') ?? '');
}

/**
 * How many of [rows] (a table's rows under its header, each its cells' words) a sort moves: all of them, or those above
 * the total rows (and any empty rows among or under the totals) at the bottom.
 */
export function sortableRows(rows: readonly (readonly string[])[]): number {
  let end = rows.length, total = false;
  while (end > 0) {
    const row = rows[end - 1];
    if (isTotalRow(row)) total = true;
    else if (row.some((c) => c.trim() !== '')) break;
    end--;
  }
  return total ? end : rows.length;
}
