// Excel's number formats ("#,##0.00", "d-mmm-yy", "# ?/?"): a number as Excel writes it in a cell. Only calculates.
// Checked against what Excel itself wrote down (numfmt.test.ts). Colours, fill characters and column width play no part:
// a number is never turned into ####.

import { MONTHS, WEEKDAYS, addDays, monthShort, weekday } from '../core/days';

type Token =
  | { t: 'lit'; s: string }
  | { t: 'digit'; c: '0' | '#' | '?' }
  | { t: 'point' | 'comma' | 'percent' | 'slash' | 'at' | 'general' }
  | { t: 'exp'; e: string; plus: boolean }
  | { t: 'date'; c: 'y' | 'm' | 'd' | 'h' | 's' | 'w'; n: number }
  | { t: 'elapsed'; c: 'h' | 'm' | 's'; n: number }
  | { t: 'ampm'; s: 'long' | 'cn' }
  | { t: 'ampm'; s: 'short'; am: string; pm: string };

/** [negative]: a condition only negative numbers reach ([<0]), so the number is written without its minus. */
interface Section { tokens: Token[]; cond?: (v: number) => boolean; negative?: boolean; date: boolean }

const CONDITION = /^(<=|>=|<>|<|>|=)\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/;
const TESTS: Record<string, (v: number, to: number) => boolean> = {
  '<': (v, to) => v < to, '>': (v, to) => v > to, '=': (v, to) => v === to,
  '<=': (v, to) => v <= to, '>=': (v, to) => v >= to, '<>': (v, to) => v !== to,
};

/** One letter, however often it stands there (sticky). */
const RUN: Record<string, RegExp> = { y: /y+/iy, m: /m+/iy, d: /d+/iy, h: /h+/iy, s: /s+/iy, a: /a+/iy, e: /e+/iy };

function parse(code: string): Section[] {
  const sections: Section[] = [{ tokens: [], date: false }];
  let cur = sections[0];
  const lit = (s: string): void => { cur.tokens.push({ t: 'lit', s }); };
  const word = (re: RegExp, at: number): string | null => { re.lastIndex = at; return re.exec(code)?.[0] ?? null; };
  for (let i = 0; i < code.length;) {
    const c = code[i], low = c.toLowerCase();
    let found: string | null;
    if (c === '"') {
      const end = code.indexOf('"', i + 1);
      lit(code.slice(i + 1, end < 0 ? code.length : end));
      i = end < 0 ? code.length : end + 1;
    } else if (c === '\\') { lit(code[i + 1] ?? ''); i += 2; }
    else if (c === '_') { lit(' '); i += 2; } // a space as wide as the next character
    else if (c === '*') i += 2; // the next character repeated to fill the column: a column here has no width to fill
    else if (c === '[') {
      const end = code.indexOf(']', i + 1);
      const inside = code.slice(i + 1, end < 0 ? code.length : end);
      i = end < 0 ? code.length : end + 1;
      const cond = CONDITION.exec(inside);
      if (/^(h+|m+|s+)$/i.test(inside)) { cur.tokens.push({ t: 'elapsed', c: inside[0].toLowerCase() as 'h', n: inside.length }); cur.date = true; }
      else if (cond) {
        const test = TESTS[cond[1]], to = Number(cond[2]);
        cur.cond = (v) => test(v, to);
        cur.negative = to === 0 && (cond[1] === '<' || cond[1] === '<=');
      }
      else if (inside.startsWith('$')) lit(inside.slice(1).split('-')[0]); // [$€-40C]: the sign, then the language
      // (else a colour or a way of writing digits: nothing to show)
    } else if (c === ';') { cur = { tokens: [], date: false }; sections.push(cur); i++; }
    else if (low === 'g' && (found = word(/general/iy, i))) { cur.tokens.push({ t: 'general' }); i += found.length; }
    else if ((low === 'a' || c === '上') && (found = word(/am\/pm|a\/p|上午\/下午/iy, i))) {
      // "a/p" writes the letters as they are written here; "am/pm" always AM and PM.
      cur.tokens.push(found.length === 3 ? { t: 'ampm', s: 'short', am: found[0], pm: found[2] } : { t: 'ampm', s: found[0] === '上' ? 'cn' : 'long' });
      cur.date = true; i += found.length;
    } else if (low === 'e' && (code[i + 1] === '+' || code[i + 1] === '-') && cur.tokens.some((t) => t.t === 'digit')) { cur.tokens.push({ t: 'exp', e: c, plus: code[i + 1] === '+' }); i += 2; }
    else if (low in RUN) {
      const run = word(RUN[low], i)!;
      i += run.length;
      if (low === 'a') { // aaa, aaaa: the day of the week in Chinese
        if (run.length < 3) { lit(run); continue; }
        cur.tokens.push({ t: 'date', c: 'w', n: run.length });
      } else cur.tokens.push({ t: 'date', c: (low === 'e' ? 'y' : low) as 'y', n: low === 'e' ? 4 : run.length });
      cur.date = true;
    } else {
      if (c === '0' || c === '#' || c === '?') cur.tokens.push({ t: 'digit', c });
      else if (c === '.') cur.tokens.push({ t: 'point' });
      else if (c === ',') cur.tokens.push({ t: 'comma' });
      else if (c === '%') cur.tokens.push({ t: 'percent' });
      else if (c === '/') cur.tokens.push({ t: 'slash' });
      else if (c === '@') cur.tokens.push({ t: 'at' });
      else lit(c);
      i++;
    }
  }
  return sections;
}

