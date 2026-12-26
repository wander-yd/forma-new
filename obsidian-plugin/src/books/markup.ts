// Reads the XML and (X)HTML inside a book into a plain tree of names, attributes and words. Not the browser's own parser,
// on purpose: nothing here is a page, so nothing in it can run or load anything; books are often neither good XML nor good
// HTML (`<title/>` makes a browser take the whole chapter for the title); and it can be tested without a browser.
// It takes time in step with the length of the text, whatever the text is, and makes no more than MAX_ELEMENTS elements.
// Entities a file defines itself are never followed (that is how a few lines become gigabytes).

export interface El { tag: string; attrs: Map<string, string>; kids: Kid[] }
export type Kid = El | string;

/** Elements deeper than this, or after this many, are left out; the words in them stay. */
const MAX_DEPTH = 200, MAX_ELEMENTS = 200_000;

// ---------------------------------------------------------------- entities

/** The names XHTML has for characters: those of 160 to 255 in order, then the others with their code. */
const LATIN = 'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml';
const OTHERS = 'quot34 amp38 apos39 lt60 gt62 OElig338 oelig339 Scaron352 scaron353 Yuml376 fnof402 circ710 tilde732 Alpha913 Beta914 Gamma915 Delta916 Epsilon917 Zeta918 Eta919 Theta920 Iota921 Kappa922 Lambda923 Mu924 Nu925 Xi926 Omicron927 Pi928 Rho929 Sigma931 Tau932 Upsilon933 Phi934 Chi935 Psi936 Omega937 alpha945 beta946 gamma947 delta948 epsilon949 zeta950 eta951 theta952 iota953 kappa954 lambda955 mu956 nu957 xi958 omicron959 pi960 rho961 sigmaf962 sigma963 tau964 upsilon965 phi966 chi967 psi968 omega969 thetasym977 upsih978 piv982 ensp8194 emsp8195 thinsp8201 zwnj8204 zwj8205 lrm8206 rlm8207 ndash8211 mdash8212 lsquo8216 rsquo8217 sbquo8218 ldquo8220 rdquo8221 bdquo8222 dagger8224 Dagger8225 bull8226 hellip8230 permil8240 prime8242 Prime8243 lsaquo8249 rsaquo8250 oline8254 frasl8260 euro8364 image8465 weierp8472 real8476 trade8482 alefsym8501 larr8592 uarr8593 rarr8594 darr8595 harr8596 crarr8629 lArr8656 uArr8657 rArr8658 dArr8659 hArr8660 forall8704 part8706 exist8707 empty8709 nabla8711 isin8712 notin8713 ni8715 prod8719 sum8721 minus8722 lowast8727 radic8730 prop8733 infin8734 ang8736 and8743 or8744 cap8745 cup8746 int8747 there48756 sim8764 cong8773 asymp8776 ne8800 equiv8801 le8804 ge8805 sub8834 sup8835 nsub8836 sube8838 supe8839 oplus8853 otimes8855 perp8869 sdot8901 lceil8968 rceil8969 lfloor8970 rfloor8971 lang9001 rang9002 loz9674 spades9824 clubs9827 hearts9829 diams9830';
/** (latin1 is Windows-1252 to a browser.) */
const utf8 = new TextDecoder(), latin = new TextDecoder('latin1');
let names: Map<string, string> | null = null;
function entities(): Map<string, string> {
  if (names) return names;
  names = new Map(LATIN.split(' ').map((n, i) => [n, String.fromCharCode(160 + i)]));
  // (there4 ends in a digit itself; every other name has letters only.)
  for (const o of OTHERS.split(' ')) { const m = /^(there4|[A-Za-z]+)(\d+)$/.exec(o)!; names.set(m[1], String.fromCharCode(Number(m[2]))); }
  return names;
}

/** [s] with &amp; and the like as the characters they stand for; a name nobody knows stays as it is written. */
export function plain(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(?:#x([0-9a-f]{1,8})|#(\d{1,8})|([a-z][a-z0-9]{1,15}));/gi, (whole, hex?: string, dec?: string, name?: string) => {
    if (name) return entities().get(name) ?? whole;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    if (code >= 128 && code < 160) return latin.decode(Uint8Array.of(code)); // (old books mean Windows' dashes and quotes with these, and browsers read them so)
    return code === 0 || code > 0x10ffff || (code >= 0xd800 && code < 0xe000) ? '\ufffd' : String.fromCodePoint(code);
  });
}

// ---------------------------------------------------------------- the tree

