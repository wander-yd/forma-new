// Word files in a real browser (src/word/, docs/design/read-books.md §4, §6): a file made to do harm runs no code, asks
// nothing of the web and styles nothing but itself; what cannot be shown is said in its place; find, text size, reading
// again, and a phone's width. The unit tests say what the lists let through; this says what a browser makes of it.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

async function host(out) {
  await build({
    entryPoints: [join(here, 'word.ts')], bundle: true, format: 'iife', target: 'es2020', outfile: join(out, 'word.js'), logLevel: 'warning',
    alias: { jszip: join(here, '..', 'src', 'word', 'jszip.ts') },
  });
  const asked = [];
  const server = createServer((req, res) => {
    if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>word</title><body><script src="/word.js"></script>'); return; }
    if (req.url === '/word.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(readFileSync(join(out, 'word.js'))); return; }
    if (req.url !== '/favicon.ico') asked.push(req.url);
    res.writeHead(404); res.end();
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  server.unref();
  return { url: `http://localhost:${server.address().port}`, asked };
}

export async function wordChecks({ part, open: openMap, browser, same, ok, phoneOptions, out }) {
  let hosted;
  const open = async (mobile) => {
    hosted ??= await host(out);
    const page = await browser.newPage(mobile ? phoneOptions() : { viewport: { width: 700, height: 700 } });
    const trouble = [], beyond = [];
    page.on('pageerror', (e) => trouble.push(e.message));
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith('blob:') && !u.startsWith('data:') && u !== `${hosted.url}/` && u !== `${hosted.url}/word.js` && !u.endsWith('/favicon.ico')) beyond.push(u); });
    page.on('popup', () => beyond.push('a window'));
    await page.goto(`${hosted.url}/`);
    return { page, trouble, beyond };
  };
  const settle = (page) => page.evaluate(() => new Promise((r) => { setTimeout(r, 300); }));

  await part('a Word file made to do harm (desktop)', async () => {
    const { page, trouble, beyond } = await open(false);
    const got = await page.evaluate(async (web) => {
      const { view, harmful, hits, webs } = window.word;
      const shown = await view(harmful(web));
      const root = document.querySelector('.fn-word-paper').shadowRoot;
      for (const e of root.querySelectorAll('*')) {
        for (const type of ['mouseover', 'click', 'auxclick', 'focus']) e.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
      }
      await new Promise((r) => { setTimeout(r, 300); });
      const host = document.querySelector('.fn-word-paper');
      return {
        shown, hits, webs: [...new Set(webs)],
        bad: [...root.querySelectorAll('a[href], iframe, script, object, embed, svg, link, form')].map((e) => e.localName),
        src: [...root.querySelectorAll('[src]')].map((e) => e.getAttribute('src').slice(0, 5)),
        host: getComputedStyle(host).position, body: getComputedStyle(document.body).display,
        words: root.querySelector('.fn-word-zoom').textContent,
      };
    }, hosted.url);
    ok(got.shown, 'the file is shown');
    same(got.hits, [], 'no code of the file runs');
    same([beyond, hosted.asked], [[], []], 'nothing is asked of the web, and no window opens');
    same(got.bad, [], 'no links with addresses, frames or scripts');
    same(got.src, ['blob:'], 'only the picture of the file itself');
    same(got.webs, ['https://a.example/x'], 'only the ordinary link tells the app');
    same([got.host, got.body], ['static', 'block'], 'its styles stay its own');
    ok(['js link', 'data link', 'header link', 'styled', 'the end', 'Picture: not shown here', 'A part of this file is not shown'].every((w) => got.words.includes(w)), `its words stay, and what is left out is said (${got.words})`);
    same(trouble, [], 'no errors on the page');
    await page.close();
  });

  await part('the same Word file, not cleaned (the check can fail)', async () => {
    const { page, beyond } = await open(false);
    const got = await page.evaluate(async (web) => {
      const { raw, harmful, hits } = window.word;
      const el = await raw(harmful(web));
      await new Promise((r) => { setTimeout(r, 500); });
      return { hits: [...hits], links: [...el.querySelectorAll('a[href]')].map((a) => a.getAttribute('href').slice(0, 11).toLowerCase()) };
    }, hosted.url);
    ok(got.links.includes('javascript:'), `docx-preview alone keeps javascript: links (${got.links})`);
    ok(got.hits.includes('chunk'), `and runs the code in a piece of web page (${got.hits})`);
    ok(beyond.some((u) => u.endsWith('/chunkPicture')), 'which reaches the web');
    hosted.asked.length = 0;
    await page.close();
  });

  await part('a Word file: what cannot be shown, find, size, reading again (desktop)', async () => {
    const { page, trouble } = await open(false);
    await page.evaluate(() => window.word.view(window.word.everything()));
    const paper = page.locator('.fn-word-paper');
    const words = await page.locator('.fn-word-zoom').textContent();
    for (const w of ['the page header', 'Chart: not shown here', 'SmartArt graphic: not shown here', 'Text box: its words are below', 'words in the box', 'a+1', 'kept added taken out']) ok(words.includes(w), `it says or shows “${w}”`);
    same(await paper.locator('math mfrac').count(), 1, 'a formula is a formula');
    same([await paper.locator('ins').textContent(), await paper.locator('del').textContent()], ['added ', 'taken out '], 'changes are marked as changes');
    ok(await paper.locator('img').evaluate((i) => i.decode().then(() => i.naturalWidth === 1)), 'its picture');
    const comment = paper.locator('.docx-comment-popover');
    ok(!(await comment.isVisible()), 'a comment is closed');
    await paper.locator('.docx-comment-ref').click();
    ok(await comment.isVisible() && (await comment.textContent()).includes('a comment of 林小姐'), 'and opens at a press');
    ok((await page.evaluate(() => { const a = document.querySelector('.fn-word-area'); return a.scrollWidth - a.clientWidth; })) <= 0, 'the page fits the width of the tab');
    await page.screenshot({ path: join(out, 'word-desktop.png') });

    const top = () => page.evaluate(() => Math.round(document.querySelector('.fn-word-area').scrollTop));
    await paper.getByRole('link', { name: 'to the last part' }).click();
    ok((await top()) > 500, 'a link to a place in the file goes there');
    same(await page.locator('.fn-word-zoom [lang="zh-TW"]').count(), 1, 'the language of the words is kept, for the right shapes');
    await paper.getByRole('link', { name: 'web link' }).evaluate((a) => a.click());
    same(await page.evaluate(() => window.word.webs), ['https://a.example/x'], 'a web link is handed to the app, which asks');

    await page.evaluate(() => { document.querySelector('.fn-word-area').scrollTop = 0; document.querySelector('.fn-word').focus(); });
    await page.keyboard.press('Control+f');
    await page.locator('.fn-word-bar input').fill('lighthouse');
    same(await page.locator('.fn-word-bar .fn-word-count').first().textContent(), '1 / 1', 'found');
    ok((await top()) > 500, 'and shown');
    const marked = () => page.evaluate(() => [...CSS.highlights.entries()].filter(([name]) => name.startsWith('forma-word') && name.endsWith('-at')).map(([, h]) => [...h].map(String).join('')));
    same(await marked(), ['lighthouse'], 'and marked');
    await page.locator('.fn-word-bar input').fill('Paragraph 1');
    await page.keyboard.press('Enter');
    same(await page.locator('.fn-word-bar .fn-word-count').first().textContent(), '2 / 11', 'Enter goes to the next');
    await page.keyboard.press('Escape');
    same([await marked(), await page.locator('.fn-word-bar').first().isVisible()], [[], false], 'Escape closes find and its marks');

    const height = () => page.evaluate(() => document.querySelector('.fn-word-area').scrollHeight);
    const before = await height();
    await page.locator('[data-word="size"]').click();
    for (let i = 0; i < 3; i++) await page.locator('[data-word="larger"]').click();
    ok((await height()) > before * 1.2 && (await page.evaluate(() => window.word.kept.get('forma-word-size'))) === '1.5', 'larger text, and the size is kept');
    // The page is now wider than the tab: it can be dragged to its right edge.
    same(await page.evaluate(() => {
      const a = document.querySelector('.fn-word-area'), section = document.querySelector('.fn-word-paper').shadowRoot.querySelector('section.docx');
      a.scrollLeft = a.scrollWidth;
      const edge = section.getBoundingClientRect().right - a.getBoundingClientRect().right;
      const wider = a.scrollWidth > a.clientWidth;
      a.scrollLeft = 0;
      return [wider, edge <= 1];
    }), [true, true], 'a larger page is not cut off at the right');
    await page.locator('[data-word="size"]').click();

    // Word saved it again: the same words stay at the top of the screen.
    const first = () => page.evaluate(() => { const top = document.querySelector('.fn-word-area').getBoundingClientRect().top; return [...document.querySelector('.fn-word-paper').shadowRoot.querySelectorAll('p')].find((e) => e.getBoundingClientRect().bottom > top + 1)?.textContent.slice(0, 12); });
    await page.evaluate(() => { const root = document.querySelector('.fn-word-paper').shadowRoot; [...root.querySelectorAll('p')].find((e) => e.textContent.startsWith('Paragraph 40.')).scrollIntoView(); });
    same(await first(), 'Paragraph 40', 'somewhere in the middle');
    await page.evaluate(async () => {
      const { samples: W, reload } = window.word;
      await reload(W.makeWord({ body: Array.from({ length: 90 }, (_, i) => W.p(`${i < 10 ? 'New' : 'Paragraph'} ${i - 10 < 0 ? i : i - 10}. 午飯後睡四十分鐘，下午記得的東西會不會比較多。`)).join('') }));
    });
    same(await first(), 'Paragraph 40', 'read again with more before it, the same words are at the top');
    same(await page.evaluate(async () => { const ok = await window.word.reload(new Uint8Array(100)); return [ok, document.querySelector('.fn-word-msg').hidden]; }), [false, true], 'half a file while Word writes keeps what was shown');

    same(await page.evaluate(async () => { await window.word.view(new Uint8Array(100)); return document.querySelector('.fn-word-msg').textContent; }), 'This Word file is damaged.', 'a file that cannot be shown says why');
    same(trouble, [], 'no errors on the page');
    await page.close();
  });

  await part('a Word file: the looks of an ordinary file are all kept (desktop)', async () => {
    const { page, trouble } = await open(false);
    for (const name of ['everything', 'lists']) {
      const [all, kept] = await page.evaluate((n) => window.word.rules(window.word[n]()), name);
      ok(all > 5 && kept === all, `${name}: ${kept} of ${all} style rules`);
    }
    await page.evaluate(() => window.word.view(window.word.lists()));
    same(await page.evaluate(() => [...document.querySelector('.fn-word-paper').shadowRoot.querySelectorAll('p')].map((p) => getComputedStyle(p, '::before').content !== 'none')), [true, true, true], 'numbers and bullets are there');
    same(trouble, [], 'no errors on the page');
    await page.close();
  });

  await part('a Word file with a comment nobody signed (desktop)', async () => {
    const { page, trouble } = await open(false);
    const shown = await page.evaluate(async () => {
      const { samples: W, view } = window.word;
      const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
      return view(W.makeWord({ body: W.para(W.commented(0, 'words')), comments: { 0: 'x' }, files: { 'word/comments.xml': `<w:comments ${ns}><w:comment w:id="0">${W.p('unsigned')}</w:comment></w:comments>` } }));
    });
    ok(shown, 'the file is shown');
    same(trouble, [], 'no errors on the page');
    await page.close();
  });

  await part('no key of the map is heard under a Word file full screen (desktop)', async () => {
    const { page, m } = await openMap(false);
    const [id] = await m(() => map.addNotes([{ text: 'Remove me', x: 200, y: 120 }]));
    await page.waitForTimeout(450);
    const press = async (covered) => {
      await m((on) => {
        map.select(['note:Remove me']);
        map.focus();
        document.querySelector('.fn-word-screen')?.remove();
        if (on) {
          const over = document.createElement('div');
          over.className = 'fn-word-screen';
          document.querySelector('svg').parentElement.append(over);
        }
      }, covered);
      await page.keyboard.press('Delete');
      await page.waitForTimeout(450);
      return m((i) => map.noteIds().includes(i), id);
    };
    const kept = await press(true);
    ok(kept, 'Delete does not reach the map under it');
    if (kept) ok(!(await press(false)), 'and does without it (the check can fail)');
    await page.close();
  });

  await part('a Word file full screen (phone)', async () => {
    const { page, trouble } = await open(true);
    await page.evaluate(() => window.word.view(window.word.everything(), true));
    const paper = page.locator('.fn-word-paper');
    const got = await page.evaluate(() => {
      const area = document.querySelector('.fn-word-area'), root = document.querySelector('.fn-word-paper').shadowRoot;
      const wide = [...root.querySelectorAll('.fn-word-wide')].pop();
      return {
        over: area.scrollWidth - area.clientWidth,
        line: Math.round(root.querySelector('p').getBoundingClientRect().width),
        table: [getComputedStyle(wide).overflowX, wide.scrollWidth > wide.clientWidth],
        buttons: [...document.querySelectorAll('.fn-word-head button')].map((b) => [b.dataset.word, b.offsetWidth, b.offsetHeight]),
        words: root.querySelector('.fn-word-zoom').textContent,
      };
    });
    same(got.over, 0, 'nothing is wider than the screen');
    ok(got.line > 300 && got.line <= 411, `the words follow the screen's width (${got.line})`);
    same(got.table, ['auto', true], 'a wide table is dragged sideways by itself');
    same(got.buttons, [['close', 44, 44], ['find', 44, 44], ['size', 44, 44]], '44 px to touch');
    ok(!got.words.includes('the page header'), 'no page headers');
    const mark = await paper.locator('.docx-comment-ref').boundingBox();
    ok(mark.width >= 44 && mark.height >= 44, `44 px to touch a comment (${Math.round(mark.width)} × ${Math.round(mark.height)})`);
    await paper.locator('.docx-comment-ref').tap();
    ok(await paper.locator('.docx-comment-popover').isVisible(), 'a tap opens a comment');
    await page.locator('[data-word="find"]').tap();
    ok((await page.locator('.fn-word-bar input').boundingBox()).height >= 44, '44 px to touch the box for find');
    await page.locator('[data-word="find-close"]').tap();
    await page.screenshot({ path: join(out, 'word-phone.png') });
    await page.locator('[data-word="close"]').tap();
    same(await page.locator('.fn-word').count(), 0, '✕ closes it');
    same(trouble, [], 'no errors on the page');
    await page.close();
  });
}
