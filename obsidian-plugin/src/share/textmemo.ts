// The cleaned texts of the copy before, by text (docs/design/edit-together.md §4, ET1): while people edit together a clean
// copy is made after every edit, and nearly all of its time is reading and writing Markdown that did not change. What a
// text is cleaned to hangs on that text alone, unless there is a picture or a file in it: that one is made each time, for
// the vault is asked. A text the last copy did not have is forgotten. Only calculates.

import { type Embeds, cleanNote, cleanTitle } from './text';

/** What one way of reading a text gave, for the texts of this copy and of the one before. */
class Results<T> {
  private last = new Map<string, T>();
  private now = new Map<string, T>();
  next(): void { this.last = this.now; this.now = new Map(); }
  get(text: string): T | undefined {
    let had = this.now.get(text);
    if (had === undefined && (had = this.last.get(text)) !== undefined) this.now.set(text, had);
    return had;
  }
  set(text: string, made: T): void { this.now.set(text, made); }
}

export class TextMemo {
  private readonly notes = new Results<string>();
  private readonly titles = new Results<string>();
  private readonly counts = new Results<number>();
  /** How many texts were read so far (the tests). */
  read = 0;

  /** A new copy is being made. */
  begin(): void { this.notes.next(); this.titles.next(); this.counts.next(); }

  note(text: string, embeds: Embeds): string { return this.clean(this.notes, text, embeds, cleanNote); }
  title(text: string, embeds: Embeds): string { return this.clean(this.titles, text, embeds, cleanTitle); }
  /** What [count] says of [text] (the links in it). */
  links(text: string, count: (text: string) => number): number {
    let n = this.counts.get(text);
    if (n === undefined) this.counts.set(text, n = count(text));
    return n;
  }

  private clean(of: Results<string>, text: string, embeds: Embeds, make: (text: string, embeds: Embeds) => string): string {
    const had = of.get(text);
    if (had !== undefined) return had;
    this.read++;
    let asked = false;
    const made = make(text, (e) => { asked = true; return embeds(e); });
    if (!asked) of.set(text, made);
    return made;
  }
}
