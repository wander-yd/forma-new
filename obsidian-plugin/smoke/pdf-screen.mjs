// PDF pages on the Forma space (docs/design/read-pdf.md, step R2): the card turned into a page, turning it, its size, its
// menu, what another plugin is told. Real mouse and keyboard on a desktop, real touch on a phone, the real PDF.js: the map
// page of smoke/map.mjs, served over http with PDF.js beside it (a worker cannot be started from a file).
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..');
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript' };

async function host(out) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    // (the legacy build runs in WebKit as Playwright has it, too)
    const pdfjs = join(root, 'node_modules', 'pdfjs-dist');
    const file = path.startsWith('/pdfjs/build/') ? join(pdfjs, 'legacy', path.slice(7)) : path.startsWith('/pdfjs/') ? join(pdfjs, path.slice(7)) : join(root, path.slice(1));
    try {
      const body = readFileSync(file);
      res.writeHead(200, { 'content-type': TYPES[file.slice(file.lastIndexOf('.') + 1)] ?? 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  server.unref();
  return `http://localhost:${server.address().port}/${relative(root, join(out, 'map.html')).split(sep).join('/')}?pdf`;
}

const bytes = (name) => [...readFileSync(join(here, 'pdf', name))];

export async function pdfScreenChecks({ part, open, same, ok, out }) {
  let url;
  /** A map with one PDF put straight on the space: a card, looked at 1:1. */
  const begin = async (mobile, name = 'text.pdf') => {
    url ??= await host(out);
    const ctx = await open(mobile, undefined, url);
    const { page, m } = ctx;
    await m(([n, b]) => map.vaultPut(`Attachments/${n}`, b), [name, bytes(name)]);
    const [id] = await m((n) => map.addPictures([{ file: n, x: 300, y: 40 }]), name);
    await m(([x, y]) => map.look(x, y, 1), mobile ? [260, -100] : [-100, -100]);
    const settle = () => page.waitForTimeout(450);
    await settle();
    /** Waits, moving the page's clock, until [f] is true in the page: a PDF is read by a worker, in its own time. */
    const until = async (f, arg, what) => {
      for (let i = 0; i < 100; i++) {
        if (await m(f, arg)) return true;
        await page.waitForTimeout(100);
      }
      ok(false, what);
      return false;
    };
    const rect = async () => (await m(() => map.freePictures())).find((f) => f.id === id).rect;
    const mid = async () => { const r = await rect(); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
    const title = async () => (await m(([i]) => map.pictureOf(i), [id])).title;
    const pdfPage = () => m((i) => map.pdfPage(i), id);
    const shows = (n) => until(([i, p]) => map.pdfPage(i).then((x) => x?.left === p), [id, n], `page ${n} is drawn`);
    const bar = () => m(() => {
      const b = document.querySelector('.fn-page-bar');
      if (!b || !b.offsetParent) return null;
      const at = (s) => { const r = b.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
      const r = b.getBoundingClientRect();
      return { words: b.querySelector('[data-page="where"]').textContent, back: at('[data-page="back"]'), where: at('[data-page="where"]'), on: at('[data-page="on"]'), box: { x: r.left, y: r.top, w: r.width, h: r.height } };
    });
    return { ...ctx, id, settle, until, rect, mid, title, pdfPage, shows, bar };
  };

  await part('PDF pages on the space (desktop)', async () => {
    const c = await begin(false);
    const { page, m, id, settle, until, rect, mid, title, pdfPage, shows, bar } = c;
    const menuOn = async () => {
      const p = await mid();
      await page.mouse.click(p.x, p.y, { button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
      return (await m(() => map.menu())).map((i) => i.title ?? i);
    };
    const pick = async (label) => { await m((l) => map.pick([l]), label); await settle(); };

    same((await m(() => map.freePictures()))[0].card?.name, 'text.pdf', 'a PDF put on the space is its card, as before');
    same(await pdfPage(), null, 'no page yet');
    let items = await menuOn();
    ok(items.includes('Show pages') && !items.includes('Show as card'), `the card offers Show pages (${items})`);
    await pick('Show pages');
    await until((i) => map.pictureOf(i).title.includes('|'), id, 'Show pages writes a size');
    ok(/^!\[\[text\.pdf\|300x\d+\]\]$/.test(await title()), `the line says the page's size (${await title()})`);
    await shows(1);
    await settle();
    const r = await rect();
    ok(Math.abs(r.w - 300) <= 2 && r.h > r.w, `the page is 300 wide, in its own shape (${r.w} x ${r.h})`);
    const written = await title();

    // Selected: the bar under the page. ›, the keys, and a typed number turn it; the file is not changed.
    let b = await bar();
    ok(b !== null, 'the selected page has its bar');
    same(b.words, '1 / 12', 'the bar says where it is');
    ok(b.box.y >= r.y + r.h, `the bar is under the page (${b.box.y} / ${r.y + r.h})`);
    same((await pdfPage()).label, null, 'the selected page has no number of its own');
    await page.mouse.click(b.on.x, b.on.y); await shows(2);
    same((await bar()).words, '2 / 12', '› turns to the next page');
    await page.keyboard.press('PageDown'); await shows(3);
    await page.keyboard.press('PageUp'); await shows(2);
    b = await bar();
    await page.mouse.click(b.back.x, b.back.y); await shows(1);
    b = await bar();
    await page.mouse.click(b.where.x, b.where.y); await settle();
    await page.keyboard.type('7'); await page.keyboard.press('Enter'); await shows(7);
    // A keyboard that makes the pane small (a phone's) does not throw the number away: the bar stays inside the pane.
    b = await bar();
    await page.mouse.click(b.where.x, b.where.y); await settle();
    await page.setViewportSize({ width: 1200, height: 30 }); await settle();
    await page.setViewportSize({ width: 1200, height: 800 }); await settle();
    await page.keyboard.type('１０'); await page.keyboard.press('Enter'); await shows(10);
    same(await title(), written, 'turning pages changes nothing in the file');
    same(await m(() => map.selectedIds()), [id], 'the page stays selected');

    // Another plugin is told of the page it was left at, once the turning has stopped.
    await page.waitForTimeout(2500);
    const reads = await m(() => map.pdfReads());
    same(reads.list.map((x) => [x.path, x.page, x.pages]), [['Attachments/text.pdf', 10, 12]], 'the api lists what was read');
    same([reads.heard.at(-1)?.page, reads.heard.length < 7], [10, true], '…and a listener hears of the last page, not of each one');

    // Not selected: "10 / 12" on the page, and no bar. It is still page 10.
    await page.mouse.click(1100, 700); await settle();
    same(await bar(), null, 'no bar without a selection');
    same((await pdfPage()).label, '10 / 12', 'the page says where it is');
    await shows(10);

    // The corner handle makes it bigger, keeping its shape.
    const p = await mid();
    await page.mouse.click(p.x, p.y); await settle();
    const se = await m((i) => map.handleOf(i, 'se'), id);
    await page.mouse.move(se.x, se.y); await page.mouse.down();
    await page.mouse.move(se.x + 90, se.y + 10, { steps: 5 }); await page.mouse.up(); await settle();
    const size = /\|(\d+)x(\d+)\]/.exec(await title());
    ok(size && Math.abs(size[1] - 390) <= 3 && Math.abs(size[2] / size[1] - r.h / r.w) < 0.02, `a corner drag keeps the shape (${await title()})`);
    await shows(10);

    // Start at this page writes it into the line; Show as card takes the size off; Open in Obsidian opens there.
    items = await menuOn();
    ok(items.includes('Show as card') && items.includes('Start at this page') && !items.includes('Show pages'), `a page's menu (${items})`);
    await pick('Start at this page');
    ok(/^!\[\[text\.pdf#page=10\|\d+x\d+\]\]$/.test(await title()), `the line starts at page 10 (${await title()})`);
    await menuOn(); await pick('Open in Obsidian');
    same((await m(() => map.vaultLinks())).at(-1), 'text.pdf#page=10', 'Obsidian opens at the same page');
    await menuOn(); await pick('Show as card');
    same(await title(), '![[text.pdf#page=10]]', 'Show as card takes the size off');
    same((await m(() => map.freePictures()))[0].card?.name, 'text.pdf', 'and it is the card again');
    same(await bar(), null, 'no bar on a card');
    await m(() => map.undo()); await settle();
    await shows(10);
    await page.close();
  });

  await part('PDF pages on the space: what cannot be shown (desktop)', async () => {
    for (const [name, words] of [['password.pdf', /password/i], ['damaged.pdf', /./]]) {
      const c = await begin(false, name);
      const { page, m, id, until } = c;
      const p = await c.mid();
      await page.mouse.click(p.x, p.y, { button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
      await m(() => map.pick(['Show pages']));
      await until(() => map.notices().length > 0, null, `${name}: Show pages says why not`);
      ok(words.test((await m(() => map.notices())).at(-1)), `${name}: …in a sentence (${await m(() => map.notices())})`);
      same(await c.title(), `![[${name}]]`, `${name}: and the line stays a card's`);
      await page.close();
    }
  });

  await part('PDF pages on the space (phone)', async () => {
    const c = await begin(true);
    const { page, m, id, settle, until, rect, mid, title, shows, bar } = c;
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const press = async (label) => { await m((l) => map.clickButton(l), label); await page.waitForTimeout(50); await settle(); };

    await tap(await mid());
    await press('⋮');
    await m(() => map.pick(['Show pages'])); await settle();
    await until((i) => map.pictureOf(i).title.includes('|'), id, 'phone: Show pages writes a size');
    await shows(1);
    await settle();
    let b = await bar();
    ok(b !== null, 'phone: the selected page has its bar');
    for (const k of ['back', 'where', 'on']) ok(b[k].h >= 43 && b[k].w >= 43, `phone: ${k} can be touched (${b[k].w} x ${b[k].h})`);
    ok(b.box.x >= 0 && b.box.x + b.box.w <= 411 && b.box.y + b.box.h <= 917, `phone: the bar is on the screen (${JSON.stringify(b.box)})`);
    const over = await m(() => {
      const bar = document.querySelector('.fn-page-bar').getBoundingClientRect();
      return [...document.querySelectorAll('button')].filter((x) => x.offsetParent && !x.closest('.fn-page-bar')).map((x) => x.getBoundingClientRect())
        .filter((r) => r.left < bar.right && r.right > bar.left && r.top < bar.bottom && r.bottom > bar.top).length;
    });
    same(over, 0, 'phone: the bar covers no button');
    await tap(b.on); await shows(2);
    same(await m(() => map.selectedIds()), [id], 'phone: a tap on the bar keeps the page selected');
    b = await bar();
    await tap(b.on); await shows(3);
    ok((await rect()).w >= 298, 'phone: still the page');
    ok(/^!\[\[text\.pdf\|300x\d+\]\]$/.test(await title()), 'phone: the file is as Show pages left it');

    // "Add files…" on a tap on empty space: the phone's own picker, the picked PDF lands there as a card.
    await tap({ x: 60, y: 700 }); // (the first tap on empty space only deselects)
    same(await bar(), null, 'phone: no bar once nothing is selected');
    await tap({ x: 60, y: 700 });
    const button = page.locator('button:visible', { hasText: 'Add files…' });
    const bb = await button.boundingBox();
    ok(bb && bb.height >= 43, `phone: a tap on empty space offers Add files… (${JSON.stringify(bb)})`);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2)]);
    await chooser.setFiles({ name: 'picked.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes('short.pdf')) });
    await until(() => map.freePictures().some((f) => f.title === '![[picked.pdf]]'), null, 'phone: the picked file is put on the space');
    await page.close();
  });
}
