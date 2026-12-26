// Made-up Word files for the tests (unit and smoke). Never a real file here.
import { type Zippable, strToU8, zipSync } from 'fflate';
import { DOT } from '../books/book.samples';

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
  + 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
  + 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" '
  + 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
  + 'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
  + 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
  + 'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" '
  + 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" '
  + 'xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" '
  + 'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" '
  + 'xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"';

const part = (tag: string, body: string): string => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:${tag} ${NS}>${body}</w:${tag}>`;

export const text = (t: string, props = ''): string => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
export const para = (inner: string, props = ''): string => `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${inner}</w:p>`;
export const p = (t: string): string => para(text(t));
export const heading = (t: string): string => para(text(t), '<w:pStyle w:val="Heading1"/>');
export const table = (rows: string[][]): string => `<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/></w:tblBorders></w:tblPr>`
  + `<w:tblGrid>${rows[0].map(() => '<w:gridCol w:w="2400"/>').join('')}</w:tblGrid>`
  + `${rows.map((r) => `<w:tr>${r.map((c) => `<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr>${p(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;

/** A run with a drawing of [data] in it, [uri] saying what kind. */
export const drawing = (uri: string, data: string, cx = 1905000, cy = 952500): string => `<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="d"/>`
  + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/${uri}">${data}</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
export const picture = (rel: string, how = 'embed'): string => drawing('picture', `<pic:pic><pic:blipFill><a:blip r:${how}="${rel}"/></pic:blipFill><pic:spPr><a:xfrm><a:ext cx="1905000" cy="952500"/></a:xfrm></pic:spPr></pic:pic>`);
export const chart = drawing('chart', '<c:chart r:id="rIdChart"/>');
export const smartArt = drawing('diagram', '<dgm:relIds r:dm="rIdDm"/>');
/** A text box, written as Word writes it: the new way, and the old one for older programs. */
export const textBox = (words: string): string => `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor><wp:extent cx="1905000" cy="952500"/><wp:wrapNone/><a:graphic>`
  + `<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:txbx><w:txbxContent>${p(words)}</w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice>`
  + `<mc:Fallback><w:pict><v:shape style="width:150pt;height:75pt"><v:textbox><w:txbxContent>${p(words)}</w:txbxContent></v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r>`;
export const formula = '<m:oMathPara><m:oMath><m:f><m:num><m:r><m:t>a+1</m:t></m:r></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f></m:oMath></m:oMathPara>';
export const tracked = `${text('kept ')}<w:ins w:id="1" w:author="A" w:date="2026-01-01T00:00:00Z">${text('added ')}</w:ins><w:del w:id="2" w:author="A" w:date="2026-01-01T00:00:00Z"><w:r><w:delText xml:space="preserve">taken out </w:delText></w:r></w:del>`;
/** A comment on the words [on]: its own words are in the comments part (MadeWord.comments). */
export const commented = (id: number, on: string): string => `<w:commentRangeStart w:id="${id}"/>${text(on)}<w:commentRangeEnd w:id="${id}"/><w:r><w:commentReference w:id="${id}"/></w:r>`;
export const link = (rel: string, words: string): string => `<w:hyperlink r:id="${rel}">${text(words)}</w:hyperlink>`;
export const anchorLink = (anchor: string, words: string): string => `<w:hyperlink w:anchor="${anchor}">${text(words)}</w:hyperlink>`;
export const bookmark = (name: string): string => `<w:bookmarkStart w:id="9" w:name="${name}"/><w:bookmarkEnd w:id="9"/>`;

export interface MadeWord {
  body: string;
  header?: string;
  comments?: Record<number, string>;
  /** Further relationships of the document: [id, kind, target, outside]. */
  rels?: [string, string, string, boolean?][];
  /** Further files in the zip. */
  files?: Record<string, string | Uint8Array>;
  /** Further styles. */
  styles?: string;
}

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const attr = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function makeWord(w: MadeWord): Uint8Array {
  const rels: NonNullable<MadeWord['rels']> = [['rIdStyles', 'styles', 'styles.xml'], ['rIdDot', 'image', 'media/dot.png'], ...(w.rels ?? [])];
  if (w.header !== undefined) rels.push(['rIdHeader', 'header', 'header1.xml']);
  if (w.comments) rels.push(['rIdComments', 'comments', 'comments.xml']);
  const zip: Zippable = {
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}officeDocument" Target="word/document.xml"/></Relationships>`),
    'word/_rels/document.xml.rels': strToU8(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.map(([id, kind, target, outside]) => `<Relationship Id="${id}" Type="${REL}${kind}" Target="${attr(target)}"${outside ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`),
    'word/document.xml': strToU8(part('document', `<w:body>${w.body}<w:sectPr>${w.header !== undefined ? '<w:headerReference w:type="default" r:id="rIdHeader"/>' : ''}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body>`)),
    'word/styles.xml': strToU8(part('styles', `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>${w.styles ?? ''}`)),
    'word/media/dot.png': DOT,
  };
  if (w.header !== undefined) zip['word/header1.xml'] = strToU8(part('hdr', w.header));
  if (w.comments) zip['word/comments.xml'] = strToU8(part('comments', Object.entries(w.comments).map(([id, words]) => `<w:comment w:id="${id}" w:author="林小姐" w:date="2026-01-01T00:00:00Z">${p(words)}</w:comment>`).join('')));
  for (const [name, v] of Object.entries(w.files ?? {})) zip[name] = typeof v === 'string' ? strToU8(v) : v;
  return zipSync(zip, { level: 1 });
}
