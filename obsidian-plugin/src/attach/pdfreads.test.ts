// What another plugin is told about the PDFs read (pdfreads.ts): the list, and the word a moment after the last page
// turn. Run with `npm test`.

import assert from 'node:assert/strict';
import { MAX_READS, PdfReads, type PdfRead, QUIET } from './pdfreads';

const setup = () => {
  const kept = new Map<string, string>();
  const waiting = new Set<{ ms: number; f: () => void }>();
  let time = 0;
  const reads = new PdfReads(
    { get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } },
    (ms, f) => { const w = { ms, f }; waiting.add(w); return () => { waiting.delete(w); }; },
    () => ++time,
  );
  /** Every timer that is running ends now. */
  const settle = (): void => { for (const w of [...waiting]) { waiting.delete(w); assert.equal(w.ms, QUIET); w.f(); } };
  return { reads, waiting, settle };
};

// One entry per PDF, the latest first; a listener hears once, when the turning stops.
{
  const { reads, waiting, settle } = setup();
  const api = reads.api(), heard: PdfRead[] = [];
  assert.equal(api.version, 1);
  assert.ok(Object.isFrozen(api));
  const stop = api.onPdfRead((r) => heard.push(r));
  reads.read('a.pdf', 2, 10);
  reads.read('a.pdf', 3, 10);
  assert.equal(waiting.size, 1, 'the earlier turn is not told of');
  reads.read('b.pdf', 5, 6);
  settle();
  assert.deepEqual(heard.map((r) => [r.path, r.page, r.pages]), [['a.pdf', 3, 10], ['b.pdf', 5, 6]]);
  assert.deepEqual(api.pdfReads().map((r) => r.path), ['b.pdf', 'a.pdf']);
  api.pdfReads()[0].page = 99;
  assert.equal(api.pdfReads()[0].page, 5, 'what is given out are copies');
  stop();
  reads.read('a.pdf', 4, 10);
  settle();
  assert.equal(heard.length, 2, 'stopped');
}

// A PDF renamed just after its page was turned is still told of, under its new name; a deleted one is not.
{
  const { reads, settle } = setup();
  const heard: string[] = [];
  reads.api().onPdfRead((r) => heard.push(r.path));
  reads.read('dir/a.pdf', 2, 3);
  reads.read('b.pdf', 2, 3);
  reads.renamed('dir', 'new');
  reads.deleted('b.pdf');
  settle();
  assert.deepEqual(heard, ['new/a.pdf']);
}

// A listener that fails does not stop the others; renaming and deleting follow the file; the list has an end.
{
  const { reads, settle } = setup();
  const api = reads.api(), heard: string[] = [];
  api.onPdfRead(() => { throw new Error('no'); });
  api.onPdfRead((r) => heard.push(r.path));
  const error = console.error;
  console.error = () => {};
  try { reads.read('dir/a.pdf', 2, 3); settle(); } finally { console.error = error; }
  assert.deepEqual(heard, ['dir/a.pdf']);
  reads.renamed('dir', 'new');
  assert.deepEqual(api.pdfReads().map((r) => r.path), ['new/a.pdf']);
  reads.deleted('new/a.pdf');
  assert.deepEqual(api.pdfReads(), []);
  for (let i = 0; i <= MAX_READS; i++) reads.read(`${i}.pdf`, 1, 1);
  assert.equal(api.pdfReads().length, MAX_READS);
  reads.close();
}
