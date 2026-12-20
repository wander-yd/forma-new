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

  // The same map in two tabs (or a tab and a pop-out window) is one document (docs/design/file-sync.md FS1-FS3):
  // an edit in one shows in the other, undo is the file's, and the file keeps both tabs' edits. Before N4 each tab
  // had its own copy and the last save lost the other tab's edit.
  await part('two tabs of one map (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.openSecondTab());
    ok((await m(() => map.drawnTitles(2))).includes('A1'), 'two tabs: the second tab shows the map');
    // Tab two: double-click B, type a new title, Enter (real mouse and keys).
    const b = await m(() => map.pointIn(2, 'B'));
    await page.mouse.dblclick(b.x, b.y);
    await page.waitForTimeout(450);
    await page.keyboard.press('Control+a');
    await page.keyboard.type('B from tab two');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    ok((await m(() => map.drawnTitles(1))).includes('B from tab two'), 'two tabs: the title typed in tab two shows in tab one');
    // Tab one: click A1, Delete.
    const a1 = await m(() => map.pointIn(1, 'A1'));
    await page.mouse.click(a1.x, a1.y);
    await page.keyboard.press('Delete');
    await page.waitForTimeout(100);
    ok(!(await m(() => map.drawnTitles(2))).includes('A1'), 'two tabs: the Node deleted in tab one is gone from tab two');
    let saved = await m(() => map.saved());
    ok(saved.includes('B from tab two') && !saved.includes('"A1"'), 'two tabs: the file has both edits (tab one did not save over tab two)');
    // Tab two: click empty space, Ctrl+Z takes back tab one's delete.
    const b2 = await m(() => map.pointIn(2, 'B from tab two'));
    await page.mouse.click(b2.x, b2.y + 120);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    ok((await m(() => map.drawnTitles(1))).includes('A1') && (await m(() => map.drawnTitles(2))).includes('A1'), 'two tabs: undo in tab two brings back what tab one deleted, in both');
    saved = await m(() => map.saved());
    ok(saved.includes('B from tab two') && saved.includes('"A1"'), 'two tabs: the undo is saved, the typed title stays');
    // Closing tab two leaves tab one working, and its edits saved.
    await m(() => map.closeSecondTab());
    const a2 = await m(() => map.pointIn(1, 'A2'));
    await page.mouse.click(a2.x, a2.y);
    await page.keyboard.press('Delete');
    await page.waitForTimeout(100);
    saved = await m(() => map.saved());
    ok(!saved.includes('"A2"') && saved.includes('B from tab two'), 'two tabs: after closing tab two, tab one still edits and saves');
    await page.close();
  });

  // The file is named after the central Node (docs/design/file-name-follows-root.md, FN1): a file named like its
  // central Node follows when that Node's title is typed and confirmed; a file named by hand does not.
  await part('central Node renames the file (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.renameFileTo('Map.forma', 'Central.forma'));
    const root = await m(() => map.pointIn(1, 'Central'));
    await page.mouse.dblclick(root.x, root.y);
    await page.waitForTimeout(450);
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Trip plan');
    await m(() => map.settled());
    same(await m(() => map.filesNamed('.forma')), ['Central.forma'], 'rename: not while typing');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    await m(() => map.settled());
    same(await m(() => map.filesNamed('.forma')), ['Trip plan.forma'], 'rename: the file is named after the central Node once its title is confirmed');
    ok((await m(() => map.fileTitles('Trip plan.forma'))).includes('Trip plan'), 'rename: the renamed file has the new title');
    // The map goes on saving into the renamed file (no Central.forma again).
    const a1 = await m(() => map.pointIn(1, 'A1'));
    await page.mouse.click(a1.x, a1.y);
    await page.keyboard.press('Delete');
    await page.waitForTimeout(100);
    await m(() => map.settled());
    same(await m(() => map.filesNamed('.forma')), ['Trip plan.forma'], 'rename: later edits save into the renamed file');
    ok(!(await m(() => map.fileTitles('Trip plan.forma'))).includes('A1'), 'rename: the later edit is in the renamed file');
    // A name chosen by hand stays: the file renamed to Mine does not follow the next title.
    await m(() => map.renameFileTo('Trip plan.forma', 'Mine.forma'));
    const r2 = await m(() => map.pointIn(1, 'Trip plan'));
    await page.mouse.dblclick(r2.x, r2.y);
    await page.waitForTimeout(450);
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Another');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    await m(() => map.settled());
    same(await m(() => map.filesNamed('.forma')), ['Mine.forma'], 'rename: a name chosen by hand stays');
    await page.close();
  });

  // The old name comes back (FN11): the phone changed the map under its old name before the rename reached it, and
  // Syncthing brings that file back. It is merged into the renamed file (both changes shown) and goes to the trash.
  await part('old name brought back by sync is merged (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.renameFileTo('Map.forma', 'Central.forma'));
    await m(() => map.settled());
    await m(() => map.snapshot('Central.forma'));
    const root = await m(() => map.pointIn(1, 'Central'));
    await page.mouse.dblclick(root.x, root.y);
    await page.waitForTimeout(450);
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Trip plan');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    await m(() => map.settled());
    same(await m(() => map.filesNamed('.forma')), ['Trip plan.forma'], 'old name: renamed first');
    await m(() => map.syncOldName('Central.forma', 'B', 'B from the phone'));
    await m(() => map.settled());
    await m(() => map.settled());
    await page.waitForTimeout(100);
    ok((await m(() => map.drawnTitles(1))).includes('B from the phone'), 'old name: the phone\'s change shows');
    ok((await m(() => map.drawnTitles(1))).includes('Trip plan'), 'old name: the title here stays');
    same(await m(() => map.filesNamed('.forma')), ['Trip plan.forma'], 'old name: merged in and moved to the trash');
    ok((await m(() => map.fileTitles('Trip plan.forma'))).includes('B from the phone'), 'old name: saved in the renamed file');
    await page.close();
  });

  // A newer file from elsewhere (Syncthing) while the map is open (docs/design/file-sync.md FS5-FS10): it shows
  // without the map moving, it is never saved over, and an edit made here meanwhile is kept in a conflict copy.
  await part('newer file from another device (desktop)', async () => {
    const { page, m } = await open(false);
    const before = await m(() => map.viewport());
    await m(() => map.syncIn('B', 'B from the phone'));
    await m(() => map.settled());
    await page.waitForTimeout(100);
    ok((await m(() => map.drawnTitles(1))).includes('B from the phone'), 'sync: the newer version shows');
    same(await m(() => map.viewport()), before, 'sync: the map does not move');
    // No event this time (as on Android): the tab coming back finds it.
    await m(() => map.syncIn('A2', 'A2 from the phone', false));
    await m(() => map.tabShown());
    await m(() => map.settled());
    await page.waitForTimeout(100);
    ok((await m(() => map.drawnTitles(1))).includes('A2 from the phone'), 'sync: a check finds a newer file that sent no event');
    // An edit here after the other device's version came in but before Forma saw it: real mouse and keys.
    await m(() => map.syncIn('A1', 'A1 from the phone', false));
    const a = await m(() => map.pointIn(1, 'A'));
    await page.mouse.dblclick(a.x, a.y);
    await page.waitForTimeout(450);
    await page.keyboard.press('Control+a');
    await page.keyboard.type('A typed here');
    await page.keyboard.press('Enter');
    await m(() => map.settled());
    await page.waitForTimeout(100);
    ok((await m(() => map.fileTitles())).includes('A1 from the phone'), 'sync: the other device\'s change is not lost');
    ok((await m(() => map.fileTitles())).includes('A typed here'), 'sync: the edit made here is merged in');
    same((await m(() => map.filesNamed('(conflict '))).length, 0, 'sync: nothing clashed, so no copy');
    const drawn = await m(() => map.drawnTitles(1));
    ok(drawn.includes('A1 from the phone') && drawn.includes('A typed here'), 'sync: the map shows the merged map');
    ok((await m(() => map.notices())).some((n) => /merged/.test(n)), 'sync: a message says it was merged');
    // Syncthing's own conflict copy: merged in, then moved to the trash.
    const copy = await m(() => map.syncCopy('B from the phone', 'B from the laptop'));
    await m(() => map.settled());
    await page.waitForTimeout(100);
    ok((await m(() => map.drawnTitles(1))).includes('B from the laptop'), 'sync: a Syncthing conflict copy is merged in');
    same(await m(() => map.filesNamed('sync-conflict')), [], 'sync: and moved to the trash');
    await page.close();
  });

  await part('conflict copy opens read-only (desktop)', async () => {
    const { page, m } = await open(false);
    const copy = 'Map (conflict 2026-12-15 1312).forma';
    await m((p) => map.copyFile('Map.forma', p), copy);
    await m((p) => map.openSecondTab(p), copy);
    ok(/conflict copy/.test(await m(() => map.secondTabBar())), 'FS16: a line says it is a conflict copy');
    const writes = await m(() => map.writes());
    await m(() => map.closeSecondTab());
    same(await m(() => map.writes()), writes, 'FS16: nothing written');
    await page.close();
  });
}
