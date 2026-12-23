// A Node's title on a card (refactor step 6): the words every list shows (note/words.ts), with their bold, italic,
// strike-through, highlight, underline, code and links, drawn as a note box draws them (note/html.ts). A title with none
// of these is plain text. Pictures and files stay as in the plain words: a card shows no card of them.
import { lineKids } from '../note/html';
import { toDom } from '../note/htree';
import { titleWords } from '../note/words';

/**
 * Writes the title [written] into [el] ("Untitled" when it says nothing). [oneLine]: its lines read as one. The text of
 * [el] is the plain words either way (drag ghosts and labels read it). A link here has a class of its own, not a note's:
 * the map's gestures do not open it, only the card it is on does ([cardLink]).
 */
export function drawTitle(el: HTMLElement, written: string, oneLine = false): void {
  let runs = titleWords(written);
  if (oneLine) runs = runs.map((r) => ({ ...r, text: r.text.replace(/\n/g, ' ') }));
  if (!runs.some((r) => r.marks?.length || r.href !== undefined)) {
    el.textContent = runs.map((r) => r.text).join('') || 'Untitled';
    return;
  }
  // One element around it all: a title cut at two lines is a box, which would give each bold word a line of its own.
  const all = toDom({ tag: 'span', attrs: { class: 'fm-rich' }, kids: lineKids(runs) }, el.ownerDocument) as HTMLElement;
  // A line break stays a line break in the text, as in a plain title (the element it is in keeps it).
  for (const br of Array.from(all.querySelectorAll('br'))) br.replaceWith('\n');
  for (const a of Array.from(all.querySelectorAll('a'))) a.className = a.classList.contains('fn-wiki') ? 'fm-link fm-wiki' : 'fm-link';
  el.replaceChildren(all);
}

/**
 * The link a plain press or click on a card is on, or null: with Ctrl, Cmd or Shift it picks the card, as anywhere.
 * Asked at the press too: a press that can carry the card takes the pointer, and the click then lands on the card.
 */
export function cardLink(e: MouseEvent): string | null {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return null;
  return (e.target as Element).closest('a.fm-link')?.getAttribute('data-href') ?? null;
}
