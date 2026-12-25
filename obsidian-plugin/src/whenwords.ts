// A day or a time typed in words, Chinese (both scripts) and English (docs/design/todoist-style.md sections 3 and 5, TD1
// and TD2): "明天下午 3 点", "下周", "Fri 3pm". [readWhen] says which words of a line mean one and what it is; quick
// capture marks them, gives the Node that day and puts the hour into the Daywheel. Words that only look like a time ("买两点心", "Friday's notes", "到下周一") are not
// taken. Only calculates: no page, no Obsidian, no clock (today is told).

import { addDays, isDay, mondayOf, weekday } from './core/days';
import { type When, nextTo, periodAt } from './when';
import { linkAt } from './note/syntax/link';

/** A stretch of the line: characters [from, to). */
export interface Words { from: number; to: number }

export interface ReadWhen {
  /** The day, or the week or month. */
  when: When;
  /** The words that say it ("on Friday", "下周"), and the hour's with them when there is one ("明天下午 3 点"). */
  words: Words;
  /** "今晚", "明晚": the word of the day says an hour too (20:00). */
  evening: boolean;
  /** The words stay in the title: they say more than what is kept ("by Friday", "周五前": a deadline; an evening with no hour made of it). */
  keep: boolean;
  /** The hour of the Daywheel typed with the day, or on its own; null when none was. */
  hour: { hour: number; minute: number } | null;
}

/** The moment, as the Daywheel counts it: [now] hours into its day (25.5: half past one at night), which starts at [start]. */
export interface Clock { now: number; start: number }

/** Stands for what is not read (code, a link, quoted words, what was pasted): content, but no word. */
const HIDDEN = '\u0001';

