// The page side of smoke/word.mjs: the real word/viewer.ts (and docx-preview) in a page, with made-up Word files.
import { renderAsync } from 'docx-preview';
import { cleanCss } from '../src/word/draw';
import { openWord } from '../src/word/open';
import { WordViewer } from '../src/word/viewer';
import * as W from '../src/word/word.samples';

const hits: string[] = [], webs: string[] = [], kept = new Map<string, string>();
(window as unknown as { hit(n: string): void }).hit = (n) => { hits.push(n); };

/** A file that tries to run code, to load from [web], and to restyle the app. */
function harmful(web: string): Uint8Array {
  // (A value that ends its rule and starts others: docx-preview writes it into its style sheet as it is.)
  const out = (rest: string): string => `x&quot;; } :host { position: fixed; inset: 0; z-index: 99999 } body { display: none } p { background: url(${web}/${rest}) } .y { a: &quot;`;
  return W.makeWord({
    styles: `<w:style w:type="paragraph" w:styleId="Evil"><w:name w:val="Evil"/><w:rPr><w:rFonts w:ascii="${out('fontStyle')}"/><w:color w:val="${out('colorStyle')}"/></w:rPr></w:style>`,
    header: W.para(W.link('rIdHeaderJs', 'header link')),
    rels: [
      ['rIdJs', 'hyperlink', 'javascript:hit("link")', true], ['rIdSpaced', 'hyperlink', 'JAVA\tSCRIPT:hit("spaced")', true], ['rIdData', 'hyperlink', 'data:text/html,<script>opener.hit("data")</script>', true],
      ['rIdOk', 'hyperlink', 'https://a.example/x', true], ['rIdWebPic', 'image', `${web}/linkedPicture`, true], ['rIdChunk', 'aFChunk', 'chunk.html'],
    ],
    files: { 'word/chunk.html': `<script>parent.hit("chunk")</script><img src="${web}/chunkPicture">` },
    body: [
      W.para(W.link('rIdJs', 'js link') + W.link('rIdSpaced', 'spaced link') + W.link('rIdData', 'data link') + W.link('rIdOk', 'web link')),
      W.para(W.picture('rIdWebPic', 'link') + W.picture('rIdDot')),
      W.para(W.text('styled', `<w:rFonts w:ascii="${out('fontRun')}"/><w:color w:val="${out('colorRun')}"/><w:highlight w:val="${out('highlight')}"/><w:shd w:fill="${out('fill')}"/>`), '<w:pStyle w:val="Evil"/>'),
      '<w:altChunk r:id="rIdChunk"/>',
      W.p('the end'),
    ].join(''),
  });
}

/** A file with each thing that may not show, and ordinary ones beside them. */
function everything(): Uint8Array {
  const long = Array.from({ length: 80 }, (_, i) => W.p(`Paragraph ${i}. 午飯後睡四十分鐘，下午記得的東西會不會比較多。`)).join('');
  return W.makeWord({
    header: W.p('the page header'),
    comments: { 0: 'a comment of 林小姐' },
    rels: [['rIdOk', 'hyperlink', 'https://a.example/x', true]],
    body: [
      W.heading('午睡和記憶'),
      W.para(W.anchorLink('later', 'to the last part') + W.link('rIdOk', 'web link')),
      W.para(W.text('a chart: ') + W.chart),
      W.para(W.text('smart art: ') + W.smartArt),
      W.para(W.text('a text box: ') + W.textBox('words in the box')),
      W.para(W.formula),
      W.para(W.tracked),
      W.para(W.commented(0, 'commented words')),
      W.para(W.picture('rIdDot')),
      W.table([['班', '人數', '第一週平均', '第二週平均', '備註'], ['A', '30', '6.1', '7.4', '兩人缺席']]),
      W.table([Array.from({ length: 14 }, (_, i) => `column${i}`)]),
      long,
      W.para(W.text('繁體中文', '<w:lang w:eastAsia="zh-TW" w:val="zh-TW"/>')),
      W.para(W.bookmark('later') + W.text('The last part, with a lighthouse.')),
    ].join(''),
  });
}

let viewer: WordViewer | null = null;

async function view(bytes: Uint8Array, phone = false): Promise<boolean> {
  viewer?.destroy();
  document.documentElement.style.height = document.body.style.height = '100%';
  document.body.style.margin = '0';
  viewer = new WordViewer(document.body, '午睡計劃.docx', {
    phone,
    icon: (el, name) => { el.textContent = name.slice(0, 2); },
    kept: { get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } },
    web: (url) => { webs.push(url); },
    close: phone ? () => { viewer?.destroy(); } : undefined,
  });
  return viewer.load(bytes);
}

/** The same file as docx-preview alone puts it in the page. */
async function raw(bytes: Uint8Array): Promise<HTMLElement> {
  const el = document.createElement('div');
  document.body.append(el);
  await renderAsync(openWord(bytes, false), el);
  return el;
}

/** The rules docx-preview writes for the file in [bytes], and how many of them the cleaning keeps. */
async function rules(bytes: Uint8Array): Promise<[number, number]> {
  const el = await raw(bytes);
  const text = [...el.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n');
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(text);
  const kept = new CSSStyleSheet();
  kept.replaceSync(cleanCss(document, text));
  el.remove();
  return [sheet.cssRules.length, kept.cssRules.length];
}

/** A list with numbers and one with a picture for its bullet. */
function lists(): Uint8Array {
  const level = (id: number, inner: string): string => `<w:abstractNum w:abstractNumId="${id}"><w:lvl w:ilvl="0"><w:start w:val="1"/>${inner}<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="${id + 1}"><w:abstractNumId w:val="${id}"/></w:num>`;
  const item = (id: number, t: string): string => W.para(W.text(t), `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`);
  return W.makeWord({
    rels: [['rIdNumbering', 'numbering', 'numbering.xml']],
    files: {
      'word/numbering.xml': '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        + level(0, '<w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/>') + level(1, '<w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:rPr><w:rFonts w:ascii="Symbol"/></w:rPr>') + '</w:numbering>',
    },
    body: item(1, 'first') + item(1, 'second') + item(2, 'a bullet'),
  });
}

const word = { hits, webs, kept, harmful, everything, lists, rules, view, raw, reload: (bytes: Uint8Array) => viewer!.load(bytes), samples: W };
(window as unknown as { word: typeof word }).word = word;
declare global { interface Window { word: typeof word } }
