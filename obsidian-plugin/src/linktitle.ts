// A pasted web address takes the page's title: [Title](https://...). This file decides which addresses may be asked for,
// reads the title out of the page, and finds the address in a text to replace. No page, no Obsidian: fetching is handed in
// (FormaPlatform.fetchPage).

import type { PageFetch, WebPage } from './core/platform';
import { type HEl, decodeEntities, parseHtml, textContent } from './note/htmltree';
import { bareUrlAt, writeInline } from './note/markdown';

let enabled: () => boolean = () => true;
/** The setting "Show page titles for pasted links": on until it is turned off. */
export function setLinkTitles(on: () => boolean): void { enabled = on; }
export const linkTitlesOn = (): boolean => enabled();

/** [text] when it is one web address and nothing else (spaces around it aside), else null. */
export function loneAddress(text: string): string | null {
  const t = text.trim();
  return /^https?:\/\//i.test(t) && bareUrlAt(t, 0) === t ? t : null;
}

const LOCAL_NAMES = /\.(local|localhost|internal|intranet|lan|home|corp|home\.arpa)$/;
const NOT_PAGES = /\.(pdf|zip|rar|7z|gz|tgz|tar|exe|msi|dmg|apk|iso|mp3|m4a|wav|mp4|mkv|mov|avi|webm|png|jpe?g|gif|webp|svg|docx?|xlsx?|pptx?)$/i;

/** An address of this computer or of the network at home or at work, by its numbers. */
function privateNumbers(host: string): boolean {
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
}

/**
 * May Forma ask [url] for its title? Only a public web page: nothing on this computer or the local network (by name or
 * numbers; IPv6 numbers are all left out), nothing with a password in the address, nothing that is plainly a file.
 */
export function fetchable(url: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password) return false;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('[') || !host.includes('.') || LOCAL_NAMES.test(host) || privateNumbers(host)) return false;
  return !NOT_PAGES.test(u.pathname);
}

/** A page longer than this is not read (by what the server says its size is). */
const MAX_PAGE = 5_000_000;
/** The title is near the start: no more of a page is looked at. */
const MAX_READ = 1_000_000;
const TIMEOUT = 10_000;

const isHtml = (type: string): boolean => type === '' || /text\/html|application\/xhtml/i.test(type);

/** A title fit to be the words of a link: one line, no brackets or bars (they would break the Markdown), not too long. */
function cleanTitle(raw: string): string | null {
  const t = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/\[/g, '(').replace(/\]/g, ')').replace(/\|/g, '–')
    .replace(/\s+/g, ' ').trim();
  if (t === '') return null;
  const chars = [...t];
  return chars.length > 150 ? `${chars.slice(0, 149).join('').trimEnd()}…` : t;
}

/** The text of the page, in its own encoding (the header's, else the page's own mark, else UTF-8): GBK and Big5 too. */
function decode(page: WebPage): string {
  const bytes = page.bytes.subarray(0, MAX_READ);
  let label = /charset\s*=\s*["']?([\w-]+)/i.exec(page.type)?.[1];
  if (bytes[0] === 0xff && bytes[1] === 0xfe) label = 'utf-16le';
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) label = 'utf-16be';
  else if (!label) label = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(new TextDecoder('latin1').decode(bytes.subarray(0, 8192)))?.[1];
  try { return new TextDecoder(label ?? 'utf-8').decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

/** The page's title: <title>, else og:title. (A drawing inside the page has titles of its own: left out.) */
export function pageTitle(page: WebPage): string | null {
  let own = '', og = '';
  const look = (el: HEl): void => {
    if (el.tag === 'svg' || el.tag === 'template') return;
    if (el.tag === 'title') own ||= decodeEntities(textContent(el)).trim();
    else if (el.tag === 'meta' && el.attrs.property === 'og:title') og ||= el.attrs.content ?? '';
    for (const k of el.kids) if (typeof k !== 'string') look(k);
  };
  look(parseHtml(decode(page)));
  return cleanTitle(own) ?? cleanTitle(og);
}

/** The title of the page at [url], or null (not allowed, not a page, no network, too slow, too big, no title). */
export async function titleOf(fetch: PageFetch, url: string): Promise<string | null> {
  if (!fetchable(url)) return null;
  const read = async (): Promise<string | null> => {
    // Asked about first: a big file or one that is no page is not downloaded. A server that refuses the question is read.
    const head = await fetch(url, 'HEAD').catch(() => null);
    if (head && head.status < 400 && (!isHtml(head.type) || head.length > MAX_PAGE)) return null;
    const page = await fetch(url, 'GET');
    return page.status < 300 && isHtml(page.type) ? pageTitle(page) : null;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((ok) => { timer = setTimeout(() => ok(null), TIMEOUT); });
  try {
    return await Promise.race([read(), late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** [title] linking to [url], as a note or a Node's title writes it. */
export const titledLink = (title: string, url: string): string => writeInline([{ text: title, href: url }]);

/**
 * Where [url] stands in [text] with nothing but itself to show: as a bare address (not inside another link's brackets and
 * not the start of a longer one), or as the link a note editor writes for it, [url](url).
 */
export function bareAt(text: string, url: string): { from: number; to: number }[] {
  const self = writeInline([{ text: url, href: url }]);
  const out: { from: number; to: number }[] = [];
  // Code is left as written: a fenced block (to its end, or the text's) and words between backticks.
  const code = [...text.matchAll(/^[ \t]*(```|~~~)[\s\S]*?(^[ \t]*\1|(?![\s\S]))|(`+)[^\n]*?\3/gm)].map((m) => [m.index, m.index + m[0].length]);
  for (let i = 0; i < text.length;) {
    const skip = code.find(([a, b]) => i >= a && i < b);
    if (skip) { i = skip[1]; continue; }
    if (text.startsWith(self, i) && text[i - 1] !== '!') { out.push({ from: i, to: i + self.length }); i += self.length; continue; }
    const before = text[i - 1];
    const starts = before === undefined || /[\s\u0080-\uffff]/.test(before) || (before === '(' && text[i - 2] !== ']');
    if (starts && text.startsWith(url, i) && bareUrlAt(text, i) === url) { out.push({ from: i, to: i + url.length }); i += url.length; continue; }
    i++;
  }
  return out;
}

/** [text] with each place [bareAt] finds made the link [link]. */
export function titled(text: string, url: string, link: string, last = Infinity): string {
  let out = '', from = 0;
  for (const at of bareAt(text, url).slice(-last)) { out += text.slice(from, at.from) + link; from = at.to; }
  return out + text.slice(from);
}
