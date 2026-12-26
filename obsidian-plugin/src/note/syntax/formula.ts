// What a table cell's formula marker holds (`<!--f:sum above-->`, design tables-and-excel.md section 3): one of five
// words over the cells above or to the left, or a plain sum in numbers (12*3+5). Read by our own small reader, never
// eval: only numbers, + - * / ( ) % and those words are a formula. Plain strings only.

export type Aggregate = 'sum' | 'avg' | 'count' | 'min' | 'max';

export type Formula =
  | { fn: Aggregate; dir: 'above' | 'left' }
  /** [value]: what the numbers come to (not finite after a division by zero); [commas]: one was written 1,200. */
  | { value: number; commas: boolean };

/** The longest body a marker can hold. */
export const FORMULA_MAX = 200;

const WORDS = /^(sum|avg|count|min|max) (above|left)$/;
const NUMBER = /^(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?|^\.\d+/;

/** The value of plain arithmetic, or null when [body] is not arithmetic. */
function arithmetic(body: string): Formula | null {
  const s = body.replace(/ +/g, ' ').trim();
  let i = 0, commas = false;
  const peek = (): string => {
    while (s[i] === ' ') i++;
    return s[i] ?? '';
  };
  const atom = (): number | null => {
    const c = peek();
    if (c === '-' || c === '+') {
      i++;
      const v = atom();
      return v === null ? null : c === '-' ? -v : v;
    }
    let v: number | null;
    if (c === '(') {
      i++;
      v = sum();
      if (v === null || peek() !== ')') return null;
      i++;
    } else {
      const m = NUMBER.exec(s.slice(i));
      if (!m) return null;
      i += m[0].length;
      commas ||= m[0].includes(',');
      v = Number(m[0].replace(/,/g, ''));
    }
    while (peek() === '%') { i++; v /= 100; }
    return v;
  };
  const product = (): number | null => {
    let v = atom();
    while (v !== null && (peek() === '*' || peek() === '/')) {
      const op = s[i++];
      const by = atom();
      v = by === null ? null : op === '*' ? v * by : v / by;
    }
    return v;
  };
  function sum(): number | null {
    let v = product();
    while (v !== null && (peek() === '+' || peek() === '-')) {
      const op = s[i++];
      const by = product();
      v = by === null ? null : op === '+' ? v + by : v - by;
    }
    return v;
  }
  const value = sum();
  return value === null || peek() !== '' ? null : { value, commas };
}

/** [body] (what stands after `f:` in the marker) as a formula, or null when it is none. */
export function parseFormula(body: string): Formula | null {
  if (body.length > FORMULA_MAX) return null;
  const words = WORDS.exec(body);
  if (words) return { fn: words[1] as Aggregate, dir: words[2] as 'above' | 'left' };
  return arithmetic(body);
}
