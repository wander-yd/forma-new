import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webPdf } from './pdfjs';

test('PDF.js comes from the folder beside the page, its worker and tables too', async () => {
  const asked: string[] = [];
  const lib = { GlobalWorkerOptions: { workerSrc: '' }, getDocument: () => null };
  const kit = await webPdf(() => 'https://x.test/forma/index.html', async (url) => { asked.push(url); return lib; })();
  assert.deepEqual(asked, ['https://x.test/forma/pdfjs/pdf.min.mjs']);
  assert.equal(lib.GlobalWorkerOptions.workerSrc, 'https://x.test/forma/pdfjs/pdf.worker.min.mjs');
  assert.equal(kit.data, 'https://x.test/forma/pdfjs/');
});

test('after a download that failed, PDF.js is asked for by another address', async () => {
  const asked: string[] = [];
  const source = webPdf(() => 'https://x.test/', async (url) => {
    asked.push(url.split('/pdfjs/')[1]);
    if (asked.length < 3) throw new Error('offline');
    return { GlobalWorkerOptions: {} };
  });
  await assert.rejects(source());
  await assert.rejects(source());
  await source();
  assert.deepEqual(asked, ['pdf.min.mjs', 'pdf.min.mjs?again=1', 'pdf.min.mjs?again=2']);
});
