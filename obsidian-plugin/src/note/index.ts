// The note core: what a note is (model), note text into a tree (parse), a
// tree back into note text (write), the line each topic came from (source),
// the note <-> map actions (convert), and the note's text read as Markdown with formatting (markdown). Tests:
// note.test.ts, outline.test.ts, note/markdown.test.ts.

export { NOTE_FLAG, drawnAsNote, isNoteAt, isNoteBox, madeFromNote, noteOf, noteText, setNote, setNoteText, takesNodeNote, textToNote } from './model';
export { hasStructure, textToMap, textToTree, withRoot } from './parse';
export { branchLines, branchText, treeToOutline } from './write';
export { canShowNumbers, numberLabels, setNumbers, showsNumbers } from './numbers';
export { KEEP_KEY, foldedIds, keptOf, keptProgress, restoreKept, waitingCount } from './keep';
export type { Kept, KeptLine } from './keep';
export { SRC_KEY, srcOf } from './source';
export { CHECK_GLYPH, checkOf, titleRuns } from './titletext';
export type { Check } from './titletext';
export type { LineSrc } from './source';
export {
  SPLIT_MAP_OFFSET, canTurnIntoMap, canTurnIntoNote, canTurnIntoTopic, noteHasStructure, pasteIntoNote,
  turnIntoMap, turnIntoNote, turnIntoTopic, canTurnIntoBoard, turnIntoBoard, canSplitBoard, splitBoard,
} from './convert';
export { keptTitles, lineStatuses } from './linemarks';
export { noteActions } from './actions';
export type { NoteAction } from './actions';
export { inlineText, numberItems, plainText, readInline, readMarkdown, writeInline, writeMarkdown } from './markdown';
export type { Align, Block, Mark, MdDoc, Run } from './markdown';
