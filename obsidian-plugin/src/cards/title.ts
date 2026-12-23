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

/** How far the pointer may move between press and release and still be a click on the link (px). */
const CLICK_SLOP = 5;

/**
 * Asked at the press on a card; what it gives is asked at the click that follows: the link to open, or null. Not with
 * Ctrl, Cmd or Shift (those pick the card, as anywhere), and not when the pointer moved away: the press was called off.
 * (Asked at the press: one that can carry the card takes the pointer, and the click then lands on the card.)
 */
export function linkPress(down: MouseEvent): (click: MouseEvent) => string | null {
  const href = (down.target as Element).closest('a.fm-link')?.getAttribute('data-href') ?? null;
  const x = down.clientX, y = down.clientY;
  return (click) => (click.ctrlKey || click.metaKey || click.shiftKey || Math.hypot(click.clientX - x, click.clientY - y) > CLICK_SLOP ? null : href);
}
