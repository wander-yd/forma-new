// The search copy of a Forma space: a read-only Markdown outline of it, so Obsidian's own search and tag pane reach the
// words and the tags inside a .forma file (Obsidian only reads .md). Only calculates: no page, no Obsidian. Decision
// 2026-12-16 (docs/decisions.md), research docs/research/architecture-routes.md section 4.

import type { RawTopic } from '../xmind';
import { writeLink } from '../note/syntax/link';
import { type EntryAt, type SearchEntry, entriesAt } from './entries';
import { syncOriginal } from '../store/saves';
import { inFolder } from './folder';

export { COPY_FOLDER, inFolder } from './folder';

const FORMA = /\.forma$/;

/** Is [path] a Forma file that gets a copy? (A conflict copy of a map, Syncthing's or Forma's, and a file inside the copy folder do not.) */
export function hasCopy(folder: string, path: string): boolean {
  return FORMA.test(path) && !inFolder(folder, path) && syncOriginal(path) === null && !/ \(conflict \d{4}-\d{2}-\d{2} \d{4}\)( \d+)?\.forma$/.test(path);
}

/** Where the copy of the Forma file [source] is: the same path under the copy folder, with .md ("Plans/Trip.forma" -> "Forma search copies/Plans/Trip.md"). */
export function copyPathOf(folder: string, source: string): string {
  return `${folder}/${source.replace(FORMA, '')}.md`;
}

/** The Forma file a copy at [copy] is of (null for anything else in the folder). */
export function sourceOfCopy(folder: string, copy: string): string | null {
  if (!copy.startsWith(`${folder}/`) || !copy.endsWith('.md')) return null;
  return `${copy.slice(folder.length + 1, -3)}.forma`;
}

/** The copy a Syncthing conflict copy in the folder belongs to ("a/Trip.sync-conflict-20261215-131200-ABC.md" -> "a/Trip.md"); null when [path] is not one. */
export function conflictOfCopy(folder: string, path: string): string | null {
  return path.startsWith(`${folder}/`) ? syncOriginal(path) : null;
}

/**
 * A line of words that Obsidian cannot read as a tag, a link, a code block, a comment or a formula: a #word (after a space
 * or a mark), "[", a backtick, %% and $$ are written with a backslash, so one odd line cannot change how the lines
 * below it are read. Searching for the same words still finds them.
 */
function safe(line: string): string {
  return line
    .replace(/(^|[^\p{L}\p{N}_#])#(?=[^\s#])/gu, '$1\\#')
    .replace(/[[`]/g, '\\$&')
    .replace(/%%/g, '\\%%')
    .replace(/\$\$/g, '\\$$$$')
    .replace(/^(\s*)~~~/, '$1\\~~~')
    .replace(/^(\s*)([-=])(?=\2{2,}\s*$)/, '$1\\$2') // a line of --- or === would make the words above it a heading
    .replace(/\s+$/, '');
}

/** The line every copy has near its top: how a copy is told from a file someone else put in the folder. */
const MARK = '> Search copy of ';

/** Is [text] a search copy this code wrote? (Only those are ever removed from the copy folder.) */
export const isCopyText = (text: string): boolean => text.split('\n', 4).some((l) => l.startsWith(MARK));

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1).replace(FORMA, '');

/** The words of a link back: no brackets, no line breaks, never empty (not shortened: the whole title is searchable). */
const wordsOfLink = (title: string): string => title.replace(/[[\]]+/g, ' ').replace(/\s+/g, ' ').trim();

/** One entry as lines: the Node (a link to it) with its tags, then its words, indented below its parent. */
function linesOf(source: string, e: EntryAt): string[] {
  const indent = '  '.repeat(e.depth);
  const tags = e.tags.map((t) => ` #${t}`).join('');
  const target = `${source}#^${e.id}`;
  const words = e.bare ? '' : wordsOfLink(e.title);
  const link = e.bare ? writeLink(target, '·') : writeLink(target, words === '' ? 'Note' : words);
  const out = [`${indent}- ${link}${tags}`];
  const text = e.text.split('\n').map((l) => l.trimEnd()).filter((l) => l !== '');
  if (text.length > 0 && text[0] === e.title) text.shift(); // a note box's first line is already its title
  for (const l of text) out.push(`${indent}  ${safe(l)}`);
  return out;
}

/** A connector as a line: its words (a link to the Node it starts at, as a link knows no connector), then what it is between. */
function connectorLine(source: string, e: SearchEntry): string {
  return `- ${writeLink(`${source}#^${e.near}`, wordsOfLink(e.title) || 'Connector')} (${safe(e.between!.replace(/[\[\]]+/g, ' '))})`;
}

/**
 * The search copy of the space whose first sheet has [root], read from the Forma file at [source]: its name, a line
 * saying what it is, then one line per Node and note box (a link back, then its tags as #tags), the words below it; then
 * one line per connector with words ([connectors]: entries.ts lineEntries).
 */
export function copyMarkdown(source: string, root: RawTopic, connectors: readonly SearchEntry[] = []): string {
  const lines = [
    `# ${wordsOfLink(nameOf(source)) || 'Forma space'}`,
    `${MARK}${writeLink(source, source)}. Read only: Forma writes it again when the space is saved, and words changed here are lost.`,
    '',
  ];
  for (const e of entriesAt(root)) lines.push(...linesOf(source, e));
  for (const e of connectors) lines.push(connectorLine(source, e));
  return `${lines.join('\n')}\n`;
}
