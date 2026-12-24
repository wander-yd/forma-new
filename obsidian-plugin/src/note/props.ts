// The properties of an .md a box, Node or board shows (docs/design/embedded-markdown.md, EM6): the YAML block at the
// top of the file, read and changed line by line. These are the person's own notes, so a change writes only the lines of
// the property it is about: every other line, its place, its quotes and its comments stay as they were. What this cannot
// read for sure (nested maps, blocks of text, anchors) is shown and never changed. A pure calculation.

import { wholeLink } from './syntax/link';

/** How a property's value is edited; 'other': shown as it is written, changed in Obsidian only. */
export type PropKind = 'text' | 'number' | 'checkbox' | 'date' | 'datetime' | 'list' | 'other';

export interface Prop {
  key: string;
  kind: PropKind;
  /** The value of a single one ('true' or 'false' for a checkbox; the written text for 'other'). */
  value: string;
  /** The values of a list. */
  items: string[];
}

export type PropChange =
  /** A new value for a property that holds one. */
  | { key: string; set: string }
  | { key: string; addItem: string }
  /** Takes item number [at] out of a list, while it still is [dropItem]. */
  | { key: string; dropItem: string; at: number }
  /** A new property with this value (several, with commas between, for tags and aliases). */
  | { key: string; add: string }
  | { key: string; remove: true };

/** Keys whose value Obsidian always keeps as a list. */
const LIST_KEYS = /^(?:tags|aliases|cssclasses)$/i;

const BLOCK = /^(\uFEFF?---[ \t]*\n)((?:[\s\S]*?\n)?)(---[ \t]*(?:\n|$))/;

/** One `- value` line of a list. */
interface Item { line: number; lead: string; token: string; tail: string; value: string }

/** One property as it is written: lines [at, end) of the block. */
interface Entry extends Prop {
  at: number;
  end: number;
  /** `key:` as written, the spaces after it, the value and what follows it (a comment). */
  name: string;
  gap: string;
  token: string;
  tail: string;
  /** A list written as lines, or between [ ]. */
  rows?: Item[];
  flow?: string[];
}

interface Parsed { open: string; lines: string[]; close: string; rest: string; entries: Entry[] }

