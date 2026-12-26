// Made-up books for the tests (unit and smoke). Never a real book here.
import { type Zippable, strToU8, zipSync } from 'fflate';

export interface MadeBook {
  title?: string; author?: string; metadata?: string;
  /** Path under OPS/ and what is in it. */
  files: Record<string, string | Uint8Array>;
  /** The reading order, as `path` or [path, 'no'] for linear="no"; else every .xhtml in [files]. */
  spine?: (string | [string, 'no'])[];
  /** Lines of the manifest beside those made from [files] and [spine]. */
  manifest?: string;
  /** Files at the top of the zip. */
  top?: Record<string, string | Uint8Array>;
}

const TYPES: Record<string, string> = { xhtml: 'application/xhtml+xml', ncx: 'application/x-dtbncx+xml', png: 'image/png', svg: 'image/svg+xml', css: 'text/css' };
const bytes = (v: string | Uint8Array): Uint8Array => (typeof v === 'string' ? strToU8(v) : v);

export function makeBook(b: MadeBook): Uint8Array {
  const paths = Object.keys(b.files), spine = b.spine ?? paths.filter((p) => p.endsWith('.xhtml') && p !== 'nav.xhtml');
  const listed = [...new Set([...paths, ...spine.map((s) => (typeof s === 'string' ? s : s[0]))])];
  const item = (p: string): string => `<item id="${p}" href="${encodeURI(p)}" media-type="${TYPES[p.slice(p.lastIndexOf('.') + 1)] ?? 'application/octet-stream'}"${p === 'nav.xhtml' ? ' properties="nav"' : ''}/>`;
  const zip: Zippable = {
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8('<?xml version="1.0"?><container><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
    'OPS/book.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${b.title ?? '海邊的鐘錶匠'}</dc:title>${b.author === undefined ? '<dc:creator>某人</dc:creator>' : b.author}${b.metadata ?? ''}</metadata>
<manifest>${listed.map(item).join('')}${b.manifest ?? ''}</manifest>
<spine>${spine.map((s) => (typeof s === 'string' ? `<itemref idref="${s}"/>` : `<itemref idref="${s[0]}" linear="${s[1]}"/>`)).join('')}</spine></package>`),
  };
  for (const [p, v] of Object.entries(b.files)) zip[`OPS/${p}`] = bytes(v);
  for (const [p, v] of Object.entries(b.top ?? {})) zip[p] = bytes(v);
  return zipSync(zip, { level: 1 });
}

export const page = (body: string, more = ''): string => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml"${more}><head><title>x</title><link rel="stylesheet" href="s.css"/></head><body>${body}</body></html>`;

/** A red dot, 1 x 1. */
export const DOT = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

/**
 * Ways to run code or to load something from the web. Each says so when it works: code calls hit(name), what is loaded
 * asks [web] for its name (an address of a server that writes down what it is asked).
 */
export const attacks = (web: string): Record<string, string> => ({
  script: '<script>hit("script")</script>',
  scriptFile: `<script src="${web}/scriptFile"></script>`,
  scriptCdata: '<script>//<![CDATA[\nhit("scriptCdata")//]]></script>',
  scriptCapitals: '<ScRiPt>hit("scriptCapitals")</sCrIpT >',
  scriptPrefix: '<h:script xmlns:h="http://www.w3.org/1999/xhtml">hit("scriptPrefix")</h:script>',
  scriptInSvg: '<svg xmlns="http://www.w3.org/2000/svg"><script>hit("scriptInSvg")</script></svg>',
  scriptSplit: '<scr<script></script>ipt>hit("scriptSplit")</scr</script>ipt>',
  imgError: '<img src="nothing.png" onerror="hit(\'imgError\')"/>',
  imgWeb: `<img src="${web}/imgWeb"/>`,
  imgWebNoProtocol: `<img src="${web.replace(/^https?:/, '')}/imgWebNoProtocol"/>`,
  imgBackslash: `<img src="${web.replace(/^https?:\/\//, '\\\\')}/imgBackslash"/>`,
  imgSet: `<img srcset="${web}/imgSet 1x" src="dot.png"/>`,
  imgData: '<img src="data:image/svg+xml,&lt;svg xmlns=\'http://www.w3.org/2000/svg\' onload=\'hit(1)\'/&gt;"/>',
  picture: `<picture><source srcset="${web}/picture"/><img src="dot.png"/></picture>`,
  svgLoad: '<svg xmlns="http://www.w3.org/2000/svg" onload="hit(\'svgLoad\')"><g/></svg>',
  svgUse: `<svg><use href="${web}/svgUse#a"/><image xlink:href="${web}/svgImage"/></svg>`,
  svgForeign: '<svg><foreignObject><iframe srcdoc="&lt;script&gt;parent.hit(\'svgForeign\')&lt;/script&gt;"></iframe></foreignObject></svg>',
  svgAnimate: '<svg><a><animate attributeName="href" values="javascript:hit(\'svgAnimate\')"/><text>x</text></a></svg>',
  mathLink: '<math><mtext><a href="javascript:hit(\'mathLink\')">press</a></mtext></math>',
  mutation: '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=hit(\'mutation\')&gt;"/></style></mglyph></table></mtext></math>',
  frame: '<iframe src="javascript:parent.hit(\'frame\')"></iframe>',
  frameWeb: `<iframe src="${web}/frameWeb"></iframe>`,
  frameDoc: '<iframe srcdoc="&lt;script&gt;parent.hit(\'frameDoc\')&lt;/script&gt;"></iframe>',
  object: `<object data="${web}/object"><p>else</p></object>`,
  embed: `<embed src="${web}/embed"/>`,
  style: `<style>@import url("${web}/style"); body { background: url("${web}/style2") }</style>`,
  styleOwn: `<p style="background:url(${web}/styleOwn)">x</p>`,
  background: `<table background="${web}/background"><tr><td background="${web}/background2">x</td></tr></table>`,
  sheet: `<link rel="stylesheet" href="${web}/sheet"/>`,
  prefetch: `<link rel="prefetch" href="${web}/prefetch"/><a href="${web}/ping" ping="${web}/ping">x</a>`,
  refresh: `<meta http-equiv="refresh" content="0;url=${web}/refresh"/>`,
  base: `<base href="${web}/base/"/><img src="dot.png"/>`,
  video: `<video src="${web}/video" poster="${web}/poster" autoplay="autoplay" onloadstart="hit('video')"><track src="${web}/track"/></video>`,
  audio: `<audio autoplay="autoplay"><source src="${web}/audio"/></audio>`,
  focus: '<input autofocus="autofocus" onfocus="hit(\'focus\')"/><p tabindex="1" autofocus="autofocus" onfocus="hit(\'focus\')">x</p>',
  form: `<form action="${web}/form"><button formaction="javascript:hit('form')">press</button></form>`,
  details: '<details open="open" ontoggle="hit(\'details\')"><summary>x</summary></details>',
  animation: '<p style="animation:a 1ms" onanimationstart="hit(\'animation\')">x</p>',
  template: '<template shadowrootmode="open"><script>hit("template")</script></template>',
  custom: '<x-forma onclick="hit(\'custom\')" is="x-forma">press</x-forma>',
  linkScript: '<a href="javascript:hit(\'linkScript\')">press</a>',
  linkSpaces: '<a href=" &#1;java&#10;scr&#9;ipt:hit(\'linkSpaces\')">press</a>',
  linkCapitals: '<a href="JaVaScRiPt&#58;hit(\'linkCapitals\')">press</a>',
  linkData: '<a href="data:text/html,&lt;script&gt;opener.hit(1)&lt;/script&gt;" target="_blank">press</a>',
  linkFile: '<a href="file:///C:/Windows/System32/calc.exe">press</a><a href="obsidian://open?vault=x">press</a><a href="//evil.example/x">press</a>',
  linkClick: '<a href="#x" onclick="hit(\'linkClick\')" onmouseover="hit(\'linkClick\')">press</a>',
  clobber: '<p id="hit">x</p><a id="document" name="document">x</a><img id="app" name="body" src="dot.png"/>',
  proto: '<p __proto__="x" constructor="y" toString="z">x</p><__proto__>x</__proto__><constructor>y</constructor>',
});
