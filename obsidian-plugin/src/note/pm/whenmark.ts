// The day and hour typed in words in the first line of the quick capture text (src/whenwords.ts, todoist-style.md TD1,
// TD2): the words get a ground (a decoration, the text is not changed), and a tap on them makes them plain words again. Only what was
// typed by hand is read: what was pasted or dropped, and what was tapped back, is kept as plain stretches that move with
// the text.

import type { Node } from 'prosemirror-model';
import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import { marks, nodes } from './schema';
import { type Clock, type ReadWhen, type Words, cutOf, readWhen, repeats } from '../../whenwords';

export interface TitleWhen {
  when: ReadWhen['when'];
  /** The hour typed, for the Daywheel; null when none was. */
  hour: ReadWhen['hour'];
  /** Where the words are in the document. */
  words: Words;
  /** What leaves the text when it is saved; null when the words stay ("周五前": a deadline). */
  cut: Words | null;
  /** The words are an hour and name no day ("3pm"). */
  alone: boolean;
}

/** The line that becomes the title: the first block with words, when it is a line of words (no picture, table or code). */
function titleLine(doc: Node): { text: string; from: number } | null {
  let pos = 0;
  for (let i = 0; i < doc.childCount; i++) {
    const block = doc.child(i);
    if (block.type !== nodes.paragraph && block.type !== nodes.heading && block.type !== nodes.item) return null;
    let text = block.textBetween(0, block.content.size, undefined, '\n');
    if (text.trim() === '') { pos += block.nodeSize; continue; }
    // Words in `code` or in a link are not read.
    block.forEach((child, at) => {
      if (child.isText && child.marks.some((m) => m.type === marks.code || m.type === marks.link)) text = text.slice(0, at) + '\u0001'.repeat(child.nodeSize) + text.slice(at + child.nodeSize);
    });
    return { text: text.split('\n')[0], from: pos + 1 };
  }
  return null;
}

/** The words of [doc] between [from] and [to], block by block (a stretch never takes in the end of a line). */
function textIn(doc: Node, from: number, to: number): Words[] {
  const out: Words[] = [];
  doc.nodesBetween(from, to, (block, pos) => {
    if (!block.isTextblock) return true;
    const part = { from: Math.max(from, pos + 1), to: Math.min(to, pos + 1 + block.content.size) };
    if (part.to > part.from) out.push(part);
    return false;
  });
  return out;
}

/** The stretches [tr] put in. */
function inserted(tr: Transaction): Words[] {
  const out: Words[] = [];
  tr.mapping.maps.forEach((map, i) => map.forEach((_a, _b, from, to) => {
    const rest = tr.mapping.slice(i + 1);
    const at = { from: rest.map(from, 1), to: rest.map(to, -1) };
    if (at.to > at.from) out.push(...textIn(tr.doc, at.from, at.to));
  }));
  return out;
}

const key = new PluginKey<Words[]>('formaWhen');

/**
 * The words of a day in the title line. [today] tells the day; [changed]: they were tapped back to plain words.
 * [plain]: the stretches not to read from the start (a draft's). [shared]: from here on the text came with the panel
 * and is not read either.
 */
export class WhenWords {
  readonly plugin: Plugin<Words[]>;

  /** The day and the clock when the title line last changed: what is shown is what is saved, also when the hour passes meanwhile. */
  private moment: { today: string; clock: Clock };

  constructor(today: () => string, clock: () => Clock, changed: () => void, plain: Words[] = [], shared?: number) {
    const sample = (): { today: string; clock: Clock } => ({ today: today(), clock: clock() });
    this.moment = sample();
    let view: EditorView | null = null;
    // While an input method or a phone keyboard is building a word, the ground is left as it was: drawing it anew
    // around that word can end the composing.
    let drawn = DecorationSet.empty;
    // Redo brings back a paste with no word that it was one: in a text that had one, what history puts back is not read.
    let pasted = plain.length > 0 || shared !== undefined;
    this.plugin = new Plugin<Words[]>({
      key,
      state: {
        init: (_, state) => (shared === undefined ? plain : [...plain, ...textIn(state.doc, shared, state.doc.content.size)]),
        apply: (tr, old) => {
          // Only the title's own changes: an hour that passes while the note is typed does not move the day.
          if (tr.docChanged && titleLine(tr.doc)?.text !== titleLine(tr.before)?.text) this.moment = sample();
          let next = tr.docChanged ? old.map((p) => ({ from: tr.mapping.map(p.from, 1), to: tr.mapping.map(p.to, -1) })).filter((p) => p.to > p.from) : old;
          if (tr.docChanged) {
            drawn = drawn.map(tr.mapping, tr.doc);
            const paste = !!tr.getMeta('paste') || tr.getMeta('uiEvent') === 'paste' || tr.getMeta('uiEvent') === 'drop';
            pasted ||= paste;
            if (paste || (pasted && tr.getMeta('history$'))) next = [...next, ...inserted(tr)];
          }
          const back = tr.getMeta(key) as Words | undefined;
          return back ? [...next, back] : next;
        },
      },
      view: (v) => {
        view = v;
        // A composing that ends with no change of the text still draws the ground.
        const done = (): void => { v.dom.ownerDocument.defaultView?.setTimeout(() => { if (!v.isDestroyed) v.dispatch(v.state.tr); }, 30); };
        v.dom.addEventListener('compositionend', done);
        return { destroy: () => { v.dom.removeEventListener('compositionend', done); view = null; } };
      },
      props: {
        decorations: (state) => {
          if (view?.composing) return drawn;
          const found = this.read(state);
          drawn = found ? DecorationSet.create(state.doc, [Decoration.inline(found.words.from, found.words.to, { class: 'forma-when-word' })]) : DecorationSet.empty;
          return drawn;
        },
        handleClick: (v, _pos, event) => {
          if (!(event.target as Element | null)?.closest?.('.forma-when-word')) return false;
          this.dismiss(v);
          changed();
          return false; // the caret still goes where the tap was
        },
      },
    });
  }

  /** The day the title line of [state] says, or null. */
  read(state: EditorState): TitleWhen | null {
    const line = titleLine(state.doc);
    if (!line) return null;
    const plain = this.plain(state).map((p) => ({ from: p.from - line.from, to: p.to - line.from }));
    const found = readWhen(line.text, this.moment.today, plain, this.moment.clock);
    if (!found) return null;
    const inDoc = (w: Words): Words => ({ from: w.from + line.from, to: w.to + line.from });
    // (The "x" is a name: words with none are no task.)
    const alone = !!found.hour && !readWhen(`x ${line.text.slice(found.words.from, found.words.to)}`, this.moment.today);
    return { when: found.when, hour: found.hour, words: inDoc(found.words), cut: found.keep ? null : inDoc(cutOf(line.text, found.words)), alone };
  }

  /** Does the title line ask for something again and again ("每周五")? */
  repeating(state: EditorState): boolean {
    const line = titleLine(state.doc);
    return !!line && repeats(line.text);
  }

  /** The words are only words from now on. */
  dismiss(view: EditorView): void {
    const found = this.read(view.state);
    if (found) view.dispatch(view.state.tr.setMeta(key, found.words));
  }

  /** The stretches that are not read, to keep with a draft. */
  plain(state: EditorState): Words[] {
    return key.getState(state) ?? [];
  }
}
