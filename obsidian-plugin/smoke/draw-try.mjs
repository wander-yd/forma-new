// The Try drawing page (src/drawtry.ts, docs/design/drawing.md D1) with a real mouse, real touch and a real pen: what draws,
// what moves the page, and that a line is on the screen before it is done.
export async function drawTryChecks({ part, open, same, ok }) {
  const TAB = '.smoke-draw-try';
  const looks = (page) => ({
    strokes: () => page.locator(`${TAB} .fdt-paper path`).count(),
    place: () => page.locator(`${TAB} .fdt-paper g`).getAttribute('transform'),
    /** How many pixels of the pen's canvases are painted: a stroke that is not done yet. */
    live: () => page.locator(`${TAB} canvas`).evaluateAll((all) => all.reduce((n, c) => {
      const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++;
      return n;
    }, 0)),
    press: (name) => page.locator(`${TAB} button`, { hasText: new RegExp(`^${name}$`) }),
  });

  await part('Try drawing: mouse and pen (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.openDrawTry(false));
    const { strokes, place, live, press } = looks(page), { mouse } = page;
    await mouse.move(300, 300);
    await mouse.down();
    await mouse.move(400, 340, { steps: 6 });
    ok(await live() > 200, 'the line is there while it is drawn');
    same(await strokes(), 0, 'and not done');
    await mouse.up();
    same(await strokes(), 1, 'let go: it is on the page');
    await page.waitForTimeout(200);
    same(await live(), 0, 'and the canvas over it is empty');
    const [x, y] = await page.locator(`${TAB} .fdt-paper path`).evaluate((p) => { const b = p.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; });
    ok(Math.abs(x - 300) < 2 && Math.abs(y - 300) < 2, `where it was drawn (${x}, ${y})`);

    await mouse.move(600, 400);
    await mouse.down({ button: 'right' });
    await mouse.move(650, 420, { steps: 3 });
    await mouse.up({ button: 'right' });
    same([await place(), await strokes()], ['translate(50 20) scale(1)', 1], 'the right button moves the page');
    await mouse.wheel(0, 20);
    await page.waitForTimeout(50);
    same(await place(), 'translate(50 0) scale(1)', 'and the wheel');

    // A pen held over the screen, then its two ends.
    const cdp = await page.context().newCDPSession(page);
    const pen = (type, px, py, buttons, more = {}) => cdp.send('Input.dispatchMouseEvent', { type, x: px, y: py, buttons, button: buttons ? 'left' : 'none', pointerType: 'pen', clickCount: buttons ? 1 : 0, ...more });
    await pen('mouseMoved', 500, 500, 0);
    await pen('mouseMoved', 560, 560, 0);
    same([await place(), await strokes()], ['translate(50 0) scale(1)', 1], 'a pen held over the screen does nothing');
    await pen('mousePressed', 700, 500, 1);
    for (let i = 1; i <= 5; i++) await pen('mouseMoved', 700 + i * 10, 500, 1);
    await pen('mouseReleased', 750, 500, 0, { button: 'left' });
    same(await strokes(), 2, 'the pen draws');

    // The eraser takes the whole line it touches, and only that.
    await press('Eraser').click();
    await mouse.move(400, 250);
    await mouse.down();
    await mouse.move(400, 400, { steps: 4 });
    await mouse.up();
    same(await strokes(), 1, 'the eraser takes the line it crosses');
    await press('Pen').click();
    await pen('mousePressed', 700, 480, 33, { button: 'left' });
    await pen('mouseMoved', 720, 480, 33);
    await pen('mouseReleased', 720, 480, 0, { button: 'left' });
    await press('Clear').click();
    same(await strokes(), 0, 'Clear');
    await press('Copy numbers').click();
    await press('Done').click();
    const [text, done] = await m(() => map.levelsTabAsked());
    ok(/^Forma: Try drawing\nFast on: 2 strokes, delay /.test(text) && /\nPen: yes, /.test(text), `the numbers are copied (${text})`);
    same([done, await page.locator(TAB).count()], ['done', 0], 'Done closes it');
    await page.close();
  });

  await part('Try drawing: fingers (phone)', async () => {
    const { page, m } = await open(true);
    await m(() => map.openDrawTry(true));
    const { strokes, place, live, press } = looks(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    await touch('touchStart', [100, 400]);
    for (let i = 1; i <= 5; i++) await touch('touchMove', [100 + i * 12, 400 + i * 4]);
    ok(await live() > 100, 'a finger draws');
    await touch('touchEnd');
    same([await strokes(), await place()], [1, 'translate(0 0) scale(1)'], 'one line, and the page stays');

    await touch('touchStart', [100, 500]);
    await touch('touchStart', [100, 500], [200, 500]);
    await touch('touchMove', [100, 500], [250, 500]);
    await touch('touchMove', [100, 500], [300, 500]);
    await touch('touchEnd');
    const [, tx, ty, scale] = /translate\((\S+) (\S+)\) scale\((\S+)\)/.exec(await place()).map(Number);
    ok(Math.abs(scale - 2) < 0.05 && Math.abs(tx + 100) < 6 && Math.abs(ty + 500) < 26, `two fingers zoom about where they are (${tx}, ${ty}, ${scale})`);
    same([await strokes(), await live() > 0], [1, false], 'and leave nothing behind');

    // The eraser was picked, and the press turns into a zoom: the line it had touched comes back.
    await touch('touchStart', [150, 640]);
    await touch('touchMove', [170, 640]);
    await touch('touchEnd');
    same(await strokes(), 2, 'a second line');
    await press('Eraser').tap();
    await touch('touchStart', [160, 620]);
    await touch('touchMove', [160, 650]);
    same(await strokes(), 1, 'the eraser takes it at once');
    await touch('touchStart', [160, 650], [300, 650]);
    await touch('touchEnd');
    same(await strokes(), 2, 'and gives it back when a second finger comes');
    await press('Pen').tap();

    const sizes = await page.locator(`${TAB} button`).evaluateAll((all) => all.map((b) => { const r = b.getBoundingClientRect(); return [b.textContent, r.height >= 44 && r.width >= 44 && r.left >= 8 && r.right <= innerWidth - 8]; }));
    same(sizes.filter(([, good]) => !good), [], 'every button is big enough for a finger, and clear of the edges');
    await press('Fast').tap();
    same(await press('Fast').getAttribute('aria-pressed'), 'false', 'Fast can be switched off');
    await touch('touchStart', [100, 300]);
    for (let i = 1; i <= 4; i++) await touch('touchMove', [100, 300 + i * 12]);
    ok(await live() > 50, 'and a finger still draws');
    await touch('touchEnd');
    same(await strokes(), 3, 'another line');
    await page.close();
  });
}
