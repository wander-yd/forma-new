// What may come out of a Word file onto a page (docs/design/read-books.md §6). A Word file is a stranger's, and docx-preview
// writes what it says into links, styles and elements (a javascript: link stays as it is). So what it draws is drawn aside,
// and only what is on these lists is copied to the page (draw.ts). Only calculates.

/** The elements that are copied: a page's, and a formula's (MathML). Any other is drawn as a span, or not at all. */
export const TAGS: ReadonlySet<string> = new Set(('a article aside b br caption col colgroup del div em footer h1 h2 h3 h4 h5 h6 header i img ins li ol p rp rt ruby '
  + 's section span strong sub sup table tbody td tfoot th thead tr u ul wbr').split(' '));
export const MATH_TAGS: ReadonlySet<string> = new Set(('math menclose mfenced mfrac mi mmultiscripts mn mo mover mpadded mphantom mprescripts mroot mrow ms mspace '
  + 'msqrt mstyle msub msubsup msup mtable mtd mtext mtr munder munderover none').split(' '));
/** Not copied, and what is in them neither. */
export const GONE: ReadonlySet<string> = new Set('applet audio base button canvas dialog embed form frame iframe input link meta object script select source style svg template textarea video'.split(' '));
/** The attributes of a formula, and what their value has to look like. */
export const MATH_ATTRS = ['accent', 'accentunder', 'close', 'displaystyle', 'fence', 'form', 'linethickness', 'mathvariant', 'notation', 'open', 'separators', 'stretchy'];
export const mathValue = (v: string): boolean => v.length <= 40 && !/[\\<>&;:"']/.test(v);

/** Where a link goes: a place in this file, or the web. */
export type WordLink = { place: string } | { web: string };

/** Where [href] goes, or null: only https, http, mailto, and places in the file. */
export function linkOf(href: string): WordLink | null {
  if (href.length > 4000) return null;
  if (href.startsWith('#')) return href.length > 1 ? { place: href.slice(1) } : null;
  // (A browser reads "java\nscript:" as javascript:, so what it passes over is taken out before looking what kind it is.)
  const plain = [...href].filter((c) => c > ' ' && c !== '\u007f').join('');
  if (!/^(?:https?|mailto):/i.test(plain)) return null;
  try {
    const url = new URL(href.trim());
    return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? { web: url.href } : null;
  } catch { return null; }
}

/** The functions a style may call. Every other can be a way to load something (url, image-set, image, src …). */
const FUNCTIONS = new Set(('attr calc clamp counter counters hsl hsla inset matrix max min rect rgb rgba rotate scale scalex scaley skew translate translatex translatey var').split(' '));
/**
 * What is taken out of a style before it is looked at, read from left to right so that whichever starts first wins: words in
 * quotes (with what is escaped in them), and a picture of the file itself, made in this window: the only address a style may
 * have. (Taken out one kind after the other, the start of such an address in one quoted value and its end in another would
 * take what lies between with them.)
 */
const HARMLESS = /url\(\s*(?:"blob:[^"\\\n]*"|'blob:[^'\\\n]*'|blob:[^\s"'()\\]*)\s*\)|"(?:[^"\\\n]|\\[^])*"|'(?:[^'\\\n]|\\[^])*'/g;

/** Whether the declarations [css] can load nothing: outside quotes no escape, no comment, and only known functions. */
export function safeCss(css: string): boolean {
  const rest = css.replace(HARMLESS, ' ');
  if (/["'\\<@]|\/\*/.test(rest)) return false;
  for (const m of rest.matchAll(/([-\w]*)\s*\(/g)) if (m[1] !== '' && !FUNCTIONS.has(m[1].toLowerCase())) return false;
  return true;
}

/** Whether a rule with [selector] styles only the file: not the element the page hangs from. */
export const safeSelector = (selector: string): boolean => !/:host|::slotted|::part/i.test(selector.replace(/\\[^]/g, ''));
