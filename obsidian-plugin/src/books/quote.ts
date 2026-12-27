// The words selected on a chapter's page, as lines, and how far in the chapter they begin (spot.ts). The chapter is the
// one draw.ts made: the same book gives the same words on every device and at every size.

import { BLOCKS } from './find';

/** Not words of the book: the reading written over a word, and what the book hides. */
const skipped = (el: Element): boolean => el.localName === 'rt' || el.localName === 'rp' || el.hasAttribute('hidden');

/**
 * The words of [piece] (a copy of what is selected), a line a paragraph; the cells of a table row share one. [inPre]: the
 * piece was taken from inside a <pre> (the copy does not have it), whose lines are lines.
 */
export function quoteLines(piece: Node, inPre = false): string[] {
  const lines: string[] = [];
  let line = '';
  const end = (): void => {
    const words = line.replace(/[ \t\r\n\f]+/g, ' ').trim();
    if (words !== '') lines.push(words);
    line = '';
  };
  const walk = (node: Node, pre: boolean): void => {
    if (node.nodeType === 3) {
      const text = node.nodeValue ?? '';
      if (!pre) { line += text; return; }
      text.split('\n').forEach((part, i) => { if (i > 0) end(); line += part; });
      return;
    }
    const el = node.nodeType === 1 ? node as Element : null;
    if (el && skipped(el)) return;
    const tag = el?.localName ?? '';
    if (tag === 'br') { end(); return; }
    const cell = tag === 'td' || tag === 'th';
    const block = !cell && BLOCKS.has(tag);
    if (cell) line += ' ';
    if (block) end();
    for (const child of Array.from(node.childNodes)) walk(child, pre || tag === 'pre');
    if (block) end();
  };
  walk(piece, inPre);
  end();
  return lines;
}

/** The words selected on the chapter's [page], no further than it reaches; null when none are. */
export function selectionIn(page: HTMLElement): Range | null {
  const selection = page.ownerDocument.defaultView!.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  // (It must begin or end in the text: "select all" is of the whole window, not of words of the book.)
  if (!page.contains(selection.anchorNode) && !page.contains(selection.focusNode)) return null;
  const range = selection.getRangeAt(0).cloneRange();
  if (!page.contains(range.startContainer)) range.setStart(page, 0);
  if (!page.contains(range.endContainer)) range.setEnd(page, page.childNodes.length);
  return range;
}

/** The words of [range] on a chapter's page, a line a paragraph. */
export function linesOf(range: Range): string[] {
  const around = range.commonAncestorContainer;
  return quoteLines(range.cloneContents(), !!(around.nodeType === 1 ? around as Element : around.parentElement)?.closest('pre'));
}

/** How far into the words of [root] the first word at or after ([node], [offset]) is, 0 to 1. */
export function shareOf(root: Node, node: Node, offset: number): number {
  const all = root.textContent ?? '';
  if (all.length === 0) return 0;
  const before = root.ownerDocument!.createRange();
  before.setStart(root, 0);
  before.setEnd(node, offset);
  let i = before.toString().length;
  while (i < all.length - 1 && /\s/.test(all[i])) i++;
  // (The middle of the character, so that rounding the number never lands on the one before.)
  return Math.min(1, (i + 0.5) / all.length);
}

/** The character [share] of the way into the words of [root] that is on the page; null when there is none. */
export function rangeAt(root: Node, share: number): Range | null {
  const doc = root.ownerDocument!;
  const index = Math.floor(share * (root.textContent ?? '').length);
  const walker = doc.createTreeWalker(root, 4 /* text */);
  let seen = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.nodeValue!.length;
    if (seen + length > index) {
      const range = doc.createRange(), at = Math.max(0, index - seen);
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      // (Hidden, or a space that takes no room: the next words that show are meant.)
      if (range.getClientRects().length > 0) return range;
    }
    seen += length;
  }
  return null;
}
