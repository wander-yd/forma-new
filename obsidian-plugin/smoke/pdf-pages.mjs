// PDF pages as pictures (src/attach/pdfpages.ts, docs/design/read-pdf.md R1) with the real PDF.js: text, a scan, Chinese
// without its font, pages of every shape, a password, a damaged file; what is open at a time; a window without frames.
// PDFJS=<folder of another pdfjs-dist version> runs the same with that one (tried by hand: 3.11, 5.3).
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', pdf: 'application/pdf', wasm: 'application/wasm' };

async function host(out) {
  await build({ entryPoints: [join(here, 'pdf-pages.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(out, 'pdf-pages.js'), logLevel: 'warning' });
  const pdfjs = process.env.PDFJS || join(here, '..', 'node_modules', 'pdfjs-dist');
  const asked = [];
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    asked.push(path);
    if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>pdf</title><body><script src="/pdf-pages.js"></script>'); return; }
    // (the legacy build runs in WebKit as Playwright has it, too)
    const file = path.startsWith('/pdfjs/build/') ? join(pdfjs, 'legacy', path.slice(7)) : path.startsWith('/pdfjs/') ? join(pdfjs, path.slice(7))
      : path.startsWith('/files/') ? join(here, 'pdf', path.slice(7)) : join(out, path.slice(1));
    try {
      const body = readFileSync(file);
      res.writeHead(200, { 'content-type': TYPES[file.slice(file.lastIndexOf('.') + 1)] ?? 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  server.unref();
  return { url: `http://localhost:${server.address().port}/`, asked };
}

export async function pdfPageChecks({ part, browser, same, ok, phoneOptions, out }) {
  let hosted;
  const open = async (mobile) => {
    hosted ??= await host(out);
    const page = await browser.newPage(mobile ? phoneOptions() : { viewport: { width: 1000, height: 700 } });
    const trouble = [];
    page.on('pageerror', (e) => trouble.push(e.message));
    await page.goto(hosted.url);
    return { page, done: async () => { same(trouble, [], 'no errors on the page'); await page.close(); } };
  };
  const near = (got, want, what) => ok(Math.abs(got - want) < 0.03, `${what} (${got}, expected about ${want})`);

  for (const phone of [false, true]) {
    await part(`PDF pages as pictures (${phone ? 'phone' : 'desktop'})`, async () => {
      const { page, done } = await open(phone);
      const got = await page.evaluate(async (phone) => {
        const { made, look, ask, settled } = window.pdf, pages = made({ phone }), res = {};
        const see = async (name, a) => { const s = await settled(pages, a); res[name] = { ...s, picture: undefined, page: s.page, ...(s.picture ? await look(s.picture) : {}) }; };
        await see('third', ask('text.pdf', 3));
        await see('last', ask('text.pdf', 99));
        await see('sharp', ask('text.pdf', 6, { sharp: true }));
        await see('across', ask('shapes.pdf', 2));
        await see('turned', ask('shapes.pdf', 3));
        await see('strip', ask('shapes.pdf', 4));
        await see('jpeg', ask('scan.pdf', 1));
        await see('jpeg2000', ask('scan.pdf', 2));
        await see('chinese', ask('chinese.pdf'));
        await see('locked', ask('locked.pdf', 2));
        for (const name of ['password', 'damaged', 'missing']) await see(name, ask(`${name}.pdf`));
        await see('huge', ask('text.pdf', 1, { stamp: '2', bytes: 400 * 1024 * 1024 }));
        pages.close();
        res.writes = window.pdf.writesChinese();
        return res;
      }, phone);
      if (process.env.SMOKE_BROWSER === 'webkit') console.log('DIAG', JSON.stringify(await page.evaluate(async () => { // TEMPORARY
        const lib = await window.pdf.load(), out = { oc: typeof OffscreenCanvas, id: typeof ImageDecoder, vendor: navigator.vendor };
        for (const [name, o, how] of [['plain', {}, ''], ['again', {}, ''], ['noOffscreen', { isOffscreenCanvasSupported: false }, ''], ['noDecoder', { isImageDecoderSupported: false }, ''], ['soft', {}, 'soft'], ['wait', {}, 'wait'], ['print', {}, 'print']]) {
          const task = lib.getDocument({ data: new Uint8Array(await (await fetch('/files/scan.pdf')).arrayBuffer()), useWorkerFetch: false, wasmUrl: location.origin + '/pdfjs/wasm/', ...o });
          const p = await (await task.promise).getPage(1), c = document.createElement('canvas'); c.width = 800; c.height = 1131;
          const g = c.getContext('2d', how === 'soft' ? { willReadFrequently: true } : undefined), t0 = performance.now();
          await p.render({ canvas: c, canvasContext: g, viewport: p.getViewport({ scale: 800 / 595.28 }), intent: how === 'print' ? 'print' : 'display' }).promise;
          const ms = Math.round(performance.now() - t0);
          if (how === 'wait') await new Promise((r) => setTimeout(r, 500));
          const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85)), px = [...g.getImageData(400, 900, 1, 1).data];
          const i = new Image(); i.src = URL.createObjectURL(blob); await i.decode();
          const d = document.createElement('canvas'); d.width = 800; d.height = 1131; const h = d.getContext('2d'); h.drawImage(i, 0, 0);
          out[name] = [ms, px, [...h.getImageData(400, 900, 1, 1).data], [...h.getImageData(400, 100, 1, 1).data]];
          await task.destroy();
        }
        return out;
      })));
      same([got.third.w, got.third.h, got.third.pages, got.third.trouble, got.third.corner], [800, 1131, 12, null, [255, 255, 255, 255]], 'a page of text, 800 wide on white');
      near(got.third.left, 3 / 12, 'it is the third page');
      ok(got.third.ink > 0.03, `with its text (${got.third.ink})`);
      same([got.last.page, got.last.pages], [12, 12], 'a page after the end is the last one');
      near(got.last.left, 1, 'drawn too');
      same([got.sharp.w, got.sharp.h], [1600, 2262], 'sharp: 1600 wide');
      near(got.sharp.left, 6 / 12, 'the same page');
      same([[got.across.w, got.across.h], [got.turned.w, got.turned.h]], [[800, 565], [800, 565]], 'a page across, and one turned by 90 degrees, keep the shape they are read in');
      ok(got.strip.h <= 8192 && got.strip.h / got.strip.w > 65, `a long strip is no longer than a phone's canvas may be (${got.strip.w} x ${got.strip.h})`);
      near(got.strip.lower, 1, 'and all of it is there');
      for (const scan of ['jpeg', 'jpeg2000']) near(got[scan].lower, 1, `a scan (${scan}) shows its picture`);
      same(got.chinese.trouble, null, 'Chinese text whose font is not in the file: it opens');
      ok(hosted.asked.some((p) => p.endsWith('.bcmap')), '…and PDF.js asks for its table');
      if (got.writes) ok(got.chinese.ink > 0.01, `…and the text is drawn (${got.chinese.ink})`); // (CI's machines have no Chinese font)
      same([got.locked.trouble, got.locked.pages], [null, 2], 'a PDF that only forbids printing opens');
      same(['password', 'damaged', 'huge'].map((k) => got[k].trouble), ['password', 'damaged', 'toobig'], 'a password, a damaged file and one that is too big say so');
      ok(got.missing.trouble !== null, `a file that is no PDF says so (${got.missing.trouble})`);
      await done();
    });
  }

  await part('PDF pages: opened one at a time and closed (phone)', async () => {
    const { page, done } = await open(true);
    const got = await page.evaluate(async () => {
      const { made, look, ask, settled, log } = window.pdf, pages = made({ phone: true });
      const all = await Promise.all([ask('text.pdf', 2), ask('shapes.pdf'), ask('text.pdf', 5), ask('scan.pdf'), ask('locked.pdf'), ask('text.pdf', 2)].map((a) => settled(pages, a)));
      const res = { most: log.most, opened: log.opened, troubles: all.map((s) => s.trouble), twice: all[0].picture.url === all[5].picture.url };
      // Quick presses on ›: the pages passed by are not drawn, and the page before stays until the new one is there.
      const seen = [];
      await new Promise((ready) => {
        const place = pages.place(() => press(7));
        const press = (n) => { const s = place.want(ask('text.pdf', n)); if (s.picture && seen.at(-1) !== s.picture.page) seen.push(s.picture.page); if (s.picture?.page === 7) ready(); };
        for (const n of [2, 3, 4, 6, 7]) press(n);
      });
      const last = await settled(pages, ask('text.pdf', 7));
      res.seen = seen;
      res.left = (await look(last.picture)).left;
      pages.close();
      await new Promise((d) => setTimeout(d, 50));
      res.open = log.open;
      res.gone = await fetch(last.picture.url).then(() => false, () => true);
      return res;
    });
    same([got.most, got.opened, got.troubles], [1, 4, Array(6).fill(null)], 'a phone has one PDF open at a time, and opens each once for all the places that show it');
    ok(got.twice, 'two places on the same page share its picture');
    same(got.seen, [2, 7], 'quick presses go straight to the last page, with the one before in sight until then');
    near(got.left, 7 / 12, 'and it is that page');
    same([got.open, got.gone], [0, true], 'closed: no PDF is open and the pictures are given back');
    await done();
  });

  await part('PDF pages: a window without frames, and no tables (phone)', async () => {
    const { page, done } = await open(true);
    const got = await page.evaluate(async () => {
      const { made, look, ask, settled } = window.pdf, res = {};
      const bare = made({ phone: true, tables: false }), real = window.requestAnimationFrame;
      const empty = await settled(bare, ask('chinese.pdf'));
      res.chinese = [empty.trouble, (await look(empty.picture)).ink];
      window.requestAnimationFrame = () => 0; // a minimised window with the space in a pop-out
      const s = await settled(bare, ask('text.pdf', 4));
      window.requestAnimationFrame = real;
      res.left = s.picture && (await look(s.picture)).left;
      bare.close();
      return res;
    });
    same(got.chinese, [null, 0], 'without the tables a Chinese PDF opens, its words left out (so the tables are what draws them)');
    near(got.left, 4 / 12, 'a page is drawn while the window draws no frames');
    await done();
  });
}
