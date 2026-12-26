import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webPdf, type WebPdfNet } from './pdfjs';

type Args = { BinaryDataFactory: new (at: Record<string, string>) => { fetch(o: { kind: string; filename: string }): Promise<Uint8Array> } };

/** A network that answers from [answer] (a status, or 'lost'), and a stand-in for PDF.js. */
function net(answer: (url: string, n: number) => number | 'lost' = () => 200, load?: (url: string) => Promise<unknown>) {
  const loaded: string[] = [], got: string[] = [], opened: Args[] = [];
  const lib = { GlobalWorkerOptions: { workerSrc: '' }, getDocument: (o: Args) => { opened.push(o); return null; } };
  let pauses = 0;
  const n: WebPdfNet = {
    load: async (url) => { loaded.push(url.split('/pdfjs/')[1]); return load ? load(url) : lib; },
    get: (async (url: string) => {
      got.push(url.split('/pdfjs/')[1]);
      const a = answer(url, got.length);
      if (a === 'lost') throw new TypeError('Failed to fetch');
      return new Response(a === 200 ? 'bytes' : '', { status: a });
    }) as typeof fetch,
    pause: async () => { pauses++; },
  };
  const factory = async () => {
    const kit = await webPdf(() => 'https://x.test/forma/index.html', n)();
    kit.lib.getDocument({ data: new Uint8Array() });
    return new opened[0].BinaryDataFactory({ cMapUrl: `${kit.data}cmaps/` });
  };
  return { net: n, lib, loaded, got, factory, pauses: () => pauses };
}

test('PDF.js comes from the folder beside the page; its worker is fetched with it, and its tables are beside them', async () => {
  const x = net();
  const kit = await webPdf(() => 'https://x.test/forma/index.html', x.net)();
  assert.deepEqual(x.loaded, ['pdf.min.mjs']);
  assert.deepEqual(x.got, ['pdf.worker.min.mjs']);
  assert.match(x.lib.GlobalWorkerOptions.workerSrc, /^blob:/);
  assert.equal(kit.data, 'https://x.test/forma/pdfjs/');
});

test('after a download that failed, PDF.js is asked for by another address', async () => {
  let n = 0;
  const x = net(undefined, async () => { if (++n < 3) throw new Error('offline'); return { GlobalWorkerOptions: {}, getDocument: () => null }; });
  const source = webPdf(() => 'https://x.test/', x.net);
  await assert.rejects(source());
  await assert.rejects(source());
  await source();
  assert.deepEqual(x.loaded, ['pdf.min.mjs', 'pdf.min.mjs?again=1', 'pdf.min.mjs?again=2']);
});

test('a worker that did not come is trouble, and is fetched again the next time', async () => {
  const x = net((_url, n) => (n === 1 ? 'lost' : n === 2 ? 503 : 200));
  const source = webPdf(() => 'https://x.test/', x.net);
  await assert.rejects(source());
  await assert.rejects(source());
  assert.equal(x.lib.GlobalWorkerOptions.workerSrc, ''); // (PDF.js never saw a worker it could not load)
  await source();
  assert.match(x.lib.GlobalWorkerOptions.workerSrc, /^blob:/);
});

test('a table that does not come is asked for again, so the page is not drawn without it', async () => {
  const x = net((url, n) => (url.includes('cmaps') && n < 4 ? 'lost' : 200));
  const data = await (await x.factory()).fetch({ kind: 'cMapUrl', filename: 'a.bcmap' });
  assert.equal(new TextDecoder().decode(data), 'bytes');
  assert.deepEqual(x.got.slice(1), ['cmaps/a.bcmap', 'cmaps/a.bcmap', 'cmaps/a.bcmap']);
});

test('a table that never comes is given up (long after the page counts as too slow), a missing one at once', async () => {
  const lost = net((url) => (url.includes('cmaps') ? 'lost' : 200));
  await assert.rejects((await lost.factory()).fetch({ kind: 'cMapUrl', filename: 'a.bcmap' }));
  assert.ok(lost.pauses() * 2 > 30 && lost.pauses() < 100, `${lost.pauses()} pauses`);
  const missing = net((url) => (url.includes('cmaps') ? 404 : 200));
  await assert.rejects((await missing.factory()).fetch({ kind: 'cMapUrl', filename: 'a.bcmap' }));
  assert.equal(missing.pauses(), 0);
});