/** HTML elements that have nothing in them, and end by themselves. */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
/** What is in these is not markup. */
const RAW = new Set(['script', 'style']);
/** These end a paragraph that was not closed. */
const ENDS_P = new Set(['p', 'div', 'ul', 'ol', 'dl', 'table', 'blockquote', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'figure', 'hr']);
/** What can only be in the body, so it ends a head that was not closed. */
const ENDS_HEAD = new Set([...ENDS_P, ...'a article aside b br center em footer header i img main nav span strong svg'.split(' ')]);
/** Others that need no closing tag: [what a new one ends, how far up it looks]. */
const ENDS = new Map<string, [string[], string[]]>([
  ['body', [['head'], []]],
  ['li', [['li'], ['ul', 'ol', 'menu', 'dir']]], ['dt', [['dt', 'dd'], ['dl']]], ['dd', [['dt', 'dd'], ['dl']]],
  ['tr', [['tr'], ['table']]], ['td', [['td', 'th'], ['tr', 'table']]], ['th', [['td', 'th'], ['tr', 'table']]],
]);

/** A page has one of each, and they end where the text ends: as in a browser, what is written after `</body>` still belongs to it. */
const WHOLE = new Set(['html', 'body']);

const space = (c: number): boolean => c === 32 || (c >= 9 && c <= 13);
const letter = (c: number): boolean => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
/** The name without what is before its colon: `opf:item` is an item. */
const local = (name: string): string => name.slice(name.lastIndexOf(':') + 1).toLowerCase();

/** The tree of [text], under an element without a name. [html]: `<br>` needs no end, and a script is no markup. */
export function readMarkup(text: string, html: boolean): El {
  const root: El = { tag: '', attrs: new Map(), kids: [] }, open = [root];
  let at = 0, count = 0, over = 0;
  /** What was looked for once and is not in the rest of the text is not looked for again. */
  const missing = new Set<string>();
  const seek = (what: string, from: number): number => {
    if (missing.has(what)) return -1;
    const i = text.indexOf(what, from);
    if (i < 0) missing.add(what);
    return i;
  };
  const say = (s: string): void => {
    if (s === '') return;
    if (html && open[open.length - 1].tag === 'head' && s.trim() !== '') open.pop();
    const kids = open[open.length - 1].kids, last = kids.length - 1;
    if (typeof kids[last] === 'string') kids[last] = (kids[last] as string) + s;
    else kids.push(s);
  };
  /** Ends the innermost of [tags] that is open, looking no further up than one of [until]. */
  const end = (tags: string[], until: string[]): void => {
    for (let i = open.length - 1; i > 0; i--) {
      if (tags.includes(open[i].tag)) { open.length = i; return; }
      if (until.includes(open[i].tag)) return;
    }
  };

  while (at < text.length) {
    const lt = text.indexOf('<', at);
    if (lt < 0) { say(plain(text.slice(at))); break; }
    if (lt > at) say(plain(text.slice(at, lt)));
    const next = text.charCodeAt(lt + 1);
    if (next === 33) { // <!
      const [start, stop] = text.startsWith('<!--', lt) ? ['<!--', '-->'] : text.startsWith('<![CDATA[', lt) ? ['<![CDATA[', ']]>'] : ['<!', '>'];
      let to = seek(stop, lt + start.length);
      if (start === '<!' && to >= 0 && /^<!doctype/i.test(text.slice(lt, lt + 9))) {
        // A doctype can have its own entities in [ ]: passed over, all of it.
        const own = text.slice(lt, to).indexOf('['), close = own < 0 ? -1 : seek(']', lt + own);
        if (close >= 0) to = seek('>', close);
      }
      if (to < 0) { const gt = seek('>', lt); at = gt < 0 ? text.length : gt + 1; continue; }
      if (start === '<![CDATA[') say(text.slice(lt + start.length, to));
      at = to + stop.length;
    } else if (next === 63 || (next === 47 && !letter(text.charCodeAt(lt + 2)))) { // <? and </ without a name
      const gt = seek('>', lt);
      at = gt < 0 ? text.length : gt + 1;
    } else if (next === 47) { // </name>
      const gt = seek('>', lt);
      if (gt < 0) break;
      at = gt + 1;
      let to = lt + 2;
      while (to < gt && !space(text.charCodeAt(to)) && text[to] !== '/') to++;
      const tag = local(text.slice(lt + 2, to));
      if (html && WHOLE.has(tag)) continue;
      if (over > 0) { over--; continue; }
      end([tag], []);
    } else if (letter(next)) {
      let i = lt + 1;
      while (i < text.length && !space(text.charCodeAt(i)) && text[i] !== '>' && text[i] !== '/') i++;
      const tag = local(text.slice(lt + 1, i)), attrs = new Map<string, string>();
      let slash = false;
      for (;;) {
        for (slash = false; i < text.length && (space(text.charCodeAt(i)) || text[i] === '/'); i++) slash = text[i] === '/';
        if (i >= text.length || text[i] === '>') break;
        const from = i++; // (a stray = is taken for a name's first letter, so this always goes on)
        while (i < text.length && !space(text.charCodeAt(i)) && text[i] !== '=' && text[i] !== '>' && text[i] !== '/') i++;
        const name = text.slice(from, i).toLowerCase();
        let value = '', v = i;
        while (v < text.length && space(text.charCodeAt(v))) v++;
        if (text[v] === '=') {
          v++;
          while (v < text.length && space(text.charCodeAt(v))) v++;
          if (text[v] === '"' || text[v] === "'") {
            const q = seek(text[v], v + 1);
            i = q < 0 ? text.length : q + 1;
            value = text.slice(v + 1, q < 0 ? text.length : q);
          } else {
            i = v;
            while (i < text.length && !space(text.charCodeAt(i)) && text[i] !== '>') i++;
            value = text.slice(v, i);
          }
        }
        if (!attrs.has(name)) attrs.set(name, plain(value));
      }
      if (i >= text.length) break; // a tag that never ends: nothing after it can be told from it
      at = i + 1;
      const shut = slash || (html && VOID.has(tag));
      if (html && !shut && RAW.has(tag)) {
        const close = new RegExp(`</(?:[\\w-]{1,20}:)?${tag}`, 'gi');
        close.lastIndex = at;
        const m = missing.has(tag) ? null : close.exec(text);
        if (!m) missing.add(tag); else at = m.index;
        if (m) { const gt = seek('>', at); at = gt < 0 ? text.length : gt + 1; }
        continue;
      }
      if (html && WHOLE.has(tag) && (open.length > MAX_DEPTH || open.some((o) => o.tag === tag))) continue;
      // A link in a link: the first was not closed (old books have places written so). It ends, what is open in it does not.
      if (html && tag === 'a' && !shut) { const i = open.findIndex((o) => o.tag === 'a'); if (i > 0) open.splice(i, 1); }
      if ((open.length > MAX_DEPTH && !shut) || count >= MAX_ELEMENTS) { if (!shut) over++; continue; }
      if (html) {
        if (ENDS_P.has(tag) && open[open.length - 1].tag === 'p') open.pop();
        if (open[open.length - 1].tag === 'head' && ENDS_HEAD.has(tag)) open.pop();
        const ends = ENDS.get(tag);
        if (ends) end(...ends);
      }
      count++;
      const el: El = { tag, attrs, kids: [] };
      open[open.length - 1].kids.push(el);
      if (!shut) open.push(el);
    } else {
      say('<');
      at = lt + 1;
    }
  }
  return root;
}