/** The longest format Excel takes. A longer one (only a made-up file has it) counts as none. */
const LONGEST = 255;

const parsed = new Map<string, Section[]>();
function sectionsOf(written: string): Section[] {
  const code = written.length > LONGEST ? 'General' : written;
  let s = parsed.get(code);
  if (!s) {
    if (parsed.size > 500) parsed.clear();
    parsed.set(code, s = parse(code));
  }
  return s;
}

// ---------------------------------------------------------------- digits

/** [v] (not negative) to 15 figures, as Excel keeps it: 0.d₁d₂… × 10^point. */
function figures(v: number): { d: string; point: number } {
  const s = v.toExponential(14), e = s.indexOf('e');
  return { d: s[0] + s.slice(2, e), point: v === 0 ? 1 : Number(s.slice(e + 1)) + 1 };
}

/** [v] (not negative) to [places] decimals, half going up as in Excel: the figures before the point ('' for 0) and after. */
function fixed(v: number, places: number): { int: string; dec: string } {
  const { d, point } = figures(v), keep = point + places;
  let digits = keep <= 0 ? '' : d.slice(0, keep).padEnd(keep, '0');
  if (keep >= 0 && keep < d.length && d[keep] >= '5') {
    let i = digits.length - 1;
    while (i >= 0 && digits[i] === '9') i--;
    const zeros = '0'.repeat(digits.length - 1 - i);
    digits = i < 0 ? `1${zeros}` : digits.slice(0, i) + String(Number(digits[i]) + 1) + zeros;
  }
  digits = digits.padStart(places, '0');
  return { int: digits.slice(0, digits.length - places).replace(/^0+/, ''), dec: digits.slice(digits.length - places) };
}

const trimmed = (int: string, dec: string): string => {
  const d = dec.replace(/0+$/, '');
  return `${int || '0'}${d ? `.${d}` : ''}`;
};

