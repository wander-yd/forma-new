// The friend's page (web/share/, docs/design/share-link.md §9.4) as Cloudflare is to serve it: the built files with their
// headers, and the share server's own code (share-server/) behind /api/, in this process. A space is copied
// (share/copy.ts), sent (share/send.ts) and then opened with its link by real mouse and touch: it shows, nothing can be
// changed or loaded from elsewhere, a newer version waits for Show, a stopped link takes it off the page.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PAGE_HEADERS, buildPage } from '../web/share/build.mjs';
import { WEBM } from './webm.mjs';

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css' };

/** The page and a server with nothing shared on it yet. */
export async function host(out, makePng) {
  await buildPage(join(out, 'public'));
  await build({
    stdin: { contents: "export * from './send'; export * from './copy'; export * from './seal'; export { FakeServer } from '../../share-server/fakestate'; export { provideDiagrams, diagramsReady } from '../note/diagram'; export * as pele from 'pele';", resolveDir: 'src/share', loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', outfile: join(out, 'sender.mjs'), logLevel: 'warning',
  });
  const s = await import(pathToFileURL(join(out, 'sender.mjs')).href);
  const main = s.newMainKey(), fake = new s.FakeServer(await s.ownerMark(await s.ownerToken(main)));
  const asked = [];
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    asked.push(`${req.method} ${path}`);
    if (path.startsWith('/api/')) {
      const r = await fake.ask(req.method, req.url.slice(1));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(r.bytes);
      return;
    }
    // (Every other address gets a file of the page, /s/<id> its index.html: wrangler.jsonc.)
    const name = /^\/(share\.js|diagrams\.js|share\.css|web\.css|styles\.css)$/.exec(path)?.[1] ?? 'index.html';
    res.writeHead(200, { ...PAGE_HEADERS, 'Content-Type': TYPES[name.slice(name.lastIndexOf('.') + 1)] });
    res.end(readFileSync(join(out, 'public', name)));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  server.unref(); // (the test run ends without closing it)
  const address = `http://localhost:${server.address().port}`;
  const owner = new s.Sharing({ wire: (method, path, body, token) => fake.ask(method, path, body, token), main, version: '1.0.0', wait: (ms) => new Promise((done) => { setTimeout(done, ms); }) });

  const picture = [...makePng(160, 100, [200, 30, 30])];
  /** A space with a picture, a note box, a web link and a door, as the owner's file has it; [word] is what an update changes. */
  const sheet = (word, title = 'Japan trip') => ({
    id: 's', title: '', rootTopic: {
      id: 'r', title, children: {
        attached: [
          { id: 'a', title: 'Tokyo', children: { attached: [{ id: 'a1', title: word }] } },
          { id: 'b', title: '[guide](https://example.com/guide)' },
          { id: 'd', title: 'Budget', formaDoor: { file: 'private/Money.forma', id: 'x' } },
        ],
        detached: [
          { id: 'n', title: 'To pack', position: { x: -60, y: 220 }, notes: { plain: { content: '- [ ] rain jacket\n- power plug' } }, formaNote: true },
          { id: 'p', title: '![[photos/temple.png|160x100]]', position: { x: 20, y: -200 }, formaFile: {} },
        ],
      },
    },
  });
  const outgoing = (word, title) => {
    const copy = s.makeCopy({ sheet: sheet(word, title), file: 'trips/Japan trip.forma', look: (link) => ({ path: link, size: picture.length, natural: { w: 160, h: 100 } }) });
    return { copy: copy.copy, files: copy.pictures.map((f) => ({ name: f.name, read: async () => new Uint8Array(picture) })) };
  };
  const about = { file: 'trips/Japan trip.forma', space: 'r', title: 'Japan trip' };
  /** Shares it anew; [update] sends it again with another word, [stop] stops it. */
  const share = async (word) => {
    const { share: made } = await owner.send(null, about, outgoing(word));
    return {
      id: made.id, link: s.linkOf(address, made.id, await s.linkKey(main, made.id)),
      update: (w, title) => owner.send(made.id, about, outgoing(w, title)),
      stop: () => owner.stop(made.id),
    };
  };
  /**
   * A space with a video and a PDF on it and a door to a second file that was ticked (design §9.6): the file's words are
   * [word], and it has a door back.
   */
  const shareMore = async () => {
    const bytes = { 'clip.webm': Buffer.from(WEBM, 'base64'), 'Report.pdf': Buffer.from('%PDF-1.4 the report'), 'song.wav': Buffer.from('RIFF not really a song') };
    const main_ = { id: 's', title: '', rootTopic: { id: 'r', title: 'Trip', children: {
      attached: [{ id: 'd', title: 'Money', formaDoor: { file: 'private/Money.forma', id: 'money' } }],
      detached: [
        { id: 'v', title: '![[clip.webm]]', position: { x: -200, y: 190 }, formaFile: {} },
        { id: 'f', title: '![[Report.pdf]]', position: { x: -130, y: 80 }, formaFile: {} },
        { id: 'n', title: 'Sound', position: { x: 0, y: -140 }, notes: { plain: { content: '![[song.wav]]' } }, formaNote: true },
      ],
    } } };
    const money = { id: 'm', title: '', rootTopic: { id: 'money', title: 'Money', children: { attached: [
      { id: 'm1', title: 'Yen rate' }, { id: 'back', title: 'Home', formaDoor: { file: 'trips/Trip.forma', id: 'r' } },
    ] } } };
    const copy = s.makeCopy({
      sheet: main_, file: 'trips/Trip.forma', look: (link) => ({ path: link, size: bytes[link]?.length ?? 1 }),
      behind: [{ file: 'private/Money.forma', sheet: money }], opens: (d) => ({ money: 'private/Money.forma', r: 'trips/Trip.forma' })[d.id] ?? null,
    });
    const { share: made } = await owner.send(null, { file: 'trips/Trip.forma', space: 'r', title: 'Trip' },
      { copy: copy.copy, files: copy.files.map((f) => ({ name: f.name, read: async () => new Uint8Array(bytes[f.path]) })) });
    return s.linkOf(address, made.id, await s.linkKey(main, made.id));
  };
  /** A note box with a flowchart, a comment and a click address written in it. */
  const shareChart = async () => {
    // (Cleaned as in Obsidian, by drawing it: share/diagram.ts.)
    s.provideDiagrams(async () => ({ render: (code, options) => s.pele.render(code, options), stamp: 'smoke' }));
    await s.diagramsReady();
    const code = '```mermaid\nflowchart LR\n  %% zzsecret comment\n  A[Start here] --> B[Finish]\n\n  accTitle: zzsecret\n  click A "https://example.com/zzsecret"\n```';
    const one = { id: 's', title: '', rootTopic: { id: 'r', title: 'Chart', children: { detached: [
      { id: 'n', title: 'Flow', position: { x: -60, y: 160 }, notes: { plain: { content: code } }, formaNote: true },
    ] } } };
    const copy = s.makeCopy({ sheet: one, file: 'Chart.forma', look: () => null });
    const { share: made } = await owner.send(null, { file: 'Chart.forma', space: 'r', title: 'Chart' }, { copy: copy.copy, files: [] });
    return { link: s.linkOf(address, made.id, await s.linkKey(main, made.id)), copy: JSON.stringify(copy.copy) };
  };
  return { address, asked, share, shareMore, shareChart, fake };
}

export async function friendChecks({ part, browser, same, ok, makePng, phoneOptions, limitPage, out }) {
  let hosted;
  const open = async (link, mobile, clock) => {
    const page = limitPage(await browser.newPage(mobile ? phoneOptions() : { viewport: { width: 1200, height: 800 } }));
    const trouble = [], elsewhere = [];
    page.on('pageerror', (e) => trouble.push(e.message));
    // Not errors of the page: a 404 of the server is an answer; and Safari says it skips the keyboard setting of the
    // viewport tag (Android reads it, web/share/index.html).
    const expected = /Failed to load resource|Viewport argument key "interactive-widget" not recognized/;
    page.on('console', (c) => { if (c.type() === 'error' && !expected.test(c.text())) trouble.push(c.text()); });
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(hosted.address) && !u.startsWith('blob:') && !u.startsWith('data:')) elsewhere.push(u); });
    if (clock) await page.clock.install();
    await page.goto(link);
    return { page, done: async () => { same([trouble, elsewhere], [[], []], 'no errors on the page, and nothing is asked of anyone else'); await page.close(); } };
  };
  const words = (page, text) => page.locator('.fs-stage svg text', { hasText: text }).first();
  const message = (page) => page.locator('.fs-heading').textContent({ timeout: 4000 });
  const comeBack = (page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const picture = (page) => page.evaluate(async () => {
    const at = document.querySelector('.fs-stage svg image, .fs-stage img');
    const url = at?.getAttribute('href') ?? at?.getAttribute('src') ?? '';
    if (!url.startsWith('blob:')) return url;
    const img = new Image(); img.src = url; await img.decode();
    return `${img.naturalWidth}x${img.naturalHeight}`;
  });

  /** Recentre and Search can be pressed, and the path row is right under the head (no format bar to leave room for). */
  const bars = (page) => page.evaluate(() => [
    ...['[data-fn-recentre]', '[data-fn-search]'].map((q) => { const b = document.querySelector(q), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }),
    document.querySelector('.fn-ftabs').getBoundingClientRect().top - document.querySelector('.fs-stage').getBoundingClientRect().top,
  ]);

  await part('friend page: a link shows the space, look only', async () => {
    hosted ??= await host(out, makePng);
    const shared = await hosted.share('Ueno park');
    const { page, done } = await open(shared.link, false);
    await words(page, 'Ueno park').waitFor({ timeout: 4000 });
    same([await page.locator('.fs-title').textContent(), /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(await page.locator('.fs-date').textContent()), await page.title()], ['Japan trip', true, 'Japan trip'], 'the head says the title and the date');
    same(await picture(page), '160x100', 'the picture is drawn');
    same(await bars(page), [true, true, 0], 'the buttons can be pressed, the path row is under the head');
    ok(await words(page, 'Budget').isVisible() && await words(page, 'rain jacket').or(page.locator('.fs-stage', { hasText: 'rain jacket' })).first().isVisible(), 'the door and the note box show');
    await words(page, 'Tokyo').dblclick();
    await page.keyboard.type('zz');
    await page.keyboard.press('Delete');
    await words(page, 'Tokyo').click({ button: 'right' });
    const offered = await page.locator('.fw-menu-title').allTextContents();
    ok(offered.includes('Copy as outline') && !offered.some((t) => /^(Cut|Paste|Delete|Edit|Add)/.test(t)), `the menu only looks: ${JSON.stringify(offered)}`);
    await page.keyboard.press('Escape');
    ok(await words(page, 'Tokyo').isVisible() && await page.locator('.fs-stage textarea:visible, .fs-stage [contenteditable="true"]').count() === 0, 'nothing was changed');
    await words(page, 'Budget').dblclick();
    same(await page.evaluate(() => [location.pathname.startsWith('/s/'), Object.keys(localStorage).filter((k) => /japan|tokyo/i.test(k + localStorage.getItem(k)))]), [true, []], 'it stays on the link, and keeps nothing of the space');
    // A web link opens in a page of its own, which gets no way back to this one and not its address.
    await page.context().route('https://example.com/**', (r) => r.fulfill({ body: 'guide' }));
    const [other] = await Promise.all([page.context().waitForEvent('page'), words(page, 'guide').locator('a, tspan[data-href]').or(page.locator('.fs-stage [data-href="https://example.com/guide"]')).first().click()]);
    await other.waitForLoadState();
    same(await other.evaluate(() => [window.opener, document.referrer]), [null, ''], 'the other page knows nothing of this one');
    await other.close();
    await done();
  });

  await part('friend page: a newer version waits, a stopped link takes it off', async () => {
    hosted ??= await host(out, makePng);
    const shared = await hosted.share('Ueno park');
    const { page, done } = await open(shared.link, false, true);
    await words(page, 'Ueno park').waitFor({ timeout: 4000 });
    await shared.update('Asakusa early');
    await page.clock.runFor(61_000); // (it looks by itself once a minute)
    await page.locator('.fs-newer').waitFor({ timeout: 4000 });
    ok(await words(page, 'Ueno park').isVisible(), 'the old version stays until asked');
    await page.locator('.fs-newer button').click();
    await words(page, 'Asakusa early').waitFor({ timeout: 4000 });
    same([await page.locator('.fs-newer').count(), await picture(page)], [0, '160x100'], 'the newer version is shown, with its picture');
    await page.locator('[data-fn-search]').click();
    await page.keyboard.type('Asakusa');
    await page.locator('.forma-search-row').first().waitFor({ timeout: 4000 });
    await words(page, 'Tokyo').dispatchEvent('contextmenu', { clientX: 300, clientY: 300 });
    await shared.stop();
    await comeBack(page);
    same(await message(page), 'This link has stopped', 'a stopped link says so');
    same([await page.locator('.fs-stage svg, .fs-stage img, .fw-menu, .forma-dialog').count(), await page.locator('.fs-head').isVisible(), await page.title()], [0, false, 'Forma'], 'and nothing of the space stays');
    ok(!/Asakusa|Tokyo|Japan/.test(await page.locator('body').innerText()), 'not a word of it is left on the page');
    await page.reload();
    same(await message(page), 'This link has stopped', 'also when it is opened again');
    await done();
  });

  await part('friend page: Show keeps the branch looked at and the place', async () => {
    hosted ??= await host(out, makePng);
    const shared = await hosted.share('Ueno park');
    const { page, done } = await open(shared.link, false);
    await words(page, 'Ueno park').waitFor({ timeout: 4000 });
    await page.locator('.fn-ftab', { hasText: 'Tokyo' }).click();
    await words(page, 'Kyoto').waitFor({ state: 'detached', timeout: 4000 }).catch(() => {});
    await page.mouse.move(800, 600);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(150);
    const before = await words(page, 'Tokyo').boundingBox();
    // The central Node is renamed too: the page's head follows, and the place is still the same.
    await shared.update('Asakusa early', 'Japan in spring');
    await comeBack(page);
    await page.locator('.fs-newer button').click({ timeout: 4000 });
    await words(page, 'Asakusa early').waitFor({ timeout: 4000 });
    const after = await words(page, 'Tokyo').boundingBox();
    same([await page.locator('.fs-title').textContent(), await page.locator('.fs-stage svg text', { hasText: 'Budget' }).count()], ['Japan in spring', 0], 'the same branch is looked at');
    // (The pan is the same. A longer central Node pushes the branch a little to the side, never up or down.)
    ok(Math.abs(after.y - before.y) < 3 && Math.abs(after.x - before.x) < 60, `in the same place: ${JSON.stringify([before, after])}`);
    await done();
  });

  for (const mobile of [false, true]) {
    await part(`friend page: a file is fetched when pressed, a door leads on and back${mobile ? ' (phone)' : ''}`, async () => {
      hosted ??= await host(out, makePng);
      const link = await hosted.shareMore();
      const before = hosted.asked.length;
      const { page, done } = await open(link, mobile);
      // A real finger or mouse on the middle of what is seen (the map's own hit areas lie over the words).
      const press = async (at) => {
        const b = await at.boundingBox({ timeout: 4000 }), x = b.x + b.width / 2, y = b.y + b.height / 2;
        await (mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
      };
      const card = page.locator('.fs-stage').getByText('Report.pdf').first();
      await card.waitFor({ timeout: 4000 });
      const loaded = hosted.asked.length - before;
      const bar = page.locator('.fs-file');
      // As in Obsidian: a double click opens a file card; on a phone a first tap picks it, a second one opens it.
      const middle = async () => { const b = await card.boundingBox({ timeout: 4000 }); return [b.x + b.width / 2, b.y + b.height / 2]; };
      if (mobile) {
        await page.touchscreen.tap(...await middle());
        await page.waitForTimeout(450);
        await page.touchscreen.tap(...await middle());
      } else await page.mouse.dblclick(...await middle());
      const save = bar.getByText('Save', { exact: true });
      await save.waitFor({ timeout: 4000 });
      ok(hosted.asked.length - before > loaded && (await bar.innerText()).includes('Report.pdf'), 'the file was asked of the server only when pressed');
      if (mobile) ok((await save.boundingBox()).height >= 44, 'Save is large enough to tap');
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 4000 }), press(save)]);
      same([download.suggestedFilename(), readFileSync(await download.path(), 'utf8')], ['Report.pdf', '%PDF-1.4 the report'], 'Save gives the file');
      await press(bar.getByRole('button', { name: 'Close' }));
      same(await bar.count(), 0, 'the bar closes');
      // A file in a note box: its own card fetches it too. (The bytes are no song: the player says so, and Save still works.)
      const inNote = page.locator('.fs-stage').getByText('song.wav').first();
      const n = await inNote.boundingBox({ timeout: 4000 }), spot = [n.x + n.width / 2, n.y + n.height / 2];
      await (mobile ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
      await bar.getByText('Save', { exact: true }).waitFor({ timeout: 4000 });
      await press(bar.getByRole('button', { name: 'Close' }));

      await page.locator('[data-fn-recentre]').click();
      await page.waitForTimeout(300);
      const mark = page.locator('.fs-stage [data-forma="door-mark"][data-door="d"]');
      await press(mark);
      const inside = words(page, 'Yen rate');
      if (mobile && !(await inside.count())) { await page.waitForTimeout(450); await press(mark); }
      await inside.waitFor({ timeout: 4000 });
      const back = page.locator('.fs-back');
      same([await page.locator('.fs-title').textContent(), await back.isVisible(), await page.evaluate(() => location.href)], ['Money', true, link], 'the file behind the door, on the same link');
      if (mobile) {
        ok((await back.boundingBox()).height >= 44, 'Back is large enough to tap');
        await page.goBack();
      } else await back.click();
      await card.waitFor({ timeout: 4000 });
      same([await page.locator('.fs-title').textContent(), await back.isVisible(), await page.evaluate(() => location.href)], ['Trip', false, link], 'back on the first space');
      await done();
    });
  }

  for (const mobile of [false, true]) {
    await part(`friend page: Pitch, from the button and from a link that opens as one${mobile ? ' (phone)' : ''}`, async () => {
      hosted ??= await host(out, makePng);
      const shared = await hosted.share('Ueno park');
      const { page, done } = await open(`${shared.link}&pitch`, mobile);
      const layer = page.locator('.forma-pitch'), count = page.locator('.forma-pitch-count'), path = page.locator('.forma-pitch-path');
      const shot = async (name) => { if (process.env.SMOKE_SHOTS) await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/${name}${mobile ? '-phone' : ''}.png` }); };
      const at = () => count.textContent({ timeout: 4000 });
      const next = async () => { await (mobile ? page.locator('.forma-pitch-next').tap() : page.keyboard.press('ArrowRight')); await page.waitForTimeout(250); };
      await layer.waitFor({ timeout: 4000 });
      await page.waitForTimeout(300);
      same([(await at()).startsWith('1 / '), await path.textContent()], [true, 'Japan trip'], 'the link starts the Pitch at the whole space');
      await shot('friend-pitch');
      const steps = Number((await at()).split('/')[1]);
      ok(steps > 1, `more than one step: ${steps}`);
      await next();
      same(await at(), `2 / ${steps}`, 'the next part');
      // A newer version waits until the Pitch has ended.
      await shared.update('Asakusa early');
      await comeBack(page);
      await page.locator('.fs-newer').waitFor({ state: 'attached', timeout: 4000 });
      same([await page.locator('.fs-newer').isVisible(), await layer.count()], [false, 1], 'the Pitch is not interrupted');
      if (mobile) {
        await page.goBack();
        await layer.waitFor({ state: 'detached', timeout: 4000 });
        same(await page.evaluate(() => location.href), `${shared.link}&pitch`, 'Back ends the Pitch and stays on the link');
      } else {
        await page.keyboard.press('Escape');
        await layer.waitFor({ state: 'detached', timeout: 4000 });
      }
      ok(await words(page, 'Ueno park').isVisible() && await page.locator('.fs-newer').isVisible(), 'the space is there as before, and now says there is a newer version');
      await page.locator('.fs-newer button').click();
      await words(page, 'Asakusa early').waitFor({ timeout: 4000 });
      same(await layer.count(), 0, 'a newer version does not start a Pitch by itself');
      const button = page.locator('.fs-pitch');
      if (mobile) ok((await button.boundingBox()).height >= 44, 'Pitch is large enough to tap');
      await (mobile ? button.tap() : button.click());
      await layer.waitFor({ timeout: 4000 });
      if (!mobile) {
        // Space after it is the Pitch's, and does not press the button that started it.
        await page.keyboard.press('Space');
        same([(await at()).startsWith('2 / '), await layer.count()], [true, 1], 'one Pitch');
      }
      await shared.stop();
      await comeBack(page);
      same(await message(page), 'This link has stopped', 'a stopped link ends the Pitch');
      same([await layer.count(), /Asakusa|Tokyo|Japan/.test(await page.locator('body').innerText())], [0, false], 'and nothing of the space stays');
      await done();
    });

    await part(`friend page: a Pitch goes through a sent door, and fetches a video when its play is pressed${mobile ? ' (phone)' : ''}`, async () => {
      hosted ??= await host(out, makePng);
      const link = await hosted.shareMore();
      const { page, done } = await open(link, mobile);
      const layer = page.locator('.forma-pitch'), here = page.locator('.forma-pitch-map:not(.is-away)');
      // A file fetched before the Pitch: its Save line does not lie over the Pitch, and is there again after it.
      const card = page.locator('.fs-stage').getByText('Report.pdf').first();
      const b = await card.boundingBox({ timeout: 4000 }), spot = [b.x + b.width / 2, b.y + b.height / 2];
      if (mobile) {
        await page.touchscreen.tap(...spot);
        await page.waitForTimeout(450);
        await page.touchscreen.tap(...spot);
      } else await page.mouse.dblclick(...spot);
      const save = page.locator('.fs-file').getByText('Save', { exact: true });
      await save.waitFor({ timeout: 4000 });
      const start = page.locator('.fs-pitch');
      await (mobile ? start.tap() : start.click());
      await layer.waitFor({ timeout: 4000 });
      same(await save.isVisible(), false, 'no Save line over the Pitch');
      await page.locator('.forma-pitch-end').click();
      await layer.waitFor({ state: 'detached', timeout: 4000 });
      same(await save.isVisible(), true, 'and it is there again after it');
      await (mobile ? start.tap() : start.click());
      await layer.waitFor({ timeout: 4000 });
      await page.waitForTimeout(300);
      const press = async (at) => {
        const b = await at.boundingBox({ timeout: 4000 }), x = b.x + b.width / 2, y = b.y + b.height / 2;
        await (mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
        await page.waitForTimeout(350);
      };
      await press(here.locator('[data-forma="door-mark"][data-door="d"]'));
      await here.locator('svg text', { hasText: 'Yen rate' }).first().waitFor({ timeout: 4000 });
      same(await page.locator('.forma-pitch-path').textContent(), 'Trip › Money', 'through the door');
      // On to the step with the video.
      const video = here.locator('[data-video-play], .fn-media[data-play="clip.webm"]').first();
      for (let i = 0; i < 8 && !(await video.isVisible()); i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250); }
      const before = hosted.asked.length;
      await press(video);
      const player = page.locator('.forma-pitch [data-player="video"]');
      await player.waitFor({ timeout: 5000 });
      ok(hosted.asked.length > before && await player.locator('video').evaluate((v) => v.src.startsWith('blob:')), 'asked for at the press, then played here');
      same(await page.locator('.fs-file:visible').count(), 0, 'no line that offers to save it lies over the Pitch');
      await done();
    });
  }

  await part('friend page: links that do not work', async () => {
    hosted ??= await host(out, makePng);
    const shared = await hosted.share('Ueno park');
    const [plain, key] = shared.link.split('#');
    for (const [link, want] of [
      [plain, 'This link is not complete'],
      [`${plain}#${key.startsWith('A') ? 'B' : 'A'}${key.slice(1)}`, 'This link does not open'],
      [`${hosted.address}/`, 'Nothing to see here'],
      [`${hosted.address}/s/AAAAAAAAAAAAAAAAAAAAAA#${key}`, 'This link has stopped'],
    ]) {
      const { page, done } = await open(link, false);
      same(await message(page), want, link.slice(hosted.address.length, hosted.address.length + 12));
      await done();
    }
  });

  for (const mobile of [false, true]) {
    await part(`friend page: a flowchart is drawn${mobile ? ' (phone)' : ''}`, async () => {
      hosted ??= await host(out, makePng);
      const chart = await hosted.shareChart();
      ok(!chart.copy.includes('zzsecret'), 'the comment and the click address are not in the copy');
      const before = hosted.asked.length;
      const { page, done } = await open(chart.link, mobile);
      const drawn = page.locator('.fs-stage .fn-diagram > svg');
      await drawn.waitFor({ timeout: 5000 });
      ok(hosted.asked.slice(before).includes('GET /diagrams.js'), 'the drawer is fetched when a diagram is seen');
      ok(await drawn.getByText('Start here').isVisible(), 'with the words of its steps');
      if (mobile) {
        // A tap picks the note box, a second one opens its page; a tap on the diagram shows it full screen, never to change it.
        const b = await drawn.boundingBox(), tap = () => page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
        await tap();
        await page.waitForTimeout(450);
        await tap();
        await page.locator('.fn-page .fn-diagram > svg').tap({ timeout: 4000 });
        await page.locator('.fn-pview').waitFor({ timeout: 4000 });
        same(await page.locator('.fn-flows').count(), 0, 'no screen to change it');
        await page.goBack();
        await page.locator('.fn-pview').waitFor({ state: 'detached', timeout: 4000 });
        ok(await page.locator('.fn-page').isVisible(), 'Back closes the diagram and leaves the note page');
      }
      if (process.env.SMOKE_SHOTS) await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/friend-chart${mobile ? '-phone' : ''}.png` });
      await done();
    });
  }

  await part('friend page on a phone', async () => {
    hosted ??= await host(out, makePng);
    const shared = await hosted.share('Ueno park');
    const { page, done } = await open(shared.link, true);
    await words(page, 'Tokyo').waitFor({ timeout: 4000 });
    same(await picture(page), '160x100', 'the picture is drawn');
    ok((await page.locator('.fs-title').boundingBox()).y < 40, 'the title is at the top');
    same(await bars(page), [true, true, 0], 'the buttons can be pressed, the path row is under the head');
    // A tap on a note box opens its page; the page's own button and the phone's Back close it, and the link stays.
    const note = page.locator('.fs-stage').getByText('power plug').first(), sheet = page.locator('.fn-page');
    for (const close of ['button', 'back']) {
      const n = await note.boundingBox({ timeout: 4000 });
      // As in Obsidian on a phone: a first tap picks the note box, a second one opens it. (A finger lands on the box's own hit area.)
      const tap = () => page.touchscreen.tap(n.x + n.width / 2, n.y + n.height / 2);
      await tap();
      await page.waitForTimeout(450);
      await tap();
      await sheet.waitFor({ timeout: 4000 });
      ok(await sheet.getByText('rain jacket').isVisible(), 'the note page shows the note');
      if (close === 'back') await page.goBack(); else await sheet.locator('.fn-page-back, .fn-page-x').locator('visible=true').first().tap();
      await sheet.waitFor({ state: 'hidden', timeout: 4000 });
      ok((await page.evaluate(() => location.href)) === shared.link, `still on the link after ${close}`);
    }
    const back = async (over, what) => {
      await page.locator(over).waitFor({ timeout: 4000 });
      await page.goBack();
      await page.locator(over).waitFor({ state: 'detached', timeout: 4000 });
      same(await page.evaluate(() => location.href), shared.link, `Back closes ${what} and stays on the link`);
    };
    await page.locator('[data-fn-search]').tap();
    await back('.forma-dialog', 'the search box');
    // (The note page moved the map: back to where the picture is on the screen.)
    await page.locator('[data-fn-recentre]').tap();
    await page.waitForTimeout(300);
    const pic = await page.locator('.fs-stage svg image, .fs-stage img').first().boundingBox();
    const tapPic = () => page.touchscreen.tap(pic.x + 30, pic.y + 30);
    await tapPic();
    await page.waitForTimeout(450);
    if (await page.locator('.fn-pview').count() === 0) await tapPic();
    await back('.fn-pview', 'the full picture');
    await shared.update('Asakusa early');
    await comeBack(page);
    const show = page.locator('.fs-newer button');
    const box = await show.boundingBox({ timeout: 4000 });
    ok(box.height >= 44 && box.y + box.height <= 917, 'Show is large enough to tap, and on the screen');
    await show.tap();
    await words(page, 'Asakusa early').waitFor({ timeout: 4000 });
    await done();
  });
}
