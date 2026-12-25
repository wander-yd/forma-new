// "#waiting", "!1" and "[[" typed in a Node's title (design docs/design/typing-tags-priority.md, I2). The plain text box
// over a title is the field the shared watchers (src/tokenpick.ts, src/linkpick.ts) read: it listens to what is typed there. The text is read
// only when it was typed by hand (never pasted, never an undo).

import { TokenPick, type TokenField, type TokenSurface } from '../tokenpick';
import { LinkPick, type LinkSurface } from '../linkpick';
import { writeLink } from '../note/syntax/link';

export type { Picks, TokenSurface } from '../tokenpick';

/** A plain text box as the field the tokens read. */
function boxField(input: HTMLTextAreaElement): TokenField {
  return {
    read: () => (input.selectionStart === input.selectionEnd ? { text: input.value, caret: input.selectionStart } : null),
    cut: (_start, _end, out) => {
      const before = { value: input.value, caret: input.selectionStart };
      input.value = out.text;
      input.setSelectionRange(out.caret, out.caret);
      return () => {
        if (input.value !== out.text || input.selectionStart !== out.caret || input.selectionEnd !== out.caret) return false;
        input.value = before.value;
        input.setSelectionRange(before.caret, before.caret);
        return true;
      };
    },
  };
}

export class TitleTokens extends TokenPick {
  constructor(input: HTMLTextAreaElement, s: TokenSurface, signal: AbortSignal) {
    super(boxField(input), s, input.ownerDocument);
    input.addEventListener('input', (e) => {
      this.forget();
      const kind = (e as InputEvent).inputType;
      this.look(!kind || kind === 'insertText' || kind === 'insertCompositionText', !!(e as InputEvent).isComposing);
    }, { signal });
    input.addEventListener('compositionend', () => this.look(true), { signal });
    // The caret moved without a word typed: see [TokenPick.follow].
    for (const type of ['keyup', 'pointerup']) input.addEventListener(type, () => this.follow(), { signal });
    input.addEventListener('blur', () => this.hide(), { signal });
  }
}

/** What "[[" typed in a title needs: a text box gets the link written as the file keeps it, then [changed] runs. */
export class TitleLinks extends LinkPick {
  constructor(input: HTMLTextAreaElement, s: LinkSurface & { changed(): void }, signal: AbortSignal) {
    super({
      read: () => (input.selectionStart === input.selectionEnd ? { text: input.value, caret: input.selectionStart } : null),
      put: (start, end, target, text) => {
        input.setRangeText(writeLink(target, text), start, end, 'end');
        s.changed();
      },
    }, s, input.ownerDocument);
    input.addEventListener('input', (e) => {
      const kind = (e as InputEvent).inputType;
      this.look(!kind || kind === 'insertText' || kind === 'insertCompositionText', !!(e as InputEvent).isComposing);
    }, { signal });
    input.addEventListener('compositionend', () => this.look(true), { signal });
    // The caret moved without a word typed (the arrows, Home, a click): the list is for the word it left.
    for (const type of ['keyup', 'pointerup']) input.addEventListener(type, () => this.look(false), { signal });
    input.addEventListener('blur', () => this.hide(), { signal });
  }
}
