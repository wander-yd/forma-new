// What the small bar beside selected words does (design highlight-colours.md, H2), and Ctrl+Alt+H: the highlight in a
// colour, clearing the formatting, which colour the words have, which colour was used last, and when the bar shows.
// No DOM: the bar itself is note/select-bar.ts.

import { Command, EditorState, TextSelection } from 'prosemirror-state';
import { Mark, MarkType } from 'prosemirror-model';
import { Fill, isFill } from '../fill';
import { hlOf } from '../syntax/highlight';
import { marks } from './schema';

const LAST_KEY = 'forma-highlight';

/** The colour the highlight button applies: the one picked last on this device, null before any. */
export function lastHighlight(): Fill | null {
  try {
    const v = localStorage.getItem(LAST_KEY);
    return v !== null && isFill(v) ? v : null;
  } catch {
    return null;
  }
}

export function rememberHighlight(f: Fill): void {
  if (!isFill(f)) return;
  try {
    localStorage.setItem(LAST_KEY, f);
  } catch {
    // no storage: the button keeps using yellow
  }
}

/** The highlight mark in [set], if any. */
const highlightIn = (set: readonly Mark[]): Mark | undefined => set.find((m) => m.type === marks.highlight);

/** The marks at the caret (what the next typed letter gets). */
const caretMarks = (state: EditorState): readonly Mark[] => state.storedMarks ?? state.selection.$from.marks();

/** The highlight of each piece of text in the selection (undefined for a piece with none); one entry for a caret. */
function highlightsOf(state: EditorState): (Mark | undefined)[] {
  const { empty, ranges } = state.selection;
  if (empty) return [highlightIn(caretMarks(state))];
  const found: (Mark | undefined)[] = [];
  for (const r of ranges) {
    state.doc.nodesBetween(r.$from.pos, r.$to.pos, (n) => {
      if (n.isText) found.push(highlightIn(n.marks));
    });
  }
  return found;
}

/** Colours the selected words (a caret: the words typed next); null takes every highlight off. */
export function setHighlight(colour: Fill | null): Command {
  return (state, dispatch) => {
    const { empty, ranges } = state.selection;
    if (dispatch) {
      const tr = state.tr;
      if (colour === null) {
        if (empty) tr.removeStoredMark(marks.highlight);
        else for (const r of ranges) tr.removeMark(r.$from.pos, r.$to.pos, marks.highlight);
      } else {
        // yellow is the plain highlight (==words==); another colour replaces whatever colour the words had.
        const mark = marks.highlight.create({ hl: hlOf(colour) ?? null });
        if (empty) tr.addStoredMark(mark);
        else for (const r of ranges) tr.addMark(r.$from.pos, r.$to.pos, mark);
      }
      dispatch(tr);
    }
    return true;
  };
}

/** 🖍 and Ctrl+Alt+H: the colour [colour] on the words, or off when they are all highlighted already (any colour). */
export function highlightButton(colour: Fill): Command {
  return (state, dispatch, view) => {
    const found = highlightsOf(state);
    const on = found.length > 0 && found.every((m) => m !== undefined);
    return setHighlight(on ? null : colour)(state, dispatch, view);
  };
}

/** Ctrl+Alt+H: the colour used last (yellow before any), as the button does. */
export const highlightLast: Command = (state, dispatch, view) => highlightButton(lastHighlight() ?? 'yellow')(state, dispatch, view);

/** The highlight all the selected words share, as the note keeps it: a palette name ('yellow' for the plain highlight) or a pasted "#rrggbb"; null for none or several. */
export function highlightValueAt(state: EditorState): string | null {
  const found = highlightsOf(state);
  if (!found.length || found.some((m) => m === undefined)) return null;
  const first = (found[0]!.attrs.hl as string | null) ?? 'yellow';
  return found.every((m) => ((m!.attrs.hl as string | null) ?? 'yellow') === first) ? first : null;
}

/** The palette colour all the selected words share ('yellow' for the plain highlight), null for none, several, or a pasted colour. */
export function highlightColourAt(state: EditorState): Fill | null {
  const v = highlightValueAt(state);
  return v !== null && isFill(v) ? v : null;
}

/** The marks "Clear formatting" takes off: not links, which are not formatting. */
const FORMATS: MarkType[] = [marks.bold, marks.italic, marks.strike, marks.underline, marks.highlight, marks.code];

/** A✕: bold, italic, strike, underline, highlight (any colour) and code come off the selected words. */
export const clearFormat: Command = (state, dispatch) => {
  const { empty, ranges } = state.selection;
  if (dispatch) {
    const tr = state.tr;
    if (empty) tr.setStoredMarks(caretMarks(state).filter((m) => !FORMATS.includes(m.type)));
    else for (const r of ranges) for (const type of FORMATS) tr.removeMark(r.$from.pos, r.$to.pos, type);
    dispatch(tr);
  }
  return true;
};

/** Does the bar show for this selection? Selected words, not a caret, cells, a picture or code. */
export function barWanted(state: EditorState): boolean {
  const s = state.selection;
  if (!(s instanceof TextSelection) || s.empty) return false;
  return !s.$from.parent.type.spec.code && !s.$to.parent.type.spec.code;
}