// ---------------------------------------------------------------- looking in it

/** Every element under [el] with one of [tags], in the order of the text. */
export function all(el: El, ...tags: string[]): El[] {
  const out: El[] = [];
  const look = (e: El): void => { for (const k of e.kids) if (typeof k !== 'string') { if (tags.includes(k.tag)) out.push(k); look(k); } };
  look(el);
  return out;
}

/** The first of them. */
export function first(el: El, ...tags: string[]): El | null {
  for (const k of el.kids) {
    if (typeof k === 'string') continue;
    const found = tags.includes(k.tag) ? k : first(k, ...tags);
    if (found) return found;
  }
  return null;
}

/** The words in [el], with one space where there are several, or a line end; how a character is said (rt) is not one of them. */
export function wordsOf(el: El | null): string {
  if (!el) return '';
  const out: string[] = [];
  const look = (e: El): void => {
    for (const k of e.kids) {
      if (typeof k === 'string') { out.push(k); continue; }
      if (k.tag === 'rt' || k.tag === 'rp') continue;
      const apart = k.tag === 'br' || ENDS_P.has(k.tag) || ENDS.has(k.tag);
      if (apart) out.push(' ');
      look(k);
      if (apart) out.push(' ');
    }
  };
  look(el);
  return out.join('').replace(/\s+/g, ' ').trim();
}

/** What to call [el] in a list: its words, else those of its pictures. */
export const titleOf = (el: El): string => wordsOf(el) || all(el, 'img').map((i) => i.attrs.get('alt') ?? '').join(' ').replace(/\s+/g, ' ').trim() || (el.attrs.get('title') ?? '').trim();

/** All characters in [el], nothing put between them. */
export const lettersOf = (el: El): string => el.kids.map((k) => (typeof k === 'string' ? k : lettersOf(k))).join('');

/** The text of a file in a book: UTF-8, unless it says something else that is known here. */
export function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  const says = /^\s*<\?xml[^>]*?encoding\s*=\s*["']([\w.:-]+)["']/.exec(latin.decode(b.subarray(0, 200)))?.[1];
  if (says && !/^utf-?(?:8|16)/i.test(says)) { try { return new TextDecoder(says).decode(b); } catch { /* not known: as UTF-8 */ } }
  return utf8.decode(b);
}
