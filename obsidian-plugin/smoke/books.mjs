// Books in a real browser (src/books/, docs/design/read-books.md §6): the unit tests say what the cleaner lets through, this says what
// a browser makes of it. Every attack of src/books/book.samples.ts is drawn, pressed, pointed at and focused: no code runs, and
// nothing is asked of the web. The same attacks put in a page as they are do both, so the check is one that can fail.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

async function host(out) {
  await build({ entryPoints: [join(here, 'books.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(out, 'books.js'), logLevel: 'warning' });
  const asked = [];
  const server = createServer((req, res) => {
    if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>books</title><body><script src="/books.js"></script>'); return; }
    if (req.url === '/books.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(readFileSync(join(out, 'books.js'))); return; }
    if (req.url !== '/favicon.ico') asked.push(req.url);
    res.writeHead(404); res.end();
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  server.unref();
  return { url: `http://localhost:${server.address().port}`, asked };
}

export async function bookChecks({ part, browser, same, ok, phoneOptions, out }) {
  let hosted;
  const open = async (mobile) => {
    hosted ??= await host(out);
    const page = await browser.newPage(mobile ? phoneOptions() : { viewport: { width: 1000, height: 700 } });
    const trouble = [], beyond = [];
    page.on('pageerror', (e) => trouble.push(e.message));
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith('blob:') && u !== `${hosted.url}/` && u !== `${hosted.url}/books.js` && !u.endsWith('/favicon.ico')) beyond.push(u); });
    page.on('popup', () => beyond.push('a window'));
    await page.goto(`${hosted.url}/`);
    return { page, trouble, beyond };
  };

  for (const phone of [false, true]) {
    await part(`books made to do harm (${phone ? 'phone' : 'desktop'})`, async () => {
      const { page, trouble, beyond } = await open(phone);
      const got = await page.evaluate(async (web) => {
        const { draw, poke, attacks, hits, followed } = window.books, all = attacks(web);
        const app = window.app, title = document.title, tags = new Set(), attrs = new Set(), links = [];
        for (const [name, html] of Object.entries(all)) {
          const el = draw(`<p>before</p>${html}<p>after</p>`);
          await new Promise((r) => { requestAnimationFrame(r); });
          if (!el.textContent.includes('after')) links.push(`${name}: what follows is gone`);
          for (const e of el.querySelectorAll('*')) {
            tags.add(e.localName);
            for (const a of e.attributes) { attrs.add(a.name); if (a.name === 'src' && !a.value.startsWith('blob:')) links.push(`${name}: ${a.value}`); }
          }
          poke(el);
        }
        await new Promise((r) => { setTimeout(r, 300); });
        return { hits, links, tags: [...tags], attrs: [...attrs].sort(), followed: followed.map((l) => ('web' in l ? l.web : l.path)), same: window.app === app && document.title === title && typeof window.hit === 'function' };
      }, hosted.url);
      same(got.hits, [], 'no code of a book runs');
      same(beyond, [], 'nothing is asked of the web, and no window opens');
      same(hosted.asked, [], '…nor does anything reach the server');
      same(got.links, [], 'pictures are those of the book');
      same(got.tags.filter((t) => /script|style|iframe|object|embed|svg|math|link|meta|base|form|input|button|video|audio|template|x-/.test(t)), [], 'none of those elements');
      same(got.attrs.filter((a) => !['alt', 'colspan', 'data-place', 'dir', 'hidden', 'lang', 'role', 'rowspan', 'src', 'start', 'tabindex', 'type', 'value'].includes(a)), [], 'no other attributes');
      same([...new Set(got.followed)].sort(), [`${hosted.url}/ping`, 'OPS/c.xhtml'].sort(), 'only the ordinary links tell the reader');
      ok(got.same, 'names in a book hide nothing of the page');
      same(trouble, [], 'no errors on the page');
      await page.close();
    });
  }

  await part('books: the same attacks, not cleaned (the check can fail)', async () => {
    const { page, beyond } = await open(false);
    const hits = await page.evaluate(async (web) => {
      const { poke, attacks, hits } = window.books;
      for (const [name, html] of Object.entries(attacks(web))) {
        if (['refresh', 'base', 'frame', 'linkScript', 'linkFile', 'linkData', 'form', 'prefetch', 'clobber'].includes(name)) continue; // (these leave the page)
        const el = document.createElement('div');
        document.body.append(el);
        el.append(document.createRange().createContextualFragment(html));
        poke(el);
      }
      await new Promise((r) => { setTimeout(r, 300); });
      return [...new Set(hits)];
    }, hosted.url);
    ok(['script', 'imgError', 'svgLoad', 'custom', 'linkClick'].every((n) => hits.includes(n)), `their code runs (${hits.join(' ')})`);
    ok(['scriptFile', 'imgWeb', 'styleOwn', 'object'].every((n) => beyond.some((u) => u.endsWith(`/${n}`))), `and they reach the web (${beyond.length})`);
    hosted.asked.length = 0;
    await page.close();
  });

  await part('a book is drawn (phone)', async () => {
    const { page, trouble } = await open(true);
    const got = await page.evaluate(async () => {
      const { draw, followed, ANCHOR } = window.books;
      const el = draw('<h1 id="t">第一章</h1><p>他把<ruby>額<rt>é</rt></ruby>推開。<a href="#t">回去</a> <a href="https://a.example/">web</a></p><img src="dot.png" alt="a dot"/><img src="gone.png" alt="a map"/><table><tr><td colspan="2">x</td></tr></table>');
      const img = el.querySelector('img');
      await img.decode();
      const [back, web] = el.querySelectorAll('a');
      back.click();
      web.focus();
      web.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      return { text: el.textContent, dot: [img.naturalWidth, img.alt], pictures: el.querySelectorAll('img').length, place: el.querySelector(`[${ANCHOR}="t"]`).localName, ids: el.querySelectorAll('[id]').length, span: el.querySelector('td').colSpan, followed, href: web.hasAttribute('href'), focus: document.activeElement === web };
    });
    same(got.text, '第一章他把額é推開。回去 weba mapx', 'its words, and those of a picture that is not there');
    same([got.dot, got.pictures, got.place, got.ids, got.span], [[1, 'a dot'], 1, 'h1', 0, 2], 'its picture, places and table');
    same(got.followed, [{ path: 'OPS/c.xhtml', anchor: 't' }, { web: 'https://a.example/' }], 'links are told to the reader, by a press or Enter');
    same([got.href, got.focus], [false, true], 'and are no addresses of the page');
    same(await page.evaluate(() => window.books.draw('<p>x</p>\n'.repeat(130000)).querySelectorAll('p').length), 130000, 'a whole book in one chapter is drawn too');
    same(trouble, [], 'no errors on the page');
    await page.close();
  });

  await part('highlights: words selected on a computer are found on a phone (desktop)', async () => {
    const { page, trouble } = await open(false);
    const got = await page.evaluate(() => window.books.marks(400));
    ok(got.named > 330, `most of what is selected are words (${got.named})`);
    same(got.wrong, [], 'each is found again at the same place, on a page of another width');
    same([got.ruby, got.hidden, got.outside], ['時計', 'The hidden note.', null], 'without the reading above a word; also a note that a link has shown; nothing of another page');
    same(trouble, [], 'no errors on the page');
    await page.close();
  });

  /** Where the words [words] of the page are, to drag the mouse over. */
  const ends = (page, words) => page.evaluate((w) => {
    for (const p of document.querySelectorAll('.fn-book-flow p')) {
      const i = p.firstChild.textContent.indexOf(w);
      const r = document.createRange();
      if (i < 0) continue;
      r.setStart(p.firstChild, i);
      r.setEnd(p.firstChild, i + w.length);
      const rects = [...r.getClientRects()], a = rects[0], b = rects.at(-1), frame = document.querySelector('.fn-book-frame').getBoundingClientRect();
      if (a.left < frame.left - 1 || a.right > frame.right + 1) continue; // (on another page)
      return { from: [a.left + 1, a.top + a.height / 2], to: [b.right - 1, b.top + b.height / 2] };
    }
    return null;
  }, words);
  const select = async (page, words) => {
    const { from, to } = await ends(page, words);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 3 });
    await page.mouse.up();
    await page.locator('.fn-book-mark').waitFor();
    return from;
  };

  await part('highlights: marked, changed, deleted and taken back with the mouse and keys (desktop)', async () => {
    const { page, trouble } = await open(false);
    const painted = () => page.evaluate(() => window.reading.painted());
    const bar = page.locator('.fn-book-mark'), press = (id) => page.locator(`.fn-book-mark [data-book="${id}"]`).click();
    await page.evaluate(() => window.reading.read(true));
    const at = await select(page, 'counted the waves');
    await press('mark-green');
    same([await painted(), await bar.count()], [['green: counted the waves'], 0], 'a colour marks the words, and the bar goes');
    await page.waitForFunction(() => window.reading.marked().length === 1);
    same(await page.evaluate(() => window.reading.marked()), ['counted the waves green'], 'and it is in the file');

    await page.mouse.click(at[0] + 3, at[1]);
    await bar.locator('[data-book="mark-delete"]').waitFor();
    await press('mark-note');
    await page.keyboard.type('the sea');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    same([await painted(), await bar.count()], [['green: counted the waves', 'note: counted the waves'], 0], 'a note underlines it (the arrow key turned no page)');
    await page.mouse.click(at[0] + 3, at[1]);
    same(await bar.locator('textarea').inputValue(), 'the sea', 'and shows with it');
    await press('mark-blue');
    await page.mouse.click(at[0] + 3, at[1]);
    await press('mark-delete');
    same(await painted(), [], 'deleted');
    await page.keyboard.press('Control+z');
    same(await painted(), ['blue: counted the waves', 'note: counted the waves'], 'Ctrl+Z puts it back');

    await select(page, 'before the tide');
    await page.keyboard.press('Control+Alt+h');
    ok((await painted()).includes('blue: counted the waves | before the tide'), 'Ctrl+Alt+H marks in the colour used last');
    await select(page, 'before the tide');
    await page.keyboard.press('Control+Alt+h');
    ok((await painted()).includes('blue: counted the waves'), 'and takes it off again');
    await page.keyboard.press('Control+z');
    await select(page, 'walked by the sea');
    await press('mark-pink');

    await page.locator('[data-book="contents"]').click();
    await page.locator('[data-book="tab-highlights"]').click();
    same(await page.locator('.fn-book-card > span').allTextContents(), ['walked by the sea', 'counted the waves', 'before the tide'], 'the list, in the order of the book');
    same(await page.locator('.fn-book-card > small').first().textContent(), 'today');
    for (let i = 0; i < 3; i++) await page.locator('[data-book="next"]').click();
    ok((await page.locator('.fn-book-where').textContent()).startsWith('4 / '), '(another page)');
    await page.locator('[data-book="contents"]').click();
    await page.locator('.fn-book-card').nth(1).click();
    ok((await page.locator('.fn-book-where').textContent()).startsWith('1 / '), 'a line of the list shows its page');

    await page.waitForFunction(() => window.reading.marked().some((m) => m.startsWith('walked')));
    await page.evaluate(() => window.reading.read());
    await page.waitForFunction(() => window.reading.painted().length > 0);
    same(await painted(), ['blue: counted the waves | before the tide', 'note: counted the waves', 'pink: walked by the sea'], 'opened again, they are there');
    // The same words selected again are that highlight, with what was written.
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
    await select(page, 'walked by the sea');
    await press('mark-note');
    await page.keyboard.type('first');
    await page.keyboard.press('Enter');
    await select(page, 'walked by the sea');
    same([await bar.locator('textarea').inputValue(), await bar.locator('[data-book="mark-delete"]').count()], ['first', 1], 'marked words that are selected again show their note');
    await page.keyboard.press('Escape');

    // Deleted on the phone while a note is typed: what is typed is kept.
    await select(page, 'walked by the sea');
    await bar.locator('textarea').fill('typed here');
    await page.evaluate(async () => { window.reading.phoneDeletes(); await window.reading.check(); });
    await page.waitForFunction(() => !window.reading.painted().some((p) => p.startsWith('pink')));
    await bar.locator('textarea').press('Enter');
    await page.waitForFunction(() => window.reading.marked().includes('walked by the sea pink "typed here"'));

    // A drag that begins beside the text.
    const { to } = await ends(page, 'The keeper of the clocks');
    const frame = await page.locator('.fn-book-frame').boundingBox();
    await page.mouse.move(frame.x - 12, to[1]);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 3 });
    await page.mouse.up();
    await bar.waitFor({ timeout: 2000 });
    same(trouble, [], 'no errors on the page');
    await page.close();
  });

  await part('the book reader: pages, contents, find, text size (desktop)', async () => {
    const { page, trouble, beyond } = await open(false);
    const where = () => page.locator('.fn-book-where').textContent();
    const heading = () => page.locator('.fn-book-name').textContent();
    const seen = () => page.evaluate(() => window.reading.seen());
    const saved = () => page.evaluate(() => JSON.parse(window.reading.kept.get('forma-book:m') ?? 'null'));
    await page.evaluate(() => window.reading.read(true));
    ok((await where()).startsWith('1 / ') && (await heading()) === 'The Clocks · One', 'opens at the start');
    const pages = Number((await where()).split('/ ')[1].split(' ')[0]);
    ok(pages > 3, `the first chapter has several pages (${pages})`);
    same([await saved(), (await seen()).cut], [null, 0], 'looking keeps nothing, and no line is cut');
    const first = (await seen()).ids;

    await page.keyboard.press('ArrowRight');
    const second = await seen();
    ok((await where()).startsWith('2 / ') && second.cut === 0 && !second.ids.includes(first[2]), 'the right arrow turns the page');
    ok((await saved()).progression > 0, 'and the place is kept on the device');
    await page.keyboard.press('Space');
    ok((await where()).startsWith('3 / '), 'Space turns');
    await page.keyboard.press('Shift+Space');
    ok((await where()).startsWith('2 / '), 'Shift+Space turns back');
    await page.mouse.move(300, 300);
    await page.mouse.wheel(0, 120);
    ok((await where()).startsWith('3 / '), 'one roll of the wheel is one page');
    await page.locator('[data-book="prev"]').click();
    ok((await where()).startsWith('2 / '), 'the arrow button turns back');

    for (let i = 2; i < pages; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    ok((await heading()).endsWith('Two') && (await where()).startsWith('1 / '), 'past the last page is the next chapter');
    await page.keyboard.press('ArrowLeft');
    ok((await heading()).endsWith('One') && (await where()).startsWith(`${pages} / ${pages}`), 'and back to the last page of the one before');

    await page.locator('[data-book="contents"]').click();
    await page.locator('.fn-book-line', { hasText: 'Three' }).click();
    ok((await heading()).endsWith('Three') && (await where()).startsWith('1 / '), 'a line of the contents goes there');

    await page.keyboard.press('Control+f');
    await page.locator('.fn-book-panel input').fill('lighthouse');
    await page.locator('.fn-book-line mark').first().waitFor();
    same(await page.locator('.fn-book-note').textContent(), '1 found.', 'found once, across two elements');
    await page.locator('.fn-book-line').first().click();
    ok((await heading()).endsWith('Two') && (await seen()).ids.includes('2-40'), 'the page with the words is shown');
    same(await page.evaluate(() => [...CSS.highlights.values()].map((h) => [...h].map(String).join(''))), ['lighthouse'], 'and they are marked');

    await page.locator('[data-book="size"]').click();
    const before = await where();
    for (let i = 0; i < 4; i++) await page.locator('[data-book="larger"]').click();
    ok((await where()) !== before && (await seen()).cut === 0 && (await page.evaluate(() => window.reading.kept.get('forma-book-size'))) === '1.75', 'larger text makes more pages, and the size is kept');
    await page.keyboard.press('Escape');

    await page.evaluate(() => window.reading.read());
    ok((await heading()).endsWith('Three'), 'opened again, it is at the last page turned or line of contents (not where a search looked)');
    same([trouble, beyond], [[], []], 'no errors, nothing asked of the web');
    await page.close();
  });

  await part('the book reader: the phone, links and notes (desktop)', async () => {
    const { page, trouble } = await open(false);
    const bar = () => page.locator('.fn-book-bar').textContent();
    const heading = () => page.locator('.fn-book-name').textContent();
    await page.evaluate(async () => { await window.reading.read(true); window.reading.phoneRead(2, 0.5); await window.reading.read(); });
    ok((await heading()).endsWith('Two') && (await bar()).startsWith('From the phone: 50%') && (await bar()).includes('Back to start'), 'opens where the phone stopped, with the way back');
    same(await page.evaluate(() => window.reading.kept.size), 0, 'going there is no reading: nothing is kept');
    await page.locator('[data-book="back"]').click();
    ok((await heading()).endsWith('One') && (await bar()).includes('Go there'), 'Back returns, and the way there stays offered');
    await page.locator('[data-book="go"]').click();
    ok((await heading()).endsWith('Two'), 'Go there goes');
    await page.locator('[data-book="dismiss"]').click();
    ok(!(await page.locator('.fn-book-bar').isVisible()), 'and the bar can be closed');

    await page.keyboard.press('ArrowRight');
    await page.evaluate(async () => { window.reading.phoneRead(3, 0.5, -1000); await window.reading.check(); });
    ok((await heading()).endsWith('Two') && (await bar()).startsWith('On the phone:') && (await bar()).includes('Three'), 'a newer place while the book is open is only offered');
    await page.locator('[data-book="go"]').click();
    ok((await heading()).endsWith('Three'), 'until it is asked for');

    // Opened at one place, and a slow folder then has a newer one: the way back to where this device was stays.
    await page.evaluate(async () => { await window.reading.read(true); window.reading.phoneRead(2, 0.5); await window.reading.read(); window.reading.phoneRead(3, 0.5, -1000); await window.reading.check(); });
    ok((await bar()).startsWith('On the phone:') && (await bar()).includes('Back to start'), 'a newer offer keeps the way back');
    await page.locator('[data-book="back"]').click();
    ok((await heading()).endsWith('One') && (await bar()).includes('Go there'), 'which leads there');

    await page.evaluate(() => window.reading.read(true));
    await page.getByRole('link', { name: 'the web' }).click();
    same(await page.evaluate(() => window.reading.webs), ['https://a.example/x'], 'a web link is handed to the app, which asks');
    await page.getByRole('link', { name: 'a note' }).click();
    ok((await heading()).endsWith('Three') && (await page.locator('aside').isVisible()) && (await page.evaluate(() => window.reading.seen().ids.includes('The'))), 'a link to a hidden note shows it, on its page');
    same(trouble, [], 'no errors on the page');
    await page.close();
  });

  /** A page with the reader, and what it tells the other devices. */
  const telling = async () => {
    const { page, trouble } = await open(false);
    const told = () => page.evaluate(() => window.reading.told());
    const where = () => page.locator('.fn-book-where').textContent();
    const chapter = async (name) => { await page.locator('[data-book="contents"]').click(); await page.locator('.fn-book-line', { hasText: name }).click(); };
    const height = (px) => page.evaluate((h) => { document.body.firstElementChild.style.height = `${h}px`; }, px);
    const kept = (v) => page.evaluate((o) => { window.reading.kept.set('forma-book:m', JSON.stringify({ at: Date.now() - 86400000, ...o })); }, v);
    return { page, trouble, told, where, chapter, height, kept };
  };

  await part('the book reader: what the other devices are told (desktop)', async () => {
    const { page, trouble, told, where, chapter, height, kept } = await telling();
    await page.evaluate(async () => { await window.reading.read(true); window.reading.phoneRead(2, 0.5); await window.reading.read(); });
    await page.locator('[data-book="back"]').click();
    await page.locator('[data-book="go"]').click();
    await page.keyboard.press('Control+f');
    await page.locator('.fn-book-panel input').fill('lighthouse');
    await page.locator('.fn-book-line mark').first().waitFor();
    await page.locator('.fn-book-line').first().click();
    same(await told(), [], 'opening, going to the phone\'s place, Back and a search say nothing');

    await page.keyboard.press('ArrowRight');
    const [turned] = await told();
    same([turned.title, turned.href, turned.spine, turned.finished], ['The Clocks', 'OPS/c2.xhtml', 2, false], 'a page turned does');
    ok(turned.progression > 0 && turned.progression < 1 && turned.percent === Math.round(turned.fraction * 100) && Math.abs(Date.now() - turned.at) < 5000, 'with how far, and when');
    await page.evaluate(() => window.reading.read());
    same(await told(), [turned], 'opened again it says the same, with the time of then');

    await chapter('Three');
    const pages = Number((await where()).split('/ ')[1].split(' ')[0]);
    for (let i = 1; i < pages; i++) await page.keyboard.press('ArrowRight');
    same((await told()).map((r) => r.finished).slice(-2), [false, true], 'on the last page the book is read');
    await page.keyboard.press('ArrowLeft');
    same((await told()).at(-1).finished, false, 'and a page back it is not');

    // The same book in another tab was read on since: a window that changes size does not put the older place back.
    const others = (n) => page.waitForFunction((was) => !document.querySelector('.fn-book-where').textContent.includes(`/ ${was} `), n);
    await page.keyboard.press('ArrowRight');
    await height(350);
    await others(pages);
    same((await told()).at(-1).finished, true, 'more pages in a smaller window do not take that back');
    await height(600);
    await page.waitForFunction((was) => document.querySelector('.fn-book-where').textContent.includes(`/ ${was} `), pages);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    same((await told()).at(-1).finished, false, 'going back does');
    const newer = await page.evaluate(() => {
      const s = JSON.stringify({ ...JSON.parse(window.reading.kept.get('forma-book:m')), href: 'OPS/c2.xhtml', spine: 2, at: Date.now() + 1000 });
      window.reading.kept.set('forma-book:m', s);
      return s;
    });
    await height(1700);
    await page.waitForFunction(() => { const [at, all] = document.querySelector('.fn-book-where').textContent.split(' · ')[0].split(' / '); return at === all; });
    same(await page.evaluate(() => window.reading.kept.get('forma-book:m')), newer, 'the later place of another tab stays');

    // The first page of the last chapter, in a window so high that all of it shows, and then not any more.
    await page.evaluate(async () => { await window.reading.read(true); });
    await chapter('Three');
    await height(8000);
    await page.locator('[data-book="next"][disabled]').waitFor();
    const high = (await told()).at(-1).finished;
    await height(600);
    await page.locator('[data-book="next"]:not([disabled])').waitFor();
    same([high, (await told()).at(-1).finished], [true, false], 'a window made higher and lower again is no reading');

    // A last chapter that is only pictures has one page until they have come.
    const early = await page.evaluate(async () => {
      await window.reading.read(true, 'last');
      document.querySelector('[data-book="contents"]').click();
      [...document.querySelectorAll('.fn-book-line')].at(-1).click();
      return window.reading.told().at(-1);
    });
    await page.waitForFunction(() => /^1 \/ [2-9]/.test(document.querySelector('.fn-book-where').textContent));
    same([early.href, early.finished, (await told()).at(-1).finished], ['OPS/c3.xhtml', false, false], 'pictures that have not come yet are not taken for read');
    while (!(await page.locator('[data-book="next"]').isDisabled())) await page.keyboard.press('ArrowRight');
    same((await told()).at(-1).finished, true, 'the last of them is');
    // Closing pictures without a word: looked at from the start of the book, and turned to from its last words.
    await page.evaluate(() => window.reading.read(true, 'closing'));
    await chapter('Three');
    await page.waitForFunction(() => /^1 \/ [2-9]/.test(document.querySelector('.fn-book-where').textContent));
    while (!(await page.locator('[data-book="next"]').isDisabled())) await page.keyboard.press('ArrowRight');
    same((await told()).at(-1).finished, false, 'closing pictures looked at from the start are no end');
    while ((await told()).at(-1).href !== 'OPS/c2.xhtml') await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowRight');
    const closing = (await told()).slice(-2).map((r) => [r.href, r.finished]);
    same(closing, [['OPS/c2.xhtml', true], ['OPS/c3.xhtml', true]], 'from the last words on to the closing pictures it stays read');

    // Kept by a Forma that did not ask whether it was the end: that is told once its pictures have come.
    await kept({ href: 'OPS/c3.xhtml', spine: 3, progression: 0.99 });
    await page.evaluate(() => window.reading.read(false, 'closing'));
    await page.waitForFunction(() => window.reading.told().length > 0);
    same([(await told()).map((r) => r.finished), await page.evaluate(() => JSON.parse(window.reading.kept.get('forma-book:m')).finished)], [[true], true], 'a book read to its last picture by an earlier Forma is read');

    // Too low to show a page: how many there are is not known.
    await page.evaluate(async () => { await window.reading.read(true); document.body.firstElementChild.style.height = '150px'; });
    await page.waitForFunction(() => document.querySelector('.fn-book-area').clientHeight < 80);
    await chapter('Three');
    same((await told()).at(-1).finished, false, 'a last chapter that cannot be shown is not read');
    await page.evaluate(async () => { await window.reading.read(true); });
    await page.keyboard.press('ArrowRight');

    // The phone read the last page; here only the sources after it are looked at. (The same from the middle is no end.)
    for (const [at, finished] of [[0.999, true], [0.1, false]]) {
      await page.evaluate(async (share) => { await window.reading.read(true, 'sources'); window.reading.phoneRead(2, share); await window.reading.read(false, 'sources'); }, at);
      if (finished) await page.keyboard.press('ArrowRight');
      else { await chapter('References'); await page.keyboard.press('ArrowRight'); }
      const last = (await told()).at(-1);
      same([last.href, last.percent, last.finished], ['OPS/c3.xhtml', 100, finished], `the sources, after ${at} of the last chapter`);
    }
    // Read to its end here long ago, and again from the start on the phone.
    await page.evaluate(async () => {
      const old = JSON.stringify({ href: 'OPS/c2.xhtml', spine: 2, progression: 0.99, at: Date.now() - 86400000, finished: true });
      await window.reading.read(true, 'sources');
      window.reading.kept.set('forma-book:m', old);
      window.reading.phoneRead(1, 0.4);
      await window.reading.read(false, 'sources');
    });
    await chapter('References');
    same((await told()).map((r) => r.finished), [true, false], 'its sources, looked at from there, are no end');
    // Read to its end here; opened again, its sources are looked at. The same, kept by a Forma that did not ask whether it was the end.
    for (const finished of [true, undefined]) {
      await page.evaluate(async (ended) => {
        await window.reading.read(true, 'sources');
        window.reading.kept.set('forma-book:m', JSON.stringify({ href: 'OPS/c2.xhtml', spine: 2, progression: 0.99, at: Date.now() - 86400000, finished: ended }));
        await window.reading.read(false, 'sources');
      }, finished);
      await chapter('References');
      same((await told()).map((r) => r.finished), [true, true], `a book that was read stays so (${finished})`);
    }
    same(trouble, [], 'no errors on the page');
    await page.close();
  });

  await part('the book reader: when a book is finished (desktop)', async () => {
    const { page, trouble, told, chapter, kept } = await telling();
    // As good as at the end here, and read to it on the phone since: there is nowhere to go, but it is read.
    for (const finished of [false, undefined]) {
      await kept({ href: 'OPS/c2.xhtml', spine: 2, progression: 0.95, finished });
      await page.evaluate(() => { window.reading.kept.set('forma-book-size', '2'); window.reading.phoneRead(2, 0.99, 0, true); return window.reading.read(false, 'sources'); });
      ok(!(await page.locator('.fn-book-bar').isVisible()), '(the same place)');
      await chapter('References');
      same((await told()).at(-1).finished, true, `what the phone finished stays finished (${finished})`);
    }
    await page.evaluate(() => window.reading.kept.delete('forma-book-size'));
    // Kept by an earlier Forma, and read elsewhere on the phone since: whether it was finished here is not known, and not said.
    await kept({ href: 'OPS/c2.xhtml', spine: 2, progression: 0.99 });
    await page.evaluate(() => { window.reading.phoneRead(1, 0.4); return window.reading.read(false, 'sources'); });
    same(await told(), [], 'what is not known is not told');
    // From the last page to a source and back by the links of the book, and on.
    await kept({ href: 'OPS/c2.xhtml', spine: 2, progression: 0.99, finished: true });
    await page.evaluate(() => { window.reading.phoneRead(1, 0.4, 2 * 86400000); return window.reading.read(false, 'sources'); });
    await page.getByRole('link', { name: 'its source' }).click();
    await page.getByRole('link', { name: 'back up' }).click();
    await page.keyboard.press('ArrowRight');
    same((await told()).map((r) => [r.href, r.finished]), [['OPS/c2.xhtml', true], ['OPS/c3.xhtml', true]], 'a note looked at and left again does not take the end away');
    // The same page left long ago is no way back for a link that is followed after a search.
    await chapter('One');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Control+f');
    await page.locator('.fn-book-panel input').fill('3-59');
    await page.locator('.fn-book-line mark').first().waitFor();
    await page.locator('.fn-book-line').first().click();
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'back up' }).click();
    await page.keyboard.press('ArrowRight');
    same((await told()).at(-1).finished, false, 'a page left long ago is not what a link leads back to');
    // Opened by a link, a book that an earlier Forma read to its last picture: Back asks again.
    await page.evaluate(() => window.reading.read(true, 'closing'));
    await kept({ href: 'OPS/c3.xhtml', spine: 3, progression: 0.99 });
    await page.evaluate(() => { const p = window.reading.read(false, 'closing'); window.reading.openAt('OPS/c1.xhtml', 0.5); return p; });
    await page.locator('[data-book="back"]').click();
    await page.waitForFunction(() => window.reading.told().length > 0);
    same((await told()).map((r) => r.finished), [true], 'a link followed first does not lose it');
    // Opened at its last page, which was not the last one in a smaller window: Next says it is read.
    await kept({ href: 'OPS/c3.xhtml', spine: 3, progression: 0.99, finished: false });
    await page.evaluate(() => window.reading.read());
    await page.locator('[data-book="next"]').click();
    ok(await page.locator('[data-book="next"]').isDisabled(), '(once)');
    await page.keyboard.press('ArrowRight');
    same((await told()).map((r) => r.finished), [false, true], 'a book opened at its last page is read with Next');
    // Finished here long ago, and read again on the phone, up to a last chapter that is one page here.
    await kept({ href: 'OPS/c3.xhtml', spine: 3, progression: 0.99, finished: true });
    await page.evaluate(() => { window.reading.phoneRead(3, 0.5); const p = window.reading.read(); document.body.firstElementChild.style.height = '8000px'; return p; });
    await page.waitForFunction(() => document.querySelector('.fn-book-where').textContent.startsWith('1 / 1 '));
    await page.keyboard.press('ArrowRight');
    same((await told()).map((r) => [r.progression, r.finished]), [[0.99, true], [0.5, true]], 'read again, it is finished again with Next');
    // The clock was a day ahead and is set right while the book is open: what the phone read since is offered.
    await page.evaluate(async () => { window.reading.clock.ahead = 86400000; await window.reading.read(true); });
    await page.keyboard.press('ArrowRight');
    await page.evaluate(async () => { window.reading.clock.ahead = 0; window.reading.phoneRead(3, 0.5); await window.reading.check(); });
    ok((await page.locator('.fn-book-bar').textContent()).startsWith('On the phone:'), 'the phone is offered after the clock was set right');
    // Finished on the phone, and here only started: Back leads to a book that is not finished.
    await kept({ href: 'OPS/c1.xhtml', spine: 1, progression: 0.3, finished: false });
    await page.evaluate(() => window.reading.read(false, 'sources'));
    await page.locator('[data-book="back"]').click();
    await page.keyboard.press('ArrowRight');
    same((await told()).map((r) => r.finished), [false, false], 'the place that Back leads to is not finished');
    // A search that leads to the last page is no reading.
    await page.evaluate(() => window.reading.read(true, 'sources'));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Control+f');
    await page.locator('.fn-book-panel input').fill('2-59');
    await page.locator('.fn-book-line mark').first().waitFor();
    await page.locator('.fn-book-line').first().click();
    ok((await page.evaluate(() => window.reading.seen().ids)).includes('2-59'), '(its last page)');
    await page.keyboard.press('ArrowRight');
    const next = (await told()).at(-1);
    same([next.href, next.finished], ['OPS/c3.xhtml', false], 'the sources, looked at after a search, are no end');
    // Nor is a link to it; and back from a link, a book that was read to its end is still.
    await page.evaluate(() => window.reading.read(true, 'sources'));
    await page.evaluate(() => window.reading.openAt('OPS/c2.xhtml', 0.999));
    await page.keyboard.press('ArrowRight');
    same((await told()).map((r) => [r.href, r.finished]), [['OPS/c3.xhtml', false]], 'the sources after a link are no end');
    await kept({ href: 'OPS/c2.xhtml', spine: 2, progression: 0.99, finished: true });
    await page.evaluate(() => window.reading.read(false, 'sources'));
    await page.evaluate(() => window.reading.openAt('OPS/c1.xhtml', 0.5));
    await page.locator('[data-book="back"]').click();
    await chapter('References');
    same((await told()).map((r) => r.finished), [true, true], 'nor does a link followed and left again take the end away');
    // A search to the last page, a link followed from there, and back: it is still only looked at.
    await page.evaluate(() => window.reading.read(true, 'sources'));
    await page.evaluate(() => window.reading.openAt('OPS/c2.xhtml', 0.999));
    await page.locator('[data-book="dismiss"]').click();
    await page.evaluate(() => window.reading.openAt('OPS/c1.xhtml', 0.5));
    await page.locator('[data-book="back"]').click();
    await page.keyboard.press('ArrowRight');
    same((await told()).map((r) => [r.href, r.finished]), [['OPS/c3.xhtml', false]], 'back at a page that was only looked at');
    // Read to the end, then larger text: a page forward is still the end, a page back is not.
    await kept({ href: 'OPS/c3.xhtml', spine: 3, progression: 0.5, finished: true });
    await page.evaluate(() => window.reading.read());
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    same((await told()).map((r) => r.finished), [true, true, false], 'on from a place that was the end it stays read');
    await page.evaluate(async () => { await window.reading.read(true); });
    await page.keyboard.press('ArrowRight');

    // The clock was a year ahead when this device was last read on: that is no later reading than the phone's.
    await page.evaluate(async () => {
      const own = JSON.parse(window.reading.kept.get('forma-book:m'));
      window.reading.kept.set('forma-book:m', JSON.stringify({ ...own, at: Date.now() + 365 * 86400000 }));
      window.reading.phoneRead(2, 0.5, 60000);
      await window.reading.read();
    });
    ok((await page.locator('.fn-book-name').textContent()).endsWith('Two') && (await page.locator('[data-book="back"]').isVisible()), 'after a wrong clock the phone\'s place opens, with the way back');
    same(await told(), [], 'and the wrong time is told to nobody');
    await page.keyboard.press('ArrowRight');
    ok(Math.abs(Date.now() - (await told())[0].at) < 5000, 'until a page is turned');
    same(trouble, [], 'no errors on the page');
    await page.close();
  });

  await part('the book reader: a chapter with pictures (desktop)', async () => {
    const { page, trouble } = await open(false);
    const where = () => page.locator('.fn-book-where').textContent();
    const loaded = () => page.evaluate(() => Promise.all([...document.querySelectorAll('.fn-book-flow img')].map((i) => i.decode().catch(() => {}))).then(() => new Promise((r) => { setTimeout(r, 100); })));
    await page.evaluate(() => window.reading.read(true, true));
    await loaded();
    await page.locator('[data-book="contents"]').click();
    await page.locator('.fn-book-line', { hasText: 'Two' }).click();
    await page.keyboard.press('ArrowLeft'); // (the pictures of the chapter are loaded again, after the page is turned)
    await loaded();
    const left = await where();
    ok(left.split(' ')[0] === left.split(' ')[2], `the last page of the chapter before (${left})`);
    await page.evaluate(() => window.reading.read(false, true));
    await loaded();
    same(await where(), left, 'opened again, the same page, though the pictures came after the turn');
    same(trouble, [], 'no errors on the page');
    await page.close();
  });
}