const QUOTED = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*')/;
/** [[Note]] written without quotes (also with a "|words" part): one link and nothing else. */
const bareLink = (t: string): boolean => t.startsWith('[') && wholeLink(t) !== null;
const NUMBER = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?$/;
const BOOL = /^(?:true|True|TRUE|false|False|FALSE)$/;
const NULL = /^(?:null|Null|NULL|~)$/;
/** Plain words that YAML reads as a number too. */
const ODD_NUMBER = /^(?:0x[0-9a-fA-F]+|0o[0-7]+|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/;
const CONTROL = /[\u0000-\u0008\u000a-\u001f\u007f\u0085\u2028\u2029]/;

/** The value and what follows it, of the text after `key:` or `-`; null when it is not one that can be told. */
function splitTail(s: string): { token: string; tail: string } | null {
  if (s === '' || s.startsWith('#')) return { token: '', tail: s };
  let token: string;
  if (s.startsWith('"') || s.startsWith("'")) {
    const q = QUOTED.exec(s);
    if (!q) return null;
    token = q[0];
  } else if (s.startsWith('[')) {
    let depth = 0, end = -1;
    for (let i = 0; i < s.length && end < 0; i++) {
      const c = s[i];
      if (c === '"' || c === "'") {
        // A quote opens only where a value starts.
        const q = /[[,]\s*$/.test(s.slice(0, i)) ? QUOTED.exec(s.slice(i)) : null;
        if (q) i += q[0].length - 1;
      } else if (c === '[') depth++;
      else if (c === ']' && --depth === 0) end = i;
    }
    if (end < 0) return null;
    token = s.slice(0, end + 1);
  } else {
    const at = s.search(/[ \t]#/);
    token = (at < 0 ? s : s.slice(0, at)).trimEnd();
  }
  const tail = s.slice(token.length);
  return /^(?:[ \t]*|[ \t]+#.*)$/.test(tail) ? { token, tail } : null;
}

const ESCAPES: Record<string, string> = { '0': '\0', a: '\x07', b: '\b', t: '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\' };

function unquote(token: string): string {
  if (token.startsWith("'")) return token.slice(1, -1).replace(/''/g, "'");
  return token.slice(1, -1).replace(/\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|(.))/g, (all, x, u, big, c) => {
    const hex = x ?? u ?? big;
    if (hex !== undefined) return parseInt(hex, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(hex, 16)) : all;
    return ESCAPES[c as string] ?? all;
  });
}

/** A single value as written. */
function scalar(token: string): { kind: PropKind; value: string } {
  const other = { kind: 'other' as const, value: token };
  if (token === '' || NULL.test(token)) return { kind: 'text', value: '' };
  if (token.startsWith('"') || token.startsWith("'")) return QUOTED.exec(token)?.[0] === token ? { kind: 'text', value: unquote(token) } : other;
  // ([[Note]] without quotes is not what YAML means by it, but it is what the person means.)
  if (bareLink(token)) return { kind: 'text', value: token };
  if (/^[[\]{}|>&*!%@`,]/.test(token) || /^[-?:](?:\s|$)/.test(token) || /:(?:\s|$)/.test(token)) return other;
  if (BOOL.test(token)) return { kind: 'checkbox', value: token.toLowerCase() };
  if (NUMBER.test(token)) return { kind: 'number', value: token };
  if (DATE.test(token)) return { kind: 'date', value: token };
  if (DATETIME.test(token)) return { kind: 'datetime', value: token };
  return { kind: 'text', value: token };
}

/** The items written between the [ ] of [token], each as written; null when one of them holds more than a value. */
function flowItems(token: string): string[] | null {
  const inner = token.slice(1, -1);
  const out: string[] = [];
  let from = 0, depth = 0;
  for (let i = 0; i <= inner.length; i++) {
    const c = inner[i];
    if (c === '"' || c === "'") {
      const q = inner.slice(from, i).trim() === '' ? QUOTED.exec(inner.slice(i)) : null;
      if (q) i += q[0].length - 1;
    } else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (i === inner.length || (c === ',' && depth === 0)) {
      out.push(inner.slice(from, i).trim());
      from = i + 1;
    }
  }
  if (out[out.length - 1] === '') out.pop(); // "[]", or a comma at the end
  return out.every((x) => x !== '' && scalar(x).kind !== 'other') ? out : null;
}

/** Reads the lines below `key:` and its value into [e]; false when the property cannot be told. */
function read(e: Entry, lines: string[]): void {
  const rest = lines.slice(e.at + 1, e.end);
  const words = rest.some((l) => !/^[ \t]*(?:#.*)?$/.test(l));
  const other = (): void => { e.kind = 'other'; e.value = [e.token, ...rest.map((l) => l.trim())].filter((x) => x !== '').join(' '); };
  if (e.token === '' && words) {
    const rows: Item[] = [];
    let indent: string | null = null;
    for (let i = e.at + 1; i < e.end; i++) {
      if (/^[ \t]*(?:#.*)?$/.test(lines[i])) continue;
      const m = /^([ \t]*)(-(?:[ \t]+|$))(.*)$/.exec(lines[i]);
      const split = m && splitTail(m[3]);
      if (!m || !split || (indent !== null && m[1] !== indent)) return other();
      indent = m[1];
      const item = scalar(split.token);
      if (item.kind === 'other') return other();
      rows.push({ line: i, lead: m[1] + m[2], ...split, value: item.value });
    }
    Object.assign(e, { kind: 'list', rows, items: rows.map((r) => r.value) });
    return;
  }
  if (words) return other();
  if (e.token.startsWith('[') && !bareLink(e.token)) {
    const flow = e.token.endsWith(']') ? flowItems(e.token) : null;
    if (!flow) return other();
    Object.assign(e, { kind: 'list', flow, items: flow.map((x) => scalar(x).value) });
    return;
  }
  const { kind, value } = scalar(e.token);
  e.kind = kind === 'text' && value === '' && LIST_KEYS.test(e.key) ? 'list' : kind;
  e.value = e.kind === 'list' ? '' : value;
}

const KEY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#[\]{}&*!|>%@`,][^\n]*?)[ \t]*:(?=[ \t]|$)/;

/** The properties block of [head] (what a file has in front of its words); null when there is none, or it is no list of properties. */
function parse(head: string): Parsed | null {
  const m = BLOCK.exec(head);
  if (!m) return null;
  const lines = m[2] === '' ? [] : m[2].slice(0, -1).split('\n');
  const entries: Entry[] = [];
  const keys = new Set<string>();
  let last: Entry | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // In a block of text ("|", ">") every line further in is words, one that starts with "#" too.
    if (last && /^[|>]/.test(last.token) && /^[ \t]+\S/.test(line)) { last.end = i + 1; continue; }
    if (/^[ \t]*(?:#.*)?$/.test(line)) continue;
    // What goes on below a key: lines further in, and the "- " of a list (which may stand under its key without a step in).
    if (/^[ \t]/.test(line) || /^-(?:[ \t]|$)/.test(line)) {
      if (!last || (line.startsWith('-') && last.token !== '')) return null;
      last.end = i + 1;
      continue;
    }
    const k = KEY.exec(line);
    if (!k || (k[1].startsWith('?') && /^\?\s/.test(k[1]))) return null;
    const key = QUOTED.exec(k[1])?.[0] === k[1] ? unquote(k[1]) : k[1];
    if (keys.has(key)) return null;
    keys.add(key);
    const after = line.slice(k[0].length);
    const gap = /^[ \t]*/.exec(after)![0];
    const split = splitTail(after.slice(gap.length)) ?? { token: after.slice(gap.length), tail: '' };
    last = { key, kind: 'other', value: '', items: [], at: i, end: i + 1, name: k[0], gap, ...split };
    entries.push(last);
  }
  for (const e of entries) read(e, lines);
  return { open: m[1], lines, close: m[3], rest: head.slice(m[0].length), entries };
}

/** The properties of the file that has [head] in front of its words; none when it has no block, or one that cannot be read. */
export function propsOf(head: string | undefined): Prop[] {
  if (!head || !head.includes('---')) return [];
  return parse(head)?.entries.map(({ key, kind, value, items }) => ({ key, kind, value, items })) ?? [];
}

/** May a property be added to a file with [head]: it has no block yet, or one that can be read. */
export const canAddProp = (head: string): boolean => !/^\uFEFF?---/.test(head) || parse(head) !== null;

// ------------------------------------------------------------------ writing

type Style = 'plain' | 'double' | 'single';
const styleOf = (token: string): Style => (token.startsWith('"') ? 'double' : token.startsWith("'") ? 'single' : 'plain');

/** Would [v], written without quotes, be read as something else than these words? */
function needsQuotes(v: string, flow: boolean): boolean {
  return v !== v.trim() || /^[,[\]{}#&*!|>'"%@`]/.test(v) || /^[-?:](?:\s|$)/.test(v) || /:(?:\s|$)/.test(v) || /\s#/.test(v) || CONTROL.test(v) || v.includes('\t')
    || BOOL.test(v) || NULL.test(v) || NUMBER.test(v) || ODD_NUMBER.test(v) || DATE.test(v) || DATETIME.test(v) || (flow && /[,[\]{}]/.test(v));
}

/** As a JSON string, which YAML reads the same way. */
const double = (v: string): string => JSON.stringify(v).replace(/[\u007f\u0085\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/**
 * [v] as it is written. [kind]: what the property held before ('auto': nothing, so a number or a date is meant as one);
 * [style]: the quotes it had, which stay.
 */
function written(v: string, kind: PropKind | 'auto', style: Style, flow = false): string {
  if (kind === 'checkbox') return v === 'true' ? 'true' : 'false';
  if (style === 'plain') {
    if ((kind === 'number' && NUMBER.test(v)) || (kind === 'date' && DATE.test(v)) || (kind === 'datetime' && DATETIME.test(v))) return v;
    if (kind === 'auto' && (NUMBER.test(v) || DATE.test(v) || DATETIME.test(v) || v === 'true' || v === 'false')) return v;
  }
  if (style === 'double') return double(v);
  if (style === 'single' && !CONTROL.test(v)) return `'${v.replace(/'/g, "''")}'`;
  if (v === '') return '';
  return needsQuotes(v, flow) ? double(v) : v;
}

/** The line of a property with another value. */
const keyLine = (name: string, gap: string, token: string, tail: string): string => {
  const after = /^#/.test(tail) ? ` ${tail}` : tail;
  return token === '' ? name + after : name + (gap || ' ') + token + after;
};

/** The words between the commas, for a new list. */
const listed = (v: string): string[] => v.split(/[,，]/).map((x) => x.trim()).filter((x) => x !== '');

/** A tag has no "#" in the properties. */
const itemFor = (key: string, v: string): string => (/^tags$/i.test(key) ? v.trim().replace(/^#+/, '') : v.trim());

/** The lines of a new property. */
function newLines(key: string, value: string): string[] {
  const name = `${needsQuotes(key, false) ? double(key) : key}:`;
  if (LIST_KEYS.test(key)) {
    const items = listed(value).map((v) => itemFor(key, v)).filter((v) => v !== '');
    return items.length ? [name, ...items.map((v) => `  - ${written(v, 'text', 'plain')}`)] : [`${name} []`];
  }
  return [keyLine(name, ' ', written(value.trim(), 'auto', 'plain'), '')];
}

/** The quotes new items of a list get: those the last one that has any has. */
const listStyle = (tokens: string[]): Style => tokens.map(styleOf).reverse().find((s) => s !== 'plain') ?? 'plain';

/** The lines of the block with [c] made to property [e]; null when it cannot be. */
function changed(lines: string[], e: Entry, c: PropChange): string[] | null {
  const put = (at: number, gone: number, ...now: string[]): string[] => [...lines.slice(0, at), ...now, ...lines.slice(at + gone)];
  if ('remove' in c) return put(e.at, e.end - e.at);
  if ('set' in c) {
    if (e.kind === 'list' || e.kind === 'other' || c.set === e.value) return null;
    const value = e.kind === 'text' ? c.set : c.set.trim();
    const kind = e.token === '' || NULL.test(e.token) ? 'auto' : e.kind;
    return put(e.at, 1, keyLine(e.name, e.gap, written(value, kind, styleOf(e.token)), e.tail));
  }
  if (e.kind !== 'list') return null;
  if ('addItem' in c) {
    const v = itemFor(e.key, c.addItem);
    if (v === '') return null;
    if (e.flow?.length) return put(e.at, 1, keyLine(e.name, e.gap, `[${[...e.flow, written(v, 'text', listStyle(e.flow), true)].join(', ')}]`, e.tail));
    const last = e.rows?.[e.rows.length - 1];
    if (last) return put(last.line + 1, 0, last.lead + written(v, 'text', listStyle(e.rows!.map((r) => r.token))));
    // An empty one ("[]", or nothing) is written as Obsidian writes lists.
    return put(e.at, 1, keyLine(e.name, e.gap, '', e.tail), `  - ${written(v, 'text', 'plain')}`);
  }
  if (!('dropItem' in c)) return null;
  const at = e.items[c.at] === c.dropItem ? c.at : e.items.indexOf(c.dropItem);
  if (at < 0) return null;
  if (e.flow) return put(e.at, 1, keyLine(e.name, e.gap, `[${e.flow.filter((_, i) => i !== at).join(', ')}]`, e.tail));
  const rows = e.rows ?? [];
  const out = put(rows[at].line, 1);
  if (rows.length === 1) out[e.at] = keyLine(e.name, e.gap, '[]', e.tail);
  return out;
}

/**
 * [head] with change [c] made to its properties. The very same text when there is nothing to do, or it cannot be done
 * without guessing.
 */
export function changeProps(head: string, c: PropChange): string {
  const p = parse(head);
  if (!p) {
    // (No block at all: a new property makes one, above the blank lines.)
    if (!('add' in c) || c.key.trim() === '' || /[\r\n]/.test(c.key) || !canAddProp(head)) return head;
    const bom = head.startsWith('\uFEFF') ? '\uFEFF' : '';
    return `${bom}---\n${newLines(c.key.trim(), c.add).join('\n')}\n---\n${head.slice(bom.length)}`;
  }
  const join = (lines: string[]): string => p.open + lines.map((l) => `${l}\n`).join('') + p.close + p.rest;
  if ('add' in c) {
    const key = c.key.trim();
    if (key === '' || /[\r\n]/.test(key) || p.entries.some((e) => e.key.toLowerCase() === key.toLowerCase())) return head;
    return join([...p.lines, ...newLines(key, c.add)]);
  }
  const e = p.entries.find((x) => x.key === c.key);
  const lines = e && changed(p.lines, e, c);
  if (!lines) return head;
  // The last property gone, and nothing else in the block: the block goes, with the blank lines below it.
  if (lines.every((l) => l.trim() === '')) return (head.startsWith('\uFEFF') ? '\uFEFF' : '') + p.rest.replace(/^(?:[ \t]*\n)+/, '');
  return join(lines);
}
