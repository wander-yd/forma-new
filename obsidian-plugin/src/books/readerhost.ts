// What the reader (reader.ts) asks of the app around it.

import type { OwnPlace } from './follow';
import type { MarkFinder } from './markplace';
import type { Marking } from './marktools';
import type { SpaceWords } from './marksout';
import type { Progress } from './progressfile';
import type { BookQuote } from './spot';

export interface ReaderHost {
  /** What this device keeps. */
  kept: { get(key: string): string | null; set(key: string, value: string): void };
  /** What other devices say about this book, the newest first. */
  readings(early?: (some: Progress[]) => void): Promise<Progress[]>;
  /** Where this device is in the book now, for the other devices. Also told when the book opens, in case it was not written then. */
  progress(own: OwnPlace): void;
  icon(el: HTMLElement, name: string): void;
  /** A web link of the book was pressed: say where it goes before going. */
  web(url: string): void;
  /** Words of the book as they go to a note, with a link back. Left out: they are copied and dragged as they are. */
  quote?(q: BookQuote): string;
  /** Open the file in the computer's own app. */
  elsewhere?(): void;
  /** The highlights of this book, whose words [finder] looks for. Left out: none are shown or made. */
  marking?(finder: MarkFinder): Marking;
  /** How highlights go to a space. Left out: they stay in the book. */
  space?: SpaceWords;
  now(): number;
}
