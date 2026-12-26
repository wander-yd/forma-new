// Trial of a small EPUB reader: unzip, clean, lay one chapter out in columns, tell where it is. Not plugin code.
import { unzipSync, strFromU8 } from 'fflate';
const dir = (p) => p.slice(0, p.lastIndexOf('/') + 1);
const join = (base, href) => { const o = []; for (const s of (dir(base) + decodeURIComponent(href.split('#')[0])).split('/')) s === '..' ? o.pop() : s && s !== '.' && o.push(s); return o.join('/'); };
const xml = (s, t = 'application/xml') => new DOMParser().parseFromString(s, t);
const OK = new Set('a abbr aside b blockquote br caption cite code col colgroup dd del div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 header hr i img ins li ol p pre q rb rp rt ruby s section small span strong sub sup table tbody td tfoot th thead tr u ul'.split(' '));
export function open(bytes) {
  const z = unzipSync(bytes), txt = (p) => strFromU8(z[p]);
  const opf = xml(txt('META-INF/container.xml')).querySelector('rootfile').getAttribute('full-path'), o = xml(txt(opf));
  const g = (n) => [...o.getElementsByTagNameNS('*', n)], items = new Map(g('item').map((i) => [i.getAttribute('id'), { path: join(opf, i.getAttribute('href')), p: i.getAttribute('properties') ?? '' }]));
  const spine = g('itemref').map((r) => items.get(r.getAttribute('idref')).path), nav = [...items.values()].find((i) => i.p.includes('nav'));
  const toc = [...xml(txt(nav.path)).getElementsByTagNameNS('*', 'a')].map((a) => ({ label: a.textContent, path: join(nav.path, a.getAttribute('href')) }));
  const url = (p) => URL.createObjectURL(new Blob([z[p]]));
  const chapter = (i) => { const d = xml(txt(spine[i]), 'text/html'), out = document.createDocumentFragment();
    const copy = (from, to) => { for (const n of from.childNodes) { if (n.nodeType === 3) { to.append(n.data); continue; } if (n.nodeType !== 1) continue; const t = n.localName; if (t === 'script' || t === 'style') continue; if (!OK.has(t)) { copy(n, to); continue; } const e = document.createElement(t); for (const k of ['colspan', 'rowspan', 'alt', 'id']) if (n.hasAttribute(k)) e.setAttribute(k, n.getAttribute(k)); if (t === 'img') { const p = join(spine[i], n.getAttribute('src') ?? ''); if (!z[p]) continue; e.src = url(p); } copy(n, e); to.append(e); } };
    copy(d.body, out); return out; };
  const chars = spine.map((p) => (xml(txt(p), 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim().length);
  return { title: g('title')[0].textContent, author: g('creator')[0]?.textContent ?? '', spine, toc, chapter, chars, cover: () => { const c = [...items.values()].find((i) => i.p.includes('cover-image')); return c && url(c.path); } };
}
export class Pages {
  constructor(host, { cols, gap = 48, size = 18 }) { this.host = host; this.root = host.attachShadow({ mode: 'open' }); this.cols = cols; this.gap = gap;
    this.root.innerHTML = `<style>:host{display:block;overflow:hidden}#b{height:100%;column-fill:auto;column-gap:${gap}px;font:${size}px/1.75 "WenQuanYi Zen Hei",serif;text-align:justify}h1,h2,h3{font-size:1.35em;margin:.2em 0 1em}p{margin:0 0 .5em;text-indent:2em}img{max-width:100%;max-height:70vh;display:block;margin:0 auto}aside{font-size:.85em;color:#666;border-top:1px solid #ccc;margin-top:1em}</style><div id="b"></div>`; this.b = this.root.getElementById('b'); }
  async show(frag) { this.b.style.columnWidth = `${(this.host.clientWidth - this.gap * (this.cols - 1)) / this.cols}px`; this.b.replaceChildren(frag); await Promise.all([...this.b.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))); this.step = this.host.clientWidth + this.gap; this.pages = Math.max(1, Math.round((this.b.scrollWidth + this.gap) / this.step)); this.page = 0; }
  go(n) { this.page = Math.max(0, Math.min(this.pages - 1, n)); this.b.style.transform = `translateX(${-this.page * this.step}px)`; }
  get at() { return this.page / this.pages; } // where the page starts, as Readium's progression
  to(p) { this.go(Math.floor(p * this.pages + 1e-6)); }
  firstWords() { const r = this.host.getBoundingClientRect(); const w = document.createTreeWalker(this.b, 4); let k = 0; for (let n; (n = w.nextNode());) for (let i = 0; i < n.length; i++) { k++; const q = document.createRange(); q.setStart(n, i); q.setEnd(n, i + 1); const c = q.getBoundingClientRect(); if (c.width && c.left >= r.left - 1 && c.left < r.right) return k; } return -1; }
}
