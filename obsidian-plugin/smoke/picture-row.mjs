// The buttons and Crop for the pictures outside note boxes (docs/design/picture-tools.md, P5): a free picture, a picture
// among the words of a Node's title, and a picture in a Node's note. Real mouse and keyboard on a desktop, real touch on
// a phone.
export async function pictureRowChecks({ part, open, ok, same, makePng }) {
  const TITLE = 'words ![[pic.png|200x100]]';
  /** A free picture and a Node with the same picture among its words, looked at 1:1. */
  const begin = async (mobile) => {
    const ctx = await open(mobile);
    const { page, m } = ctx;
    await m((png) => { map.vaultPut('Attachments/pic.png', png); }, [...makePng(200, 100, [200, 70, 70])]);
    const [free] = await m(() => map.addPictures([{ file: 'pic.png', w: 300, h: 150, x: 300, y: 80 }]));
    await m((title) => map.addFloating([{ id: 'mixed', title, position: { x: 420, y: 420 } }]), TITLE);
    // (a phone is 411 wide: look from further right)
    await m(([x, y]) => map.look(x, y, 1), mobile ? [260, -100] : [-100, -100]);
    await page.waitForTimeout(450);
    const freeRect = async () => (await m(() => map.freePictures())).find((f) => f.id === free)?.rect ?? null;
    const mid = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    /** The picture drawn in the Node's title (cropped, it is the box that cuts it): its middle and width. */
    const titlePic = () => rect(m, 'g[data-id="mixed"] [data-forma="title-picture"]');
    const title = async () => (await m(() => map.topicOf('mixed'))).title;
    return { ...ctx, free, freeRect, mid, titlePic, title, settle: () => page.waitForTimeout(450) };
  };
  /** The rectangle of the first element of [sel] on the screen (x, y: its middle), or null. */
  const rect = (m, sel) => m((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, w: r.width, h: r.height };
  }, sel);
  const barIds = (m) => m(() => {
    const b = document.querySelector('.fn-pic-bar');
    return !b || b.hidden ? null : [...b.querySelectorAll('.fn-pic-row button')].map((x) => x.dataset.pic);
  });
  const press = async (c, id) => { await c.page.click(`.fn-pic-bar button[data-pic="${id}"]`); await c.settle(); };
  const dragFrame = async (c, handle, dx, dy) => {
    const h = await rect(c.m, `.fn-crophandle-${handle}`);
    await c.page.mouse.move(h.x, h.y);
    await c.page.mouse.down();
    await c.page.mouse.move(h.x + dx, h.y + dy, { steps: 4 });
    await c.page.mouse.up();
    await c.page.waitForTimeout(100);
  };
  const ROW = ['crop', 'full', 'copy', 'reset', 'more'];

  await part('picture buttons on the map: free picture (desktop)', async () => {
    const c = await begin(false);
    const { page, m, free, freeRect, mid, settle } = c;
    const line = async () => (await m(([i]) => map.pictureOf(i), [free]));
    same(await barIds(m), null, 'no buttons before a picture is selected');
    await page.mouse.click(mid(await freeRect()).x, mid(await freeRect()).y);
    await settle();
    same(await barIds(m), ROW, 'a selected free picture has the row of buttons');
    ok((await rect(m, '.fn-pic-bar')).y < (await freeRect()).y, 'above the picture');
    await press(c, 'copy');
    same((await m(() => map.copiedImage()))?.type, 'image/png', 'Copy puts it on the clipboard');
    await press(c, 'reset');
    same((await line()).title, '![[pic.png|200x100]]', 'Reset size: the file’s own size');

    // Crop: the whole picture and the frame lie where the picture is. A quarter off the left, Enter: the rest stays put.
    const was = await line(), r0 = await freeRect();
    await press(c, 'crop');
    same(await barIds(m), ['done', 'cancel', 'whole'], 'Crop: Done, Cancel, Whole picture');
    const whole = await rect(m, '.fn-mapcrop');
    ok(Math.abs(whole.left - r0.x) < 1.5 && Math.abs(whole.w - 200) < 1.5, `the whole picture where it is (${JSON.stringify(whole)})`);
    await dragFrame(c, 'left', 50, 0);
    same(await line(), was, 'nothing is written while dragging');
    await page.keyboard.press('Delete');
    ok((await line()) !== null, 'Delete does nothing while cropping');
    await page.keyboard.press('Enter');
    await settle();
    const cut = await line();
    same([cut.title, cut.position.x - was.position.x, cut.position.y], ['![[pic.png|150x100]]', 50, was.position.y], 'Enter: cropped, what is left stays where it was');
    same((await m(([i]) => map.cropOf(i), [free])).stored, { l: 0.25, t: 0, r: 0, b: 0 });
    await m(() => map.undo());
    await settle();
    same(await line(), was, 'one undo takes the crop back');

    // Escape cancels; a press somewhere else is Done.
    await page.mouse.click(mid(await freeRect()).x, mid(await freeRect()).y);
    await settle();
    await press(c, 'crop');
    await dragFrame(c, 'right', -100, 0);
    await page.keyboard.press('Escape');
    await settle();
    same([await line(), await rect(m, '.fn-mapcrop')], [was, null], 'Escape: as it was');
    await press(c, 'crop');
    await dragFrame(c, 'right', -100, 0);
    await page.mouse.click(1100, 700);
    await settle();
    same([(await line()).title, await rect(m, '.fn-mapcrop')], ['![[pic.png|100x100]]', null], 'a press on the space: Done');

    await page.mouse.click(mid(await freeRect()).x, mid(await freeRect()).y);
    await settle();
    await press(c, 'more');
    await press(c, 'delete');
    same([await freeRect(), await barIds(m)], [null, null], '⋯ Delete takes the picture away, and the buttons with it');
    await page.close();
  });

  await part('picture buttons on the map: picture in a Node (desktop)', async () => {
    const c = await begin(false);
    const { page, m, titlePic, title, settle } = c;
    const pick = async () => { const p = await titlePic(); await page.mouse.click(p.x, p.y); await settle(); };
    await pick();
    same(await barIds(m), ROW, 'a picked picture in a Node has the row of buttons');
    await press(c, 'crop');
    await dragFrame(c, 'right', -100, 0);
    await press(c, 'done');
    same(await title(), 'words ![[pic.png|200x100]]<!--crop:0,0,0.5,0-->', 'Done: the crop is written behind the picture');
    same((await titlePic()).w, 100, '…and the Node draws what is left');
    await pick();
    await press(c, 'crop');
    await press(c, 'whole');
    await press(c, 'done');
    same(await title(), TITLE, 'Whole picture takes it off again');
    await pick();
    await press(c, 'more');
    await press(c, 'delete');
    same([await title(), await barIds(m)], ['words', null], '⋯ Delete takes the picture out of the Node, the words stay');
    await page.close();
  });

  await part('picture buttons in a Node note window (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m((png) => { map.vaultPut('Attachments/pic.png', png); }, [...makePng(200, 100, [70, 90, 200])]);
    await m(() => map.setNoteOf('A1', 'words\n![[pic.png|200x100]]'));
    await settle();
    const a1 = await at('A1', 'left');
    await page.mouse.move(a1.x, a1.y, { steps: 3 });
    await page.waitForTimeout(800);
    const picture = await rect(m, '.fn-preview img');
    await page.mouse.click(picture.x, picture.y);
    await settle();
    if ((await barIds(m)) === null) { // the first click opened the note for typing
      const now = await rect(m, '.fn-preview img');
      await page.mouse.click(now.x, now.y);
      await settle();
    }
    same(await barIds(m), ROW, 'a picture in a Node’s note window has the row of buttons (no Take out)');
    await page.click('.fn-pic-bar button[data-pic="crop"]');
    await settle();
    await dragFrame({ page, m }, 'right', -100, 0);
    await page.click('.fn-pic-bar button[data-pic="done"]');
    await settle();
    await page.keyboard.press('Escape');
    await settle();
    same(await m(() => map.topicNote('A1')), 'words\n![[pic.png|200x100]]<!--crop:0,0,0.5,0-->', 'the crop is kept in the Node’s note');
    await page.close();
  });

  // Found by the review: the window is 360 px high at most, the crop frame lies over the pane, so a tall picture's
  // lower handles were outside the window, over the map.
  await part('picture buttons in a Node note window: a tall picture (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m((png) => { map.vaultPut('Attachments/tall.png', png); }, [...makePng(300, 900, [70, 90, 200])]);
    await m(() => map.setNoteOf('A1', 'words\n![[tall.png|300x900]]'));
    await settle();
    const a1 = await at('A1', 'left');
    await page.mouse.move(a1.x, a1.y, { steps: 3 });
    await page.waitForTimeout(800);
    const picture = await rect(m, '.fn-preview img');
    await page.mouse.click(picture.x, picture.top + 40);
    await settle();
    if ((await barIds(m)) === null) {
      const now = await rect(m, '.fn-preview img');
      await page.mouse.click(now.x, now.top + 40);
      await settle();
    }
    await page.click('.fn-pic-bar button[data-pic="crop"]');
    await settle();
    const frame = await rect(m, '.fn-cropframe'), win = await rect(m, '.fn-preview');
    ok(frame.top >= win.top - 1 && frame.top + frame.h <= win.top + win.h + 1 && win.top + win.h <= 800, `the whole frame is inside the window (${JSON.stringify([frame, win])})`);
    ok(Math.abs(frame.w / frame.h - 1 / 3) < 0.01, 'the picture keeps its shape');
    await page.click('.fn-pic-bar button[data-pic="cancel"]');
    await settle();
    ok((await rect(m, '.fn-preview')).h <= 361, 'the window is its own size again');
    await page.close();
  });

  await part('picture buttons on a phone', async () => {
    const c = await begin(true);
    const { page, m, free, freeRect, mid, titlePic, title, settle } = c;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const drag = async (a, dx) => {
      await touch('touchStart', a);
      for (let i = 1; i <= 6; i++) { await touch('touchMove', { x: a.x + (dx * i) / 6, y: a.y }); await page.waitForTimeout(16); }
      await touch('touchEnd');
      await page.waitForTimeout(100);
    };
    const under = () => m(() => [...document.querySelectorAll('[data-picture-view] [data-pic]')].map((b) => b.dataset.pic));
    const button = async (id) => tap(await rect(m, `[data-pic="${id}"]`));
    /** Crop on the screen that is up: [share] of the picture off the left, then Done. */
    const cropLeft = async (share) => {
      await button('crop');
      const frame = await rect(m, '.fn-cropframe');
      await drag(await rect(m, '.fn-crophandle-left'), frame.w * share);
      await button('done');
    };

    // A free picture: tap, tap again, and it is full screen with the buttons under it.
    await tap(mid(await freeRect()));
    same([await barIds(m), await under()], [null, []], 'a tap only selects it, with no row of buttons');
    await tap(mid(await freeRect()));
    same(await under(), ['crop', 'copy', 'reset'], 'a second tap: full screen with Crop, Copy and Reset size');
    await cropLeft(0.25);
    same((await m(([i]) => map.cropOf(i), [free])).stored, { l: 0.25, t: 0, r: 0, b: 0 }, 'free picture: Done writes the crop');
    await button('reset');
    same([await under(), (await m(([i]) => map.pictureOf(i), [free])).title], [[], '![[pic.png|150x100]]'], 'Reset size: what is shown at the file’s own size');

    // A picture in a Node: the first tap picks it, a tap on it again opens it.
    await m(() => map.select([]));
    await settle();
    const p = await titlePic();
    await tap(p);
    same(await under(), [], 'the first tap on a picture in a Node only picks it');
    await page.waitForTimeout(600);
    await tap(await titlePic());
    same(await under(), ['crop', 'copy', 'reset'], 'a tap on it again: full screen with the same buttons');
    await cropLeft(0.5);
    same(await title(), 'words ![[pic.png|200x100]]<!--crop:0.5,0,0,0-->', 'picture in a Node: Done writes the crop');
    await page.close();
  });

  await part('picture buttons on a Node’s note page (phone)', async () => {
    const { page, m } = await open(true);
    const settle = () => page.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    await m((png) => { map.vaultPut('Attachments/pic.png', png); }, [...makePng(200, 100, [70, 90, 200])]);
    await m(() => map.setNoteOf('A1', 'words\n![[pic.png|200x100]]'));
    await settle();
    const mark = await m(() => map.noteMark('A1'));
    const icon = { x: mark.x + mark.w / 2, y: mark.y + mark.h / 2 };
    await tap(icon); // the first tap on the icon selects the Node, the next opens its note page
    await tap({ x: icon.x - 5, y: icon.y + 12 });
    await tap(await rect(m, '[data-note-page] .fn-page-body img.fn-img'));
    same(await m(() => [...document.querySelectorAll('[data-picture-view] [data-pic]')].map((b) => b.dataset.pic)), ['crop', 'copy', 'reset'], 'a picture on a Node’s note page has Crop, Copy and Reset size');
    await tap(await rect(m, '[data-pic="crop"]'));
    await tap(await rect(m, '[data-pic="done"]'));
    same(await m(() => map.topicNote('A1')), 'words\n![[pic.png|200x100]]', 'Done with nothing cut writes nothing');
    await page.close();
  });
}
