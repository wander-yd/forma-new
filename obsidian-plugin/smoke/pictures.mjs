// Pictures in a note being edited (desktop): clicks around them, resizing, moving. Real mouse and keyboard.
export async function pictureChecks({ part, open, ok, same, makePng }) {
  /** A note [text] (its pictures are in the vault), looked at 1:1, opened for typing by a click on its first line. */
  const begin = async (text, width = 400) => {
    const ctx = await open(false);
    const { page, m } = ctx;
    await m((png) => { map.vaultPut('Attachments/pic.png', png); map.vaultPut('Attachments/pic2.png', png); }, [...makePng(200, 100, [200, 70, 70])]);
    const [id] = await m(([t, w]) => map.addNotes([{ text: t, x: 600, y: 300, width: w }]), [text, width]);
    await m(() => map.look(400, 200, 1));
    await page.waitForTimeout(450);
    return { ...ctx, id };
  };
  const edit = async ({ page, m, id }) => {
    const p = await m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] .fn-note p, g[data-id="${i}"] .fn-note .fn-pic`).getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 }; }, [id]);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(450);
  };
  const rects = (m) => m(() => {
    const ed = document.querySelector('.fn-editor');
    const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    return { ed: r(ed), wrap: r(ed.parentElement), pics: [...ed.querySelectorAll('img')].map(r), blocks: [...ed.children].map((e) => ({ cls: e.className, ...r(e) })) };
  });

  const PIC = 'Trip\n![[pic.png|200x100]]';
  const WITH = PIC + '\n![[pic2.png|200x100]]';

  // The bug: a click on the empty space beside or under a picture selected the picture, and typing replaced it.
  // It must put the caret there: typing goes on a line of its own after the picture; the picture stays.
  await part('pictures desktop click beside and under', async () => {
    const beside = (r) => ({ x: r.pics[0].r + 80, y: (r.pics[0].t + r.pics[0].b) / 2 });
    const cases = [
      ['beside the last picture', PIC, beside, 'Trip\n![[pic.png|200x100]]\nx'],
      ['under the note, in the box margin', PIC, (r) => ({ x: 300, y: r.ed.b + 3 }), 'Trip\n![[pic.png|200x100]]\nx'],
      ['beside a picture with text after it', PIC + '\nmore', beside, 'Trip\n![[pic.png|200x100]]\nx\nmore'],
      ['beside a picture with a blank line after it', PIC + '\n\nmore', beside, 'Trip\n![[pic.png|200x100]]\nx\nmore'],
      ['beside the first of two pictures', WITH, beside, 'Trip\n![[pic.png|200x100]]\nx\n![[pic2.png|200x100]]'],
    ];
    for (const [what, text, where, want] of cases) {
      const ctx = await begin(text);
      const { page, m } = ctx;
      await edit(ctx);
      const p = where(await rects(m));
      await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(300);
      same(await m(() => document.querySelector('.fn-editor .ProseMirror-selectednode') !== null), false, `${what}: the picture is not selected`);
      same(await m(() => map.noteEditor() !== null), true, `${what}: the note is still open for typing`);
      await page.keyboard.type('x');
      await page.waitForTimeout(100);
      same(await m(() => map.editing()), want, `${what}: typing goes on a line after the picture, and the picture stays`);
      await page.close();
    }
    // A click on the picture itself still selects it, whether the note is open already or the click opens it.
    const ctx = await begin(PIC);
    await edit(ctx);
    const r = await rects(ctx.m);
    await ctx.page.mouse.click((r.pics[0].l + r.pics[0].r) / 2, (r.pics[0].t + r.pics[0].b) / 2);
    await ctx.page.waitForTimeout(300);
    same(await ctx.m(() => document.querySelector('.fn-editor .ProseMirror-selectednode') !== null), true, 'a click on the picture selects it');
    await ctx.page.close();
    const closed = await begin(PIC);
    const onPic = await closed.m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] .fn-pic img`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [closed.id]);
    await closed.page.mouse.click(onPic.x, onPic.y);
    await closed.page.waitForTimeout(450);
    same(await closed.m(() => document.querySelector('.fn-editor .ProseMirror-selectednode') !== null), true, 'a click on the picture on the map opens the note with the picture selected');
    await closed.page.close();
    // A click on the empty space beside the picture opens the note with the caret there, and clicking away leaves the note as it was.
    for (const text of [PIC, PIC + '\nmore']) {
      const c = await begin(text);
      const at = await c.m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] .fn-pic img`).getBoundingClientRect(); return { x: r.right + 80, y: r.top + r.height / 2 }; }, [c.id]);
      await c.page.mouse.click(at.x, at.y);
      await c.page.waitForTimeout(450);
      same(await c.m(() => document.querySelector('.fn-editor .ProseMirror-selectednode') !== null), false, 'a click beside the picture on the map does not select the picture');
      await c.page.keyboard.type('x');
      same(await c.m(() => map.editing()), text.replace(/(\n?)(more)?$/, (m, a, b) => (b ? '\nx\nmore' : '\nx')), 'typing goes on a line after the picture');
      await c.page.close();
    }
    // Clicking beside a picture and going away without typing leaves the note as it was (no blank line, no undo step).
    const c = await begin(PIC + '\nmore');
    await edit(c);
    const r2 = await rects(c.m);
    await c.page.mouse.click(r2.pics[0].r + 80, (r2.pics[0].t + r2.pics[0].b) / 2);
    await c.page.waitForTimeout(300);
    await c.page.keyboard.press('Escape');
    await c.page.waitForTimeout(450);
    same(await c.m(([i]) => map.noteTextOf(i), [c.id]), PIC + '\nmore', 'a click beside a picture, then Escape: the note is as it was');
    await c.page.close();
  });

  // Resizing: select the picture, drag its right edge or bottom-right corner; the ratio stays, the size is written in
  // the line, and it is one undo step.
  await part('pictures desktop resize by dragging', async () => {
    const handle = (m, which) => m((w) => { const h = document.querySelector(`.fn-editor .fn-pic .fn-resize-${w}`); if (!h) return null; const r = h.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, which);
    const select = async (ctx) => {
      await edit(ctx);
      const r = await rects(ctx.m);
      await ctx.page.mouse.click((r.pics[0].l + r.pics[0].r) / 2, (r.pics[0].t + r.pics[0].b) / 2);
      await ctx.page.waitForTimeout(300);
    };
    const drag = async (ctx, which, dx, dy) => {
      const h = await handle(ctx.m, which);
      ok(h !== null, `the ${which} handle shows on the selected picture`);
      if (!h) return;
      await ctx.page.mouse.move(h.x, h.y);
      await ctx.page.mouse.down();
      await ctx.page.mouse.move(h.x + dx / 2, h.y + dy / 2, { steps: 4 });
      await ctx.page.mouse.move(h.x + dx, h.y + dy, { steps: 4 });
      await ctx.page.mouse.up();
      await ctx.page.waitForTimeout(300);
    };
    const line = (ctx) => ctx.m(() => map.editing());
    const ctx = await begin(PIC);
    ok(await handle(ctx.m, 'right') === null, 'no handles before anything is selected');
    await select(ctx);
    await drag(ctx, 'right', 100, 0);
    same(await line(ctx), 'Trip\n![[pic.png|300x150]]', 'dragging the right edge 100 px wider keeps the ratio (200x100 becomes 300x150)');
    same(await ctx.m(() => document.querySelector('.fn-editor .ProseMirror-selectednode') !== null), true, 'the picture stays selected');
    await drag(ctx, 'corner', -60, 0);
    same(await line(ctx), 'Trip\n![[pic.png|240x120]]', 'the bottom-right corner shrinks it again');
    // Past the width of the note: the note box grows to hold the picture (as it does for a table), the size stays in the line.
    const boxBefore = (await ctx.m(([i]) => map.note(i), [ctx.id])).box.w;
    await drag(ctx, 'right', 300, 0);
    same(await line(ctx), 'Trip\n![[pic.png|540x270]]', 'dragged past the width of the note it keeps growing (240 + 300), same line');
    const grown = await ctx.m(([i]) => map.note(i), [ctx.id]);
    ok(grown.box.w >= 540 && grown.box.w > boxBefore, `the note box grew to hold it (${boxBefore} to ${grown.box.w})`);
    ok(await ctx.m(() => { const e = document.querySelector('.fn-editor'); return e.querySelector('img').getBoundingClientRect().right <= e.getBoundingClientRect().right + 0.5; }), 'the picture is inside the editor (the handles may stick out)');
    const wideLine = await line(ctx);
    await drag(ctx, 'corner', -3000, 0);
    const small = (await line(ctx)).match(/\|(\d+)x(\d+)\]\]/);
    ok(small && Number(small[1]) >= 16 && Number(small[1]) <= 40, `dragged far in it stops at a small size (${small?.[0]})`);
    // one undo step per drag
    await ctx.page.keyboard.press('Control+z');
    await ctx.page.waitForTimeout(200);
    same(await line(ctx), wideLine, 'one undo takes back the last drag');
    await ctx.page.keyboard.press('Control+z');
    await ctx.page.waitForTimeout(200);
    same(await line(ctx), 'Trip\n![[pic.png|240x120]]', 'a second undo takes back the one before');
    // Escape in the middle of a drag puts the size back and leaves the note open.
    const h = await handle(ctx.m, 'right');
    await ctx.page.mouse.move(h.x, h.y);
    await ctx.page.mouse.down();
    await ctx.page.mouse.move(h.x + 60, h.y, { steps: 4 });
    ok(/\|(2[5-9]\d|3\d\d)x/.test(await line(ctx)), `while dragging the note shows the new size (${await line(ctx)})`);
    await ctx.page.keyboard.press('Escape');
    await ctx.page.mouse.up();
    await ctx.page.waitForTimeout(300);
    same(await line(ctx), 'Trip\n![[pic.png|240x120]]', 'Escape during a drag puts the size back');
    same(await ctx.m(() => map.noteEditor() !== null), true, '…and the note stays open for typing');
    await ctx.page.close();

    // At another zoom the picture follows the pointer: 100 screen px at 2x is 50 px of the note.
    const z = await begin(PIC);
    await z.m(() => map.look(400, 200, 2));
    await z.page.waitForTimeout(450);
    await select(z);
    await drag(z, 'right', 100, 0);
    same(await line(z), 'Trip\n![[pic.png|250x125]]', 'at 2x zoom 100 screen px is 50 px of the note');
    await z.page.close();

    // Closing the note keeps the size, and the map draws it.
    const k = await begin(PIC);
    await select(k);
    await drag(k, 'right', 100, 0);
    await k.page.keyboard.press('Escape');
    await k.page.waitForTimeout(450);
    same(await k.m(([i]) => map.noteTextOf(i), [k.id]), 'Trip\n![[pic.png|300x150]]', 'the note keeps the new size when it closes');
    const sc = await k.m(() => map.scale());
    const drawn = (await k.m(([i]) => map.pictures(i), [k.id]))[0];
    ok(drawn && Math.abs(drawn.w / sc - 300) < 1.5 && Math.abs(drawn.h / sc - 150) < 1.5, `the map draws it at the new size (${drawn?.w / sc} x ${drawn?.h / sc})`);
    ok((await k.m(([i]) => map.note(i), [k.id])).fits, 'the note box fits the bigger picture');
    await k.page.close();
  });

  // Review 2026-12-14 B2: a drag changes the picture, not the caret; the view must not pan to the selection when the
  // drag pauses, also when the picture grows past the edge of the screen.
  for (const zoom of [1, 1.5]) await part('pictures desktop resize drag does not pan the view' + (zoom === 1 ? '' : ` at ${zoom}x`), async () => {
    const ctx = await begin(PIC);
    const { page, m, id } = ctx;
    if (zoom !== 1) {
      await m(([z]) => map.look(400, 200, z), [zoom]);
      await page.waitForTimeout(450);
    }
    await edit(ctx);
    const r0 = await rects(m);
    await page.mouse.click((r0.pics[0].l + r0.pics[0].r) / 2, (r0.pics[0].t + r0.pics[0].b) / 2);
    await page.waitForTimeout(450);
    // The picture low on the screen, so growing it passes the bottom edge.
    const win = await page.evaluate(() => window.innerHeight);
    await m(([dy]) => { const v = map.viewport(); map.look(-v.tx / v.scale, (-v.ty - dy) / v.scale, v.scale); }, [win - 120 * zoom - (await rects(m)).pics[0].t]);
    await page.waitForTimeout(450);
    const h = await m(() => { const e = document.querySelector('.fn-editor .fn-pic .fn-resize-corner').getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2 }; });
    const view0 = await m(() => map.viewport());
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move(h.x + 300, h.y + 20, { steps: 6 });
    await page.waitForTimeout(450); // paused with the button down
    same(await m(() => map.viewport()), view0, 'the view stays while the button is down');
    const bottom = await m(() => document.querySelector('.fn-editor img').getBoundingClientRect().bottom);
    ok(bottom > win, `the picture now reaches past the bottom of the screen (${bottom} > ${win})`);
    await page.mouse.up();
    await page.waitForTimeout(450);
    same(await m(() => map.viewport()), view0, 'the view stays after the drag');
    await page.close();
  });

  // Rearranging: cut a selected picture and paste it elsewhere, or drag it between lines. Each is one undo step.
  await part('pictures desktop resize a cropped picture', async () => {
    const ctx = await begin('Trip\n![[pic.png|200x100]]<!--crop:0.25,0,0.25,0-->');
    await edit(ctx);
    const box = () => ctx.m(() => { const r = document.querySelector('.fn-editor .fn-pic .fn-crop').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
    const before = await box();
    same([Math.round(before.w), Math.round(before.h)], [100, 100], 'the editor shows only the part');
    await ctx.page.mouse.click(before.l + 50, before.t + 50);
    await ctx.page.waitForTimeout(300);
    const h = await ctx.m(() => { const r = document.querySelector('.fn-editor .fn-pic .fn-resize-right').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await ctx.page.mouse.move(h.x, h.y);
    await ctx.page.mouse.down();
    await ctx.page.mouse.move(h.x + 100, h.y, { steps: 6 });
    await ctx.page.mouse.up();
    await ctx.page.waitForTimeout(300);
    same(await ctx.m(() => map.editing()), 'Trip\n![[pic.png|400x200]]<!--crop:0.25,0,0.25,0-->', 'the part drawn 100 wider: the whole size doubles, the crop stays');
    const after = await box();
    same([Math.round(after.w), Math.round(after.h)], [200, 200], '…and the part is drawn 200 x 200');
    // The buttons over it go by the part, not by the whole picture, which is twice as wide.
    const mid = await ctx.m(() => { const r = document.querySelector('.fn-pic-bar').getBoundingClientRect(); return r.left + r.width / 2; });
    ok(Math.abs(mid - (after.l + 100)) < 2, `the row of buttons is centred on the part (${mid} on ${after.l + 100})`);
    await ctx.page.click('.fn-pic-bar button[data-pic="full"]');
    await ctx.page.waitForTimeout(300);
    const full = await ctx.m(() => { const e = document.querySelector('[data-picture-view] .fn-pview-crop'); return e && [e.offsetWidth, e.offsetHeight]; });
    ok(!!full && Math.abs(full[0] - full[1]) < 2, `Full screen shows the part only, a square (${full})`);
    await ctx.page.close();
  });

  await part('pictures desktop move', async () => {
    const T = 'Top\nalpha\n![[pic.png|200x100]]\nbeta\ngamma';
    const selectPic = async (ctx) => {
      await edit(ctx);
      const r = await rects(ctx.m);
      await ctx.page.mouse.click((r.pics[0].l + r.pics[0].r) / 2, (r.pics[0].t + r.pics[0].b) / 2);
      await ctx.page.waitForTimeout(200);
    };
    const line = (ctx) => ctx.m(() => map.editing());
    const undo = async (ctx) => { await ctx.page.keyboard.press('Control+z'); await ctx.page.waitForTimeout(200); };
    const lineRect = async (ctx, text) => ctx.m((t) => { const p = [...document.querySelectorAll('.fn-editor > .fn-p')].find((e) => e.textContent === t); const r = p.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, text);
    const textWidth = (ctx, text) => ctx.m((t) => { const p = [...document.querySelectorAll('.fn-editor > .fn-p')].find((e) => e.textContent === t); const g = document.createRange(); g.selectNodeContents(p); return g.getBoundingClientRect().width; }, text);

    // cut, then paste at the end of another line
    let ctx = await begin(T);
    await selectPic(ctx);
    await ctx.page.keyboard.press('Control+x');
    await ctx.page.waitForTimeout(200);
    same(await line(ctx), 'Top\nalpha\nbeta\ngamma', 'Ctrl+X on a selected picture takes it out');
    let b = await lineRect(ctx, 'beta');
    await ctx.page.mouse.click(b.r - 3, (b.t + b.b) / 2);
    await ctx.page.keyboard.press('Control+v');
    await ctx.page.waitForTimeout(300);
    same(await line(ctx), 'Top\nalpha\nbeta\n![[pic.png|200x100]]\ngamma', 'Ctrl+V puts it on a line of its own after the caret line');
    await undo(ctx);
    same(await line(ctx), 'Top\nalpha\nbeta\ngamma', 'one undo takes the paste back');
    await undo(ctx);
    same(await line(ctx), T, 'one more undo takes the cut back');
    await ctx.page.close();

    // paste in the middle of a line: the line is split around the picture
    ctx = await begin(T);
    await selectPic(ctx);
    await ctx.page.keyboard.press('Control+x');
    await ctx.page.waitForTimeout(200);
    const g = await lineRect(ctx, 'gamma');
    const w = await textWidth(ctx, 'gamma');
    await ctx.page.mouse.click(g.l + w * 0.4, (g.t + g.b) / 2);
    await ctx.page.keyboard.press('Control+v');
    await ctx.page.waitForTimeout(300);
    ok(/^Top\nalpha\nbeta\nga\n!\[\[pic\.png\|200x100\]\]\nmma$/.test(await line(ctx)), `pasted inside a line, it splits the line (${JSON.stringify(await line(ctx))})`);
    await ctx.page.close();

    // drag a picture (not selected first) above the first line, and below the last
    const drag = async (ctx, from, to, hold) => {
      await ctx.page.mouse.move(from.x, from.y);
      await ctx.page.mouse.down();
      await ctx.page.mouse.move(from.x, from.y - 15, { steps: 4 });
      await ctx.page.mouse.move(to.x, to.y, { steps: 10 });
      if (hold) await hold();
      await ctx.page.mouse.up();
      await ctx.page.waitForTimeout(300);
    };
    ctx = await begin(T);
    await edit(ctx);
    let r = await rects(ctx.m);
    const from = { x: (r.pics[0].l + r.pics[0].r) / 2, y: (r.pics[0].t + r.pics[0].b) / 2 };
    const top = await lineRect(ctx, 'Top');
    await drag(ctx, from, { x: top.l + 2, y: top.t + 2 }, async () => {
      const cue = await ctx.m(() => { const c = document.querySelector('.prosemirror-dropcursor-block, .prosemirror-dropcursor-inline'); if (!c) return null; const r = c.getBoundingClientRect(); return { top: r.top, h: r.height, w: r.width }; });
      ok(cue !== null && cue.w > 20 && Math.abs(cue.top - top.t) < 12, `a line shows where the picture will land, above the first line (${JSON.stringify(cue)} vs ${top.t})`);
    });
    same(await line(ctx), '![[pic.png|200x100]]\nTop\nalpha\nbeta\ngamma', 'dragged to the left of the first line, the picture goes above it');
    await undo(ctx);
    same(await line(ctx), T, 'one undo puts the picture back where it was');
    await ctx.page.close();

    ctx = await begin(T);
    await edit(ctx);
    r = await rects(ctx.m);
    const from2 = { x: (r.pics[0].l + r.pics[0].r) / 2, y: (r.pics[0].t + r.pics[0].b) / 2 };
    const last = await lineRect(ctx, 'gamma');
    await drag(ctx, from2, { x: last.r - 2, y: last.b - 2 });
    same(await line(ctx), 'Top\nalpha\nbeta\ngamma\n![[pic.png|200x100]]', 'dragged to the right end of the last line, the picture goes below it');
    same(await ctx.m(() => map.noteEditor() !== null), true, 'the note stays open');
    await ctx.page.close();

    // a click on a picture still only selects it
    ctx = await begin(T);
    await selectPic(ctx);
    same(await line(ctx), T, 'a plain click moves nothing');
    await ctx.page.close();
  });

  // Side by side: pictures on lines next to each other sit in one row while the note is wide enough; a line of text or
  // a blank line between them, or a box too narrow, keeps them apart. The file is unchanged: one picture per line.
  await part('pictures desktop side by side', async () => {
    const P = (n, w = 100, h = 50) => `![[pic${n === 1 ? '' : n}.png|${w}x${h}]]`;
    const rects = (ctx, editor) => ctx.m(([i, ed]) => [...document.querySelectorAll(ed ? '.fn-editor img' : `g[data-id="${i}"] .fn-note img`)].map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }), [ctx.id, editor]);
    const sameRow = (a, b) => Math.abs(a.t - b.t) < 1 && b.l >= a.r - 0.5;
    const below = (a, b) => b.t >= a.b - 0.5 && b.l < a.r;
    const cases = [
      ['two pictures in a wide box', `Trip\n${P(1)}\n${P(2)}`, 400, (r) => sameRow(r[0], r[1])],
      ['three pictures: two fit in a row, the third wraps', `Trip\n${P(1, 150, 75)}\n${P(2, 150, 75)}\n${P(1, 150, 75)}`, 400, (r) => sameRow(r[0], r[1]) && below(r[1], r[2])],
      ['a blank line between them keeps them apart', `Trip\n${P(1)}\n\n${P(2)}`, 400, (r) => below(r[0], r[1])],
      ['a line of text between them keeps them apart', `Trip\n${P(1)}\nand\n${P(2)}`, 400, (r) => below(r[0], r[1])],
      ['a box too narrow for two keeps them apart', `Trip\n${P(1, 150, 75)}\n${P(2, 150, 75)}`, 200, (r) => below(r[0], r[1])],
    ];
    for (const [what, text, width, check] of cases) {
      const ctx = await begin(text, width);
      const r = await rects(ctx, false);
      ok(r.length >= 2 && check(r), `on the map: ${what} (${JSON.stringify(r)})`);
      const n = await ctx.m(([i]) => map.note(i), [ctx.id]);
      ok(n.fits, `on the map: ${what}: the note box fits its pictures`);
      same(await ctx.m(([i]) => map.noteTextOf(i), [ctx.id]), text, `${what}: the text is as it was written`);
      await edit(ctx);
      const e = await rects(ctx, true);
      ok(e.length >= 2 && check(e), `in the editor: ${what} (${JSON.stringify(e)})`);
      await ctx.page.keyboard.press('Escape');
      await ctx.page.waitForTimeout(450);
      same(await ctx.m(([i]) => map.noteTextOf(i), [ctx.id]), text, `${what}: closed with nothing typed, the text is as it was`);
      await ctx.page.close();
    }

    // The empty space to the right of a row of pictures is empty space: the caret goes there, after the row.
    const row = await begin(`Trip\n${P(1)}\n${P(2)}\nend`, 400);
    await edit(row);
    const e2 = await rects(row, true);
    await row.page.mouse.click(e2[1].r + 80, (e2[1].t + e2[1].b) / 2);
    await row.page.waitForTimeout(300);
    same(await row.m(() => document.querySelector('.fn-editor .ProseMirror-selectednode') !== null), false, 'a click right of a row of pictures does not select a picture');
    await row.page.keyboard.type('x');
    same(await row.m(() => map.editing()), `Trip\n${P(1)}\n${P(2)}\nx\nend`, 'typing there goes on a line after the row');
    await row.page.close();
    // A click on the first picture of a row selects that one.
    const pick = await begin(`Trip\n${P(1)}\n${P(2)}`, 400);
    await edit(pick);
    const e3 = await rects(pick, true);
    await pick.page.mouse.click((e3[0].l + e3[0].r) / 2, (e3[0].t + e3[0].b) / 2);
    await pick.page.waitForTimeout(300);
    const sel = await pick.m(() => { const s = document.querySelector('.fn-editor .ProseMirror-selectednode img'); const all = [...document.querySelectorAll('.fn-editor img')]; return s ? all.indexOf(s) : -1; });
    same(sel, 0, 'a click on the first picture of a row selects it');
    await pick.page.close();

    // Dragging one picture out of a row (not selected first) and dropping it above the first line.
    const T2 = `Top\n${P(1)}\n${P(2)}\nbeta`;
    const mv = await begin(T2, 400);
    await edit(mv);
    const e4 = await rects(mv, true);
    const tp = await mv.m(() => { const p = document.querySelector('.fn-editor > .fn-p').getBoundingClientRect(); return { x: p.left + 2, y: p.top + 2 }; });
    const from = { x: (e4[1].l + e4[1].r) / 2, y: (e4[1].t + e4[1].b) / 2 };
    await mv.page.mouse.move(from.x, from.y);
    await mv.page.mouse.down();
    await mv.page.mouse.move(from.x, from.y - 15, { steps: 4 });
    await mv.page.mouse.move(tp.x, tp.y, { steps: 10 });
    await mv.page.mouse.up();
    await mv.page.waitForTimeout(300);
    same(await mv.m(() => map.editing()), `${P(2)}\nTop\n${P(1)}\nbeta`, 'the right picture of a row dragged above the first line moves alone');
    await mv.page.close();

    // A row of pictures of different heights: a click right of the row, at the height of the tall first one, goes after the whole row.
    const tall = await begin(`Trip\n${P(1, 100, 150)}\n${P(2, 100, 50)}\nend`, 400);
    await edit(tall);
    const e5 = await rects(tall, true);
    await tall.page.mouse.click(e5[1].r + 80, e5[0].b - 10);
    await tall.page.waitForTimeout(300);
    await tall.page.keyboard.type('x');
    same(await tall.m(() => map.editing()), `Trip\n${P(1, 100, 150)}\n${P(2, 100, 50)}\nx\nend`, 'beside a row of unequal pictures the caret goes after the whole row');
    await tall.page.close();
    // A picture with a size in its line is shown at that size, whatever the note's width: the note box holds it.
    const nat = await begin(`Trip\n${P(1, 800, 400)}`);
    const [id2, id3] = await nat.m(() => map.addNotes([{ text: 'Big\n![[pic.png|800x400]]', x: 600, y: 600 }, { text: 'Wide\n![[pic.png|700x350]]', x: 600, y: 1300, width: 400 }]));
    await nat.m(() => map.look(400, 450, 1));
    await nat.page.waitForTimeout(450);
    const scl = await nat.m(() => map.scale());
    const big = (await nat.m(([i]) => map.pictures(i), [id2]))[0];
    ok(big && Math.abs(big.w / scl - 800) < 1.5, `a note without a set width grows to show a picture at its stored size (${big?.w / scl})`);
    ok((await nat.m(([i]) => map.note(i), [id2])).fits, '…and its box fits it');
    await nat.m(() => map.look(400, 1150, 1));
    await nat.page.waitForTimeout(450);
    const wide = (await nat.m(([i]) => map.pictures(i), [id3]))[0];
    ok(wide && Math.abs(wide.w / scl - 700) < 1.5, `a note 400 wide grows to show a 700 picture (${wide?.w / scl})`);
    const wn = await nat.m(([i]) => map.note(i), [id3]);
    ok(wn.fits && wn.box.w >= 700, `…its box is at least as wide as the picture (${wn.box.w})`);
    await nat.page.close();
  });

  // The row of buttons on a selected picture (design picture-tools.md, P1).
  const pick = async (ctx) => {
    await edit(ctx);
    const r = await rects(ctx.m);
    await ctx.page.mouse.click((r.pics[0].l + r.pics[0].r) / 2, (r.pics[0].t + r.pics[0].b) / 2);
    await ctx.page.waitForTimeout(300);
  };
  const bar = (m) => m(() => {
    const b = document.querySelector('.fn-pic-bar');
    if (!b || b.hidden) return null;
    const r = b.getBoundingClientRect(), img = document.querySelector('.fn-editor img').getBoundingClientRect();
    return { ids: [...b.querySelectorAll('.fn-pic-row button')].map((x) => x.dataset.pic), more: [...b.querySelectorAll('.fn-pic-more:not([hidden]) button')].map((x) => x.dataset.pic), h: Math.round(r.height), above: r.bottom <= img.top, below: r.top >= img.bottom, x: r.left + r.width / 2 };
  });
  const press = async (ctx, id) => { await ctx.page.click(`.fn-pic-bar button[data-pic="${id}"]`); await ctx.page.waitForTimeout(300); };

  await part('pictures desktop buttons show', async () => {
    const ctx = await begin(PIC);
    const { page, m } = ctx;
    same(await bar(m), null, 'no buttons before a picture is selected');
    await pick(ctx);
    const b = await bar(m);
    same(b?.ids, ['crop', 'full', 'copy', 'reset', 'out', 'more'], 'a selected picture has its row of buttons');
    ok(b?.above, 'the row is above the picture');
    await m(() => map.look(500, 270, 2));
    await page.waitForTimeout(450);
    same((await bar(m))?.h, b.h, 'the buttons keep their size when the space is zoomed');
    // At the top of the space there is no room above: the row goes under the picture.
    const top = await m(() => document.querySelector('.fn-editor img').getBoundingClientRect().top);
    await m(([dy]) => { const v = map.viewport(); map.look(-v.tx / v.scale, (-v.ty + dy) / v.scale, v.scale); }, [top - 10]);
    await page.waitForTimeout(450);
    ok((await bar(m))?.below, 'with no room above, the row is under the picture');
    // Out of the way while the picture is resized.
    const h = await m(() => { const e = document.querySelector('.fn-editor .fn-resize-corner').getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2 }; });
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move(h.x + 60, h.y, { steps: 4 });
    same(await bar(m), null, 'hidden while the picture is resized');
    await page.mouse.up();
    await page.waitForTimeout(300);
    ok(await bar(m) !== null, 'back after the resize');
    await press(ctx, 'more');
    same((await bar(m))?.more, ['link', 'open', 'delete'], 'more: Show link, Open in Obsidian, Delete');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    same([(await bar(m))?.more, await m(() => map.noteEditor() !== null)], [[], true], 'Escape closes the list first, the note stays open');
    await press(ctx, 'more');
    await press(ctx, 'link');
    same([await bar(m), await m(() => document.querySelector('.fn-editor .fn-source') !== null)], [null, true], 'Show link opens the link line, and the row goes');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await press(ctx, 'more');
    await press(ctx, 'delete');
    same([await m(() => map.editing()), await bar(m)], ['Trip', null], 'Delete takes the picture out of the note');
    await page.close();
  });

  await part('pictures desktop buttons act', async () => {
    const ctx = await begin('Trip\n![[pic.png|400x200]]');
    const { page, m, id } = ctx;
    await pick(ctx);
    await press(ctx, 'reset');
    same(await m(() => map.editing()), 'Trip\n![[pic.png|200x100]]', 'Reset size: the file’s own size');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    same(await m(() => map.editing()), 'Trip\n![[pic.png|400x200]]', 'one undo takes it back');
    await press(ctx, 'copy');
    same((await m(() => map.copiedImage()))?.type, 'image/png', 'Copy puts the picture on the clipboard');
    await press(ctx, 'full');
    same(await m(() => document.querySelector('[data-picture-view] img') !== null), true, 'Full screen shows the picture');
    await page.keyboard.press('Delete');
    await page.waitForTimeout(300);
    same(await m(([i]) => map.noteIds().includes(i), [id]), true, 'Delete under the full-screen picture deletes nothing');
    await m(([i]) => map.selectIds([i]), [id]);
    await m(() => map.appKey('X'));
    await page.waitForTimeout(300);
    same(await m(([i]) => map.noteIds().includes(i), [id]), true, '…nor does Ctrl+X, which Obsidian’s keymap hands to the map');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    same(await m(() => document.querySelector('[data-picture-view]') === null), true, 'Escape closes it');
    await page.close();
  });

  await part('pictures desktop take out', async () => {
    const free = (m) => m(() => map.freePictures().map((p) => ({ id: p.id, title: p.title, x: p.position.x })));
    const ctx = await begin('Trip\n![[pic.png|200x100]]');
    const { page, m, id } = ctx;
    const box = (await m(([i]) => map.note(i), [id])).box;
    await pick(ctx);
    await press(ctx, 'out');
    let now = await free(m);
    same([now.map((p) => p.title), await m(([i]) => map.noteTextOf(i), [id])], [['![[pic.png|200x100]]'], 'Trip'], 'Take out: the picture is free, the note keeps its words');
    ok(now[0].x >= box.x + box.w, `the picture is to the right of the note box (${now[0].x} >= ${box.x + box.w})`);
    same(await m(([i]) => map.note(i).box.x, [id]), box.x, 'the note box keeps its left edge');
    await m(() => map.undo());
    await page.waitForTimeout(450);
    same([await free(m), await m(([i]) => map.noteTextOf(i), [id])], [[], 'Trip\n![[pic.png|200x100]]'], 'one undo puts it back');
    await page.close();
    // A box that is only the picture goes, and the picture stays where it is.
    const only = await begin('![[pic.png|200x100]]');
    const at = await only.m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] .fn-pic img`).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, [only.id]);
    await only.page.mouse.click(at.x + at.w / 2, at.y + at.h / 2);
    await only.page.waitForTimeout(450);
    await press(only, 'out');
    same([await only.m(([i]) => map.noteIds().includes(i), [only.id]), (await free(only.m)).map((p) => p.id)], [false, [only.id]], 'a note box that is only the picture becomes that picture');
    const after = await only.m(() => { const r = document.querySelector('svg image').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top) }; });
    same(after, { x: Math.round(at.x), y: Math.round(at.y) }, 'the picture does not move');
    await only.page.close();
    // A box that carries more than the picture (a tag) keeps it: the box stays, empty.
    const tagged = await begin('![[pic.png|200x100]]');
    await tagged.m(() => map.tagNodes(['![[pic.png|200x100]]'], 'waiting'));
    await tagged.page.waitForTimeout(450);
    const on = await tagged.m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] .fn-pic img`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [tagged.id]);
    await tagged.page.mouse.click(on.x, on.y);
    await tagged.page.waitForTimeout(450);
    await press(tagged, 'out');
    same([await tagged.m(([i]) => map.noteIds().includes(i), [tagged.id]), (await free(tagged.m)).map((p) => p.title)], [true, ['![[pic.png|200x100]]']], 'a tagged box stays when its picture is taken out');
    await tagged.page.close();
  });

  // Crop (P3): the button, the frame over the whole picture, Done, Cancel and Whole picture.
  const frame = (m) => m(() => {
    const f = document.querySelector('.fn-cropframe');
    if (!f) return null;
    const b = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      whole: b(f), keep: b(f.querySelector('.fn-cropframe-keep')), ids: [...document.querySelectorAll('.fn-pic-bar:not([hidden]) .fn-pic-row button')].map((x) => x.dataset.pic),
      handles: Object.fromEntries([...f.querySelectorAll('.fn-crophandle')].map((h) => { const r = h.getBoundingClientRect(); return [h.dataset.handle, { x: r.left + r.width / 2, y: r.top + r.height / 2 }]; })),
    };
  });
  const drag = async (ctx, name, dx, dy) => {
    const h = (await frame(ctx.m)).handles[name];
    await ctx.page.mouse.move(h.x, h.y);
    await ctx.page.mouse.down();
    await ctx.page.mouse.move(h.x + dx, h.y + dy, { steps: 5 });
    await ctx.page.mouse.up();
  };
  const noteBox = (ctx) => ctx.m(([i]) => map.note(i).box, [ctx.id]);

  await part('pictures desktop crop', async () => {
    const ctx = await begin('Trip\n![[pic.png|400x200]]\nafter');
    const { page, m } = ctx;
    await pick(ctx);
    const view0 = await m(() => map.viewport()), box0 = await noteBox(ctx);
    await press(ctx, 'crop');
    const f = await frame(m);
    same([f.ids, f.whole.w, f.whole.h], [['done', 'cancel', 'whole'], 400, 200], 'Crop: the frame over the picture, and Done, Cancel, Whole picture');
    await drag(ctx, 'left', 100, 0);
    await drag(ctx, 'br', -40, -50);
    same((await frame(m)).keep, { x: f.whole.x + 100, y: f.whole.y, w: 260, h: 150 }, 'a side and a corner were dragged');
    await page.keyboard.type('zz');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Tab');
    ok(await frame(m) !== null, 'keys do not end crop mode or reach the note');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(450);
    const done = 'Trip\n![[pic.png|400x200]]<!--crop:0.25,0,0.1,0.25-->\nafter';
    same([await m(() => map.editing()), await frame(m)], [done, null], 'Enter: Done');
    same(await m(() => map.viewport()), view0, 'the view stays');
    const box1 = await noteBox(ctx);
    ok(box1.x === box0.x && box1.y === box0.y && box1.h < box0.h, `the box keeps its corner and gets smaller (${box0.h} to ${box1.h})`);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    same(await m(() => map.editing()), 'Trip\n![[pic.png|400x200]]\nafter', 'one undo takes the crop back');
    await page.keyboard.press('Control+y');
    await page.waitForTimeout(300);
    same(await m(() => map.editing()), done);

    // Again on the cut picture: the whole of it shows, the box grows to hold it, and Escape or Cancel changes nothing.
    await press(ctx, 'crop');
    const again = await frame(m);
    same([again.whole.w, again.whole.h, again.keep.w, again.keep.h], [400, 200, 260, 150], 'the whole picture shows again, the kept part marked');
    ok((await noteBox(ctx)).h === box0.h, 'the box has grown to hold the whole picture');
    await drag(ctx, 'top', 0, 40);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(450);
    same([await m(() => map.editing()), await frame(m), await m(() => map.noteEditor() !== null)], [done, null, true], 'Escape: as it was, and the note stays open');
    same((await noteBox(ctx)).h, box1.h);
    await press(ctx, 'crop');
    await drag(ctx, 'top', 0, 40);
    await press(ctx, 'cancel');
    same(await m(() => map.editing()), done, 'Cancel: as it was');
    // Whole picture, then the Done button.
    await press(ctx, 'crop');
    await press(ctx, 'whole');
    same((await frame(m)).keep.w, 400, 'Whole picture keeps all of it');
    await press(ctx, 'done');
    same([await m(() => map.editing()), await frame(m)], ['Trip\n![[pic.png|400x200]]\nafter', null], '…and Done takes the mark off');
    await page.close();
  });

  await part('pictures desktop crop click away', async () => {
    const ctx = await begin('Trip\n![[pic.png|200x100]]');
    const { page, m, id } = ctx;
    await m(() => map.look(400, 200, 1.5));
    await page.waitForTimeout(450);
    await pick(ctx);
    await press(ctx, 'crop');
    await drag(ctx, 'right', -75, 0); // 50 of the note's px at 150 %
    await page.mouse.click(100, 600); // the empty space of the map
    await page.waitForTimeout(450);
    same([await m(() => map.noteEditor() !== null), await frame(m), await m(([i]) => map.noteTextOf(i), [id])], [false, null, 'Trip\n![[pic.png|200x100]]<!--crop:0,0,0.25,0-->'], 'a click on the space: Done, and the note is closed');
    await m(() => map.undo());
    await page.waitForTimeout(450);
    same(await m(([i]) => map.noteTextOf(i), [id]), 'Trip\n![[pic.png|200x100]]', 'one undo of the space takes it back');
    await page.close();
  });

  // Found by the review of P3: a press on the words under the picture ends the crop without landing somewhere else.
  await part('pictures desktop crop presses', async () => {
    const ctx = await begin('Trip\n![[pic.png|400x200]]<!--crop:0,0,0,0.4-->\nafter');
    const { page, m } = ctx;
    await pick(ctx);
    await press(ctx, 'crop');
    const view0 = await m(() => map.viewport()), k = (await frame(m)).keep;
    await page.mouse.move(k.x + 200, k.y + 20);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(k.x + 260, k.y + 50, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    await page.waitForTimeout(300);
    ok(await frame(m) !== null, 'a middle press on the picture leaves crop mode up');
    await page.mouse.wheel(0, 40);
    await page.waitForTimeout(450);
    const moved = await frame(m);
    ok(moved !== null && Math.round(view0.ty - (await m(() => map.viewport())).ty) === k.y - moved.keep.y && moved.keep.y < k.y, `the wheel over the picture moves the space, and the frame with it (${k.y} to ${moved?.keep.y})`);
    const at = await m(() => { const p = [...document.querySelectorAll('.fn-editor p')].find((x) => x.textContent === 'after').getBoundingClientRect(); return { x: p.left + 10, y: p.top + p.height / 2 }; });
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(450);
    same([await frame(m), await m(() => map.editing())], [null, 'Trip\n![[pic.png|400x200]]<!--crop:0,0,0,0.4-->\nafter'], 'a press on the words under the picture ends the crop, and the note stays open');
    await page.close();
  });
}
