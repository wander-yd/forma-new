// The one field that holds what a note knows about its lines (note/keep.ts). Kept apart from it, with no imports, so
// connectors.ts, which keep.ts asks, can see what is put away in a note.

/** On a topic whose text was a branch: what the text has no place for. */
export const KEEP_KEY = 'formaKeep';
