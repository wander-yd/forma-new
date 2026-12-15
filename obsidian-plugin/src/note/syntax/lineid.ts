// The id of a line of a note, so a link can point at the line (design 2026-12-15, docs/design/internal-links.md,
// "Second step"). It is Obsidian's block id: a space, "^" and the id at the very end of the line ("Book the flight ^k3x9ab").
// Obsidian reads the same, so a link [[Trip.forma#^k3x9ab|Book the flight]] works from an Obsidian note too.
//
// Plain strings only. A line nobody linked to has none, and its bytes stay as they were.

/** What an id may be: letters, digits and "-" (Obsidian's rule), 4 to 32 of them, after a space, at the end of the line. */
const TAIL = / \^([A-Za-z0-9-]{4,32})$/;

/** How long the ids Forma makes are. */
export const LINE_ID_LENGTH = 6;

/** A line apart from its id: the text without " ^id", and the id (null when it has none). */
export function splitLineId(line: string): { text: string; lid: string | null } {
  const m = TAIL.exec(line);
  return m ? { text: line.slice(0, m.index).replace(/\s+$/, ''), lid: m[1] } : { text: line, lid: null };
}

/** [text] and [lid] as one line (the text alone when there is no id). */
export const withLineId = (text: string, lid: string | null | undefined): string => (lid ? `${text.replace(/\s+$/, '')} ^${lid}` : text);

/** Is [id] the id of a line (not a node's long id)? Node ids are 26 characters, line ids at most 32 but Forma's are 6. */
export const isLineId = (id: string): boolean => /^[A-Za-z0-9-]{4,32}$/.test(id) && id.length !== 26;

/** A text with the id taken off the end of every line (a copy of a note carries no ids: they would be there twice). */
export function stripLineIds(text: string): string {
  if (!text.includes(' ^')) return text;
  return text.split('\n').map((l) => splitLineId(l).text === l ? l : splitLineId(l).text).join('\n');
}

/** A text with the ids in [gone] taken off the lines that end with one (the rest of the lines keep theirs). */
export function stripLineIdsIn(text: string, gone: Set<string>): string {
  if (gone.size === 0 || !text.includes(' ^')) return text;
  return text.split('\n').map((l) => {
    const { text: t, lid } = splitLineId(l);
    return lid && gone.has(lid) ? t : l;
  }).join('\n');
}

/** The ids at the end of the lines of [text], in order. */
export function lineIdsOf(text: string): string[] {
  if (!text.includes(' ^')) return [];
  const out: string[] = [];
  for (const l of text.split('\n')) {
    const { lid } = splitLineId(l);
    if (lid) out.push(lid);
  }
  return out;
}

/** A new id that is none of [taken] (and is added to it). [make]: the random text of a length (core/ids.ts randomId). */
export function newLineId(taken: Set<string>, make: (length: number) => string): string {
  for (;;) {
    const id = make(LINE_ID_LENGTH);
    if (!taken.has(id)) { taken.add(id); return id; }
  }
}
