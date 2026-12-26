// The words of a flowchart's step or line: written into Mermaid so that they show exactly as typed, and read back
// (docs/design/flowchart.md, M3). Plain text on one side, a Mermaid label in quotes on the other.

/** [c] as Mermaid's own code for a character: #35; is #. */
const coded = (c: string): string => (c === '"' ? '#quot;' : c === '<' ? '#lt;' : `#${c.codePointAt(0)};`);

/** What a label can say: one line break is a line break, and blanks at the ends are nothing. */
export const tidy = (words: string): string => words.replace(/\r\n?|[\u2028\u2029]/g, '\n').split('\n').map((l) => l.replace(/[\t\u00a0 ]+/g, ' ').trim()).join('\n').trim();

/**
 * [words] as the inside of a label in quotes. What Mermaid would read as anything but the character itself (a quote, a
 * tag, `code`, an entity, a picture's name, a formula, a comment) is written as its code. [markdown]: the label is read
 * as Markdown (a label in @{ }). [near]: the line it goes into: Mermaid takes the last ; off a line with "style" and a
 * colon before a code, so there a colon is a code too.
 */
export function labelOf(words: string, markdown = false, near = ''): string {
  let s = tidy(words).replace(/[#"<`\\\u00b6\ufb02]|&(?=#?\w+;)|%(?=[%{}])|\$(?=\$)|:(?=fa-)/g, coded);
  if (/style|classDef/.test(near + s)) s = s.replace(/:/g, coded);
  if (markdown) s = s.replace(/[*_~[\]]/g, coded).replace(/^(\s*)([-+=>]|\d+(?=[.)]))/gm, (_, gap: string, c: string) => gap + [...c].map(coded).join(''));
  return s.replace(/\n/g, '<br>') || ' ';
}

const NAMED = new Map(Object.entries({ quot: '"', apos: "'", amp: '&', lt: '<', gt: '>', nbsp: ' ', num: '#', semi: ';', colon: ':', grave: '`', lpar: '(', rpar: ')', lsqb: '[', rsqb: ']', lcub: '{', rcub: '}', lbrace: '{', rbrace: '}', vert: '|', bsol: '\\', sol: '/', percnt: '%', dollar: '$',
  rarr: '→', larr: '←', uarr: '↑', darr: '↓', harr: '↔', rArr: '⇒', ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', times: '×', divide: '÷', plusmn: '±', deg: '°', le: '≤', ge: '≥', ne: '≠', infin: '∞', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', check: '✓', cross: '✗', hearts: '♥',
}));

/** Characters' codes, as the characters. [strange] hears of a name that is not known here (the drawer may know it). */
function decoded(s: string, strange: () => void): string {
  // The drawer hands #35; on as "fl-ligature, degree(s), 35, pilcrow, sharp s" (Mermaid does the same inside).
  return s.replace(/\ufb02\u00b0(\u00b0?)(\w+)\u00b6\u00df/g, (_, n: string, name: string) => `&${n ? '#' : ''}${name};`)
    .replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|(\w+));/g, (all, dec?: string, hex?: string, name?: string) => {
      if (name) { const c = NAMED.get(name); if (c === undefined) strange(); return c ?? all; }
      const n = dec ? Number(dec) : parseInt(hex!, 16);
      return n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : all;
    });
}

const TAG = /<\/?(?:[a-z][\w-]*|[BIU])(?:\s[^<>]*)?\/?>/g;

/**
 * The words of a label as the drawer read it, a line break as one. [formatted]: it holds more than words (bold, a tag,
 * an icon, a formula, a character by a name not known here), which typing plain words over it would lose.
 */
export function readLabel(raw: string, markdown: boolean): { words: string; formatted: boolean } {
  const lines = raw.replace(/<br\s*\/?>|\\n/gi, '\n');
  let formatted = lines.search(TAG) >= 0 || /\bfa[bklrs]?:fa-|\$\$.+?\$\$/.test(lines) || (markdown && /[*_`~]|\]\(|^\s*(?:[-+>#]|\d+[.)])\s/m.test(lines));
  const words = tidy(decoded(lines.replace(TAG, ''), () => { formatted = true; }));
  return { words, formatted };
}
