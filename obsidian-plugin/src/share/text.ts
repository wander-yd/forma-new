// The words of a clean copy (docs/design/share-link.md, S1): a title, a note or a name as whoever gets the copy may read
// it. What is on the screen stays, and nothing that is only behind it: a link to a note or another app keeps its words
// and loses where it goes, a comment and a line's id go, and a picture or file is what [Embeds] makes of it. Web
// addresses stay links. Only calculates.
//
// How nothing slips through: a text is never cut with patterns. It is read into what the map draws of it (runs, blocks)
// and written again from that alone, so whatever the reading does not know as shown is not in the result.

import { baseName } from '../attach/embed';
import { safeHref } from '../note/href';
import { type Block, type MdDoc, type Run, inlineText, readInline, readMarkdown, writeInline, writeMarkdown } from '../note/markdown';
import { runsAround, standIn, titleEmbedsIn, titleRuns } from '../note/titletext';
import { stripHidden } from '../note/syntax/comments';
import { type Embed, parseEmbedLine, replaceEmbeds, writeEmbedLine } from '../note/syntax/embed';
import { retarget } from '../note/syntax/link';
import { readMarks } from '../note/syntax/marks';
import { rowCells } from '../note/syntax/table';
import { unescapeBars } from '../note/syntax/scan';
import { parseWiki, wikiOf } from '../note/wikilink';

/** What a picture or file of a text is in the copy: another embed, or words when it is none there. */
export type Embeds = (e: Embed) => Embed | string;

const WEB = /^https?:\/\//i;
/** What stands for a link that has no words of its own but its address. */
const NO_WORDS = 'link';

/** The name of a file or note as a link says it: no folder, and no ending where Forma and Obsidian show none. */
export const nameOf = (target: string): string => baseName(target).replace(/\.(?:md|forma|xmind)$/i, '').trim();

/** The words of a link to [target] that has none of its own. */
function wikiWords(target: string): string {
  if (WEB.test(target.trim())) return webAddress(target) ?? NO_WORDS;
  const { file, sub } = parseWiki(target);
  return [nameOf(file), sub].filter((x) => x !== '').join('#') || NO_WORDS;
}

