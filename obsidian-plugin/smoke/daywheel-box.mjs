// Daywheel boxes in the Forma space (docs/design/planner-levels.md, B1), in the real view with real mouse and touch input:
// Daywheel here, the day shared with the Daywheel tab, the wheel at 50, 100 and 150 %, whose keys are whose, moving,
// resizing and deleting the box, the minute that passes, and the phone (pan, tap, scroll, type).
import { isWebkit } from './engine.mjs';

export async function daywheelBoxChecks({ part, open, same, ok }) {
  const near = (a, b, by = 1.5) => Math.abs(a - b) < by;
  const settle = (page) => page.waitForTimeout(450);
  const scenario = (name, run, mobile = false) => part(`${mobile ? 'phone' : 'desktop'} daywheel box ${name}`, async () => {
    const ctx = await open(mobile);
    const { page, m } = ctx;
    page.setDefaultTimeout(2800);
    try {
      await m(() => map.setMaster(true));
      await run({
        ...ctx,
        box: () => page.locator('.fdw'),
        row: (key, where = '.fdw') => page.locator(`${where} input[data-key="${key}"]`),
        days: async () => Object.values(await m(() => map.dayFiles())).join('\n'),
        file: async () => (JSON.parse(await m(() => map.saved()))[0].rootTopic.children.detached ?? []).find((t) => t.formaDaywheel),
        // The middle of an hour of the inner ring (0-11, the 24-hour face with AM inside), on the page.
        hour: (h, ring = 0.345) => page.locator('.fdw .pl-holder svg').first().evaluate((svg, [hh, rr]) => {
          const r = svg.getBoundingClientRect(), a = ((hh + 0.5) / 12) * 2 * Math.PI;
          const R = (r.width / 2) * rr * 1.2;
          return { x: r.left + r.width / 2 + Math.sin(a) * R, y: r.top + r.height / 2 - Math.cos(a) * R };
        }, [h, ring]),
      });
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });
  const rightClick = async (page, m, x, y) => {
    await page.mouse.move(x, y, { steps: 2 });
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await m(([a, b]) => map.contextMenu(a, b), [x, y]);
    return ((await m(() => map.menu())) ?? []).filter((i) => i !== '---').map((i) => i.title);
  };
  const mouseDrag = async (page, from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
    await settle(page);
  };

  await scenario('here, the day shared with the tab, undo', async ({ page, m, box, row, days, file }) => {
    await m(() => map.look(-200, -150, 1));
    await settle(page);
    const before = await m(() => [map.rect('Central'), map.viewport()]);
    const menu = await rightClick(page, m, 330, 300);
    ok(menu.includes('Daywheel here'), 'blank space of the master map offers a Daywheel');
    await m(() => map.pick(['Daywheel here']));
    await settle(page);
    const b = await box().boundingBox();
    ok(near(b.x, 330) && near(b.y, 300) && near(b.width, 720) && near(b.height, 440), `it stands where the right-click was (${JSON.stringify(b)})`);
    same(await m(() => [map.rect('Central'), map.viewport()]), before, 'the map and the view stay');
    same((await file()).formaDaywheel, {}, 'the file says only that it is a Daywheel');
    same(await m(() => map.selected()), ['Daywheel'], 'it is selected');

    // Typed in the box: in the day file, and in the tab at once. And the other way.
    await m(() => map.openDaywheelTab());
    const tab = '.smoke-daywheel-tab';
    const saves = await m(() => map.writes());
    await row('h2').click();
    await page.keyboard.type('Read a book');
    await page.keyboard.press('Enter');
    await settle(page);
    ok((await days()).includes('Read a book'), 'typed in the box, saved in the day file');
    same(await row('h2', tab).inputValue(), 'Read a book', 'the tab shows it');
    await row('h1', tab).evaluate((i) => i.scrollIntoView({ block: 'center' }));
    await row('h1', tab).click();
    await page.keyboard.type('Sleep');
    await page.keyboard.press('Enter');
    await settle(page);
    same([await row('h1').inputValue(), await row('h2').inputValue()], ['Sleep', 'Read a book'], 'typed in the tab, the box shows it, and nothing is written over');
    same(await m(() => map.writes()), saves, 'an edit of the day writes no map file');

    const tree = await m(() => map.tree());
    // Ctrl+Z: the last press was in the box, so it is the day's; after a press on the map it is the map's.
    await box().locator('.pl-holder').click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('Control+z');
    await settle(page);
    same([await row('h1').inputValue(), await row('h2').inputValue(), await box().count()], ['', 'Read a book', 1], 'Ctrl+Z in the box takes back the last change of the day, wherever it was made');
    await page.keyboard.press('Control+y');
    await settle(page);
    same(await row('h1', tab).inputValue(), 'Sleep', 'Ctrl+Y brings it back, in the tab too');
    await m(() => navigator.clipboard.writeText('From elsewhere'));
    await page.keyboard.press('Control+v');
    await settle(page);
    same(await m(() => map.tree()), tree, 'a paste in the box puts nothing on the map');
    await page.keyboard.press('Delete');
    await settle(page);
    same(await box().count(), 1, 'Delete in the box does not delete the box');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await settle(page);
    same([await box().count(), (await days()).includes('Sleep')], [0, true], 'after Escape the keys are the map\'s: Ctrl+Z takes back the box, the day stays');
    await page.keyboard.press('Control+y');
    await settle(page);
    same([await box().count(), await row('h1').inputValue()], [1, 'Sleep'], 'and Ctrl+Y brings the box back with its day');
  });

  await scenario('at 50, 100 and 150 %', async ({ page, m, box, days, hour }) => {
    await m(() => map.addDaywheel(0, 200));
    for (const [at, from, to] of [[0.5, 2, 3], [1, 5, 6], [1.5, 8, 9]]) {
      await m((s) => map.look(-60 / s, 200 - 70 / s, s), at);
      await settle(page);
      // No tool: a click picks the hour in the list, scrolled to it.
      const p = await hour(from);
      await page.mouse.click(p.x, p.y);
      await settle(page);
      same(await box().locator('.pl-list .is-sel').evaluateAll((r) => r.map((x) => x.dataset.slot)), [String(from)], `${at}: a click on hour ${from} picks it`);
      ok(await box().evaluate((el) => { const l = el.querySelector('.pl-list').getBoundingClientRect(), r = el.querySelector('.pl-list .is-sel').getBoundingClientRect(); return r.top > l.top - 1 && r.bottom < l.bottom + 1; }), `${at}: and the list shows it`);
      // The colour tool: a drag paints the hours under the mouse, and only those.
      await box().locator('.pl-tool-colour').click();
      const painted = async () => JSON.parse((await days()) || '{"hours":[]}').hours.map((h) => h.hour);
      const was = await painted();
      await mouseDrag(page, await hour(from), await hour(to));
      same(await painted(), [...was, from, to], `${at}: a drag with the colour tool paints the hours under the mouse, no others`);
      await box().locator('.pl-tool-colour').click(); // (its palette)
      await box().locator('.pl-tool-colour').click(); // (off)
    }
  });

  await scenario('moved, resized, deleted, dropped on', async ({ page, m, box, file, at }) => {
    await m(() => { map.addDaywheel(0, 200); map.look(-160, 130, 1); });
    await settle(page);
    // By its bar.
    const b0 = await box().boundingBox();
    const bar = await box().locator('.pl-date').boundingBox();
    const grip = { x: bar.x + bar.width / 2, y: bar.y + bar.height / 2 };
    await mouseDrag(page, grip, { x: grip.x + 60, y: grip.y + 40 });
    const b1 = await box().boundingBox();
    ok(near(b1.x, b0.x + 60) && near(b1.y, b0.y + 40), 'dragged by its date, the box moves');
    // By its corner: one step of the map; the list goes under the wheel when the box is narrow.
    await mouseDrag(page, { x: b1.x + b1.width - 6, y: b1.y + b1.height - 6 }, { x: b1.x + 360, y: b1.y + 480 });
    const b2 = await box().boundingBox();
    ok(near(b2.x, b1.x) && near(b2.y, b1.y) && near(b2.width, 366, 3) && near(b2.height, 486, 3), `its corner resizes it (${JSON.stringify(b2)})`);
    same((await file()).formaDaywheel, { width: Math.round(b2.width), height: Math.round(b2.height) }, 'and the file keeps the size');
    const parts = await box().evaluate((el) => ['.pl-holder', '.pl-list'].map((s) => { const r = el.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }));
    ok(parts[1][0] >= parts[0][1] - 1, `narrow: the list is under the wheel (${JSON.stringify(parts)})`);
    await page.keyboard.press('Control+z');
    await settle(page);
    ok(near((await box().boundingBox()).width, 720), 'one undo: the size it had (Ctrl+Z after a handle is the map\'s)');
    // A low box: its ⋯ panel is longer than the box, and the wheel of the mouse over it scrolls the panel, not the map.
    const id = (await m(() => map.daywheelBoxIds()))[0];
    await m((i) => { map.resizeDaywheel(i, 720, 320); map.look(-160, 130, 1); }, id);
    await settle(page);
    await box().locator('.pl-view-btn').click();
    const panel = box().locator('.pl-viewpanel'), pb = await panel.boundingBox(), v = await m(() => map.viewport());
    ok(await panel.evaluate((p) => p.scrollHeight > p.clientHeight), 'the panel is longer than a low box');
    await page.mouse.move(pb.x + 40, pb.y + 60);
    await page.mouse.wheel(0, 80);
    await settle(page);
    same([await panel.evaluate((p) => p.scrollTop > 0), await m(() => map.viewport())], [true, v], 'the mouse wheel scrolls it, and the map stays');
    await box().locator('.pl-view-btn').click();
    await m(() => map.undo());
    await settle(page);
    // A Node let go on it does not go in.
    const tree = await m(() => map.tree());
    await m(() => map.look(-160, -60, 1));
    await settle(page);
    const a2 = await at('B'), on = await box().locator('.pl-bar').boundingBox();
    await mouseDrag(page, a2, { x: on.x + 200, y: on.y + 14 });
    const after = await m(() => map.tree());
    ok(!/Daywheel\(/.test(after), `a Node let go on the box is not put in it (${after})`);
    await m(() => map.undo());
    same(await m(() => map.tree()), tree, 'one undo');
    // Its menu.
    const d = await box().locator('.pl-date').boundingBox();
    same(await rightClick(page, m, d.x + 4, d.y + 6), ['Delete'], 'its menu');
    await m(() => map.pick(['Delete']));
    await settle(page);
    same(await box().count(), 0, 'Delete takes it away');
  });

  await scenario('a minute passes, other files', async ({ page, m, box, row, days }) => {
    await m(() => { map.addDaywheel(0, 200); map.look(-160, 130, 1); });
    await settle(page);
    await row('h3').click();
    await page.keyboard.type('Half a sen');
    const list = box().locator('.pl-list');
    const scrolled = await list.evaluate((l) => l.scrollTop);
    await m(() => { document.querySelector('.fdw').closest('g').dataset.seen = 'yes'; });
    await page.waitForTimeout(61_000);
    same(await m(() => document.querySelector('.fdw').closest('g').dataset.seen), 'yes', 'the minute draws no map');
    await page.keyboard.type('tence');
    same(await row('h3').inputValue(), 'Half a sentence', 'nor does it take the caret out of the text');
    // The map drawn again under it (its selection changes): the list stays where it was scrolled, the text stays open.
    await list.evaluate((l) => { l.scrollTop += 200; });
    await m(() => map.selectIds(['b']));
    await settle(page);
    ok(near(await list.evaluate((l) => l.scrollTop), scrolled + 200, 3), 'the list stays scrolled when the map is drawn');
    // Out of sight and back: the box is taken off the page meanwhile.
    await m(() => map.look(-160, 130, 1));
    await page.keyboard.press('Enter');
    await m(() => { document.activeElement.blur(); map.selectIds(['a']); map.look(9000, 9000, 1); });
    await settle(page);
    same(await box().count(), 0, 'far from the box, it is off the page');
    await m(() => map.look(-160, 130, 1));
    await settle(page);
    ok(near(await list.evaluate((l) => l.scrollTop), scrolled + 200, 3), 'back at it, the list is where it was scrolled');
    await row('h3').focus();
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    same(await row('h3').inputValue(), 'Half a sentence!', 'and typing goes on');
    // Not the master map any more: the box closes, and what was typed is kept.
    await m(() => { map.setMaster(false); map.render(); });
    await settle(page);
    same(await box().count(), 0, 'a Forma space that is not the master map shows no Daywheel');
    ok((await days()).includes('Half a sentence!'), 'what was being typed is saved');
    ok(!(await rightClick(page, m, 900, 600)).includes('Daywheel here'), 'and offers none');
  });

  await scenario('pan, tap, scroll and type', async ({ page, m, box, row, days, hour }) => {
    // Obsidian's keyboard events, as on a real phone (Capacitor), fired by hand.
    await m(() => {
      const heard = {};
      window.Capacitor = { Plugins: { Keyboard: { addListener: (e, f) => { (heard[e] ??= []).push(f); return { remove() {} }; } } } };
      window.keyboard = (e) => (heard[e] ?? []).forEach((f) => f());
    });
    await m(() => { const id = map.addDaywheel(0, 200); map.resizeDaywheel(id, 360, 640); map.look(-15, 130, 1); });
    await settle(page);
    const view = () => m(() => map.viewport());
    // A tap on the wheel picks the hour in the list; no tool, no text box.
    const five = await hour(5);
    await page.touchscreen.tap(five.x, five.y);
    await settle(page);
    same(await box().locator('.pl-list .is-sel').evaluateAll((r) => r.map((x) => x.dataset.slot)), ['5'], 'a tap on an hour of the wheel shows it in the list');
    // Typing in the list.
    await row('h5').scrollIntoViewIfNeeded();
    const under = await m(() => {
      const say = (el) => el && `${el.localName}.${el.getAttribute('class') ?? ''}`;
      return ['.pl-date', '.pl-today-title', '.pl-list', '.pl-list-row.has-now', 'input[data-key="h5"]', 'input[data-key="h4"]', 'input[data-key="q3"]'].map((s) => {
        const el = document.querySelector('.fdw ' + s), r = el?.getBoundingClientRect();
        return r && [s, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), say(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))].join(' ');
      });
    });
    const hit = await row('h5').evaluate((i) => { const r = i.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return at === i; });
    ok(hit, `the row is where the page says it is: ${JSON.stringify(under)}`);
    await row('h5').tap();
    await page.keyboard.type('Walk');
    await page.keyboard.press('Enter');
    await settle(page);
    ok((await days()).includes('Walk'), 'typed on the phone, saved');
    if (isWebkit) return; // (its touches cannot be moved from here)
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (from, dy) => {
      const send = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === null ? [] : [{ x: from.x, y, id: 1 }] });
      await send('touchStart', from.y);
      for (let i = 1; i <= 8; i++) await send('touchMove', from.y + (dy * i) / 8);
      await send('touchEnd', null);
      await settle(page);
    };
    // A finger on the wheel moves the map; on the list it scrolls the list.
    const v0 = await view();
    await swipe(five, -60);
    const v1 = await view();
    ok(near(v1.ty, v0.ty - 60, 12) && near(v1.scale, v0.scale, 0.001), `a finger on the wheel moves the map (${v0.ty} to ${v1.ty})`);
    const l = await box().locator('.pl-list').boundingBox();
    const top = () => box().locator('.pl-list').evaluate((x) => x.scrollTop);
    const s0 = await top();
    await swipe({ x: l.x + 30, y: l.y + l.height - 30 }, -120);
    ok(await top() > s0 + 40, `a finger on the list scrolls it (${s0} to ${await top()})`);
    same(await view(), v1, 'and leaves the map where it is');
    // The keyboard comes up over the lower half: the row being typed in is brought above it.
    const low = await box().locator('.pl-list .pl-list-text').evaluateAll((all) => { const l = all[0].closest('.pl-list').getBoundingClientRect(); return all.filter((i) => i.getBoundingClientRect().bottom < l.bottom - 4 && i.getBoundingClientRect().top > l.top).pop().dataset.key; });
    await row(low).tap();
    const listAt = await top();
    await page.setViewportSize({ width: 411, height: 520 });
    await m(() => { keyboard('keyboardWillShow'); keyboard('keyboardDidShow'); });
    await settle(page);
    const typed = await row(low).boundingBox();
    ok(typed.y > 0 && typed.y + typed.height < 520, `the row typed in stays above the keyboard (${typed.y})`);
    same(await row(low).evaluate((i) => i === document.activeElement), true, 'and keeps the caret');
    same([await box().locator('.is-kb').count(), await top()], [0, listAt], 'the map moves for it, not the list as well');
    await page.keyboard.type('Late');
    await m(() => keyboard('keyboardWillHide'));
    await settle(page);
    ok((await days()).includes('Late'), 'the keyboard closed (Back): what was typed is saved');
    await page.setViewportSize({ width: 411, height: 917 });
    await settle(page);
    for (const [name, sel] of [['a tool', '.pl-tool-colour'], ['the next day', '.pl-bar > .clickable-icon >> nth=-1']]) {
      const r = await box().locator(sel).boundingBox();
      ok(r.width >= 43.5 && r.height >= 43.5, `${name} is big enough for a finger (${r.width} x ${r.height})`);
    }
  }, true);
}
