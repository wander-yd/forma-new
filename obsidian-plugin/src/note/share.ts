// What a copy puts on the clipboard as plain text, to share: the words as the box shows them, without the symbols the
// note is stored with (backslash escapes, <br>, ** and ==, <u> tags, the comment markers of cell colours and sizes).
// List markers, check boxes, code blocks and picture or file lines stay; a table is one line a row, cells split by tabs.
// A paste back into Forma takes the stored text instead: from the copy's HTML (tohtml.ts withOwnText) or from here.

import { Block, Run, headFor, numberItems, readInline, readMarkdown } from './markdown';
import { stripCropMarks } from './syntax/crop';
import { writeEmbedLine } from './syntax/embed';

const WEB = /^(https?|mailto):/i;

/** Runs as words: a link to a web address other than its own words has the address after them. */
function words(runs: Run[]): string {
  let out = '';
  for (let i = 0; i < runs.length; i++) {
    const href = runs[i].href;
    let text = runs[i].text;
    while (href !== undefined && runs[i + 1]?.href === href) text += runs[++i].text;
    out += runs[i].marks?.includes('code') ? text : stripCropMarks(text); // (no hidden marks in words for other apps)
    if (href !== undefined && WEB.test(href) && href !== text && href !== `mailto:${text}`) out += ` (${href})`;
  }
  return out;
}

/** Words of one line (a few words of a note, a Node's title). */
export function shareInline(markdown: string): string {
  return words(readInline(markdown));
}

/** A note's text (or part of it) as words. */
export function shareText(markdown: string): string {
  const { blocks } = readMarkdown(markdown);
  const nums = numberItems(blocks);
  const line = (b: Block, i: number): string => {
    const pad = 'depth' in b ? '\t'.repeat(b.depth) : '';
    switch (b.type) {
      case 'blank': return '';
      case 'paragraph': return pad + words(b.content).replace(/\n/g, `\n${pad}`);
      case 'heading': return words(b.content);
      case 'item': {
        const box = b.checked === undefined ? '' : b.checked ? '[x] ' : b.wip ? '[/] ' : '[ ] ';
        return pad + headFor(blocks, i, nums[i]) + box + words(b.content);
      }
      case 'table': return b.rows.map((r) => r.map((c) => words(c).replace(/\n/g, ' ')).join('\t')).join('\n');
      case 'code': return b.src!.raw; // a code block goes as written, fences and all
      case 'embed': return pad + writeEmbedLine({ ...b, crop: undefined });
    }
  };
  return blocks.map(line).join('\n');
}

/** A Node's title as words: one line, but a table Node keeps its rows. */
export function shareTitle(title: string): string {
  if (title.includes('\n') && readMarkdown(title).blocks.some((b) => b.type === 'table')) return shareText(title);
  return shareInline(title.replace(/\n/g, ' '));
}

/** The last copy made here: what went out as plain text, and what Forma had written. */
let last: { shared: string; written: string } | null = null;

export function rememberCopy(shared: string, written: string): void {
  last = { shared, written };
}

/** Another copy took the clipboard: the last one is no longer asked about. */
export function forgetCopy(): void {
  last = null;
}

/** What Forma had written when [text] is its last copy's plain text (a paste that gets no HTML), else null. */
export function exactCopy(text: string): string | null {
  return last && text.replace(/\r\n?/g, '\n') === last.shared ? last.written : null;
}
