// Goes through the XML of a workbook tag by tag, without building a tree: a big sheet has millions of them. It takes time
// in step with the length of the text, whatever the text is (the file is somebody else's), and entities a file defines
// itself are never followed. Names come without their prefix (`x:row` is `row`); attributes keep theirs.

export interface XmlSink {
  /** A tag. [rest] is its attributes, for [attrsOf]. Return a place in the text to go on from there instead. */
  open(name: string, rest: string, shut: boolean): void;
  /** The end of a tag written as two; [at] is the place after it. Return a later place to go on from there instead. */
  close?(name: string, at: number): number | void;
  /** Words between tags, as written (see [decode]); [plain] when they are CDATA and mean themselves. */
  text?(words: string, plain: boolean): void;
}

const local = (name: string): string => {
  const colon = name.indexOf(':');
  return colon < 0 ? name : name.slice(colon + 1);
};

export function scanXml(s: string, sink: XmlSink, from = 0): void {
  const n = s.length;
  for (let i = from; i < n;) {
    const lt = s.indexOf('<', i);
    if (lt < 0) { sink.text?.(s.slice(i), false); return; }
    if (lt > i) sink.text?.(s.slice(i, lt), false);
    const c = s[lt + 1];
    if (c === '!' || c === '?') {
      const cdata = s.startsWith('<![CDATA[', lt), end = cdata ? ']]>' : s.startsWith('<!--', lt) ? '-->' : '>';
      const at = s.indexOf(end, lt + 2);
      if (cdata) sink.text?.(s.slice(lt + 9, at < 0 ? n : at), true);
      i = at < 0 ? n : at + end.length;
      continue;
    }
    // To the '>' of this tag, which is not one inside quotes.
    let j = lt + 1;
    for (; j < n; j++) {
      const code = s.charCodeAt(j);
      if (code === 62) break;
      if (code === 34 || code === 39) {
        const q = s.indexOf(s[j], j + 1);
        j = q < 0 ? n : q;
      }
    }
    if (j >= n) return;
    i = j + 1;
    if (c === '/') {
      const to = sink.close?.(local(s.slice(lt + 2, j).trim()), i);
      if (typeof to === 'number') i = Math.max(i, to);
      continue;
    }
    const shut = s.charCodeAt(j - 1) === 47;
    const inner = s.slice(lt + 1, shut ? j - 1 : j);
    let space = 0;
    while (space < inner.length && inner.charCodeAt(space) > 32) space++;
    sink.open(local(inner.slice(0, space)), inner.slice(space), shut);
  }
}

const ATTR = /\s*([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/y;

/** The attributes in [rest], by name as written. */
export function attrsOf(rest: string): Map<string, string> {
  const out = new Map<string, string>();
  ATTR.lastIndex = 0;
  for (let m = ATTR.exec(rest); m; m = ATTR.exec(rest)) out.set(m[1], decode(m[2] ?? m[3] ?? ''));
  return out;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** [s] with XML's own entities and character numbers as the characters they are. */
export function decode(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(?:#x([0-9a-fA-F]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/g, (all, hex: string, dec: string, name: string) => {
    if (name) return NAMED[name];
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}
