// Sharing from the plugin (src/sharing/, docs/design/share-link.md §9.5) with real mouse and touch, against the share
// server's own code in this process: set up in Settings, Share…, Preview, Create link; the friend's page opens that link;
// an edit counts as not sent; Update; Stop sharing. Nothing is asked of the server before a press leads to it.
import { host } from './friend.mjs';

export async function sharingChecks({ part, open, same, ok, makePng, out }) {
  let hosted;
  /** A page with a picture and a door in its space; what it asks the server is in [asked]. */
  const start = async (mobile) => {
    hosted ??= await host(out, makePng);
    const got = await open(mobile), { page, m } = got, asked = [], net = { on: true };
    hosted.fake.env.OWNER = undefined;
    hosted.fake.spaces.clear(); // (each part has an owner of its own)
    await page.exposeFunction('shareAsk', async (method, path, body, token) => {
      asked.push(`${method} ${path.replace(/[A-Za-z0-9_-]{22}/g, 'ID')}`);
      if (!net.on) throw new Error('offline');
      const r = await hosted.fake.ask(method, path, body === null ? undefined : new Uint8Array(Buffer.from(body, 'base64')), token ?? undefined);
      return { status: r.status, body: Buffer.from(r.bytes).toString('base64') };
    });
    await m((bytes) => {
      map.vaultPut('pic.png', bytes);
      map.addPictures([{ file: 'pic.png', w: 160, h: 100, x: 320, y: 240 }]);
      map.centreAt(150, 100, 1);
      map.select([]);
    }, [...makePng(160, 100, [200, 30, 30])]);
    await page.waitForTimeout(450);
    page.setDefaultTimeout(5000);
    const box = page.locator('.forma-share');
    /** Waits until [what] is in the window: sealing and sending take real time. */
    const see = async (what, at = box) => {
      for (let i = 0; i < 100; i++) {
        if ((await at.innerText().catch(() => '')).includes(what)) return true;
        await page.waitForTimeout(100);
      }
      return `not there: ${what}; there is: ${await at.innerText().catch(() => 'nothing')}`;
    };
    const press = (name, at = box) => at.getByRole('button', { name, exact: true }).last().click();
    /** Presses a button of the question that is open over the window. */
    const answer = (name) => press(name, page.locator('.forma-dialog').last());
    const chip = () => page.locator('.fn-corner .fn-hidhint:visible').allInnerTexts();
    const shot = (name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/share-${name}.png` }) : null);
    return { ...got, asked, net, box, see, press, answer, chip, shot };
  };

  await part('sharing: set up, make a link, update, stop (desktop)', async () => {
    const { page, m, asked, net, box, see, press, answer, chip, shot } = await start(false);
    // Not set up: the window says so, the Preview works, and nobody is asked.
    await page.mouse.click(1000, 120, { button: 'right' }); await page.waitForTimeout(100);
    await m(() => map.pick(['Share…']));
    same(await see('Sharing is not set up on this device yet'), true, 'it says what is missing');
    same(await see('Pictures'), true, 'what goes along is listed');
    await shot('new');
    await press('Preview');
    const stage = page.locator('.forma-share-stage');
    await stage.locator('svg text', { hasText: 'A1' }).first().waitFor({ timeout: 5000 });
    ok(await stage.locator('.forma-view-only').count() + await page.locator('.forma-share-stage.forma-view-only').count() > 0, 'the Preview only looks');
    await shot('preview');
    await page.keyboard.press('Escape');
    same([await stage.count(), await box.count(), asked], [0, 1, []], 'the Preview closes, the window stays, and nothing was asked');

    // Settings: a code is made, the address typed; the server is told the lock.
    await press('Open Settings');
    const settings = page.locator('.share-page');
    await press('Make a setup code', settings);
    const field = settings.locator('input');
    await field.fill('http://share.example'); await field.press('Tab');
    same(await field.inputValue(), '', 'an address without a lock on it is refused');
    await field.fill(hosted.address + '/s/x'); await field.press('Tab');
    same(await settings.locator('input').inputValue(), hosted.address, 'the address is taken, without what follows it');
    same(asked, [], 'typing asks nobody');
    await press('Check', settings);
    same(await see('does not know your server lock yet', settings), true, 'a server that was not told its owner');
    hosted.fake.env.OWNER = (await m(() => map.shareLock())).replace('forma-lock-', '');
    await press('Check', settings);
    same(await see('Ready.', settings), true, 'and told');
    await shot('settings');
    await m(() => map.shareSettings(false));

    // Create link; a friend opens it.
    await m(() => map.command('share'));
    same(await see('Goes along'), true, 'not shared yet');
    ok(!asked.some((a) => a.startsWith('PUT')), `nothing is sent before Create link: ${asked}`);
    await box.getByRole('button', { name: 'Create link' }).click();
    same(await see('Friends can look now'), true, 'sent');
    const link = await box.locator('input').inputValue();
    ok(link.startsWith(`${hosted.address}/s/`) && link.includes('#'), `a whole link: ${link}`);
    await shot('shared');
    const friend = await page.context().browser().newPage();
    await friend.goto(link);
    await friend.locator('.fs-stage svg text', { hasText: 'A1' }).first().waitFor({ timeout: 5000 });
    await friend.close();
    await page.keyboard.press('Escape');
    same(await chip(), ['Shared'], 'the space says that it is shared');

    // An edit is not sent by itself, and is counted.
    const before = asked.length;
    await m(() => { map.select(['A1']); map.send({ do: 'priority', priority: 1 }); map.select([]); });
    await m(async () => { await map.saved(); map.vaultEmit('modify', 'Map.forma'); }); // (Obsidian says so after each save)
    await page.waitForTimeout(2600);
    for (let i = 0; i < 60 && (await chip())[0] === 'Shared'; i++) await page.waitForTimeout(100);
    same([await chip(), asked.length - before], [['Shared · 1 change not sent'], 0], 'the edit is counted, and nobody was asked');
    await shot('mark');
    await page.locator('.fn-corner .fn-hidhint:visible').click();
    same(await see('1 changed Node'), true, 'the window says what changed');
    await press('Update');
    same(await see('Friends see it as it is now'), true, 'updated');

    // A picture that is not here any more is not taken from friends without a question, and the window sees it come back.
    await m(() => map.vaultDelete('pic.png'));
    await press('Update');
    same(await see('not on this device', page.locator('.forma-dialog').last()), true, 'it asks first');
    const sent = asked.filter((a) => a.startsWith('PUT')).length;
    await answer('Wait');
    same([await see('is not on this device'), asked.filter((a) => a.startsWith('PUT')).length], [true, sent], 'nothing is sent, and the window says why');
    await m((bytes) => map.vaultPut('pic.png', bytes), [...makePng(160, 100, [200, 30, 30])]);
    await press('Update');
    same(await see('Friends see it as it is now'), true, 'with the picture back it is sent without a question');

    // Offline: a stop that failed says that friends can still look. Then it is stopped.
    net.on = false;
    await press('Stop sharing'); await answer('Stop sharing');
    same(await see('Not stopped: friends can still look'), true, 'offline');
    net.on = true;
    await press('Stop sharing'); await answer('Stop sharing');
    same(await see('Stopped. The link shows nothing any more.'), true, 'stopped');
    await page.keyboard.press('Escape');
    same(await chip(), [], 'and the space says nothing any more');
    await page.close();
  });

  for (const mobile of process.env.SMOKE_BROWSER === 'webkit' ? [false, ...Array(14).fill(true)] : [false, true]) { // TEMPORARY
    await part(`sharing: tick a file behind a door, untick a file${mobile ? ' (phone)' : ''}`, async () => {
     let pg, step = ''; try {
      const { page, m, box, see, press, shot } = await start(mobile);
      await m(() => {
        map.putForma('Private/Money.forma', [{ id: 'm1', title: 'Yen rate' }]);
        map.vaultPut('Report.pdf', [37, 80, 68, 70]);
        map.addPictures([{ file: 'Report.pdf', x: 320, y: 420 }]);
        map.makeDoor('a', 'Private/Money.forma', 'root-Private/Money.forma');
      });
      const code = 'forma-setup-' + 'A'.repeat(42) + 'E', settings = page.locator('.share-page');
      await m(() => map.shareSettings());
      await press('Paste one', settings);
      await settings.locator('input').first().fill(code);
      await settings.locator('input').fill(hosted.address); await settings.locator('input').press('Enter');
      hosted.fake.env.OWNER = (await m(() => map.shareLock())).replace('forma-lock-', '');
      await m(() => map.shareSettings(false));
      await m(() => map.command('share'));
      same(await see('Files and doors'), true, 'files and the files behind doors are listed');
      const row = (name) => box.locator('.forma-share-tick', { hasText: name });
      const ticked = () => box.locator('.forma-share-tick input').evaluateAll((all) => all.map((i) => i.checked));
      same(await ticked(), [true, false], 'a file goes along; what is behind a door does not until ticked');
      const press2 = async (at) => (mobile ? at.tap() : at.click());
      if (mobile) ok((await row('Money').boundingBox()).height >= 44 && (await row('Report.pdf').boundingBox()).height >= 44, 'rows for a finger');
      await press2(row('Money'));
      await press2(row('Report.pdf'));
      await page.waitForFunction(() => [...document.querySelectorAll('.forma-share-tick input')].map((i) => i.checked).join() === 'false,true', null, { timeout: 4000 });
      await shot(mobile ? 'phone-ticks' : 'ticks');
      // The Preview shows what friends get: the door leads on, and back.
      pg = page;
      await page.evaluate(() => {
        const L = window.__L = [], t0 = performance.now(), log = (...x) => L.push(Math.round(performance.now() - t0) + ' ' + x.join(' '));
        const of = (e) => (e?.nodeName ?? '?') + '.' + (e?.getAttribute?.('class') ?? '') + '[' + (e?.getAttribute?.('data-forma') ?? '') + ']';
        for (const k of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'dblclick', 'touchend', 'keydown']) document.addEventListener(k, (e) => log(k, of(e.target), 'd' + e.detail, e.pointerType ?? '', Math.round(e.clientX ?? -1), Math.round(e.clientY ?? -1)), true);
        const rm = Element.prototype.remove;
        Element.prototype.remove = function () { if (this.classList?.contains('forma-dialog')) log('REMOVE dialog', (new Error().stack ?? '').split('\n').slice(0, 6).join(' < ')); return rm.call(this); };
        new MutationObserver((all) => { for (const m of all) if (m.target.classList?.contains('forma-share-previewback')) log('back hidden=' + m.target.hidden, m.target.textContent); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
        window.__log = log;
      });
      await press('Preview');
      const stage = page.locator('.forma-share-stage');
      const mark = stage.locator('[data-forma="door-mark"]');
      await mark.waitFor({ timeout: 5000 });
      const onto = async (at) => { const b = await at.boundingBox({ timeout: 4000 }), spot = [b.x + b.width / 2, b.y + b.height / 2]; await (mobile ? page.touchscreen.tap(...spot) : page.mouse.click(...spot)); };
      step = 'tap1 ' + JSON.stringify(await mark.boundingBox()); await onto(mark);
      const inside = stage.locator('svg text', { hasText: 'Yen rate' }).first();
      if (mobile && !(await inside.count())) { step += ' tap2'; await page.waitForTimeout(450); await onto(mark); }
      await inside.waitFor({ timeout: 4000 });
      const back = page.locator('.forma-share-previewback'); step += ' inside'; await page.evaluate(() => window.__log('INSIDE seen'));
      if (mobile) ok((await back.boundingBox()).height >= 44, 'Back is large enough to tap');
      await press2(back);
      await mark.waitFor({ timeout: 4000 });
      await page.keyboard.press('Escape');
      await press2(box.getByRole('button', { name: 'Create link' }));
      same(await see('Friends can look now'), true, 'sent');
      same(await ticked(), [false, true], 'the window keeps what was ticked');
      } finally { if (pg) console.log('DIAG', step, (await pg.evaluate(() => window.__L)).join(' | ')); }
      await pg.close();
    });
  }

  await part('sharing on a phone: tap empty space, Share…, the link', async () => {
    const { page, m, box, see, press, chip, shot } = await start(true);
    // The code of the other device, pasted in Settings, and the address with Enter.
    const code = 'forma-setup-' + 'A'.repeat(42) + 'E', settings = page.locator('.share-page');
    await m(() => map.shareSettings());
    await press('Paste one', settings);
    const said = await m(() => map.notices().length);
    await settings.locator('input').first().fill(code);
    same([await settings.getByRole('button', { name: 'Copy setup code' }).count(), await m((n) => map.notices().slice(n), said)], [1, ['Setup code taken']], 'the code is taken, and nothing says it is wrong');
    await settings.locator('input').fill(hosted.address); await settings.locator('input').press('Enter');
    same(await settings.getByRole('button', { name: 'Check', exact: true }).count(), 1, 'Check is there after Enter');
    hosted.fake.env.OWNER = (await m(() => map.shareLock())).replace('forma-lock-', '');
    await m(() => map.shareSettings(false));
    await page.touchscreen.tap(330, 180); await page.waitForTimeout(450);
    await page.getByRole('button', { name: 'Share…', exact: true }).tap();
    same(await see('Goes along'), true, 'the window opens');
    const fits = () => m(() => {
      const r = document.querySelector('.forma-share').parentElement.getBoundingClientRect();
      const b = [...document.querySelectorAll('.forma-share button, .forma-share input')].map((x) => x.getBoundingClientRect());
      return [r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, b.every((x) => x.height >= 44 && x.left >= r.left && x.right <= r.right)];
    });
    same(await fits(), [true, true], 'on the screen, with buttons for a finger');
    await shot('phone-new');
    await box.getByRole('button', { name: 'Create link' }).tap();
    same(await see('Friends can look now'), true, 'sent');
    same(await fits(), [true, true], 'the link too');
    await shot('phone-shared');
    await press('Preview');
    await page.locator('.forma-share-stage svg text', { hasText: 'A1' }).first().waitFor({ timeout: 5000 });
    const stage = await page.locator('.forma-share-stage').boundingBox();
    ok(stage.width > 330 && stage.height > 600, `the Preview takes the screen: ${JSON.stringify(stage)}`);
    await shot('phone-preview');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    same(await chip(), ['Shared'], 'the space says that it is shared');
    await shot('phone-mark');
    await page.close();
  });
}
