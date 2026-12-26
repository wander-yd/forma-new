// What docx-preview cannot draw (a chart, SmartArt, a text box, a shape, an embedded object) it leaves out without a word.
// Before it reads a part of the file, each of these is turned into a sentence in the same place, and the words of a text
// box into a box after its paragraph (docs/design/read-books.md §4). Only the copy in memory is changed, never the file.

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
/** Round a sentence that says what is not shown here (draw.ts gives it its look). Taken out of the file's own words. */
export const NOTE_FROM = '\ue000', NOTE_TO = '\ue001';

export const NOTES = {
  chart: 'Chart: not shown here. Open the file in Word to see it.',
  smartart: 'SmartArt graphic: not shown here. Open the file in Word to see it.',
  drawing: 'Drawing: not shown here. Open the file in Word to see it.',
  shape: 'Shape: not shown here.',
  object: 'Embedded object: not shown here. Open the file in Word to see it.',
  textbox: 'Text box: its words are below.',
  part: 'A part of this file is not shown here. Open the file in Word to see it.',
};

/** Whether the part [name] with [text] has anything to turn into words. */
const WANTED = /<(?:\w+:)?(?:drawing|pict|object|altChunk)\b/;

export function sayMissing(name: string, text: string): string {
  const clean = text.replace(/[\ue000\ue001]/g, '');
  if (!/^word\/[^/]*\.xml$/i.test(name) || !WANTED.test(clean)) return clean;
  const doc = new DOMParser().parseFromString(clean.replace(/^<\?xml[^>]*\?>/, ''), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) return clean;
  rewrite(doc);
  return new XMLSerializer().serializeToString(doc);
}

const every = (of: Element | Document, ...names: string[]): Element[] => [...of.getElementsByTagName('*')].filter((e) => names.includes(e.localName));
const one = (of: Element, name: string): Element | undefined => every(of, name)[0];

/** The nearest element around [el] that is a paragraph. */
function paragraphOf(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (p.localName === 'p' && p.namespaceURI === W) return p;
  return null;
}

function rewrite(doc: Document): void {
  const make = (tag: string, kids: Node[] = [], attrs: Record<string, string> = {}): Element => {
    const e = doc.createElementNS(W, `w:${tag}`);
    for (const [name, value] of Object.entries(attrs)) e.setAttributeNS(W, `w:${name}`, value);
    e.append(...kids);
    return e;
  };
  const words = (note: string): Element => {
    const t = make('t');
    t.textContent = `${NOTE_FROM}${note}${NOTE_TO}`;
    return t;
  };

  // The same thing written twice (the new way and an old one for older programs): one of them is kept.
  for (const alt of every(doc, 'AlternateContent').reverse()) {
    if (every(alt, 'drawing', 'pict', 'object').length === 0) continue;
    const ways = [...alt.children];
    const keep = ways.find((w) => w.localName === 'Choice' && every(w, 'drawing', 'pict', 'object').length > 0) ?? ways.find((w) => w.localName === 'Fallback');
    alt.replaceWith(...(keep ? [...keep.childNodes] : []));
  }

  // (Inner ones first: a text box can hold another.)
  for (const el of every(doc, 'drawing', 'pict', 'object', 'altChunk').reverse()) {
    if (!el.parentNode) continue;
    if (el.localName === 'altChunk') { el.replaceWith(make('p', [make('r', [words(NOTES.part)])])); continue; }
    const boxes = every(el, 'txbxContent'), paragraph = paragraphOf(el);
    let note: string;
    if (boxes.length > 0 && paragraph) {
      const inside = boxes.flatMap((b) => [...b.children]);
      if (inside.length > 0) paragraph.after(boxed(make, inside));
      note = NOTES.textbox;
    } else if (el.localName === 'drawing') {
      const data = one(el, 'graphicData'), kind = data?.getAttribute('uri') ?? '';
      if (/\/picture$/.test(kind)) continue;
      note = /chart/i.test(kind) ? NOTES.chart : /diagram/i.test(kind) ? NOTES.smartart : /wordprocessingShape$/.test(kind) ? NOTES.shape : NOTES.drawing;
    } else if (el.localName === 'object') note = NOTES.object;
    else {
      // An old picture stays (draw.ts shows it); the line across a page and a watermark are said in their own way.
      if (one(el, 'imagedata')) continue;
      const mark = one(el, 'textpath')?.getAttribute('string');
      const line = every(el, 'rect', 'line').some((r) => [...r.attributes].some((a) => a.localName === 'hr'));
      if (line) { const t = make('t'); t.textContent = '─'.repeat(24); el.replaceWith(t); continue; }
      note = mark ? `Watermark: ${mark.slice(0, 80)}` : NOTES.shape;
    }
    el.replaceWith(words(note));
  }
}

/** A table of one cell with [inside] in it: how the words of a text box are shown. */
function boxed(make: (tag: string, kids?: Node[], attrs?: Record<string, string>) => Element, inside: Element[]): Element {
  const borders = make('tblBorders', ['top', 'left', 'bottom', 'right'].map((side) => make(side, [], { val: 'single', sz: '8', color: '808080' })));
  // (A cell ends with a paragraph.)
  return make('tbl', [make('tblPr', [make('tblW', [], { w: '5000', type: 'pct' }), borders]), make('tr', [make('tc', [...inside, make('p')])])]);
}
