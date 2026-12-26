// PDF pages on the Forma space (docs/design/read-pdf.md, step R2): the card turned into a page, turning it, its size, its
// menu, what another plugin is told, and the page read full screen (R3). Real mouse and keyboard on a desktop, real touch on
// a phone, the real PDF.js: the map page of smoke/map.mjs, served over http with PDF.js beside it (a worker cannot be
// started from a file).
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
    /** The full screen as it is, null when it is not open. */
    const full = () => m(() => {
      const v = document.querySelector('[data-pdf-read]'), img = v?.querySelector('.fn-reader-area > img');
      if (!v) return null;
      const mid = (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
      const a = v.querySelector('.fn-reader-area').getBoundingClientRect(), p = img.getBoundingClientRect(), q = (s) => mid(v.querySelector(s));
      return { page: img.hidden ? 0 : Number(img.dataset.page), words: v.querySelector('[data-page="where"]').textContent, w: p.width, top: p.top - a.top, under: p.bottom - a.bottom,
        area: mid(v.querySelector('.fn-reader-area')), on: q('[data-page="on"]'), where: q('[data-page="where"]'), close: q('[data-read="close"]'), obsidian: q('[data-read="obsidian"]') };
    });
    const at = (n) => until((p) => document.querySelector('[data-pdf-read] .fn-reader-area > img')?.dataset.page === `${p}`, n, `full screen: page ${n} is drawn`);
    /** Show pages on the card, and the page selected with its bar. */
    const showPages = async () => {
      const p = await mid();
      if (mobile) { await page.touchscreen.tap(p.x, p.y); await settle(); await m(() => map.clickButton('⋮')); await settle(); }
      else { await page.mouse.click(p.x, p.y, { button: 'right' }); await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]); }
      await m(() => map.pick(['Show pages'])); await settle();
      await until((i) => map.pictureOf(i).title.includes('|'), id, 'Show pages writes a size');
      await shows(1);
      await settle();
    };
    const fullButton = () => m(() => { const r = document.querySelector('.fn-page-bar [data-page="full"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; });
    return { ...ctx, id, settle, until, rect, mid, title, pdfPage, shows, bar, full, at, showPages, fullButton };
  };

  await part('PDF pages turn in a Pitch, the map keeps its own (desktop)', async () => {
    const { page, m, id, settle, showPages, shows, pdfPage, title } = await begin(false);
    await showPages();
    const kept = () => m(() => [map.everyFile(), map.writes(), map.pdfReads()]), before = await kept();
    await m((i) => map.send({ do: 'pitch', id: i }), id); await settle();
    const bar = page.locator('.forma-pitch .fn-page-bar'), where = () => bar.locator('[data-page="where"]').textContent();
    same([await where(), await bar.locator('[data-page="full"]').count()], ['1 / 12', 0], 'the bar of its pages is there, without its own full screen');
    await bar.locator('[data-page="on"]').click(); await bar.locator('[data-page="on"]').click(); await settle();
    same([await where(), (await m(() => map.pitch())).count], ['3 / 12', '1 / 1'], 'a page further each time, on the same step');
    await page.keyboard.press('ArrowRight'); await settle();
    same(await where(), '3 / 12', 'an arrow key is the Pitch\'s');
    await page.keyboard.press('Escape'); await settle();
    await shows(1);
    same([(await pdfPage()).left, await kept()], [1, before], 'on the map it is at the page it was, and nothing was kept');
    // In a long note the bar is there only on the screens that show the page.
    const lines = Array.from({ length: 34 }, (_, i) => `row ${i + 1}`).join('\n');
    const [long] = await m((text) => map.addNotes([{ text, x: 1300, y: 40 }]), `${lines}\n\n${await title()}\n\n${lines}`); await settle();
    await m((i) => map.send({ do: 'pitch', id: i }), long); await settle(); await page.waitForTimeout(500);
    const wrong = []; let there = 0;
    for (let i = 0, n = +(await m(() => map.pitch())).count.split(' / ')[1]; i < n; i++) {
      const [seen, on] = await page.evaluate(() => {
        const root = document.querySelector('.forma-pitch'), [t, , u] = root.querySelector('.forma-pitch-map svg').style.clipPath.match(/[\d.]+(?=px)/g).map(Number), r = root.querySelector('.fn-note .fn-pdf').getBoundingClientRect(), b = root.querySelector('.fn-page-bar');
        return [Math.min(r.bottom, innerHeight - u) - Math.max(r.top, t) > 5, !!b?.offsetParent];
      });
      if (seen !== on) wrong.push(i + 1);
      if (on) there++;
      await page.keyboard.press(' '); await page.waitForTimeout(120);
    }
    ok(wrong.length === 0 && there > 0, `the bar is on the screens with the page (${there}), wrong on ${JSON.stringify(wrong)}`);
  });

  await part('PDF full screen (desktop)', async () => {
    const c = await begin(false);
    const { page, m, id, settle, mid, title, shows, bar, full, at, showPages, fullButton } = c;
    await showPages();
    const written = await title();

    let b = await fullButton();
    await page.mouse.click(b.x, b.y);
    await at(1);
    let v = await full();
    ok(v.w === 900 && v.area.w === 1200 && v.under > 0, `the page is 900 wide and scrolls (${JSON.stringify(v)})`);
    same(v.words, '1 / 12', 'the full screen says where it is');
    same(await bar(), null, 'the bar under the page on the map is hidden');
    same((await m(() => map.pdfReads())).list.map((x) => [x.page, x.pages]), [[1, 12]], 'opening it full screen is reading it');

    // The arrow keys and Page Down turn; Delete does not reach the page under it.
    await page.keyboard.press('ArrowRight'); await at(2);
    await page.keyboard.press('ArrowLeft'); await at(1);
    await page.keyboard.press('PageDown'); await at(2);
    await page.keyboard.press('Delete'); await page.keyboard.press('Control+x'); await settle();
    same((await m(() => map.freePictures())).length, 1, 'no key of the map is heard under it');

    await page.keyboard.press('Escape'); await settle();
    await page.close();
  });

  await part('PDF full screen: the wheel (desktop)', async () => {
    const c = await begin(false);
    const { page, settle, full, at, showPages, fullButton } = c;
    // (Two rolls of the wheel are two only with a quiet moment between them, by the events' own clock.)
    const roll = async (dy) => { await page.mouse.wheel(0, dy); await page.waitForTimeout(350); await new Promise((r) => setTimeout(r, 300)); };
    await showPages();
    let b = await fullButton();
    await page.mouse.click(b.x, b.y); await at(1);
    await page.keyboard.press('ArrowRight'); await at(2);
    let v;

    // The wheel scrolls to the bottom without turning; the next roll turns; a roll up at the top goes back to the bottom of the page before.
    await page.mouse.move(600, 400);
    await roll(5000);
    v = await full();
    ok(v.page === 2 && Math.abs(v.under + 16) <= 1, `the roll that reaches the bottom stays on the page (${v.page}, ${v.under})`);
    // A page that takes long to draw: rolling again meanwhile does not pass it by.
    await page.evaluate(() => {
      const real = HTMLCanvasElement.prototype.toBlob, held = [];
      HTMLCanvasElement.prototype.toBlob = function (...args) { held.push(() => real.apply(this, args)); };
      window.releasePages = () => { HTMLCanvasElement.prototype.toBlob = real; held.forEach((f) => f()); };
    });
    await roll(100);
    await roll(100);
    same((await full()).words, '3 / 12', 'a second roll while the page is drawn turns nothing');
    await page.evaluate(() => window.releasePages());
    await at(3);
    v = await full();
    ok(Math.abs(v.top - 16) <= 1, `the next page starts at its top (${v.top})`);
    await roll(-100); await at(2);
    v = await full();
    ok(Math.abs(v.under + 16) <= 1, `going back shows the bottom of the page before (${v.under})`);
    // Another tab in front, then this one again: the pane had no size in between.
    const pane = (display) => page.evaluate((d) => { document.querySelector('[data-pdf-read]').parentElement.style.display = d; }, display);
    await pane('none'); await page.waitForTimeout(300); await pane(''); await page.waitForTimeout(300);
    same((await full()).top, v.top, 'a tab hidden and shown again keeps its place on the page');
    await page.keyboard.down('Control'); await page.mouse.wheel(0, -100); await page.keyboard.up('Control'); await settle();
    ok((await full()).w > 1000, 'Ctrl and the wheel zoom in');
    await page.close();
  });

  await part('PDF full screen: what stays (desktop)', async () => {
    const c = await begin(false);
    const { page, m, id, settle, mid, title, shows, bar, full, at, showPages, fullButton } = c;
    await showPages();
    const written = await title();
    let b = await fullButton();
    await page.mouse.click(b.x, b.y); await at(1);

    // A typed number; Esc closes, and the page on the map is at the same one.
    let v = await full();
    await page.mouse.click(v.where.x, v.where.y); await settle();
    await page.keyboard.type('7'); await page.keyboard.press('Enter'); await at(7);
    await page.keyboard.press('Escape'); await settle();
    same(await full(), null, 'Esc closes it');
    await shows(7);
    same((await bar()).words, '7 / 12', 'the page on the map is where reading stopped');
    same((await m(() => map.pdfReads())).list[0].page, 7, '…and so is what the api says');
    same(await title(), written, 'reading changes nothing in the file');
    same(await m(() => map.selectedIds()), [id], 'the page stays selected');

    // A number half typed is dropped when the full screen is closed.
    b = await fullButton();
    await page.mouse.click(b.x, b.y); await at(7);
    v = await full();
    await page.mouse.click(v.where.x, v.where.y); await settle();
    await page.keyboard.type('12');
    await page.mouse.click(v.close.x, v.close.y); await settle();
    same([(await bar()).words, (await m(() => map.pdfReads())).list[0].page], ['7 / 12', 7], 'closing with a number half typed turns nothing');

    // A double click opens it too; ✕ closes; Open in Obsidian goes to the same page.
    const p = await mid();
    await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y); await at(7);
    v = await full();
    await page.mouse.click(v.close.x, v.close.y); await settle();
    same(await full(), null, '✕ closes it');
    b = await fullButton();
    await page.mouse.click(b.x, b.y); await at(7);
    v = await full();
    await page.mouse.click(v.obsidian.x, v.obsidian.y); await settle();
    same([await full(), (await m(() => map.vaultLinks())).at(-1)], [null, 'text.pdf#page=7'], 'Open in Obsidian opens at the page read');
    await page.close();
  });

  await part('PDF full screen (phone)', async () => {
    const c = await begin(true);
    const { page, m, settle, mid, shows, full, at, showPages, fullButton } = c;
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    await showPages();
    await tap(await mid()); // (a tap on the page selected already)
    await at(1);
    let v = await full();
    ok(Math.abs(v.w - 395) <= 1, `phone: the page is as wide as the screen (${v.w})`);
    for (const k of ['on', 'where', 'close', 'obsidian']) ok(v[k].w >= 43 && v[k].h >= 43, `phone: ${k} can be touched (${v[k].w} x ${v[k].h})`);
    await tap(v.on); await at(2);
    await tap(v.close);
    same(await full(), null, 'phone: ✕ closes it');
    await shows(2);
    const b = await fullButton();
    ok(b.w >= 43 && b.h >= 43, `phone: the full screen button can be touched (${b.w} x ${b.h})`);
    await tap(b); await at(2);

    const cdp = await page.context().newCDPSession(page);
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i + 1 })) });
    const swipe = async (from, to) => {
      await touch('touchStart', [from]);
      for (const k of [0.25, 0.5, 0.75, 1]) await touch('touchMove', [[from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k]]);
      await touch('touchEnd', []);
      await settle();
    };
    await swipe([320, 450], [90, 460]); await at(3);
    await swipe([90, 450], [320, 440]); await at(2);
    // Two fingers zoom in; a swipe then drags the page and turns nothing.
    await touch('touchStart', [[170, 450], [240, 450]]);
    for (const d of [50, 70, 90]) await touch('touchMove', [[205 - d, 450], [205 + d, 450]]);
    await touch('touchEnd', []); await settle();
    v = await full();
    ok(v.w > 900, `phone: a pinch zooms in (${v.w})`);
    await swipe([320, 450], [90, 450]);
    same((await full()).page, 2, 'phone: zoomed in, a swipe drags');
    await touch('touchStart', [[60, 450], [350, 450]]);
    for (const d of [100, 60, 20]) await touch('touchMove', [[205 - d, 450], [205 + d, 450]]);
    await touch('touchEnd', []); await settle();
    ok(Math.abs((await full()).w - 395) <= 1, 'phone: pinched back to the whole page');
    await swipe([200, 300], [205, 520]);
    same(await full(), null, 'phone: a swipe down closes it');
    same((await m(() => map.freePictures())).length, 1, 'phone: and the page is still there');
    await shows(2);
    await page.close();
  });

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

  /** A map with text.pdf named in a note box and in a Node's title. */
  const inText = async (mobile, text = 'Paper\n![[text.pdf]]\nafter') => {
    url ??= await host(out);
    const ctx = await open(mobile, undefined, url);
    const { page, m } = ctx;
    await m(([n, b]) => map.vaultPut(`Attachments/${n}`, b), ['text.pdf', bytes('text.pdf')]);
    const [id] = await m((t) => map.addNotes([{ text: t, x: 260, y: 40, width: 260 }]), text);
    await m(([x, y]) => map.look(x, y, 1), mobile ? [220, -20] : [-100, -100]);
    const settle = () => page.waitForTimeout(450);
    await settle();
    const scope = `g[data-id="${id}"]`;
    const pdfs = (where = scope) => m((s) => map.textPdfs(s), where);
    const until = async (f, what) => {
      for (let i = 0; i < 100; i++) {
        if (await f()) return true;
        await page.waitForTimeout(100);
      }
      ok(false, what);
      return false;
    };
    const shows = (n, where) => until(async () => (await pdfs(where))[0]?.left === n, `in text: page ${n} is drawn`);
    const source = () => m((i) => map.noteSource(i), id);
    const bar = () => m(() => {
      const b = [...document.querySelectorAll('.fn-page-bar[role="toolbar"]')].find((x) => x.offsetParent);
      if (!b) return null;
      const at = (s) => { const r = b.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
      return { words: b.querySelector('[data-page="where"]').textContent, on: at('[data-page="on"]'), full: at('[data-page="full"]'), count: [...document.querySelectorAll('.fn-page-bar[role="toolbar"]')].filter((x) => x.offsetParent).length };
    });
    const centre = async (where) => { const [p] = await pdfs(where); return { x: p.x + p.w / 2, y: p.y + p.h / 2 }; };
    const reading = () => m(() => document.querySelector('[data-pdf-read] .fn-reader-area > img')?.dataset.page ?? null);
    return { ...ctx, id, scope, settle, until, pdfs, shows, source, bar, centre, reading };
  };

  await part('PDF pages in a note box (desktop)', async () => {
    const { page, m, id, settle, until, pdfs, shows, source, bar, centre, reading } = await inText(false);
    const menuAt = async (p) => {
      await page.mouse.click(p.x, p.y, { button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
      return (await m(() => map.menu())).map((i) => i.title ?? i);
    };
    const pick = async (label) => { await m((l) => map.pick([l]), label); await settle(); };

    same((await pdfs()).map((p) => p.card), [true], 'the PDF in the note is its card, as before');
    let items = await menuAt(await centre());
    ok(items.includes('Show pages') && !items.includes('Show as card'), `its menu offers Show pages (${items})`);
    await pick('Show pages');
    await until(async () => (await source()).includes('|'), 'Show pages writes a size into the note');
    ok(/^Paper\n!\[\[text\.pdf\|\d+x\d+\]\]\nafter$/.test(await source()), `only that line changed (${JSON.stringify(await source())})`);
    await shows(1);
    await settle();
    let [p] = await pdfs();
    ok(p.w > 180 && p.w <= 300 && p.h > p.w, `a page, inside the note box (${p.w} x ${p.h})`);
    const box = await m((i) => map.noteBox(i), id);
    ok(p.x >= box.left && p.x + p.w <= box.right && p.y + p.h <= box.bottom, `…and the box holds all of it (${JSON.stringify(box)})`);
    const written = await source();

    // Selected: the bar, and the page turns. The file stays.
    await page.mouse.click(1100, 700); await settle();
    same(await bar(), null, 'no bar without a selection');
    same((await pdfs())[0].label, '1 / 12', 'the page says where it is');
    let c = await centre();
    await page.mouse.click(c.x, c.y); await settle();
    same(await m(() => map.editing()), null, 'a click on the page types nothing');
    same(await m(() => map.selectedIds()), [id], '…it selects the note');
    let b = await bar();
    ok(b !== null, 'the selected note has the bar');
    same(b.words, '1 / 12', 'the bar says where it is');
    same((await pdfs())[0].label, null, '…so the page does not say it again');
    await page.mouse.click(b.on.x, b.on.y); await shows(2);
    await page.keyboard.press('PageDown'); await shows(3);
    same(await source(), written, 'turning changes nothing in the file');

    // Full screen from the bar and by a double click; turning there is seen on the map.
    b = await bar();
    await page.mouse.click(b.full.x, b.full.y);
    await until(async () => (await reading()) === '3', 'full screen at the page shown');
    await page.keyboard.press('ArrowRight');
    await until(async () => (await reading()) === '4', 'full screen turns');
    await page.keyboard.press('Escape'); await settle();
    await shows(4);
    same((await m(() => map.pdfReads())).list.map((x) => [x.page, x.pages]), [[4, 12]], 'and it is told as read');
    c = await centre();
    await page.mouse.click(c.x, c.y); await page.mouse.click(c.x, c.y);
    await until(async () => (await reading()) === '4', 'a double click opens it full screen');
    await page.keyboard.press('Escape'); await settle();

    // Zoomed: the page is drawn where the note is.
    await m(() => map.look(-100, -100, 1.5)); await settle();
    await shows(4);
    await m(() => map.look(-100, -100, 1)); await settle();

    items = await menuAt(await centre());
    ok(items.includes('Show as card') && items.includes('Start at this page') && !items.includes('Show pages'), `a page's menu (${items})`);
    await pick('Start at this page');
    ok(/\n!\[\[text\.pdf#page=4\|\d+x\d+\]\]\n/.test(await source()), `the line starts at page 4 (${JSON.stringify(await source())})`);
    await menuAt(await centre()); await pick('Show as card');
    same(await source(), 'Paper\n![[text.pdf#page=4]]\nafter', 'Show as card takes the size off');
    same((await pdfs()).map((x) => x.card), [true], 'and it is the card again');
    same(await bar(), null, 'no bar on a card');
    await m(() => map.undo()); await settle();
    await shows(4);
    await page.close();
  });

  await part('PDF pages in a Node title (desktop)', async () => {
    const { page, m, settle, until, shows, bar, centre } = await inText(false);
    await m(() => map.addLeaf(map.rootId(), '![[text.pdf]]')); await settle();
    const node = 'g[data-id="leaf-![[text.pdf]]"]';
    await m(() => map.lookAt('![[text.pdf]]', 1)); await settle();
    const c = await centre(node);
    await page.mouse.click(c.x, c.y, { button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [c.x, c.y]);
    await m(() => map.pick(['Show pages'])); await settle();
    const title = () => m(() => map.topicOf('leaf-![[text.pdf]]').title);
    await until(async () => (await title()).includes('|'), 'Show pages writes a size into the title');
    await shows(1, node);
    await settle();
    await page.mouse.click(1100, 700); await settle();
    const p = await centre(node);
    await page.mouse.click(p.x, p.y); await settle();
    const b = await bar();
    ok(b !== null && b.words === '1 / 12', `the Node has the bar (${JSON.stringify(b)})`);
    await page.mouse.click(b.on.x, b.on.y); await shows(2, node);
    await page.close();
  });

  await part('PDF pages in a note (phone)', async () => {
    const { page, m, id, settle, until, pdfs, shows, source, bar, centre, reading } = await inText(true);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const cdp = await page.context().newCDPSession(page);
    const long = async (p) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
      await page.waitForTimeout(500);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await settle();
    };

    // The note's page: hold the PDF's card for its menu.
    const spot = async () => { const box = await m((i) => map.noteBox(i), id); return { x: box.left + 30, y: box.top + 14 }; };
    await tap(await spot());
    await tap(await spot());
    ok(await m(() => map.notePage() !== null), 'phone: the note\'s page is open');
    const sheet = '[data-note-page]';
    await long(await centre(sheet));
    let items = (await m(() => map.menu() ?? [])).map((i) => i.title ?? i);
    ok(items.includes('Show pages'), `phone: holding the card offers Show pages (${items})`);
    await m(() => map.pick(['Show pages'])); await settle();
    await until(async () => (await source()).includes('|'), 'phone: Show pages writes a size');
    await shows(1, sheet);
    await settle();
    let b = await bar();
    ok(b !== null && b.words === '1 / 12' && b.count === 1, `phone: the page in the note has its bar under it (${JSON.stringify(b)})`);
    for (const k of ['on', 'full']) ok(b[k].w >= 43 && b[k].h >= 43, `phone: ${k} can be touched (${b[k].w} x ${b[k].h})`);
    await tap(b.on); await shows(2, sheet);
    await tap(await centre(sheet));
    await until(async () => (await reading()) === '2', 'phone: a tap on the page opens it full screen');
    const close = await m(() => { const r = document.querySelector('[data-read="close"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await tap(close);
    same(await reading(), null, 'phone: ✕ closes it');
    ok(await m(() => map.notePage() !== null), 'phone: back on the note\'s page');
    same(await m(() => map.editing()), null, 'phone: and nothing is typed');
    ok((await source()).startsWith('Paper\n![[text.pdf|'), 'phone: the file is as Show pages left it');
    await long(await centre(sheet));
    items = (await m(() => map.menu() ?? [])).map((i) => i.title ?? i);
    ok(items.includes('Show as card') && items.includes('Start at this page'), `phone: holding the page offers the rest (${items})`);
    await m(() => map.pick(['Start at this page'])); await settle();
    ok(/text\.pdf#page=2\|/.test(await source()), `phone: the line starts at page 2 (${JSON.stringify(await source())})`);
    await page.close();
  });

  await part('PDF pages in a note: out of sight and back (desktop)', async () => {
    const { page, m, id, settle, until, shows, scope } = await inText(false, 'Paper\n![[text.pdf|250x354]]');
    await shows(1);
    await m(() => map.look(-6000, -6000, 1)); await settle();
    ok(!(await m((i) => map.note(i).drawn, id)), 'panned away: the note is not on the page');
    // Back, zoomed in: the page is drawn sharp, with nothing selected or typed to draw the map again.
    await m(() => map.look(238, 29, 4.5)); await settle();
    const wide = () => m(async (s) => {
      const src = /url\("(.*)"\)/.exec(document.querySelector(`${s} .fn-pdf`).style.backgroundImage)?.[1];
      if (!src) return 0;
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.naturalWidth;
    }, scope);
    await until(async () => (await wide()) > 1000, 'back in sight: the page is asked for again, sharp');
    await page.close();
  });

  await part('PDF pages in a long note and in a Node’s note (phone)', async () => {
    const { page, m, id, settle, shows, pdfs } = await inText(true, `Long\n${'a line of words\n'.repeat(100)}![[text.pdf|250x354]]`);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const sheet = '[data-note-page]';
    const spot = async () => { const box = await m((i) => map.noteBox(i), id); return { x: box.left + 30, y: box.top + 14 }; };
    await tap(await spot());
    await tap(await spot());
    ok(await m(() => map.notePage() !== null), 'phone: the long note\'s page is open');
    await m(() => { const body = document.querySelector('[data-note-page] .fn-page-body'); body.scrollTop = body.scrollHeight; });
    await settle();
    await shows(1, sheet);
    same((await pdfs(sheet))[0].left, 1, 'phone: a page far down the note is drawn once scrolled to');
    await m(() => map.clickButton('✕')); await settle();

    // The same PDF in a Node's title and in its note: each keeps its own page.
    await m(() => map.addLeaf(map.rootId(), '![[text.pdf|100x141]]')); await settle();
    await m(() => map.setNoteOf('![[text.pdf|100x141]]', '![[text.pdf#page=5|250x354]]')); await settle();
    await m(() => map.lookAt('![[text.pdf|100x141]]', 1)); await settle();
    const node = 'g[data-id="leaf-![[text.pdf|100x141]]"]';
    await shows(1, node);
    const mark = await m(() => map.noteMark('![[text.pdf|100x141]]'));
    await tap({ x: mark.x + mark.w / 2, y: mark.y + mark.h / 2 });
    ok(await m(() => map.notePage() !== null), 'phone: the Node\'s note page is open');
    await shows(5, sheet);
    same([(await pdfs(node))[0].left, (await pdfs(sheet))[0].left], [1, 5], 'phone: the title shows its page and the note its own');
    await page.close();
  });
}
