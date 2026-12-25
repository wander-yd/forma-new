// Compare both layers. A stable transform alone misses a note moving under it.
export async function viewportChecks({ part, open, ok, same, makePng }) {
  const settle = (page) => page.waitForTimeout(450); // beyond the 200 ms reveal
  const snapshot = (m, title) => m((t) => ({ view: map.viewport(), rect: map.rect(t) }), title);
  const still = async (ctx, title, before, label) => {
    for (const phase of ['immediate', 'settled']) {
      if (phase === 'settled') await settle(ctx.page);
      const { view, rect } = await snapshot(ctx.m, title);
      same(view, before.view, label + ' viewport ' + phase);
      const distance = Math.hypot(rect.left - before.rect.left, rect.top - before.rect.top);
      ok(distance < 1, label + ' moved ' + distance.toFixed(2) + ' px ' + phase);
    }
  };
  const far = async (m, zoom) => m((z) => {
    map.addNotes([{ text: 'Pin', x: 2850, y: 1400 }, { text: 'Cut me', x: 2600, y: 1200 }]);
    map.addFloating([
      { id: 'island', title: 'Island', position: { x: 2700, y: 1300 },
        children: { attached: [{ id: 'twig', title: 'Twig' }] } },
    ]);
    map.look(2400, 1100, z);
    map.focus();
  }, zoom);

  // Zooming out stops at half size, or where all of the map fits when that needs less (owner, 2026-12-23).
  for (const mobile of [false, true]) await part(`zoom out stops at 50% or at the whole map (${mobile ? 'phone' : 'desktop'})`, async () => {
    const { page, m } = await open(mobile);
    const scale = async () => (await m(() => map.viewport())).scale;
    const cdp = mobile ? await page.context().newCDPSession(page) : null;
    /** Zooms out far more than any map needs: Ctrl+wheel on a desktop, two fingers coming together on a phone. */
    const out = async () => {
      if (!mobile) {
        await page.mouse.move(400, 300);
        await page.keyboard.down('Control');
        for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 600);
        await page.keyboard.up('Control');
      } else {
        const two = (type, gap) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: gap ? [{ x: 195 - gap, y: 500, id: 1 }, { x: 195 + gap, y: 500, id: 2 }] : [] });
        for (let i = 0; i < 5; i++) {
          await two('touchStart', 170);
          for (const gap of [130, 90, 50, 12]) await two('touchMove', gap);
          await two('touchEnd', 0);
        }
      }
      await m(() => map.frames());
    };
    await out();
    ok(Math.abs(await scale() - 0.5) < 1e-6, `a small map stops at half size (${await scale()})`);
    await m(() => map.seedBig('wide'));
    await m(() => map.timeOpen()); // a first open fits the whole map (a phone shows its middle: fitted whole by hand)
    if (mobile) await m(() => map.fitAll());
    const fit = await scale();
    ok(fit < 0.5, `the big map fits below half size (${fit})`);
    await m(() => map.look(0, 0, 1));
    await out();
    ok(Math.abs(await scale() - fit) < fit * 0.02, `zooming out goes until the whole map fits, and no further (${await scale()}, fit ${fit})`);
    await page.close();
  });

  await part('fit keys: Shift+1 whole map, Shift+2 selection (desktop)', async () => {
    const { page, m } = await open(false);
    const inView = (title) => m((t) => { const r = map.rect(t); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }, title);
    // Far away on a tall map: only a corner is in view.
    await m(() => { map.look(3000, 2000, 2); map.select(['A1']); map.focus(); });
    await page.waitForTimeout(100);
    const before = await m(() => map.viewport());
    // Real keys. Digit1 with Shift types "!" on this layout; the key is read by its place, so the character does not matter.
    await page.keyboard.press('Shift+Digit1');
    await page.waitForTimeout(100);
    const all = await m(() => map.viewport());
    ok(all.scale < before.scale && all.scale <= 1.5 + 1e-9, `Shift+1 zooms out to the whole map, never past 150%: ${JSON.stringify(all)}`);
    for (const t of ['Central', 'A', 'A1', 'B']) ok(await inView(t), `Shift+1 shows ${t}`);
    same(await m(() => map.selected()), ['A1'], 'Shift+1 keeps the selection');
    // Shift+2: the selected Node alone, zoomed to fill (up to 150%).
    await m(() => map.look(-900, -700, 0.5));
    await page.keyboard.press('Shift+Digit2');
    await page.waitForTimeout(100);
    const sel = await m(() => map.viewport());
    ok(sel.scale > 0.5 && sel.scale <= 1.5 + 1e-9, `Shift+2 goes to the selected Node: ${JSON.stringify(sel)}`);
    ok(await inView('A1'), 'Shift+2 shows the selected Node');
    // A plain 1 is the hover key for priority and Shift+1 never touches it: the view moved, the Node did not change.
    same(await m(() => map.priorities()), {}, 'no priority was set');
    // The Ctrl and Alt forms are Obsidian's: nothing moves.
    const kept = await m(() => map.viewport());
    await page.keyboard.press('Control+Shift+Digit1');
    await page.keyboard.press('Alt+Shift+Digit2');
    same(await m(() => map.viewport()), kept, 'Ctrl+Shift+1 and Alt+Shift+2 are left alone');
    // While a title is typed, Shift+1 types "!" and the view stays.
    await page.keyboard.press('F2');
    await page.waitForTimeout(100);
    const typing = await m(() => map.viewport());
    await page.keyboard.type('!');
    await page.keyboard.press('Shift+Digit1');
    await page.waitForTimeout(100);
    same(await m(() => map.viewport()), typing, 'Shift+1 while typing does not move the view');
    ok(await m(() => map.editing() !== null), 'still typing');
    await page.keyboard.press('Escape');
    await page.close();
  });

  // The owner, 2026-12-25 (docs/design/ui-ux-review-2.md P1): a big map opened for the first time on a phone can be read.
  await part('first open on a phone: a big map shows its middle at a readable zoom (phone)', async () => {
    const { page, m } = await open(true);
    const view = () => m(() => map.viewport());
    const inView = () => m(() => { const r = map.rect('Central'); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
    await m(() => map.seedBig('wide'));
    await m(() => map.timeOpen());
    await settle(page);
    const first = await view();
    ok(first.scale >= 0.75 && first.scale <= 1.5 + 1e-9, `the first open can be read (${first.scale.toFixed(3)})`);
    ok(await inView(), 'the central Node is in view');
    // An untouched map opens the same way again; a moved one opens where it was left, even far out.
    await m(() => map.unload());
    await m(() => map.openPath('Map.forma'));
    same(await view(), first, 'an untouched map opens at its middle again');
    await m(() => map.look(-250, 90, 0.2));
    await page.waitForTimeout(700); // kept half a second after the move
    const left = await view();
    await m(() => map.unload());
    await m(() => map.openPath('Map.forma'));
    const again = await view();
    ok(Math.abs(again.tx - left.tx) < 0.01 && Math.abs(again.ty - left.ty) < 0.01 && Math.abs(again.scale - left.scale) < 1e-6, `a moved map keeps its view: ${JSON.stringify(again)} / ${JSON.stringify(left)}`);
    // A small map is still shown whole.
    await m(() => map.putForma('Small.forma', [{ id: 'o1', title: 'One' }, { id: 'o2', title: 'Two' }]));
    await m(() => map.openPath('Small.forma'));
    ok(await m(() => ['Small', 'One', 'Two'].every((t) => { const r = map.rect(t); return r.left >= 0 && r.right <= innerWidth; })), 'a small map is shown whole');
    await page.close();
  });

  await part('viewport remembered between opens and Recentre (desktop)', async () => {
    const { page, m } = await open(false);
    const view = () => m(() => map.viewport());
    const near = (a, b, what) => ok(Math.abs(a.tx - b.tx) < 0.01 && Math.abs(a.ty - b.ty) < 0.01 && Math.abs(a.scale - b.scale) < 1e-6, `${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
    const fitted = await view();
    // Untouched: another open fits again (a fit is not the user's position).
    await page.waitForTimeout(700);
    await m(() => map.unload());
    await m(() => map.openPath('Map.forma'));
    near(await view(), fitted, 'an untouched map fits again');
    // Moved: the next open of the same file is where it was left.
    await m(() => map.look(-250, 90, 0.8));
    await page.waitForTimeout(700); // kept half a second after the move
    const left = await view();
    await m(() => map.unload());
    await m(() => map.openPath('Map.forma'));
    near(await view(), left, 'reopening shows the last position and zoom');
    // A move made just before the tab closes is kept too (no wait).
    await m(() => map.look(-120, 60, 1.2));
    const last = await view();
    await m(() => map.unload());
    await m(() => map.openPath('Map.forma'));
    near(await view(), last, 'a move just before closing is kept');
    // Another file has its own position.
    await m(() => map.putForma('Other.forma', [{ id: 'o1', title: 'One' }]));
    await m(() => map.openPath('Other.forma'));
    ok(Math.abs((await view()).scale - last.scale) > 1e-6 || (await view()).tx !== last.tx, 'another file does not take the position');
    await m(() => map.openPath('Map.forma'));
    near(await view(), last, 'and the first one still has its own');

    // Recentre, from far away: the central Node and its first branches fill the view.
    await m(() => map.look(3000, 2000, 1));
    await m(() => map.clickButton('Recentre'));
    await page.waitForTimeout(100);
    const cen = await m(() => { const r = map.rect('Central'); return { ...r, W: innerWidth, H: innerHeight, scale: map.viewport().scale }; });
    ok(cen.left >= 0 && cen.top >= 0 && cen.right <= cen.W && cen.bottom <= cen.H, `the central Node is in view: ${JSON.stringify(cen)}`);
    ok(cen.scale <= 1.5 + 1e-9, 'never zoomed in past 150%');
    // It is kept like any move.
    await page.waitForTimeout(700);
    const home = await view();
    await m(() => map.unload());
    await m(() => map.openPath('Map.forma'));
    near(await view(), home, 'Recentre is remembered');
    await page.close();
  });

  await part('viewport of each tab of one file is its own after a plugin update (desktop)', async () => {
    const { page, m } = await open(false);
    const view = (tab) => m((t) => map.tabViewport(t), tab);
    const near = (a, b, what) => ok(Math.abs(a.tx - b.tx) < 0.01 && Math.abs(a.ty - b.ty) < 0.01 && Math.abs(a.scale - b.scale) < 1e-6, `${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
    await m(() => map.openSecondTab('Map.forma'));
    await m(() => map.tabLook(1, -100, 40, 0.9));
    await m(() => map.tabLook(2, 60, -30, 1.3));
    await page.waitForTimeout(700);
    const one = await view(1), two = await view(2);
    await m(() => map.reloadTabs());
    near(await view(1), one, 'the first tab is where it was');
    near(await view(2), two, 'the second tab is where it was');
    ok(!JSON.stringify(await m(() => map.saved())).includes('formaView'), 'the view is not in the file');
    // A file renamed while it is open: each tab keeps its place under the new name.
    await m(() => map.renameFileTo('Map.forma', 'Renamed.forma'));
    await page.waitForTimeout(100);
    const state = await m(() => map.tabState(1));
    same([state.formaView.path, state.file], ['Renamed.forma', 'Renamed.forma'], 'the place is kept under the new name');
    await m(() => map.closeSecondTab());
    await page.close();
  });

  await part('viewport drift desktop removal and history', async () => {
    for (const [label, selected, cut, zoom] of [
      ['whole note cut', ['note:Cut me'], true, 1],
      ['floating map delete', ['Island'], false, 1.5],
      ['mixed delete', ['note:Cut me', 'Island'], false, 1],
      ['floating map cut', ['Island'], true, 1.5],
    ]) {
      const ctx = await open(false);
      const { page, m } = ctx;
      await far(m, zoom);
      await m((ids) => map.select(ids), selected);
      const before = await snapshot(m, 'note:Pin');
      const original = await m(() => map.current());
      if (cut) {
        ok(await m(() => map.key('Mod', 'X')), label + ' handled');
        // The note is written as text and HTML, which lands a moment later: wait for it rather than read at once.
        const want = selected[0].replace('note:', '');
        ok(await page.waitForFunction((t) => map.clipboard().includes(t), want, { timeout: 5000 }).then(() => true, () => false), label + ' clipboard');
      } else await page.keyboard.press('Delete');
      await still(ctx, 'note:Pin', before, label);
      const removed = await m(() => map.current());
      for (const t of selected) ok(!removed.includes(t.replace('note:', '')), label + ' removed ' + t);
      same(await m(() => map.selected()), ['Central'], label + ' keeps fallback selection');
      // Restore the off-screen object while looking at the central node, then redo from far away.
      await m(() => map.look(-500, -300, 1));
      const near = await snapshot(m, 'Central');
      await page.keyboard.press('Control+z');
      await still(ctx, 'Central', near, label + ' undo');
      same(await m(() => map.current()), original, label + ' undo content');
      await m((z) => map.look(2400, 1100, z), zoom);
      await page.keyboard.press('Control+y');
      await still(ctx, 'note:Pin', before, label + ' redo');
      same(await m(() => map.current()), removed, label + ' redo content');
      await page.close();
    }
  });

  await part('viewport drift desktop legacy objects', async () => {
    const ctx = await open(false);
    const { page, m } = ctx;
    await m(() => {
      map.addFloating([{ id: 'old', title: 'Old' }, { id: 'oldnote', title: 'Old note', formaNote: true }]);
      map.look(-500, -100, 1.5);
      map.select(['note:Shopping']);
      map.focus();
    });
    const pos = await snapshot(m, 'Old'), note = await snapshot(m, 'note:Old note');
    await page.keyboard.press('Delete');
    await still(ctx, 'Old', pos, 'legacy map');
    await still(ctx, 'note:Old note', note, 'legacy note');
    const saved = await m(async () => JSON.parse(await map.saved())[0].rootTopic.children.detached);
    same(saved.map((t) => t.position), [{ x: 0, y: 260 }, { x: 0, y: 320 }], 'legacy centres survive reopen');
    await page.close();
  });

  await part('viewport drift desktop navigation and pending reveal', async () => {
    const ctx = await open(false);
    const { m, page } = ctx;
    await far(m, 1);
    const before = await snapshot(m, 'note:Pin');
    await m(() => map.select(['Central']));
    await page.keyboard.press('ArrowRight');
    await m(() => map.select(['B']));
    await still(ctx, 'note:Pin', before, 'selection changed before reveal');
    await m(() => { map.look(2400, 1100, 1); map.select(['Central']); });
    await page.keyboard.press('ArrowRight');
    await page.mouse.wheel(0, 90);
    await page.waitForFunction(() => map.viewport().ty !== -1100);
    const panned = await snapshot(m, 'note:Pin');
    ok(panned.view.ty < -1100, 'wheel really panned');
    await still(ctx, 'note:Pin', panned, 'manual pan wins');
    await m(() => map.select(['Central']));
    await page.keyboard.press('ArrowRight');
    await settle(page);
    const a = await m(() => map.rect('A'));
    ok(a.left >= 0 && a.right <= 1200 && a.top >= 0 && a.bottom <= 800, 'explicit arrow navigation still reveals A');
    await page.close();
  });

  await part('viewport drift desktop paste and attachment', async () => {
    const ctx = await open(false);
    const { page, m } = ctx;
    await far(m, 1.5);
    const before = await snapshot(m, 'note:Cut me');
    await m(() => { map.select(['note:Cut me']); map.setClipboard('new line with more words'); map.key('Mod', 'V'); });
    await page.waitForFunction(() => map.current().includes('new line with more words'));
    await still(ctx, 'note:Cut me', before, 'text appended');
    await m((b) => { map.setClipboardImage('image/png', b); map.key('Mod', 'V'); }, makePng(60, 40, [0, 20, 80]).toString('base64'));
    await page.waitForFunction(() => map.current().includes('Pasted image'));
    await still(ctx, 'note:Cut me', before, 'image appended');
    same(await m(() => map.selected()), ['note:Cut me'], 'attachment added to existing note');
    await m(() => { map.select([]); map.setClipboard('Plan\n- one\n- two'); map.key('Mod', 'V'); });
    await page.waitForFunction(() => !!map.chip());
    await still(ctx, 'note:Cut me', before, 'blank paste');
    const onScreen = async (title) => {
      const p = await ctx.at(title);
      ok(p.x >= 0 && p.x <= 1200 && p.y >= 0 && p.y <= 800, title + ' pasted in view at ' + JSON.stringify(p));
    };
    await onScreen('note:Plan');
    await page.keyboard.press('Control');
    await page.keyboard.press('m');
    await settle(page);
    same(await m(() => map.selected()), ['Plan'], 'paste option converted to map');
    await still(ctx, 'note:Cut me', before, 'repaste');
    await onScreen('Plan');
    await page.close();
  });

  await part('viewport drift phone width and keyboard', async () => {
    const ctx = await open(true);
    const { page, m } = ctx;
    await m(() => {
      map.addNotes([{ text: 'Narrow', x: 2500, y: 1300, width: 180 },
        { text: 'Tall' + '\nline'.repeat(85), x: 2450, y: 1450, width: 240 }]);
      map.look(2400, 1100, 1);
      map.select(['note:Narrow']);
    });
    const before = await snapshot(m, 'note:Narrow');
    await m(() => { map.clickButton('⋮'); map.pick(['Reset width']); });
    await still(ctx, 'note:Narrow', before, 'reset width');
    const r = await m(() => map.rect('note:Narrow'));
    ok(r.right - r.left < 180, 'width reset really ran');
    await m(() => { map.look(2400, 1300, 1); map.select(['note:Tall']); });
    let tall = await snapshot(m, 'note:Tall');
    await settle(page);
    await page.touchscreen.tap(tall.rect.left + 20, tall.rect.top + 14);
    // A second tap opens the note's page (it brings the note up above the sheet: not what this part checks, so look again).
    await page.waitForSelector('[data-note-page]');
    await settle(page);
    await m(() => map.look(2400, 1300, 1));
    await settle(page);
    tall = await snapshot(m, 'note:Tall');
    // A tap on the page's text types there (P2): the page covers the view, and the map under it stays put while the
    // keyboard opens, while typing and when the keyboard goes.
    const text = await m(() => map.pagePoint('.fn-page-body .fn-p')); // its first line
    await page.touchscreen.tap(text.x, text.y);
    await page.waitForSelector('[data-note-page] .fn-editor');
    await still(ctx, 'note:Tall', tall, 'typing starts in the page');
    await m(() => window.dispatchEvent(new Event('keyboardDidShow')));
    await page.setViewportSize({ width: 411, height: 550 });
    await page.keyboard.type('x');
    await still(ctx, 'note:Tall', tall, 'typing with keyboard open');
    await m(() => window.dispatchEvent(new Event('keyboardDidHide')));
    await page.setViewportSize({ width: 411, height: 917 });
    await still(ctx, 'note:Tall', tall, 'keyboard dismissed');
    await m(() => map.clickButton('Done'));
    await settle(page);
    ok((await m(() => map.tree())).includes('x'), 'what was typed is kept');
    await page.close();
  });

  // Typing a title (the text box over the Node) with the keyboard covering it: the map moves up just enough.
  await part('viewport drift phone keyboard only moves the clipped axis', async () => {
    const { page, m } = await open(true);
    await m(() => {
      map.addFloating([{ id: 'line', title: 'Line', position: { x: 2401, y: 1600 } }]);
      map.look(2400, 1100, 1);
    });
    // Its top a little above where the keyboard will end, its left at the screen's edge.
    const r = await m(() => map.rect('Line'));
    await m(([dx, dy]) => { const v = map.viewport(); map.look(-v.tx + dx, -v.ty + dy, 1); map.select(['Line']); }, [r.left - 1, r.top - 530]);
    await settle(page);
    await m(() => map.clickButton('Edit'));
    await page.waitForSelector('textarea');
    await settle(page);
    const v0 = await m(() => map.viewport());
    await m(() => {
      document.querySelector('textarea').setSelectionRange(0, 0);
      window.dispatchEvent(new Event('keyboardDidShow'));
    });
    await page.setViewportSize({ width: 411, height: 550 });
    await settle(page);
    const v = await m(() => map.viewport());
    same(v.tx, v0.tx, 'no horizontal nudge when keyboard covers the caret vertically');
    ok(v.ty <= v0.ty && v.ty > v0.ty - 150, `keyboard reveals the covered line with a small vertical pan (${v0.ty} to ${v.ty})`);
    await page.close();
  });

  await part('viewport drift phone pinch', async () => {
    const { page, m } = await open(true);
    await m(() => map.look(2400, 1100, 1));
    const cdp = await page.context().newCDPSession(page);
    const pinch = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: d ?
      [{ id: 1, x: 205 - d, y: 450 }, { id: 2, x: 205 + d, y: 450 }] : [] });
    await pinch('touchStart', 45);
    for (const d of [55, 65, 75, 85, 95]) {
      await pinch('touchMove', d);
      await page.waitForTimeout(32);
    }
    await pinch('touchEnd', 0);
    await settle(page);
    const scale = await m(() => map.scale());
    ok(scale > 1, 'pinch still zooms: ' + scale);
    await page.close();
  });

  await part('viewport phone third finger during a pinch does not jump', async () => {
    const { page, m } = await open(true);
    await m(() => map.look(2400, 1100, 1));
    const cdp = await page.context().newCDPSession(page);
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) });
    await send('touchStart', [[1, 160, 450], [2, 250, 450]]);
    for (const d of [50, 55, 60]) {
      await send('touchMove', [[1, 205 - d, 450], [2, 205 + d, 450]]);
      await page.waitForTimeout(32);
    }
    // A third finger lands; the first two move while it is down, then it lifts.
    await send('touchStart', [[1, 145, 450], [2, 265, 450], [3, 60, 200]]);
    for (const d of [70, 85, 100]) {
      await send('touchMove', [[1, 205 - d, 450], [2, 205 + d, 450], [3, 60, 200]]);
      await page.waitForTimeout(32);
    }
    await send('touchEnd', [[3, 60, 200]]);
    const before = await m(() => map.viewport());
    await send('touchMove', [[1, 104, 450], [2, 306, 450]]);
    await page.waitForTimeout(32);
    const after = await m(() => map.viewport());
    await send('touchEnd', [[1, 104, 450], [2, 306, 450]]);
    ok(Math.abs(after.scale - before.scale) < 0.05, 'scale jumped: ' + before.scale + ' -> ' + after.scale);
    ok(Math.abs(after.tx - before.tx) < 80 && Math.abs(after.ty - before.ty) < 80,
      'view jumped: ' + before.tx + ',' + before.ty + ' -> ' + after.tx + ',' + after.ty);
    await page.close();
  });

  await part('viewport drift desktop cut text inside the note', async () => {
    const ctx = await open(false);
    const { m, page, at } = ctx;
    await far(m, 1);
    const before = await snapshot(m, 'note:Pin');
    const p = await at('note:Cut me');
    await page.mouse.click(p.x, p.y);
    await page.waitForFunction(() => map.noteEditor()?.focused);
    await settle(page); // let the click finish placing the caret before extending the selection
    await page.keyboard.press('Control+Home');
    await page.waitForFunction(() => getSelection().anchorOffset === 0);
    await page.keyboard.press('Shift+ArrowRight');
    same(await m(() => getSelection().toString()), 'C', 'first letter selected');
    ok(!await m(() => map.key('Mod', 'X')), 'map passes text cut to editor');
    await page.keyboard.press('Control+x');
    await settle(page);
    same(await m(() => map.editing()), 'ut me', 'editor text after Ctrl+X');
    await page.keyboard.press('Escape');
    await still(ctx, 'note:Pin', before, 'cut inside text');
    same(await m(() => map.selected()), ['note:ut me'], 'only selected text removed');
    await page.close();
  });
  // One owner for the view's position (refactor R7a, src/space/viewport.ts): every way the view moves, and the ways it
  // must not, in one sitting at 100% and at 150%. The numbers are exact where the rule is (a pan is the mouse's move, a
  // zoom keeps the point under the pointer, a reveal is the least move that shows the target).
  for (const zoom of [1, 1.5]) {
    await part(`viewport moves and stays at ${zoom}x (desktop)`, async () => {
      const ctx = await open(false);
      const { page, m, at } = ctx;
      const W = 1200, H = 800;
      const view = () => m(() => map.viewport());
      const close = (a, b, what) => ok(Math.abs(a - b) < 1e-6, `${what}: ${a} is not ${b}`);
      const under = (v, p) => ({ x: (p.x - v.tx) / v.scale, y: (p.y - v.ty) / v.scale });
      await far(m, zoom);
      await settle(page);
      const start = await view();
      same(start, { tx: -2400 * zoom, ty: -1100 * zoom, scale: zoom }, 'looking at the far corner');
      const blank = { x: 60, y: 700 };

      // ---- pan: the wheel, Shift+wheel, and a right-button drag on empty space
      await page.mouse.move(blank.x, blank.y);
      await page.mouse.wheel(0, 90);
      await page.waitForFunction((ty) => map.viewport().ty !== ty, start.ty);
      same(await view(), { ...start, ty: start.ty - 90 }, 'the wheel pans by what it turned');
      await page.mouse.wheel(40, 0);
      await page.waitForFunction((tx) => map.viewport().tx !== tx, start.tx);
      same(await view(), { ...start, tx: start.tx - 40, ty: start.ty - 90 }, 'and sideways');
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(blank.x + 40, blank.y + 90, { steps: 5 });
      await page.mouse.up({ button: 'right' });
      same(await view(), start, 'a right-button drag pans by the mouse\'s move');
      same(await m(() => map.menu()), null, 'a drag is not a right-click: no menu');
      await still(ctx, 'note:Pin', await snapshot(m, 'note:Pin'), 'after panning');

      // ---- zoom: Ctrl+wheel at the pointer, then the keys about the middle
      const p = { x: 800, y: 300 };
      await page.mouse.move(p.x, p.y);
      const world = under(start, p);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -20);
      await page.waitForFunction((s) => map.viewport().scale !== s, zoom);
      await page.keyboard.up('Control');
      const zoomed = await view();
      close(zoomed.scale, zoom * 1.2, 'Ctrl+wheel zooms in a fifth');
      close(under(zoomed, p).x, world.x, 'the point under the pointer stays (x)');
      close(under(zoomed, p).y, world.y, 'the point under the pointer stays (y)');
      const mid = { x: W / 2, y: H / 2 };
      const centre = under(zoomed, mid);
      ok(await m(() => map.key('Mod', '=')), 'Ctrl+= handled');
      const stepped = await view();
      same(stepped.scale, zoom === 1 ? 1.5 : 2, 'Ctrl+= goes to the next zoom level');
      close(under(stepped, mid).x, centre.x, 'the middle of the view stays (x)');
      close(under(stepped, mid).y, centre.y, 'the middle of the view stays (y)');
      ok(await m(() => map.key('Mod', '-')), 'Ctrl+- handled');
      same((await view()).scale, zoom === 1 ? 1.2 : 1.5, 'Ctrl+- goes to the level below');
      ok(await m(() => map.key('Mod', '0')), 'Ctrl+0 handled');
      const full = await view();
      same(full.scale, 1, 'Ctrl+0 is 100%');
      close(under(full, mid).x, centre.x, 'still the same middle (x)');
      close(under(full, mid).y, centre.y, 'still the same middle (y)');
      await still(ctx, 'note:Pin', await snapshot(m, 'note:Pin'), 'after zooming');

      // ---- reveal: going somewhere with the arrow keys shows it, by the least move; a place in view moves nothing
      await m((z) => { map.look(2400, 1100, z); map.select(['Central']); map.focus(); }, zoom);
      await page.keyboard.press('ArrowRight');
      same(await view(), start, 'not at once');
      await settle(page);
      same(await m(() => map.selected()), ['A'], 'the arrow went to A');
      const a = await m(() => map.rect('A'));
      // A was beyond the left and top edges: it comes just inside the margin (5% of the view, 60 px and 40 px).
      ok(Math.abs(a.left - 60) < 0.01 && Math.abs(a.top - 40) < 0.01, `A is shown just inside the corner (${a.left}, ${a.top})`);
      const shown = await view();
      same(shown.scale, zoom, 'a reveal never zooms');
      await page.keyboard.press('ArrowDown');
      await settle(page);
      same(await m(() => map.selected()), ['B'], 'the arrow went to B');
      same(await view(), shown, 'B was in view: nothing moves');

      // ---- content changes never move the view: delete, undo, redo
      await m((z) => { map.look(2400, 1100, z); map.select(['Island']); map.focus(); }, zoom);
      const pinned = await snapshot(m, 'note:Pin');
      await page.keyboard.press('Delete');
      await still(ctx, 'note:Pin', pinned, 'delete');
      await page.keyboard.press('Control+z');
      await still(ctx, 'note:Pin', pinned, 'undo');
      await page.keyboard.press('Control+y');
      await still(ctx, 'note:Pin', pinned, 'redo');
      await page.keyboard.press('Control+z');
      await settle(page);

      // ---- dragging a floating map moves it, not the view; held at the edge, the view scrolls under it
      const island = await at('Island');
      const before = await m(() => map.rect('Island'));
      await page.mouse.move(island.x, island.y);
      await page.mouse.down();
      await page.mouse.move(island.x - 90, island.y + 75, { steps: 6 });
      await page.mouse.move(island.x - 180, island.y + 150, { steps: 6 });
      await page.mouse.up();
      await settle(page);
      const dropped = await m(() => map.rect('Island'));
      ok(Math.abs(dropped.left - before.left + 180) < 1 && Math.abs(dropped.top - before.top - 150) < 1, `the map moved with the mouse (${dropped.left - before.left}, ${dropped.top - before.top})`);
      await still(ctx, 'note:Pin', pinned, 'a drag');
      const grab = await at('Island');
      await page.mouse.move(grab.x, grab.y);
      await page.mouse.down();
      await page.mouse.move(grab.x + 30, grab.y, { steps: 4 });
      await page.mouse.move(W - 4, grab.y, { steps: 8 });
      await page.waitForFunction((tx) => map.viewport().tx < tx - 30, start.tx, { timeout: 5000 });
      const scrolled = await view();
      same([scrolled.ty, scrolled.scale], [start.ty, zoom], 'held at the right edge: the view scrolls sideways only');
      await page.mouse.up();
      await settle(page);
      const rested = await view();
      ok(rested.tx <= scrolled.tx && rested.ty === start.ty, 'and stops when the button is let go');
      await page.waitForTimeout(300);
      same(await view(), rested, 'it stays stopped');
      await m((z) => map.look(2400, 1100, z), zoom);
      await settle(page);

      // ---- typing in a note: the view stays while the caret is in view, and follows it when it leaves
      const note = await m(() => map.rect('note:Cut me'));
      // The note low on the screen, so a few new lines take the caret under the bottom edge.
      await m(([dy, z]) => { const v = map.viewport(); map.look(-v.tx / z, (-v.ty - dy) / z, z); }, [H - 150 - note.top, zoom]);
      const low = await snapshot(m, 'note:Pin');
      const spot = await at('note:Cut me');
      await page.mouse.click(spot.x, spot.y);
      await page.waitForFunction(() => map.noteEditor()?.focused);
      await still(ctx, 'note:Pin', low, 'opening the note');
      await page.keyboard.press('Control+End');
      await page.keyboard.type(' now');
      await still(ctx, 'note:Pin', low, 'typing in view');
      for (let i = 0; i < 8; i++) await page.keyboard.press('Enter');
      await page.keyboard.type('end');
      // With each key the browser scrolls the view to the caret by itself, and the view puts that back a frame later (it
      // moves by its own numbers only). The reveal is 200 ms after the last key, so in real use it measures after
      // that; the test's clock must not jump there before the view has put the scroll back.
      await page.waitForFunction(() => { for (let e = document.querySelector('.fn-editor'); e; e = e.parentElement) if (e.scrollTop || e.scrollLeft) return false; return true; });
      await settle(page);
      const typed = await view();
      same([typed.tx, typed.scale], [low.view.tx, zoom], 'the caret left by the bottom: no sideways move, no zoom');
      ok(typed.ty < low.view.ty, `the view follows the caret down (${typed.ty} < ${low.view.ty})`);
      const caret = await m(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
      // While typing, the 64 px at the bottom belong to the buttons and 5% is the margin.
      ok(caret.top >= 0 && caret.bottom <= H - 64 - 40 + 1, `the caret is in view again (${caret.top} to ${caret.bottom})`);
      const top = await m(() => map.rect('note:Cut me').top);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !map.noteEditorOpen());
      await settle(page);
      same(await view(), typed, 'closing the note moves nothing');
      ok(Math.abs((await m(() => map.rect('note:Cut me now').top)) - top) < 1, 'and the note keeps its top');
      await page.keyboard.press('Control+z');
      await settle(page);
      same(await m(() => map.selected()), ['note:Cut me'], 'undo brings the old text back');
      same(await view(), typed, 'undo moves nothing');
      await page.close();
    });
  }
}