/** The name and password in any address: git, a database, a web page, or one inside another's (there it may be written %3A%2F%2F). */
const LOGIN = /(\b[a-z][a-z0-9+.-]*:\/\/(?=[^\s/?#<>]*@)|\/\/(?=[^\s/?#<>@]*:[^\s/?#<>]*@))[^\s/?#<>]*@/gi, LOGIN_INSIDE = /(%3A%2F%2F)(?:(?!%2F|%3F|%23)[^\s/?#&<>])*?(?:%40|@)/gi;
const noLogin = (text: string): string => text.replace(LOGIN, '$1').replace(LOGIN_INSIDE, '$1');

/** Web address [href] as it may go out: without a name and password written in it. Null for any other address. */
export function webAddress(href: string): string | null {
  const s = safeHref(href)?.trim();
  if (!s || !WEB.test(s)) return null;
  try {
    const url = new URL(s);
    if (url.username === '' && url.password === '') return noLogin(s);
    url.username = url.password = '';
    return noLogin(url.href);
  } catch { return noLogin(s); } // (no address a browser can open)
}

/** An address of this vault or of this computer, typed as words. Its folders may have spaces, so it goes on to the end of its line. */
const PRIVATE = /\b(?:file:(?:[/\\]|[a-z]:)|obsidian:(?:\/\/|[a-z-]+\?)|app:\/\/)[^\n]*/gi;
const noAddress = (text: string): string => noLogin(text.replace(PRIVATE, NO_WORDS));

/** Plain words (not `code`): a picture or note written among them is its name, an address of this device is no address any more. */
const plainWords = (text: string): string => noAddress(replaceEmbeds(text, (e) => e.alias ?? wikiWords(e.target)));

/** `Code` is shown as it is typed, so its links keep their brackets, but no folder. ([[ -f a/b ]] of a shell is no link.) */
const codeWords = (text: string): string => noAddress(retarget(text, (to) => (to.startsWith(' ') || !/[/^]/.test(to) ? null : baseName(to) || NO_WORDS)));

/** What [embeds] makes of [e], with its words cleaned as any are. */
function asked(embeds: Embeds, e: Embed): Embed | string {
  const to = embeds(e);
  return typeof to === 'string' ? plainWords(to) : to.alias === undefined ? to : { ...to, alias: plainWords(to.alias) };
}

/** The runs of one line as the copy has them: the same words with the same look, and only web addresses to go to. */
function cleanRuns(runs: readonly Run[]): Run[] {
  const out: Run[] = [];
  for (let i = 0; i < runs.length;) {
    const { href } = runs[i];
    let j = i + 1;
    while (href !== undefined && runs[j]?.href === href) j++;
    const group = runs.slice(i, j).map((r) => ({ ...r, text: r.marks?.includes('code') ? codeWords(r.text) : plainWords(r.text) }));
    i = j;
    if (href === undefined) { out.push(...group); continue; }
    const said = inlineText(runs.slice(j - group.length, j)), web = webAddress(href), wiki = wikiOf(href);
    if (web !== null) { out.push(...(said === href ? [{ ...group[0], text: web, href: web }] : group.map((r) => ({ ...r, href: web })))); continue; }
    // Its words are the address itself: only the name at its end.
    const bare = said.trim() === (wiki ?? href).trim() || (wiki !== null && said.trim() === parseWiki(wiki).file);
    const words = !bare ? null : wiki !== null ? wikiWords(wiki) : /^(?:mailto|tel):/i.test(href) ? said : /^[a-z][a-z0-9+.-]*:/i.test(href) ? NO_WORDS : nameOf(decoded(href)) || NO_WORDS;
    for (const { href: _gone, ...r } of words === null ? group : [{ ...group[0], text: words }]) out.push(r);
  }
  return out;
}

const decoded = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

/** Has [runs] only what a copy may have: every link goes to the web? */
const isClean = (runs: readonly Run[]): boolean => runs.every((r) => r.href === undefined || webAddress(r.href) === r.href);

/** Words that cannot be read as a link or a picture again, whatever is in them. */
const flat = (text: string): string => text.replace(/[[\]]+/g, ' ');

/** [runs] as one line. Should it read back as anything but clean (it does not, as far as is known), its plain words. */
function writeRuns(runs: Run[], opts: { cell?: boolean } = {}): string {
  const read = (s: string): Run[] => readInline(opts.cell ? unescapeBars(s) : s);
  let s = writeInline(runs, opts);
  // An address typed as such is written [address](address): as it was typed, where that reads the same.
  const typed = runs.reduce((t, r) => (r.href !== undefined && r.href === r.text ? t.replace(`[${r.text}](${r.text})`, () => r.text) : t), s);
  if (typed !== s && JSON.stringify(read(typed)) === JSON.stringify(read(s))) s = typed;
  return isClean(read(s)) && titleEmbedsIn(s, () => true).length === 0 ? s : flat(inlineText(runs)).replace(/\n/g, ' ');
}

/** One line of a title. */
function cleanLine(line: string, embeds: Embeds): string {
  if (line.trimStart().startsWith('|')) return cleanRow(line);
  const found = titleEmbedsIn(line, () => true);
  if (found.length === 0) {
    const runs = titleRuns(line);
    if (runs) return writeRuns(cleanRuns(runs));
    const words = plainWords(line); // (it is drawn as it is typed: nothing is behind it)
    return words === line ? line : writeRuns([{ text: words }]);
  }
  const mark = standIn(line), kept: Embed[] = [], runs: Run[] = [];
  runsAround(line, found).forEach((words, i) => {
    if (i > 0) {
      const e = asked(embeds, found[i - 1].embed);
      if (typeof e === 'string') runs.push({ text: e });
      else { kept.push(e); runs.push({ text: mark }); }
    }
    runs.push(...cleanRuns(words));
  });
  const parts = writeRuns(runs).split(mark);
  const out = parts.map((p, i) => (i === 0 ? p : `${writeEmbedLine(kept[i - 1])}${p}`)).join('');
  const read = titleEmbedsIn(out, () => true);
  if (parts.length === kept.length + 1 && read.length === kept.length && read.every((e, i) => e.embed.target === kept[i].target)) return out;
  return [flat(inlineText(runs).split(mark).join(' ')).trim(), ...kept.map(writeEmbedLine)].filter((x) => x !== '').join(' ');
}

/** A row of a table on its own in a title: it is drawn as typed. */
function cleanRow(line: string): string {
  const cells = rowCells(line).map((cell) => {
    const { lead, rest } = readMarks(cell), runs = readInline(unescapeBars(rest)), clean = cleanRuns(runs);
    return JSON.stringify(clean) === JSON.stringify(runs) ? cell : ` ${lead}${writeRuns(clean, { cell: true }).trim()} `;
  });
  return cells.every((c, i) => c === rowCells(line)[i]) ? line : `|${cells.join('|')}|`;
}

/** A Node's title, line by line as the map draws it. */
export const cleanTitle = (title: string, embeds: Embeds): string =>
  stripHidden(title).split('\n').map((line) => cleanLine(line, embeds)).join('\n');

/** A name or a few words that hold no picture: of a boundary, a line, a Sprint. */
export const cleanWords = (text: string): string => cleanTitle(text, (e) => e.alias ?? wikiWords(e.target));

/** What a line was read from that its writing asks for again: its indent and marker, and none of its words. */
const lookOf = (b: Block): Block['src'] => {
  if (!b.src) return undefined;
  const { depth, indent, head, box, style, ord, level } = b.src;
  return { raw: '', key: '', depth, indent, head, box, style, ord, level };
};

function cleanBlock(b: Block, embeds: Embeds): Block {
  const src = lookOf(b);
  switch (b.type) {
    case 'blank': return { type: 'blank' };
    case 'paragraph': return { type: 'paragraph', depth: b.depth, content: cleanRuns(b.content), src };
    case 'heading': return { type: 'heading', level: b.level, content: cleanRuns(b.content), src };
    case 'item': return { type: 'item', style: b.style, depth: b.depth, ...(b.checked === undefined ? {} : { checked: b.checked }), ...(b.wip ? { wip: true as const } : {}), content: cleanRuns(b.content), src };
    case 'table': return { type: 'table', align: b.align, rows: b.rows.map((r) => r.map(cleanRuns)), ...(b.fill ? { fill: b.fill } : {}), ...(b.widths ? { widths: b.widths } : {}), ...(b.heights ? { heights: b.heights } : {}) };
    // (The word after ``` is not shown; one word can only be the language.)
    case 'code': return { type: 'code', lang: /^[\w+#.-]{1,20}$/.test(b.lang) ? b.lang : '', text: codeWords(b.text) };
    case 'embed': {
      const e = asked(embeds, { target: b.target, alias: b.alias, width: b.width, height: b.height, crop: b.crop });
      return typeof e === 'string' ? { type: 'paragraph', depth: b.depth, content: [{ text: e }], src } : { type: 'embed', depth: b.depth, ...e, src };
    }
  }
}

/** May [doc] go out as it reads: clean lines, and no picture or file but [known]? */
const isCleanDoc = (doc: MdDoc, known: ReadonlySet<string>): boolean => doc.blocks.every((b) => {
  if (b.type === 'embed') return known.has(b.target);
  if (b.type === 'table') return b.rows.every((r) => r.every(isClean));
  return !('content' in b) || isClean(b.content);
});

/** The text of a note, as its box draws it. */
export function cleanNote(text: string, embeds: Embeds): string {
  const known = new Set<string>();
  const seen: Embeds = (e) => { const to = embeds(e); if (typeof to !== 'string') known.add(to.target); return to; };
  const blocks = readMarkdown(stripHidden(text)).blocks.map((b) => cleanBlock(b, seen));
  const out = writeMarkdown({ blocks }, { fresh: true });
  if (isCleanDoc(readMarkdown(out), known)) return out;
  // (Not known to happen: words that read as a link again once they are written.) Each line as its plain words.
  return out.split('\n').map((line) => (known.has(parseEmbedLine(line)?.target ?? '') ? line : flat(line))).join('\n');
}
