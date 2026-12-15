// Public Map behaviour across menu, keyboard, clipboard and editor entry points.
// These checks also run against the original MapHost, with no ViewHost fixture.
export async function hostChecks({ part, open, same, ok }) {
  await part('desktop host selection and history', async () => {
    const { page, m, at } = await open(false);
    const before = await m(() => {
      map.select(['A2', 'A1']);
      return map.current();
    });
    const p = await at('A2');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await m(() => map.pick(['Status', 'WIP']));
    same(await m(() => map.selected()), ['A2', 'A1'], 'menu preserves pick order, including active topic');
    same(await m(() => map.badges()), { A: 'wip', A1: 'wip', A2: 'wip' }, 'menu edits both leaves');
    const after = await m(() => map.current());
    same(await m(() => map.saved()), after, 'menu edit saved');
    await page.keyboard.press('Control+z');
    same(await m(() => map.current()), before, 'one keyboard undo for both leaves');
    same(await m(() => map.selected()), ['A1'], 'history restores only the active topic');
    same(await m(() => map.undoButtons()), [false, true], 'one shared undo stack');
    await page.keyboard.press('Control+y');
    same(await m(() => map.saved()), after, 'keyboard redo saves both statuses');
    await page.close();
  });

  await part('desktop host repaste and editor', async () => {
    const { page, m, at } = await open(false);
    const before = await m(() => {
      map.focus();
      const tree = map.tree();
      map.setClipboard('Plan\n- one\n- two');
      map.key('Mod', 'V');
      return tree;
    });
    await page.waitForFunction(() => !!map.chip());
    await m(() => map.setClipboard('different clipboard'));
    await page.keyboard.press('Control');
    await page.keyboard.press('m');
    same(await m(() => map.tree()), before + ' [Plan(one,two)]', 'repaste uses the original text');
    await page.keyboard.press('Control+z');
    same(await m(() => map.tree()), before, 'repaste replaces the first paste in history');
    same(await m(() => map.canUndo()), false, 'no extra paste step');
    const p = await at('note:Shopping');
    await page.mouse.click(p.x, p.y);
    ok(await m(() => map.noteEditorOpen()), 'opens formatted note');
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(' plus bread');
    ok(!await m(() => map.key('Mod', 'V')), 'editor keeps its clipboard keys');
    await m(() => map.undo());
    same(await m(() => map.noteEditorOpen()), false, 'host undo finishes the editor');
    same(await m(() => map.tree()), before, 'undo includes the pending edit');
    await m(() => map.focus());
    await page.keyboard.press('Control+y');
    ok((await m(() => map.saved())).includes('plus bread'), 'redo saves the pending edit');
    await page.close();
  });

  await part('desktop host width preview and cancellation', async () => {
    const { page, m } = await open(false);
    await m(() => { map.look(-400, 60, 1.5); map.select(['note:Shopping']); });
    const snapshot = () => m(() => ({ rect: map.rect('note:Shopping'), view: map.viewport() }));
    const before = await snapshot();
    const original = await m(() => map.current());
    const { right, top, bottom } = before.rect;
    const y = (top + bottom) / 2;
    for (const cancel of [true, false]) {
      await page.mouse.move(right, y);
      // Chromium does not expose a mouse cancel in Playwright. Send it to the element holding capture,
      // since the preview redraw replaces the SVG element that took the initial press.
      if (cancel) await m(() => window.addEventListener('gotpointercapture', (e) => {
        window.cancelResize = () => e.target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: e.pointerId }));
      }, { once: true, capture: true }));
      await page.mouse.down();
      await page.mouse.move(right + 90, y, { steps: 4 });
      await page.waitForFunction((r) => map.rect('note:Shopping').right > r + 60, right, { timeout: 2500 });
      same(await m(() => map.canUndo()), false, 'live width has no history');
      if (cancel) await m(() => window.cancelResize());
      await page.mouse.up();
      const now = await snapshot();
      if (cancel) {
        same(now, before, 'cancel restores width and viewport');
        same(await m(() => map.current()), original, 'cancel leaves the document alone');
        same(await m(() => map.canUndo()), false, 'cancel creates no step');
        // A new press would cancel a stale reveal and mask a delayed jump.
        await page.waitForTimeout(450);
        same(await snapshot(), before, 'cancel keeps width and viewport after the reveal delay');
      } else {
        ok(now.rect.right > right + 60, 'release commits width');
        await page.waitForTimeout(450);
        for (const state of [now, await snapshot()]) {
          same(state.view, before.view, 'width commit keeps viewport');
          ok(Math.hypot(state.rect.left - before.rect.left, state.rect.top - top) < 1, 'width keeps top-left');
        }
        await m(() => map.undo());
        same(await m(() => map.saved()), original, 'one undo restores original width');
        same(await m(() => map.canUndo()), false, 'exactly one width step');
      }
    }
    await page.close();
  });
}
