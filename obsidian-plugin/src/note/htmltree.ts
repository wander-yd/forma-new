// A small, forgiving HTML reader for pasted clipboard HTML (pasted.ts): text in, a tree out. No DOM and no
// dependencies, so it runs the same in Obsidian, on a phone and in the tests, and it never throws: whatever the
// clipboard holds comes back as some tree.
//
// What it knows: tags with quoted and bare attributes, comments (also Word's `<![if ...]>` and `<![endif]>`), text
// with entities, elements that have no end tag (br, img, meta ...), raw-text elements (script, style), and the end
// tags HTML leaves out (</p>, </li>, </td>, </tr>), because Word and old pages leave them out. It does not build a
// full HTML5 tree: pasted structure is simple, and everything it does not know is just an element with children.

export interface HEl {
  tag: string;
  attrs: Record<string, string>;
  kids: HChild[];
}
export type HChild = HEl | string;

const VOID = new Set(['br', 'img', 'hr', 'meta', 'link', 'input', 'col', 'area', 'base', 'wbr', 'source', 'embed', 'param', 'track', 'basefont', 'frame']);
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp']);
/** Structure that an end tag of something else may not close (a stray </b> inside a cell does not end the table). */
const STRUCT = new Set(['table', 'tbody', 'thead', 'tfoot', 'tr', 'td', 'th', 'ul', 'ol', 'li']);
/** Where a <p> ends when another block starts, and where </p> may not reach past. */
const P_STOP = new Set(['td', 'th', 'li', 'table', 'ul', 'ol', 'div', 'blockquote', 'body']);
/** Elements that end an open <p> when they start. */
const CLOSES_P = new Set(['p', 'div', 'ul', 'ol', 'li', 'table', 'pre', 'blockquote', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr', 'td', 'th', 'dl', 'dt', 'dd', 'section', 'article', 'header', 'footer', 'form', 'fieldset', 'address', 'center']);
/** How deep the tree may go: more is flattened, so that walking it can never overflow the stack. */
const MAX_DEPTH = 256;

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’',
  ldquo: '“', rdquo: '”', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', times: '×', divide: '÷', deg: '°', euro: '€',
  pound: '£', yen: '¥', cent: '¢', sect: '§', para: '¶', laquo: '«', raquo: '»', larr: '←', rarr: '→', uarr: '↑', darr: '↓',
  hearts: '♥', ensp: ' ', emsp: ' ', thinsp: ' ', shy: '', zwj: '‍', zwnj: '‌', minus: '−', plusmn: '±',
  frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³', micro: 'µ', iexcl: '¡', iquest: '¿', check: '✓',
};

/** Text with its character references (&amp; &#8211; &#x2022;) turned into characters; unknown ones stay as they are. */
export function decodeEntities(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,8}));/g, (all, dec: string | undefined, hex: string | undefined, name: string | undefined) => {
    if (name !== undefined) return NAMED[name] ?? NAMED[name.toLowerCase()] ?? all;
    const code = dec !== undefined ? parseInt(dec, 10) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : all;
  });
}

const NAME = /^[^\s/>=]+/;

/** The attributes in a start tag's text (after the name): quoted, bare, or with no value. Names are lower-case. */
function readAttrs(s: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /[\s/]/.test(s[i])) i++;
    const n = NAME.exec(s.slice(i));
    if (!n) { i++; continue; }
    i += n[0].length;
    const name = n[0].toLowerCase();
    while (i < s.length && /\s/.test(s[i])) i++;
    let value = '';
    if (s[i] === '=') {
      i++;
      while (i < s.length && /\s/.test(s[i])) i++;
      const q = s[i];
      if (q === '"' || q === "'") {
        const end = s.indexOf(q, i + 1);
        value = s.slice(i + 1, end < 0 ? s.length : end);
        i = end < 0 ? s.length : end + 1;
      } else {
        const m = /^[^\s>]*/.exec(s.slice(i))![0];
        value = m;
        i += m.length;
      }
    }
    if (!(name in attrs)) attrs[name] = decodeEntities(value);
  }
  return attrs;
}

