// The check that a redraw which keeps what it can leaves the page exactly as a full draw would make it (I1,
// docs/design/incremental-redraw.md section 8). Drawing (space/render.ts) runs it only when a test asks: an element on
// the page is compared with one built fresh for the same box, written out the same way whatever order its attributes
// were set in.

/** What the check reads of an element: real DOM, or the tests' stand-in page. */
export interface CheckedElement {
  readonly tagName?: string;
  readonly tag?: string;
  readonly attributes?: ArrayLike<{ name: string; value: string }>;
  readonly childNodes?: ArrayLike<CheckedNode>;
  readonly children?: ArrayLike<CheckedElement>;
  readonly textContent?: string | null;
}
type CheckedNode = CheckedElement & { nodeType?: number };

/**
 * [el] written out with its attributes sorted (the data and style attributes are attributes too), its text and its
 * children in order: two elements that draw the same thing give the same string.
 */
export function canon(el: CheckedElement): string {
  const attrs = Array.from(el.attributes ?? []).map((a) => `${a.name}=${JSON.stringify(a.value)}`).sort().join(' ');
  const nodes: ArrayLike<CheckedNode> = el.childNodes ?? el.children ?? [];
  let inside = '';
  let elements = 0;
  for (const n of Array.from(nodes)) {
    if (n.nodeType === 3) inside += JSON.stringify(n.textContent ?? '');
    else if (n.nodeType === undefined || n.nodeType === 1) { inside += canon(n); elements++; }
  }
  // The stand-in page keeps the text apart from the children.
  if (el.childNodes === undefined && elements === 0 && el.textContent) inside = JSON.stringify(el.textContent);
  return `<${el.tagName ?? el.tag ?? '?'} ${attrs}>${inside}</>`;
}

/** Where two written-out elements first differ, a little before and after, for a report a person can read. */
export function firstDifference(a: string, b: string): string {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const from = Math.max(0, i - 40);
  return `page "${a.slice(from, i + 60)}" vs fresh "${b.slice(from, i + 60)}"`;
}
