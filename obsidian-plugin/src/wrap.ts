// Breaking a title into lines that fit a width. Pure: the caller passes the
// text measurer, so it can be tested without a canvas.
//
// Xmind (the XMind research notes (not published), "Topic width"): titles wrap at 300 px of
// text by default; a topic with customWidth wraps to fit that box.

/** Xmind's default title wrap width (Bd), text only. */
export const DEFAULT_WRAP = 300;

// CJK and full-width characters can break anywhere; other text breaks at spaces.
const CJK = '⺀-鿿가-힯豈-﫿＀-￯';
const TOKENS = new RegExp(`[${CJK}]|\\s+|[^\\s${CJK}]+`, 'g');

/**
 * Splits [text] into lines no wider than [maxW] (as measured by [widthOf]).
 * Existing line breaks are kept; a word wider than [maxW] is cut by letters.
 */
export function wrapLines(text: string, maxW: number, widthOf: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    const push = (): void => {
      out.push(line.trimEnd());
      line = '';
    };
    for (const tok of para.match(TOKENS) ?? []) {
      if (/^\s+$/.test(tok)) {
        if (line !== '') line += tok;
        continue;
      }
      if (widthOf((line + tok).trimEnd()) <= maxW) {
        line += tok;
        continue;
      }
      if (line.trim() !== '') push();
      line = '';
      if (widthOf(tok) <= maxW) {
        line = tok;
        continue;
      }
      // One word too long for a line: cut it by letters.
      for (const ch of tok) {
        if (line !== '' && widthOf(line + ch) > maxW) push();
        line += ch;
      }
    }
    push();
  }
  return out;
}

/** Width of the spaces at the end of [text]'s last line (wrapLines drops them): the box must reach the caret while typing. */
export function trailingSpaceWidth(text: string, widthOf: (s: string) => number): number {
  const m = /[ \t]+$/.exec(text.slice(text.lastIndexOf('\n') + 1));
  return m ? widthOf(m[0]) : 0;
}

/**
 * [text] wrapped like wrapLines, with each line's width. The spaces at the end of a line break (wrapLines drops them)
 * count in that line's last wrapped line, wherever the caret is, so typing a space in the first of two lines widens
 * the box too. Used only for the text being typed in.
 */
export function wrapWithTails(text: string, maxW: number, widthOf: (s: string) => number): { lines: string[]; widths: number[] } {
  const lines: string[] = [];
  const widths: number[] = [];
  for (const para of text.split('\n')) {
    const wrapped = wrapLines(para, maxW, widthOf);
    const w = wrapped.map(widthOf);
    w[w.length - 1] += trailingSpaceWidth(para, widthOf);
    lines.push(...wrapped);
    widths.push(...w);
  }
  return { lines, widths };
}