/** The index of the ">" that ends the start tag beginning at [from] (quotes may hold a ">"), or -1. */
function tagEnd(html: string, from: number): number {
  let q = '';
  for (let i = from; i < html.length; i++) {
    const c = html[i];
    if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') return i;
  }
  return -1;
}

/** HTML text as a tree under a root element (tag ""). */
export function parseHtml(html: string): HEl {
  const root: HEl = { tag: '', attrs: {}, kids: [] };
  const stack: HEl[] = [root];
  const top = (): HEl => stack[stack.length - 1];
  const add = (c: HChild): void => { top().kids.push(c); };
  /** Pops to the nearest open [tag] (inclusive), but not past [stop] elements; false when there is none. */
  const close = (tag: string, stop: ReadonlySet<string> | null): boolean => {
    for (let i = stack.length - 1; i > 0; i--) {
      if (stack[i].tag === tag) { stack.length = i; return true; }
      if (stop?.has(stack[i].tag)) return false;
    }
    return false;
  };
  const closeP = (): void => { close('p', P_STOP); };
  /** Ends the open cell of the row that is being filled (a new cell or row starts). */
  const closeCell = (): void => {
    for (let i = stack.length - 1; i > 0; i--) {
      const t = stack[i].tag;
      if (t === 'td' || t === 'th') { stack.length = i; return; }
      if (t === 'tr' || t === 'table') return;
    }
  };

  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { add(decodeEntities(html.slice(i))); break; }
    if (lt > i) add(decodeEntities(html.slice(i, lt)));
    i = lt;
    const next = html[i + 1];
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    if (next === '!' || next === '?') {
      const end = html.indexOf('>', i + 2);
      i = end < 0 ? html.length : end + 1;
      continue;
    }
    if (next === '/') {
      const end = html.indexOf('>', i + 2);
      const name = /^[^\s/>]+/.exec(html.slice(i + 2, end < 0 ? html.length : end))?.[0]?.toLowerCase();
      i = end < 0 ? html.length : end + 1;
      if (!name) continue;
      if (name === 'p') close('p', P_STOP);
      else if (name === 'li') close('li', new Set(['ul', 'ol']));
      else if (name === 'td' || name === 'th') close(name, new Set(['table', 'tr']));
      else if (name === 'tr') close('tr', new Set(['table']));
      else close(name, STRUCT.has(name) ? null : STRUCT);
      continue;
    }
    if (!next || !/[a-zA-Z]/.test(next)) { add('<'); i++; continue; } // a "<" that starts no tag is text
    const end = tagEnd(html, i + 1);
    if (end < 0) { add(decodeEntities(html.slice(i))); break; }
    const inner = html.slice(i + 1, end);
    i = end + 1;
    const name = NAME.exec(inner)![0].toLowerCase().replace(/\/$/, '');
    const el: HEl = { tag: name, attrs: readAttrs(inner.slice(name.length)), kids: [] };
    if (RAW.has(name)) {
      const close = new RegExp(`</${name}[\\s>]`, 'i').exec(html.slice(i));
      const text = html.slice(i, close ? i + close.index : html.length);
      if (name === 'textarea' || name === 'title') el.kids.push(text);
      add(el);
      if (!close) break;
      const gt = html.indexOf('>', i + close.index);
      i = gt < 0 ? html.length : gt + 1;
      continue;
    }
    // The end tags HTML leaves out: a new <li> ends the open one, a new cell the open cell, a block the open <p>.
    if (CLOSES_P.has(name)) closeP();
    if (name === 'li') close('li', new Set(['ul', 'ol']));
    else if (name === 'td' || name === 'th') closeCell();
    else if (name === 'tr') { closeCell(); close('tr', new Set(['table'])); }
    else if (name === 'tbody' || name === 'thead' || name === 'tfoot') {
      for (const t of ['td', 'th', 'tr', 'tbody', 'thead', 'tfoot']) close(t, new Set(['table']));
    }
    add(el);
    if (!VOID.has(name) && !/\/\s*$/.test(inner) && stack.length < MAX_DEPTH) stack.push(el);
  }
  return root;
}

/** All the text under [n], as it is (no whitespace changes). */
export function textContent(n: HChild): string {
  if (typeof n === 'string') return n;
  return n.kids.map(textContent).join('');
}