/** A number with no format of its own: 11 characters or so, then as 1.23457E+11. */
export function general(v: number): string {
  if (v === 0 || !Number.isFinite(v)) return '0';
  const abs = Math.abs(v), sign = v < 0 ? '-' : '';
  const { point } = figures(abs);
  const scientific = (): string => {
    let exp = point - 1, m = fixed(abs / 10 ** exp, 5);
    if (m.int.length > 1) { exp++; m = fixed(abs / 10 ** exp, 5); }
    return `${sign}${trimmed(m.int, m.dec)}E${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  };
  if (point > 11) return scientific();
  const places = abs >= 1 ? Math.max(0, 10 - point) : 9;
  const r = fixed(abs, places);
  if (r.int.length > 11) return scientific();
  const out = trimmed(r.int, r.dec);
  // Very small: as it is when nine decimals say it all, else with a power of ten.
  if (abs < 1e-4 && Math.abs(Number(out) - abs) > abs * 1e-9) return scientific();
  return sign + out;
}

// ---------------------------------------------------------------- dates

const LONG_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const CN_DAYS = '一二三四五六日';
/** The last day Excel knows, 31 December 9999. */
const LAST_SERIAL = 2_958_465;

function dayOfSerial(days: number, date1904: boolean): { y: number; m: number; d: number; week: number } {
  const of = (text: string, week: number): { y: number; m: number; d: number; week: number } => ({ y: Number(text.slice(0, 4)), m: Number(text.slice(5, 7)), d: Number(text.slice(8)), week });
  if (date1904) { const t = addDays('1904-01-01', days); return of(t, weekday(t)); }
  // Excel counts a 29 February 1900 that never was (as Lotus 1-2-3 did), and so is a day off in its weekdays before it.
  const week = (days + 5) % 7;
  if (days === 0) return { y: 1900, m: 1, d: 0, week };
  if (days === 60) return { y: 1900, m: 2, d: 29, week };
  return of(addDays(days < 60 ? '1899-12-31' : '1899-12-30', days), week);
}

function dateText(value: number, tokens: Token[], date1904: boolean): string {
  let places = 0;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].t !== 'point') continue;
    let n = 0;
    while (tokens[i + 1 + n]?.t === 'digit') n++;
    places = Math.min(Math.max(places, n), 3);
  }
  const unit = 10 ** places, total = Math.round(value * 86_400 * unit);
  const days = Math.floor(total / (86_400 * unit)), rest = total - days * 86_400 * unit;
  const h = Math.floor(rest / (3600 * unit)), min = Math.floor(rest / (60 * unit)) % 60, sec = Math.floor(rest / unit) % 60;
  const { y, m, d, week } = dayOfSerial(days, date1904);
  const twelve = tokens.some((t) => t.t === 'ampm');
  const two = (n: number, width: number): string => String(n).padStart(Math.min(width, 2), '0');
  // "m" is minutes after hours, before or after seconds, else the month.
  const dated = tokens.filter((t): t is Extract<Token, { t: 'date' | 'elapsed' }> => t.t === 'date' || t.t === 'elapsed');
  const minutes = new Set<Token>(dated.filter((t, i) => t.t === 'date' && t.c === 'm' && t.n <= 2 && (dated[i - 1]?.c === 'h' || dated[i - 1]?.c === 's' || dated[i + 1]?.c === 's')));
  // After [h] a plain h counts all the hours too, and so with minutes and seconds.
  const counted = new Set<string>(dated.filter((t) => t.t === 'elapsed').map((t) => t.c));
  const all = (c: 'h' | 'm' | 's'): number => Math.floor(total / ((c === 'h' ? 3600 : c === 'm' ? 60 : 1) * unit));
  let out = '', after = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.t === 'lit') out += t.s;
    else if (t.t === 'elapsed') out += String(all(t.c)).padStart(t.n, '0');
    else if (t.t === 'ampm') out += t.s === 'short' ? (h < 12 ? t.am : t.pm) : t.s === 'cn' ? (h < 12 ? '上午' : '下午') : h < 12 ? 'AM' : 'PM';
    else if (t.t === 'date') {
      const unitOf = t.c === 'm' ? (minutes.has(t) ? 'm' : null) : t.c === 'h' || t.c === 's' ? t.c : null;
      if (unitOf && counted.has(unitOf)) out += String(all(unitOf)).padStart(t.n, '0');
      else if (t.c === 'y') out += t.n <= 2 ? String(y % 100).padStart(2, '0') : String(y);
      else if (t.c === 'h') out += two(twelve ? h % 12 || 12 : h, t.n);
      else if (t.c === 's') out += two(sec, t.n);
      else if (t.c === 'w') out += (t.n > 3 ? '星期' : '周') + CN_DAYS[week];
      else if (t.c === 'd') out += t.n <= 2 ? two(d, t.n) : t.n === 3 ? WEEKDAYS[week] : LONG_DAYS[week];
      else if (minutes.has(t)) out += two(min, t.n);
      else out += t.n <= 2 ? two(m, t.n) : t.n === 3 ? monthShort(m) : t.n === 5 ? MONTHS[m - 1][0] : MONTHS[m - 1];
    } else if (t.t === 'point') {
      const part = String(rest % unit).padStart(places, '0');
      out += '.';
      while (tokens[i + 1]?.t === 'digit') { out += part[after++] ?? '0'; i++; }
      after = 0;
    } else if (t.t === 'digit') out += t.c === '0' ? '0' : '';
    else if (t.t === 'slash') out += '/';
    else if (t.t === 'comma') out += ',';
    else if (t.t === 'percent') out += '%';
  }
  return out;
}

// ---------------------------------------------------------------- numbers

const literal = (t: Token): string => t.t === 'lit' ? t.s : t.t === 'percent' ? '%' : t.t === 'slash' ? '/' : t.t === 'comma' ? ',' : '';

/** [digits] put in the places of [tokens] (the last figure in the last place), words between them left where they are. */
function placed(tokens: Token[], digits: string, group: boolean): string {
  let left = digits.length, count = 0, out = '';
  const first = tokens.findIndex((t) => t.t === 'digit');
  const figure = (c: string): void => {
    out = c + (group && count && count % 3 === 0 ? ',' : '') + out;
    count++;
  };
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i];
    if (t.t !== 'digit') { if (t.t !== 'comma') out = literal(t) + out; continue; }
    if (left > 0) {
      do figure(digits[--left]); while (i === first && left > 0); // the first place takes all the figures left over
    } else if (t.c === '0') figure('0');
    else if (t.c === '?') {
      // Where a comma would stand there is a space too, so that the numbers stay in line.
      out = group && count && count % 3 === 0 ? `  ${out}` : ` ${out}`;
      count++;
    }
  }
  // No place at all before the point (".00"): the whole part still shows.
  while (first < 0 && left > 0) figure(digits[--left]);
  return out;
}

/** [value] (not negative) by the number format [tokens]; no sign. [rounded] is false when all figures shown are 0. */
function numberText(value: number, tokens: Token[]): { text: string; zero: boolean } {
  const exp = tokens.findIndex((t) => t.t === 'exp');
  let v = value;
  // (beside an exponent a % is only a sign)
  if (exp < 0) for (const t of tokens) if (t.t === 'percent') v *= 100;
  const slash = tokens.findIndex((t) => t.t === 'slash');
  if (exp < 0 && slash > 0 && isFraction(tokens, slash)) return fraction(v, tokens, slash);

  let body = exp < 0 ? tokens : tokens.slice(0, exp);
  const point = body.findIndex((t) => t.t === 'point');
  let int = point < 0 ? body : body.slice(0, point);
  const dec = point < 0 ? [] : body.slice(point + 1);
  const places = dec.filter((t) => t.t === 'digit').length;

  // Commas right after the last place (of the whole part, or of all) each take off three figures; one between two places
  // of the whole part groups them in threes.
  const scaling = (part: Token[]): number => {
    let at = part.length - 1;
    while (at >= 0 && part[at].t !== 'digit') at--;
    let n = 0;
    while (at >= 0 && part[at + 1 + n]?.t === 'comma') n++;
    return n;
  };
  // (in front of an exponent a comma takes nothing off)
  const scale = exp >= 0 ? 0 : scaling(int) + (point < 0 ? 0 : scaling(dec));
  v /= 1000 ** scale;
  const firstDigit = int.findIndex((t) => t.t === 'digit');
  const lastDigit = int.reduce((last, t, i) => t.t === 'digit' ? i : last, -1);
  const group = int.some((t, i) => t.t === 'comma' && i > firstDigit && i < lastDigit);
  // A comma that is neither is a comma.
  int = int.map((t, i) => t.t === 'comma' && (firstDigit < 0 || i < firstDigit) ? { t: 'lit', s: ',' } : t);
  body = int;

  let power = 0;
  if (exp >= 0 && v !== 0) {
    const step = Math.max(1, int.filter((t) => t.t === 'digit').length);
    power = Math.floor((figures(v).point - 1) / step) * step;
    if (fixed(v / 10 ** power, places).int.length > step) power += step;
    v /= 10 ** power;
  }

  const r = fixed(v, places);
  // Zero with an exponent fills every place of the whole part.
  if (exp >= 0 && v === 0) body = body.map((t) => t.t === 'digit' ? { t: 'digit', c: '0' } : t);
  let text = placed(body, r.int, group);
  if (point >= 0) {
    text += '.';
    const last = r.dec.replace(/0+$/, '').length;
    let k = 0;
    for (const t of dec) {
      if (t.t !== 'digit') { if (t.t !== 'comma') text += literal(t); continue; }
      text += k < last || t.c === '0' ? r.dec[k] : t.c === '?' ? ' ' : '';
      k++;
    }
  }
  const e = tokens[exp];
  if (e?.t === 'exp') {
    // The sign of the exponent stands with its figures, after any words.
    const tail = tokens.slice(exp + 1), at = Math.max(0, tail.findIndex((t) => t.t === 'digit'));
    text += `${e.e}${tail.slice(0, at).map(literal).join('')}${power < 0 ? '-' : e.plus ? '+' : ''}${placed(tail.slice(at), String(Math.abs(power)), false)}`;
  }
  return { text, zero: !r.int && !/[1-9]/.test(r.dec) };
}

/** Is there a figure's place before the slash, and one (or a fixed denominator) after it? Words may stand between. */
function isFraction(tokens: Token[], slash: number): boolean {
  let a = slash - 1, b = slash + 1;
  while (a >= 0 && tokens[a].t === 'lit' && !/\d/.test(literal(tokens[a]))) a--;
  while (b < tokens.length && tokens[b].t === 'lit' && !/\d/.test(literal(tokens[b]))) b++;
  const after = tokens[b];
  return tokens[a]?.t === 'digit' && !!after && (after.t === 'digit' || /^\d/.test(literal(after)));
}

/** "# ?/?", "?/8": the nearest fraction with a denominator that fits. */
function fraction(v: number, tokens: Token[], slash: number): { text: string; zero: boolean } {
  // The numerator's places, and the words between them and the slash.
  let top = slash;
  while (tokens[top - 1].t !== 'digit') top--;
  const mid = tokens.slice(top, slash).map(literal).join('');
  let first = top;
  while (tokens[first - 1]?.t === 'digit') first--;
  const numTokens = tokens.slice(first, top), before = tokens.slice(0, first);
  // The words after the slash, then the denominator: places, or a number written out.
  let start = slash + 1;
  while (tokens[start].t === 'lit' && !/\d/.test(literal(tokens[start]))) start++;
  const low = tokens.slice(slash + 1, start).map(literal).join('');
  let end = start, fixedDen = '';
  while (end < tokens.length) {
    const t = tokens[end];
    if (t.t === 'digit' && (t.c !== '0' || !fixedDen)) { end++; continue; }
    const c = t.t === 'lit' ? t.s : t.t === 'digit' ? '0' : '';
    if (!/^\d$/.test(c)) break;
    fixedDen += c;
    end++;
  }
  const places = end - start;
  const whole = before.some((t) => t.t === 'digit');
  const most = 10 ** Math.min(Math.max(places, 1), 4) - 1;
  let int = whole ? Math.floor(v) : 0;
  const part = v - int;
  let num = 0, den = 1;
  if (Number(fixedDen) > 0) { den = Number(fixedDen); num = Math.round(part * den); }
  else {
    let off = Infinity;
    for (let d = 1; d <= most && off > 0; d++) {
      const n = Math.round(part * d), miss = Math.abs(part - n / d);
      if (miss < off - 1e-12) { off = miss; num = n; den = d; }
    }
  }
  if (whole && num >= den) { int += Math.floor(num / den); num %= den; }
  // What stands between the whole number and the fraction.
  let cut = before.length;
  while (cut > 0 && before[cut - 1].t !== 'digit') cut--;
  let between = before.slice(cut).map(literal).join('');
  const wholeDigits = int || num === 0 ? String(int) : '';
  const head = placed(before.slice(0, cut), wholeDigits, false);
  // With no fraction left over, its place stays empty (where it is written with ?), so that whole numbers stand in line.
  const show = num !== 0 || !whole;
  const hashes = tokens.slice(first, end).every((t) => t.t !== 'digit' || t.c === '#');
  // With one of the two parts missing, only spaces stay between them.
  if (whole && !wholeDigits) between = between.replace(/[^ ]/g, '');
  const bottom = fixedDen ? String(den) : String(den).padEnd(places, ' ');
  const frac = show ? `${placed(numTokens, String(num), false)}${mid}/${low}${bottom}` : hashes ? '' : ' '.repeat(numTokens.length + mid.length + 1 + low.length + places);
  if (!show) between = hashes ? '' : ' '.repeat(between.length);
  const rest = tokens.slice(end).map(literal).join('');
  return { text: (whole ? head + between : before.map(literal).join('')) + frac + rest, zero: int === 0 && num === 0 };
}

export interface ShownNumber { text: string; date: boolean }

/** [value] as a cell with the format [code] shows it. */
export function formatNumber(value: number, code: string, date1904 = false): ShownNumber {
  const all = sectionsOf(code);
  // The fourth section is for words, and so is a last one with an @ in it.
  const sections = all.length > 3 ? all.slice(0, 3) : all.length > 1 && all[all.length - 1].tokens.some((t) => t.t === 'at') ? all.slice(0, -1) : all;
  const plain = (): ShownNumber => ({ text: general(value), date: false });
  let section: Section | undefined, minus = false;
  if (sections.some((s) => s.cond)) {
    const [a, b, c] = sections;
    if (!a.cond || a.cond(value)) section = a;
    else if (b && (!b.cond || b.cond(value))) section = b;
    else section = c;
    minus = value < 0 && !section?.negative;
  } else if (value < 0 && sections.length > 1) section = sections[1];
  else if (value === 0 && sections.length > 2) section = sections[2];
  else { section = sections[0]; minus = value < 0; }
  if (!section) return plain();
  const tokens = section.tokens;
  if (section.date) {
    // A length of time may be below zero ([h]:mm). A day may not: the number itself says more than #### would.
    const length = tokens.some((t) => t.t === 'elapsed');
    if ((value < 0 && !length) || Math.abs(value) > LAST_SERIAL) return plain();
    return { text: (value < 0 && minus ? '-' : '') + dateText(Math.abs(value), tokens, date1904), date: true };
  }
  if (tokens.some((t) => t.t === 'general' || t.t === 'at')) {
    const g = general(Math.abs(value));
    return { text: (minus ? '-' : '') + tokens.map((t) => t.t === 'general' || t.t === 'at' ? g : literal(t)).join(''), date: false };
  }
  if (!tokens.some((t) => t.t === 'digit')) return { text: (minus ? '-' : '') + tokens.map(literal).join(''), date: false };
  const r = numberText(Math.abs(value), tokens);
  return { text: (minus && !r.zero ? '-' : '') + r.text, date: false };
}

/** Words in a cell with the format [code]: its section for words, where it has one. */
export function formatText(words: string, code: string): string {
  // (no cell of Excel's holds more; a format that repeats such words must not multiply them)
  if (words.length > 32_767) return words;
  const sections = sectionsOf(code), last = sections[sections.length - 1];
  // A format that is nothing but words ("hi") says those for words too.
  const s = sections.length > 3 ? sections[3] : last.tokens.some((t) => t.t === 'at') || (sections.length === 1 && last.tokens.length > 0 && last.tokens.every((t) => t.t === 'lit')) ? last : null;
  return s ? s.tokens.map((t) => t.t === 'at' ? words : literal(t)).join('') : words;
}

// ---------------------------------------------------------------- the formats a file only names by number

// Excel does not write these down. Those that depend on the computer's country and language are given one way here: the
// short date as year-month-day, which no one reads wrong, and the East Asian ones as a Chinese (PRC) Excel shows them.
const BUILT_IN: Record<number, string> = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00',
  5: '$#,##0_);($#,##0)', 6: '$#,##0_);[Red]($#,##0)', 7: '$#,##0.00_);($#,##0.00)', 8: '$#,##0.00_);[Red]($#,##0.00)',
  9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
  14: 'yyyy-mm-dd', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'yyyy-mm-dd h:mm',
  27: 'yyyy"年"m"月"', 28: 'm"月"d"日"', 29: 'm"月"d"日"', 30: 'm-d-yy', 31: 'yyyy"年"m"月"d"日"', 32: 'h"时"mm"分"', 33: 'h"时"mm"分"ss"秒"',
  34: '上午/下午h"时"mm"分"', 35: '上午/下午h"时"mm"分"ss"秒"', 36: 'yyyy"年"m"月"',
  37: '#,##0_);(#,##0)', 38: '#,##0_);[Red](#,##0)', 39: '#,##0.00_);(#,##0.00)', 40: '#,##0.00_);[Red](#,##0.00)',
  41: '_(* #,##0_);_(* (#,##0);_(* "-"_);_(@_)', 42: '_($* #,##0_);_($* (#,##0);_($* "-"_);_(@_)',
  43: '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)', 44: '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@',
  50: 'yyyy"年"m"月"', 51: 'm"月"d"日"', 52: 'yyyy"年"m"月"', 53: 'm"月"d"日"', 54: 'm"月"d"日"',
  55: '上午/下午h"时"mm"分"', 56: '上午/下午h"时"mm"分"ss"秒"', 57: 'yyyy"年"m"月"', 58: 'm"月"d"日"',
};
export const builtInFormat = (id: number): string => BUILT_IN[id] ?? 'General';
