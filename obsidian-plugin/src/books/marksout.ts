// A book's highlights on their way to a space (docs/design/read-highlights.md §2): each with its words as the page has
// them and the place a link back leads to. A chapter is drawn aside for that, so it need not be the one on the screen.
// Needs no Obsidian.

import { drawChapter } from './draw';
import type { Book } from './epub';
import { type Shown, byChapter } from './markacts';
import { linesOf, shareOf } from './quote';
import { rangeBetween } from './spots';
import type { MarkQuote, MarkedQuotes } from './spot';

/** What the app gives for this. */
export interface SpaceWords {
  /** One highlight, as a note's text. */
  one(mark: MarkQuote): string;
  /** All of them, as one note's text. */
  all(book: MarkedQuotes): string;
  /** Makes a note box of it on the space. */
  put(words: string): void;
}

export interface MarksOut {
  /** What a drag of [shown] carries; null when its words are not found (there is no place to lead back to). */
  drag(shown: Shown): string | null;
  /** Puts all of [list] on the space. */
  all(list: Shown[]): void;
}

export function marksOut(book: Book, doc: () => Document, nameOf: (chapter: number) => string, space: SpaceWords): MarksOut {
  /** Reads the highlights, drawing each chapter once; null: it is damaged. */
  const reader = (): ((shown: Shown) => MarkQuote) => {
    const pages = new Map<number, HTMLElement | null>();
    // (A document of its own: what is drawn in it loads nothing. A picture the reader shows must be a picture here too:
    // one that is not there is drawn as its words, which a link's place would count.)
    const aside = doc().implementation.createHTMLDocument('');
    const pageOf = (chapter: number): HTMLElement | null => {
      let page = pages.get(chapter);
      if (page === undefined) {
        try { page = drawChapter(aside, book.chapter(chapter), { picture: (path) => (book.picture(path) ? 'blob:aside' : null), follow: () => {} }); } catch { page = null; }
        pages.set(chapter, page);
      }
      return page;
    };
    return (shown) => {
      const at = shown.place, page = at && pageOf(at.chapter), range = page && at && rangeBetween(page, at.from, at.to);
      let lines = range ? linesOf(range) : [];
      // (Not found, or words the book hides: as they were written down.)
      if (lines.length === 0) lines = shown.mark.text.split('\n').map((l) => l.trim()).filter((l) => l !== '');
      return {
        lines, colour: shown.colour, note: shown.note, title: book.title, name: at ? nameOf(at.chapter) : '',
        spot: at && page && range ? { chapter: book.chapters[at.chapter].path, at: shareOf(page, range.startContainer, range.startOffset) } : null,
      };
    };
  };
  return {
    drag(shown) {
      const mark = reader()(shown);
      return mark.spot ? space.one(mark) : null;
    },
    all(list) {
      const read = reader();
      space.put(space.all({
        title: book.title,
        groups: byChapter(list, nameOf).map((g) => ({ name: g.name, marks: g.marks.map(read) })),
      }));
    },
  };
}
