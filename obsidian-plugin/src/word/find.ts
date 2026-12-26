// Find in a Word file: where the words are in its lines. The viewer gives the lines of the page. Only calculates.

export interface LineMatch { line: number; from: number; to: number }

const fold = (line: string): string => {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i], low = c.toLowerCase();
    out += /\s/.test(c) ? ' ' : low.length === 1 ? low : c;
  }
  return out;
};

/** Where [query] (from books/find.ts foldQuery) is in [lines], at most [limit] times. */
export function findMatches(lines: string[], query: string, limit: number): LineMatch[] {
  const out: LineMatch[] = [];
  if (query === '') return out;
  for (let line = 0; line < lines.length && out.length < limit; line++) {
    const text = fold(lines[line]);
    for (let i = text.indexOf(query); i >= 0 && out.length < limit; i = text.indexOf(query, i + query.length)) out.push({ line, from: i, to: i + query.length });
  }
  return out;
}