/** [line] with "#tag", "!1" and "@branch" blanked: they are no words of a title. The same length. */
const signless = (line: string): string => line.replace(/(^|[\s　-鿿])([#＃@＠][^\s#＃@＠]+|[!！][1-3１-３](?![0-9０-９]))/g, (_, lead: string, sign: string) => lead + ' '.repeat(sign.length));

/** The words of [line] that are not read, hidden, and its signs blanked. The same length as [line]. */
function readable(line: string, plain: readonly Words[]): string {
  const hide = (s: string): string => HIDDEN.repeat(s.length);
  // A link ([[...]]), or one still being typed: hidden to where it ends, else to the line's end.
  let linked = line;
  for (let i = linked.indexOf('[['); i >= 0; i = linked.indexOf('[[', i + 2)) {
    const end = linkAt(linked, i)?.end ?? linked.length;
    linked = linked.slice(0, i) + hide(linked.slice(i, end)) + linked.slice(end);
  }
  let text = signless(linked
    .replace(/`[^`]*`|\[[^\]]*\]\([^)]*\)|https?:\/\/\S+|"[^"]*"|“[^”]*”|「[^」]*」|『[^』]*』|《[^》]*》/g, hide));
  for (const p of plain) {
    const from = Math.max(0, p.from), to = Math.min(text.length, p.to);
    if (to > from) text = text.slice(0, from) + HIDDEN.repeat(to - from) + text.slice(to);
  }
  // Full-width digits and colon are the same as the others.
  return text.replace(/[０-９：]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
}

// ------------------------------------------------------------------ numbers

const NUM = '(?:\\d{1,4}|[一二两兩三四五六七八九十]{1,3})';
const ZH = '一二三四五六七八九';

/** A number written in digits or in Chinese (up to 99); NaN for what is neither. */
function num(s: string): number {
  if (/^\d+$/.test(s)) return Number(s);
  const digit = (c: string): number => (c === '两' || c === '兩' ? 2 : ZH.indexOf(c) + 1 || NaN);
  const ten = s.indexOf('十');
  if (ten < 0) return s.length === 1 ? digit(s) : NaN;
  if (ten > 1 || s.length - ten > 2) return NaN;
  return (ten === 0 ? 1 : digit(s[0])) * 10 + (ten === s.length - 1 ? 0 : digit(s[ten + 1]));
}

const pad = (n: number): string => String(n).padStart(2, '0');
const dayText = (y: number, m: number, d: number): string => `${y}-${pad(m)}-${pad(d)}`;

/** Month [m] day [d], this year or, when that is over, the next; null when there is no such day. */
function coming(today: string, m: number, d: number): string | null {
  const year = Number(today.slice(0, 4));
  const here = dayText(year, m, d);
  if (isDay(here) && here >= today) return here;
  const next = dayText(year + 1, m, d);
  return isDay(next) ? next : null;
}

/** The last day of month [m] (13: January) of year [y]. */
const lastDay = (y: number, m: number): string => addDays(m >= 12 ? dayText(y + 1, m - 11, 1) : dayText(y, m + 1, 1), -1);

// ------------------------------------------------------------------ days

/** [skip]: letters at the match's start that are not the day's ("一下周五": the 下 is of "一下"). */
interface Found extends Words { when: When; evening?: boolean; english?: boolean; short?: boolean; skip?: number }

const day = (d: string | null): When | null => (d && isDay(d) ? { start: d, end: d } : null);
const WEEK_ZH = '(?:周|週|星期|礼拜|禮拜)';
/** "下" after one of these is part of another word: "确认一下周五", "剩下周三", "楼下周边". */
const NOT_NEXT = '一剩留楼樓底地';

type Rule = [RegExp, (m: RegExpExecArray, today: string) => Omit<Found, 'from' | 'to'> | null];
const at = (when: When | null, more: Partial<Found> = {}): Omit<Found, 'from' | 'to'> | null => (when ? { when, ...more } : null);
/** Is what is just before match [m] one of [chars]? */
const after = (m: RegExpExecArray, chars: string): boolean => m.index > 0 && chars.includes(m.input[m.index - 1]);
/** Is what comes right after match [m] one of [chars]? */
const before = (m: RegExpExecArray, chars: string): boolean => chars.includes(m.input[m.index + m[0].length] ?? '\n');

const MONTH_EN: Record<string, number> = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12, jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MONTH = `(${Object.keys(MONTH_EN).sort((a, b) => b.length - a.length).join('|')})\\b\\.?`;
const WEEKDAY_FULL = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const WEEKDAY_SHORT: Record<string, number> = { mon: 0, tue: 1, tues: 1, wed: 2, thu: 3, thur: 3, thurs: 3, fri: 4, sat: 5, sun: 6 };
const WEEKDAY = `(${[...WEEKDAY_FULL, ...Object.keys(WEEKDAY_SHORT).sort((a, b) => b.length - a.length)].join('|')})`;
/** "on Friday", "at tomorrow": the small word goes with the day. */
const ON = '(?:\\b(?:on|at) +)?';
const english = (source: string): RegExp => new RegExp(`${ON}\\b${source}(?![\\w-])`, 'gi');

/** A date of an English month, [y] when the year was typed: a year that was typed and is over is a note of the past. */
function monthDay(today: string, month: string, d: string, y?: string): Omit<Found, 'from' | 'to'> | null {
  const m = MONTH_EN[month.toLowerCase()];
  const typed = y ? dayText(Number(y), m, Number(d)) : null;
  return at(day(y ? (typed! >= today ? typed : null) : coming(today, m, Number(d))), { english: true });
}

const RULES: Rule[] = [
  [/大[后後]天/g, (_, t) => at(day(addDays(t, 3)))],
  [/[后後]天/g, (m, t) => (after(m, '然以之最今往其事幕背身落先稍天班学學饭飯午术術课課') || before(m, '气氣黑色亮然') ? null : at(day(addDays(t, 2))))],
  [/今天/g, (m, t) => (after(m, '古') ? null : at(day(t)))],
  [/明天/g, (m, t) => (after(m, '说說证證发發声聲文表光透聪聰分查注标標鲜鮮清黎') ? null : at(day(addDays(t, 1))))],
  [/今晚/g, (_, t) => at(day(t), { evening: true })],
  [/明晚/g, (m, t) => (after(m, '说說证證发發声聲文表光透聪聰分查注标標鲜鮮清黎') ? null : at(day(addDays(t, 1)), { evening: true }))],
  [new RegExp(`(${NUM}) ?天[后後]`, 'g'), (m, t) => {
    const n = num(m[1]);
    return after(m, '第每') || !(n > 0 && n <= 999) ? null : at(day(addDays(t, n)));
  }],
  [new RegExp(`(?:(下下[个個]?|下[个個]?)|(这[个個]?|這[个個]?|本))?${WEEK_ZH}([一二三四五六日天])`, 'g'), (m, t) => {
    const [, prefix, here, name] = m;
    const wd = name === '天' || name === '日' ? 6 : ZH.indexOf(name);
    const coming = day(addDays(t, (wd - weekday(t) + 7) % 7));
    if (prefix && after(m, NOT_NEXT)) return at(coming, { skip: prefix.length });
    const next = prefix;
    if (next) return at(day(addDays(mondayOf(t), (next.startsWith('下下') ? 14 : 7) + wd)));
    if (here) { const d = addDays(mondayOf(t), wd); return d < t ? null : at(day(d)); }
    // "两周日记", "每周五", "上周五", "四周一片".
    if (after(m, '一二两兩三四五六七八九十几幾数數半整全每上个個圆圓0123456789')) return null;
    return at(coming);
  }],
  [new RegExp(`(?:(下下[个個]?|下[个個]?)|(这[个個]?|這[个個]?|本))${WEEK_ZH}`, 'g'), (m, t) => {
    if (m[1] && after(m, NOT_NEXT)) return null;
    if (before(m, '末期围圍刊年岁歲边邊旋转轉一二三四五六日天')) return null;
    let week = periodAt('week', t);
    if (m[1]) week = nextTo(week, 1);
    if (m[1]?.startsWith('下下')) week = nextTo(week, 1);
    return at({ in: week });
  }],
  [new RegExp(`(?:(下[个個]?)|(这[个個]|這[个個]|本))月`, 'g'), (m, t) => {
    if ((m[1] && after(m, NOT_NEXT)) || before(m, '亮球光饼餅台份底')) return null;
    const month = periodAt('month', t);
    return at({ in: m[1] ? nextTo(month, 1) : month });
  }],
  [new RegExp(`(?:(下[个個]?)|(这[个個]|這[个個]|本))?月底`, 'g'), (m, t) => {
    if ((m[1] && after(m, NOT_NEXT)) || (!m[1] && !m[2] && after(m, '个個几幾半'))) return null;
    const y = Number(t.slice(0, 4)), month = Number(t.slice(5, 7));
    return at(day(lastDay(y, month + (m[1] ? 1 : 0))));
  }],
  [new RegExp(`(${NUM}) ?月底`, 'g'), (m, t) => {
    const month = num(m[1]);
    if (!(month >= 1 && month <= 12)) return null;
    const y = Number(t.slice(0, 4)), end = lastDay(y, month);
    return at(day(end >= t ? end : lastDay(y + 1, month)));
  }],
  [new RegExp(`(?:(\\d{4}) ?年 ?|(今年|明年|后年|後年|去年) ?)?(${NUM}) ?月 ?(${NUM}) ?[日号號]`, 'g'), (m, t) => {
    const month = num(m[3]), d = num(m[4]);
    if (!(month >= 1 && month <= 12 && d >= 1 && d <= 31) || before(m, '线線楼樓')) return null;
    if (!m[1] && !m[2]) return at(day(coming(t, month, d)));
    const year = m[1] ? Number(m[1]) : Number(t.slice(0, 4)) + (m[2] === '去年' ? -1 : m[2] === '今年' ? 0 : m[2] === '明年' ? 1 : 2);
    const typed = dayText(year, month, d);
    return at(day(typed >= t ? typed : null));
  }],
  // "下个月15号", "本月15日": the day of that month.
  [new RegExp(`(?:(下[个個]?)|这[个個]?|這[个個]?|本)月的? ?(${NUM}) ?[日号號]`, 'g'), (m, t) => {
    const d = num(m[2]);
    if (!(d >= 1 && d <= 31) || before(m, '线線楼樓')) return null;
    let y = Number(t.slice(0, 4)), month = Number(t.slice(5, 7)) + (m[1] ? 1 : 0);
    if (month > 12) { month = 1; y++; }
    const found = dayText(y, month, d);
    return at(day(found >= t ? found : null));
  }],
  [new RegExp(`(${NUM}) ?[号號]`, 'g'), (m, t) => {
    const d = num(m[1]);
    // "3号线", "5号楼", "10号字": a number of a thing, no day.
    if (!(d >= 1 && d <= 31) || before(m, '线線楼樓房室院门門机機字电電桌厅廳口键鍵车車码碼馆館元人位座选選') || after(m, '第年个個') || /[A-Za-z\d.]/.test(m.input[m.index - 1] ?? '')) return null;
    let y = Number(t.slice(0, 4)), month = Number(t.slice(5, 7));
    for (let i = 0; i < 3; i++) {
      const found = dayText(y, month, d);
      if (isDay(found) && found >= t) return at(day(found));
      if (++month > 12) { month = 1; y++; }
    }
    return null;
  }],
  [/(\d{4})-(\d{2})-(\d{2})(?![\d-])/g, (m, t) => (after(m, '0123456789-') ? null : at(day(m[0] >= t ? m[0] : null)))],
  [english('(?:today)'), (_, t) => at(day(t), { english: true })],
  [english('(?:tomorrow|tmr)'), (_, t) => at(day(addDays(t, 1)), { english: true })],
  [english('(?:the +)?day after (?:tomorrow|tmr)'), (_, t) => at(day(addDays(t, 2)), { english: true })],
  [/\bin +(\d{1,3}) +days?(?![\w-])/gi, (m, t) => at(day(addDays(t, Number(m[1]))), { english: true })],
  [english(`(next +)?${WEEKDAY}`), (m, t) => {
    const name = m[2].toLowerCase(), short = name in WEEKDAY_SHORT;
    const wd = short ? WEEKDAY_SHORT[name] : WEEKDAY_FULL.indexOf(name);
    const d = m[1] ? addDays(mondayOf(t), 7 + wd) : addDays(t, (wd - weekday(t) + 7) % 7);
    return at(day(d), { english: true, short });
  }],
  [english(`${MONTH} *(\\d{1,2})(?:st|nd|rd|th)?(?:,? +(\\d{4}))?`), (m, t) => monthDay(t, m[1], m[2], m[3])],
  [english(`(\\d{1,2})(?:st|nd|rd|th)? +${MONTH}(?: +(\\d{4}))?`), (m, t) => monthDay(t, m[2], m[1], m[3])],
  [english('(this|next) +(week|month)'), (m, t) => {
    const level = m[2].toLowerCase() as 'week' | 'month';
    const period = periodAt(level, t);
    return at({ in: m[1].toLowerCase() === 'next' ? nextTo(period, 1) : period }, { english: true });
  }],
];

/** Every stretch a rule reads as a day, without those inside a longer one, in the order of the line; [any]: a rule saw the words of a day, read or not. */
function days(text: string, today: string): { found: Found[]; any: boolean } {
  const raw: (Words & { read: () => Omit<Found, 'from' | 'to'> | null })[] = [];
  for (const [re, read] of RULES) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const match = m;
      raw.push({ from: m.index, to: m.index + m[0].length, read: () => read(match, today) });
    }
  }
  // "下周五" is not also "周五", nor "下周": a longer reading that is refused refuses the shorter ones with it.
  const outer = raw.filter((a) => !raw.some((b) => b !== a && b.from <= a.from && a.to <= b.to && b.to - b.from > a.to - a.from));
  const out: Found[] = [];
  for (const r of outer.sort((a, b) => a.from - b.from)) {
    const found = r.read();
    if (found) out.push({ from: r.from + (found.skip ?? 0), to: r.to, ...found });
  }
  return { found: out, any: raw.length > 0 };
}

// ------------------------------------------------------------------ hours

interface Hour extends Words { prefix: string; hour: number; minute: number }

const PART = '(凌晨|清晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|夜裡)';

/** Every stretch that may be an hour ("下午3点半", "15:30", "at 9am"), as typed: whose day it is comes after. */
function hours(text: string): Hour[] {
  const out: Hour[] = [];
  const each = (re: RegExp, read: (m: RegExpExecArray) => Omit<Hour, 'from' | 'to'> | null): void => {
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const found = read(m);
      const from = m.index, to = m.index + m[0].length;
      if (found && found.minute <= 59 && !out.some((o) => o.from < to && from < o.to)) out.push({ from, to, ...found });
    }
  };
  /** Is what is just before [s] in the match a digit or one of [more]? Then the number is part of something else. */
  const joined = (m: RegExpExecArray, s: string, more: string): boolean => {
    const c = m.input[m.index + m[0].indexOf(s) - 1];
    return c !== undefined && (/\d/.test(c) || more.includes(c));
  };
  each(new RegExp(`(?:${PART} ?)?(${NUM}) ?([点點时時])(半|一刻|三刻|(?:${NUM}) ?分|\\d{2})?(?:钟|鐘)?`, 'g'), (m) => {
    const [all, prefix = '', n, unit, rest = ''] = m;
    if (joined(m, all, '.第')) return null;
    // "两点心", "一点都不难", "一点点", "三点水"; "一时" is "for a while".
    if (!rest && before(m, '心都也点點水儿兒状狀击擊')) return null;
    if ((unit === '时' || unit === '時') && !prefix && !/^\d/.test(all)) return null;
    const minute = rest === '半' ? 30 : rest === '一刻' ? 15 : rest === '三刻' ? 45 : rest ? num(rest.replace(/ ?分$/, '')) : 0;
    return { prefix, hour: num(n), minute };
  });
  each(new RegExp(`(?:${PART} ?|\\bat +)?(\\d{1,2}):(\\d{2})(?![\\d:])(?: ?(am|pm)\\b)?`, 'gi'), (m) => (joined(m, `${m[2]}:`, ':.') ? null : { prefix: (m[4] ?? m[1] ?? (m[2].startsWith('0') ? 'as is' : '')).toLowerCase(), hour: Number(m[2]), minute: Number(m[3]) }));
  each(/(?:\bat +)?(\d{1,2}) ?(am|pm)(?!\w)/gi, (m) => {
    const n = Number(m[1]);
    const c = m.input[m.index + m[0].indexOf(m[1]) - 1] ?? ' ';
    return n >= 1 && n <= 12 && !/[\w.:]/.test(c) ? { prefix: m[2].toLowerCase(), hour: n, minute: 0 } : null;
  });
  return out;
}

/** The hour of a day [h] means (0 to 23): 1 to 6 with nothing said is the afternoon; null for what is no hour. */
function clock(h: Hour, evening: boolean): number | null {
  const n = h.hour;
  if (!(n >= 0 && n <= 23)) return null;
  switch (h.prefix) {
    case 'pm': return (n % 12) + 12;
    case 'am': return n % 12;
    case '下午': case '傍晚': return n < 12 ? n + 12 : n;
    // "晚上 1 点" is in the small hours of that night, or just after: neither day is made up.
    case '晚上': case '夜里': case '夜裡': return n >= 1 && n < 5 ? null : n < 12 ? n + 12 : n === 12 ? null : n;
    case '中午': return n <= 2 ? n + 12 : n;
    case '凌晨': return n === 12 ? 0 : n;
    case '清晨': case '早上': case '早晨': case '上午': case 'as is': return n;
    // "今晚 12 点" is midnight or noon: neither is made up.
    default: return evening && (n === 12 || (n >= 1 && n < 5)) ? null : n >= 1 && (n <= 6 || (evening && n < 12)) ? n + 12 : n;
  }
}

// ------------------------------------------------------------------ a line

const GAP = /^[\s,，]*$/;
/** Only blanks and punctuation. */
const NOTHING = /^[\s\p{P}\p{S}]*$/u;
const WORDS = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
const RANGE = /^ *(?:[-–—~～到至]|to\b) *$/i;

const blank = (text: string, parts: readonly Words[]): string => parts.reduce((s, p) => s.slice(0, p.from) + ' '.repeat(p.to - p.from) + s.slice(p.to), text);

/** May day [f] be read where it stands? [all]: every day found; [times]: every hour found. */
function stands(text: string, f: Found, all: readonly Found[], times: readonly Words[]): boolean {
  const lead = text.slice(0, f.from), rest = text.slice(f.to);
  // "到下周一", "until Friday": what the words are about, not when. "每周五", "every Monday": there is no repeating yet.
  if (/(?:[到至每]|\b(?:until|till|every|each)(?: +other)?) *$/i.test(lead)) return false;
  // "今天的报纸", "Friday's notes": words that describe a thing. "Dec 1-3": a span, which is not read.
  if (/^(?:的|['’]s\b)/.test(rest) || /^ ?[-–—~～到至] ?\d/.test(rest)) return false;
  if (all.some((o) => o !== f && (o.from >= f.to ? RANGE.test(text.slice(f.to, o.from)) : RANGE.test(text.slice(o.to, f.from))))) return false;
  // "since Monday", "从明天开始": when something starts or started, not when to do it.
  if (/[从從自] *$/.test(lead)) return false;
  if (!f.english) return true;
  // "last Friday", "after tomorrow", "next next week": another day than the words that were read.
  if (/\b(?:after|last|past|previous|next|since|from) +$/i.test(lead)) return false;
  // An English day stands at the line's head or tail ("watch Friday Night Lights" does not); "fri", "sat", "sun" at the tail only.
  const around = blank(text, times.filter((t) => t.to <= f.from || t.from >= f.to));
  const head = NOTHING.test(around.slice(0, f.from)), tail = NOTHING.test(around.slice(f.to));
  if (!f.short) return head || tail;
  return tail && !/\b(?:the|a|an|my) +(?:(?:on|at) +)?$/i.test(lead);
}

/** Words of another day than today or tomorrow that no rule reads: an hour beside them is not today's. */
const OTHER_DAY = /昨|前天|上[个個一]?(?:周|週|星期|礼拜|禮拜|月)|去年|周末|週末|\d ?月|\d{1,2}\/\d{1,2}|\b(?:yesterday|weekend|last +(?:week|night|month|year)|\d{1,2}(?:st|nd|rd|th))\b/i;

/** Do the words [at] say by when ("周五前", "by 3pm"), not when? */
const deadline = (text: string, at: Words): boolean => /^ ?(?:之前|以前|前)/.test(text.slice(at.to)) || /\b(?:by|before) +$/i.test(text.slice(0, at.from));
/** Are the words [at] one end of a span ("3点到5点", "早上9点到中午12点", "3pm-5pm")? */
const spans = (text: string, at: Words): boolean =>
  new RegExp(`^ *(?:[-–—~～到至] ?(?:\\d|${PART}|[一二两兩三四五六七八九十])|to +\\d)`, 'i').test(text.slice(at.to))
  || /(?:\d|[点點半]|[ap]m) *(?:[-–—~～到至]|\bto) *$/i.test(text.slice(0, at.from));
/** Do the words [at] say from, until or after when ("after 3pm", "3点以后")? */
const bounds = (text: string, at: Words): boolean =>
  /(?:[到至每从從自]|\b(?:until|till|every|each|after|since|from)) *$/i.test(text.slice(0, at.from)) || /^ ?(?:之后|以后|之後|以後|后|後)/.test(text.slice(at.to));
/** Do the words [at] describe a thing ("3点的会", "Friday's")? */
const describes = (text: string, at: Words): boolean => /^(?:的|['’]s\b)/.test(text.slice(at.to));

/** The hour [h] when it stands with no day: it has to say itself that it is one (下午3点, 3pm, 15:30, at 9:00), and to say when. */
function alone(text: string, h: Hour, all: readonly Hour[]): { hour: number; minute: number } | null {
  const typed = text.slice(h.from, h.to);
  if (!(h.prefix && h.prefix !== 'as is') && !/^(?:at\b|\d\d:)/i.test(typed) && !(typed.includes(':') && h.hour >= 13)) return null;
  if (bounds(text, h) || deadline(text, h) || spans(text, h) || describes(text, h)) return null;
  // English, as an English day: at the line's head or tail ("watch 3pm to Yuma tonight" is a name).
  if (!/[\u3400-\u9fff]/.test(typed)) {
    const around = blank(text, all.filter((o) => o !== h));
    if (!NOTHING.test(around.slice(0, h.from)) && !NOTHING.test(around.slice(h.to))) return null;
  }
  const hour = clock(h, false);
  // "tonight" is not read: a morning hour beside it is not this morning's, nor tomorrow's.
  return hour === null || (hour < 12 && /\b(?:tonight|tonite|this +evening)\b/i.test(text)) ? null : { hour, minute: h.minute };
}

/** The day has words of its own besides [parts]; else the Node would have no name. */
const named = (line: string, parts: readonly Words[]): boolean => WORDS.test(blank(signless(line), parts));

/** A line that says an hour and no day: today, or tomorrow when that hour is over. */
function hourOnly(line: string, text: string, today: string, now: Clock, times: readonly Hour[]): ReadWhen | null {
  if (OTHER_DAY.test(text) || repeats(line) || /\bthis +(?:morning|afternoon)\b/i.test(text)) return null;
  for (let i = times.length - 1; i >= 0; i--) {
    const t = times[i];
    const hour = alone(text, t, times);
    if (!hour) continue;
    const words = { from: t.from, to: t.to };
    if (!named(line, [words])) return null;
    const slot = (hour.hour < now.start ? hour.hour + 24 : hour.hour) + hour.minute / 60;
    const d = slot < now.now ? addDays(today, 1) : today;
    return { when: { start: d, end: d }, words, evening: false, keep: false, hour };
  }
  return null;
}

/**
 * The day [line] says, on day [today], and the hour with it; null when it says none, or when the whole line is the time
 * (a Node with no name). Of two days the later one counts. [plain]: stretches not to read (pasted, or made words again).
 * [now]: the clock, for an hour typed with no day; without it such an hour says nothing.
 */
export function readWhen(line: string, today: string, plain: readonly Words[] = [], now?: Clock): ReadWhen | null {
  const text = readable(line, plain);
  const times = hours(text);
  const all = days(text, today);
  const found = all.found.filter((f) => stands(text, f, all.found, times)).pop();
  if (!found) return now && !all.any ? hourOnly(line, text, today, now, times) : null;
  const evening = !!found.evening;
  let words: Words = { from: found.from, to: found.to };
  let hour: ReadWhen['hour'] = null;
  const beside = times.find((t) => {
    const gap = t.from >= found.to ? text.slice(found.to, t.from) : t.to <= found.from ? text.slice(t.to, found.from) : null;
    return gap !== null && GAP.test(gap);
  });
  const both = beside ? { from: Math.min(found.from, beside.from), to: Math.max(found.to, beside.to) } : words;
  // "周五前", "周五下午 3 点前": a deadline sets the day, keeps its words and takes no hour.
  const by = deadline(text, found) || deadline(text, both);
  // A week or a month has no hours.
  if (beside && 'start' in found.when) {
    const h = clock(beside, evening);
    if (h !== null && !by && !bounds(text, beside) && !bounds(text, both) && !spans(text, beside) && !describes(text, both)) {
      hour = { hour: h, minute: beside.minute };
      words = both;
    }
  } else if (evening && times.length === 0) {
    hour = { hour: 20, minute: 0 };
  }
  if (by) hour = null;
  if (!named(line, [words])) return null;
  return { when: found.when, words, evening, keep: by || (evening && !hour), hour };
}

/** What to take out of [line] with [words]: one space or comma beside them goes too, so none is left doubled or dangling. */
export function cutOf(line: string, words: Words): Words {
  let { from, to } = words;
  const lead = line.slice(0, from), rest = line.slice(to);
  if (!lead.trim()) to += /^[ \t]*[,，、:：;；]?[ \t]*/.exec(rest)![0].length;
  else if (!rest.trim()) from -= /[ \t]*[,，、:：;；]?[ \t]*$/.exec(lead)![0].length;
  else if (/^[ \t]/.test(rest) && /[ \t]$/.test(lead)) to++;
  else if (/[ \t]$/.test(lead) && /^\p{P}/u.test(rest)) from--;
  return { from, to };
}

/** Does [line] ask for something again and again ("每周五", "every Monday")? Forma has no repeating tasks, and says so. */
export function repeats(line: string): boolean {
  return new RegExp(`每[个個]?(?:周|週|星期|礼拜|禮拜|天|日(?!本)|月|年(?!轻|輕))|\\b(?:every|each) +(?:other +|\\d+ +)?(?:days?|weeks?|months?|years?|weekdays?|${WEEKDAY})\\b`, 'i').test(readable(line, []));
}
