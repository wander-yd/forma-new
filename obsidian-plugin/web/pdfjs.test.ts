import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webPdf, type WebPdfNet } from './pdfjs';

type Args = { BinaryDataFactory: new (at: Record<string, string>) => { fetch(o: { kind: string; filename: string }): Promise<Uint8Array> } };

/** A network that answers from [answer] (a status, or 'lost'), and a stand-in for PDF.js. */
function net(answer: (url: string, n: number) => number | 'lost' = () => 200, load?: (url: string) => Promise<unknown>) {
  const loaded: string[] = [], got: string[] = [], opened: Args[] = [];
  const lib = { GlobalWorkerOptions: { workerSrc: '' }, getDocument: (o: Args) => { opened.push(o); return { promise: Promise.resolve(null), destroy: async () => {} }; } };
  let pauses = 0;
  const state: { task: { destroy(): Promise<void> } | null } = { task: null };
  const n: WebPdfNet = {
    load: async (url) => { loaded.push(url.split('/pdfjs/')[1]); return load ? load(url) : lib; },
    get: (async (url: string) => {
      got.push(url.split('/pdfjs/')[1]);
      const a = answer(url, got.length);
      if (a === 'lost') throw new TypeError('Failed to fetch');
      return new Response(a === 200 ? 'bytes' : '', { status: a });
    }) as typeof fetch,
    pause: async () => { if (++pauses === 500) await state.task!.destroy(); },
  };
  const factory = async () => {
    const kit = await webPdf(() => 'https://x.test/forma/index.html', n)();
    state.task = kit.lib.getDocument({ data: new Uint8Array() });
    return new opened[0].BinaryDataFactory({ cMapUrl: `${kit.data}cmaps/` });
  };
  return { net: n, lib, loaded, got, opened, factory, pauses: () => pauses };
}

void test('PDF.js comes from the folder beside the page; its worker is fetched with it, and its tables are beside them', async () => {
  const x = net();
  const kit = await webPdf(() => 'https://x.test/forma/index.html', x.net)();
  assert.deepEqual(x.loaded, ['pdf.min.mjs']);
  assert.deepEqual(x.got, ['pdf.worker.min.mjs']);
  assert.match(x.lib.GlobalWorkerOptions.workerSrc, /^blob:/);
  assert.equal(kit.data, 'https://x.test/forma/pdfjs/');
});

void test('after a download that failed, PDF.js is asked for by another address', async () => {
  let n = 0;
  const x = net(undefined, async () => { if (++n < 3) throw new Error('offline'); return { GlobalWorkerOptions: {}, getDocument: () => null }; });
  const source = webPdf(() => 'https://x.test/', x.net);
  await assert.rejects(source());
  await assert.rejects(source());
  await source();
  assert.deepEqual(x.loaded, ['pdf.min.mjs', 'pdf.min.mjs?again=1', 'pdf.min.mjs?again=2']);
});

void test('a worker that did not come is trouble, and is fetched again the next time', async () => {
  const x = net((_url, n) => (n === 1 ? 'lost' : n === 2 ? 503 : 200));
  const source = webPdf(() => 'https://x.test/', x.net);
  await assert.rejects(source());
  await assert.rejects(source());
  assert.equal(x.lib.GlobalWorkerOptions.workerSrc, ''); // (PDF.js never saw a worker it could not load)
  await source();
  assert.match(x.lib.GlobalWorkerOptions.workerSrc, /^blob:/);
});

void test('a table that does not come is asked for again, so the page is not drawn without it', async () => {
  const x = net((url, n) => (url.includes('cmaps') && n < 4 ? 'lost' : 200));
  const data = await (await x.factory()).fetch({ kind: 'cMapUrl', filename: 'a.bcmap' });
  assert.equal(new TextDecoder().decode(data), 'bytes');
  assert.deepEqual(x.got.slice(1), ['cmaps/a.bcmap', 'cmaps/a.bcmap', 'cmaps/a.bcmap']);
});

void test('a table is asked for as long as its PDF is open (a later page may be waiting for it), and no longer', async () => {
  const x = net((url) => (url.includes('cmaps') ? 'lost' : 200)); // (the stand-in closes the PDF at the 500th pause)
  await assert.rejects((await x.factory()).fetch({ kind: 'cMapUrl', filename: 'a.bcmap' }));
  assert.equal(x.pauses(), 500);
});

void test('a server that says "not now" is asked again, one that has no such file is not', async () => {
  for (const status of [408, 425, 429, 500, 503]) {
    const x = net((url, n) => (url.includes('cmaps') && n < 3 ? status : 200));
    await (await x.factory()).fetch({ kind: 'cMapUrl', filename: 'a.bcmap' });
    assert.equal(x.pauses(), 1, `${status}`);
  }
  const missing = net((url) => (url.includes('cmaps') ? 404 : 200));
  await assert.rejects((await missing.factory()).fetch({ kind: 'cMapUrl', filename: 'a.bcmap' }));
  assert.equal(missing.pauses(), 0);
});

void test('PDF.js is loaded once, also when asked for by another folder while it is still on its way', async () => {
  const x = net();
  const source = webPdf(() => 'https://x.test/', x.net);
  const [a, b] = await Promise.all([source(), source()]);
  assert.equal(await source(), a);
  assert.equal(b, a);
  assert.deepEqual([x.loaded.length, x.got.length], [1, 1]);
});

void test('closing a PDF also gives up a request for a table that stalls', async () => {
  const x = net();
  const real = x.net.get;
  x.net.get = ((url: string, init?: RequestInit) => (String(url).includes('cmaps')
    ? new Promise((_done, fail) => init!.signal!.addEventListener('abort', () => fail(new Error('aborted'))))
    : real(url, init))) as typeof fetch;
  const kit = await webPdf(() => 'https://x.test/', x.net)();
  const task = kit.lib.getDocument({ data: new Uint8Array() });
  const Factory = (x.opened[0] as unknown as Args).BinaryDataFactory;
  const asked = new Factory({ cMapUrl: `${kit.data}cmaps/` }).fetch({ kind: 'cMapUrl', filename: 'a.bcmap' });
  await task.destroy();
  await assert.rejects(asked);
});

