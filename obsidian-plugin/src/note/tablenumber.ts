// A number as a table cell writes it (design tables-and-excel.md): 1,234.50, -8, 12%, RM 9, 30元. Sorting goes by its
// size (tablesort.ts) and a formula adds it up and writes its answer the same way (calc.ts). Only calculates.

export interface CellNumber {
  negative: boolean;
  /** Its digits without sign, commas or unit ("1234.50"). */
  digits: string;
  commas: boolean;
  /** The money unit as written ("RM", "¥", "元"), or ''. */
  unit: string;
  /** The unit stands in front of the number. */
  before: boolean;
  /** The spaces between the unit and the number, as written. */
  space: string;
  /** The minus stands after the unit (RM -8), not in front of it (-RM 8). */
  signInside: boolean;
  percent: boolean;
}

const NUMBER = /^([+\-−])?\s*(?:(RM|S\$|\$|¥|￥|€|£|元)(\s*))?([+\-−])?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:(\s*)(%|RM|S\$|\$|¥|￥|€|£|元))?$/i;

/** [s] (trimmed) as a number with at most one unit and one sign, or null. */
export function readNumber(s: string): CellNumber | null {
  const m = NUMBER.exec(s);
  if (!m) return null;
  const [, first, pre, preSpace, second, digits, postSpace, post] = m;
  const percent = post === '%';
  if ((first && second) || (pre && post && !percent)) return null;
  const sign = first ?? second;
  return {
    negative: sign !== undefined && sign !== '+',
    digits: digits.replace(/,/g, ''),
    commas: digits.includes(','),
    unit: pre ?? (percent ? '' : post ?? ''),
    before: pre !== undefined,
    space: (pre !== undefined ? preSpace : percent ? '' : postSpace) ?? '',
    signInside: pre !== undefined && second !== undefined,
    percent,
  };
}

/** How big it is (12% is 0.12), for putting cells in order. */
export const sizeOfNumber = (n: CellNumber): number => ((n.negative ? -1 : 1) * Number(n.digits)) / (n.percent ? 100 : 1);
