// The free frame (docs/design/boundary-summary.md, B4; src/space/freeframes.ts): a Boundary round note boxes, pictures, boards and
// whole trees. Made from the menu, carried with what is in it, its corners pulled, notes dragged in, growing while a note is typed;
// then with a finger on a phone. Real mouse, keys and touch in the real view.
export async function freeFrameChecks({ part, open, ok, same }) {
  const setup = async (mobile) => {
    const o = await open(mobile);
    const { page, m } = o;
    const settle = () => page.waitForTimeout(mobile ? 350 : 250);
    const frame = async () => (await m(() => map.freeFrames()))[0];
    const drag = async (from, to, before) => {
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 });
      if (before) await before();
      await page.mouse.up(); await settle();
    };
    // Reading the clipboard takes real time (57 ms seen on a busy machine), and settle() moves the page's clock ahead but sleeps only 40 ms.
    const paste = async (frames) => { await page.keyboard.press('Control+v'); await page.waitForFunction((n) => map.freeFrames().length >= n, frames, { timeout: 5000 }).catch(() => {}); await settle(); };
    return { ...o, settle, frame, drag, paste };
  };
  const line = (f) => ({ x: f.right - 60, y: f.top });
  const close = (a, b, by = 1.5) => Math.abs(a - b) <= by;

  await part('free frame: made round notes and a tree, carried, notes in and out (desktop)', async () => {
    const { page, m, settle, frame, drag } = await setup(false);
    await m(() => { map.addNotes([{ text: 'Hotel', x: 60, y: 160, width: 140 }, { text: 'Other', x: 420, y: 330, width: 100 }]); map.addFloating([{ id: 'tree', title: 'Train', position: { x: 300, y: 180 }, children: { attached: [{ id: 'tr1', title: 'Seats' }] } }]); map.centreAt(300, 200, 1); map.select([]); }); await settle();
    const hotel = await m(() => map.point('note:Hotel')), train = await m(() => map.point('Train'));
    await page.mouse.click(train.x, train.y);
    await page.keyboard.down('Control'); await page.mouse.click(hotel.x, hotel.y); await page.keyboard.up('Control'); await settle();
    await page.mouse.click(train.x, train.y, { button: 'right' }); await settle();
    await m(() => map.pick(['Boundary'])); await settle();
    ok(await m(() => map.boundaryInput()), 'its name is typed at once');
    await page.keyboard.type('Trip'); await page.keyboard.press('Enter'); await settle();
    let f = await frame();
    same([f.name, f.drawnName, f.inside, f.handles.map((h) => h.end).sort()], ['Trip', 'Trip', ['Hotel', 'Train'], ['ne', 'nw', 'se', 'sw']], 'round both, named, its corners to pull');
    for (const t of ['note:Hotel', 'Train', 'Seats']) { const r = await m((x) => map.rect(x), t); ok(r.left > f.left && r.right < f.right && r.top > f.top && r.bottom < f.bottom, `${t} is inside it`); }
    // Carried by its line with all that is in it, and one undo takes it back.
    const was = [f, await m(() => map.rect('Seats'))];
    await drag(line(f), { x: line(f).x + 40, y: f.top - 70 });
    f = await frame();
    const seats = await m(() => map.rect('Seats'));
    ok(close(f.left, was[0].left + 40) && close(f.top, was[0].top - 70) && close(seats.left, was[1].left + 40) && close(seats.top, was[1].top - 70), `carried with the branch in it: ${JSON.stringify([f, was[0]])}`);
    same(f.inside, ['Hotel', 'Train']);
    await page.keyboard.press('Control+z'); await settle();
    f = await frame();
    ok(close(f.left, was[0].left) && close((await m(() => map.rect('Seats'))).left, was[1].left), 'one undo step');
    // A corner pulled over a note: the note is in it, where it was.
    const other = await m(() => map.rect('note:Other')), se = f.handles.find((h) => h.end === 'se');
    await drag(se, { x: other.right + 20, y: other.bottom + 20 });
    f = await frame();
    same([f.inside, close((await m(() => map.rect('note:Other'))).left, other.left)], [['Hotel', 'Other', 'Train'], true], 'pulled over it');
    // Dragged out by its grip, and in again: the frame says it will take it.
    await page.keyboard.press('Escape');
    const grip = async () => { const p = await m(() => map.point('note:Other')); await page.mouse.click(p.x, p.y); await page.keyboard.press('Escape'); await settle(); return m(() => map.point('note:Other', 'grip')); };
    await drag(await grip(), { x: f.right + 150, y: other.top });
    same((await frame()).inside, ['Hotel', 'Train'], 'dragged out');
    await drag(await grip(), { x: (other.left + other.right) / 2, y: other.top }, async () => ok(await m(() => map.litFrames()) === 1, 'the frame lights up'));
    same([(await frame()).inside, await m(() => map.litFrames())], [['Hotel', 'Other', 'Train'], 0], 'dragged in');
    // The search finds its name and goes there; Alt+← comes back.
    await m(() => map.select([])); await page.keyboard.press('Control+f'); await settle(); await page.keyboard.type('trip'); await settle(); await page.keyboard.press('Enter'); await settle();
    f = await frame();
    same([f.handles.length, await m(() => !!document.querySelector('.forma-picker-input'))], [4, false], 'found by its name: selected');
    ok(close((f.left + f.right) / 2, 600, 40) && close((f.top + f.bottom) / 2, 400, 60), `in the middle of the view: ${JSON.stringify(f)}`);
    if (process.env.SHOTS) { await m(() => map.selectIds([map.freeFrames()[0].id])); await page.screenshot({ path: `${process.env.SHOTS}/free-desktop.png` }); }
    await page.close();
  });

  await part('free frame: grows while a note is typed, copied, its menu, removed (desktop)', async () => {
    const { page, m, settle, frame, paste } = await setup(false);
    await m(() => { map.addNotes([{ text: 'Hotel', x: 60, y: 160, width: 140 }]); map.centreAt(200, 300, 1); map.select(['note:Hotel']); map.command('boundary'); }); await settle();
    await page.keyboard.press('Enter'); await settle();
    let f = await frame();
    const { w, h } = f, p = await m(() => map.point('note:Hotel'));
    ok(f.name === '' && f.w > 140, 'one note takes a frame too, and it needs no name');
    // Typing in the note: the frame grows with it, before the note is closed; it is saved with it and goes back with one undo.
    await page.mouse.click(p.x, p.y); await settle();
    await page.keyboard.press('Control+End');
    for (let i = 0; i < 5; i++) { await page.keyboard.press('Enter'); await page.keyboard.type(`line ${i}`); }
    await settle();
    const note = await m(() => map.rect('note:Hotel')), grown = await frame();
    ok(grown.bottom > note.bottom && grown.bottom - grown.top > f.bottom - f.top + 40, `round the note while it is typed: ${JSON.stringify([note, grown])}`);
    same(grown.h, h, 'not saved yet');
    await page.keyboard.press('Escape'); await settle();
    f = await frame();
    ok(f.h > h + 40 && f.w === w && close(f.bottom, grown.bottom, 3), `saved as it was drawn: ${f.h}`);
    // Its menu; a copy brings what is in it.
    const [before] = await m(() => map.freeFrames());
    await page.mouse.click(line(before).x, line(before).y, { button: 'right' }); await settle();
    same((await m(() => map.menu())).map((i) => i.title ?? '-').filter((t) => t !== '---' && t !== '-'), ['Rename', 'Fold', 'Colour', 'Cut', 'Copy', 'Duplicate', 'Pitch', 'Remove boundary', 'Connect to…'], 'right-click on it (it fits its note already: no Fit)');
    await m(() => map.pick(['Copy'])); await settle();
    await page.mouse.click(before.right + 120, before.top + 40); await paste(2);
    let all = await m(() => map.freeFrames());
    same([all.length, all.map((x) => x.inside.length), all[0].w === all[1].w && all[0].h === all[1].h], [2, [1, 1], true], 'pasted: a frame with the note in it');
    await page.keyboard.press('Control+z'); await settle();
    // Duplicated over something: below it. With a Node of the tree: that one goes under the pasted frame, not off the screen.
    await m((y) => { map.addNotes([{ text: 'Below', x: 60, y, width: 140 }]); map.selectIds([map.freeFrames()[0].id]); }, 160 + before.h + 30); await page.mouse.click(line(before).x, line(before).y, { button: 'right' }); await settle(); await m(() => map.pick(['Duplicate'])); await settle();
    all = await m(() => map.freeFrames());
    same(all.map((x) => x.inside.length), [1, 1], 'duplicated: what is below the frame is not in the copy');
    ok(all[1].top >= await m(() => map.rect('note:Below').bottom), 'it is below that');
    await page.keyboard.press('Control+z'); await settle();
    const id = all[0].id;
    await m(([f]) => { map.select(['A']); map.selectIds([...map.selectedIds(), f]); }, [id]); await settle();
    await page.mouse.click(line(before).x, line(before).y, { button: 'right' }); await settle(); await m(() => map.pick(['Copy'])); await settle();
    const spot = { x: before.right + 80, y: before.top - 60 };
    await page.mouse.click(spot.x, spot.y); await paste(2);
    all = await m(() => map.freeFrames());
    const a = await m(() => { const all = [...document.querySelectorAll('g[data-id]')].filter((g) => g.querySelector('text')?.textContent === 'A').map((g) => g.getBoundingClientRect()); return all.map((r) => ({ x: r.left, y: r.top })); });
    ok(a.length === 2 && close(a[1].x, all[1].left, 200) && a[1].y > all[1].bottom && a[1].y < all[1].bottom + 250, `under the frame: ${JSON.stringify([a, all[1]])}`);
    await page.keyboard.press('Control+z'); await settle();
    // Pasted where there is no room above the bottom of the view: below what is there, never over it, and the view follows.
    await m(([f]) => map.selectIds([f]), [id]); await page.mouse.click(line(before).x, line(before).y, { button: 'right' }); await settle(); await m(() => map.pick(['Copy'])); await settle();
    await m(() => map.addNotes([{ text: 'Low', x: 620, y: 560, width: 140 }])); await m(() => map.select([])); await settle();
    const lowAt = await m(() => map.rect('note:Low'));
    await page.mouse.click(lowAt.left + 20, lowAt.top - 40); await paste(2); await settle();
    all = await m(() => map.freeFrames());
    same(all.map((x) => x.inside.includes('Low')), [false, false], 'the note there is not in it');
    ok(all[1].top > (await m(() => map.rect('note:Low'))).bottom && all[1].bottom <= 801, `below it, in view: ${JSON.stringify(all[1])}`);
    await page.keyboard.press('Control+z'); await settle();
    // Cut and pasted at once (the cut selects the central Node): back on the space with what was in it, not as branches.
    f = (await m(() => map.freeFrames()))[0];
    await page.mouse.click(line(f).x, line(f).y, { button: 'right' }); await settle(); await m(() => map.pick(['Cut'])); await settle();
    same((await m(() => map.freeFrames())).length, 0, 'cut');
    await paste(1);
    same((await m(() => map.freeFrames())).map((x) => [x.name, x.inside]), [[f.name, f.inside]], 'and pasted again');
    await page.keyboard.press('Control+z'); await settle(); await page.keyboard.press('Control+z'); await settle();
    // Deleted alone: the note stays.
    f = (await m(() => map.freeFrames()))[0];
    await page.mouse.click(line(f).x, line(f).y); await page.keyboard.press('Delete'); await settle();
    same([(await m(() => map.freeFrames())).length, (await m(() => map.tree())).includes('Hotel')], [0, true], 'Delete: only the frame');
    await page.close();
  });

  await part('free frame: copied while one note is looked at alone (desktop)', async () => {
    const { page, m, at, settle } = await setup(false);
    await m(() => { map.addNotes([{ text: 'Only', x: 300, y: 300, width: 120 }, { text: 'Under', x: 300, y: 400, width: 120 }]); map.centreAt(400, 400, 1); map.select(['note:Only']); }); await settle();
    const menu = async (path) => { const p = await m(() => map.point('note:Only')); await page.mouse.click(p.x, p.y, { button: 'right' }); await settle(); await m((x) => map.pick(x), path); await settle(); };
    await menu(['Branch', 'Show this only']);
    await m(() => { map.select(['note:Only']); map.command('boundary'); }); await settle(); await page.keyboard.press('Enter'); await settle();
    const lone = (await m(() => map.freeFrames()))[0];
    await page.mouse.click(line(lone).x, line(lone).y, { button: 'right' }); await settle(); await m(() => map.pick(['Duplicate'])); await settle();
    await menu(['Branch', 'Show all branches']);
    same((await m(() => map.freeFrames())).map((x) => x.inside), [['Only'], ['Only']], 'clear of the note that was out of sight');
    // Undo can leave a frame selected that a look hides: Tab and Enter put nothing under it.
    const one = (await m(() => map.freeFrames()))[0];
    await page.mouse.move(line(one).x, line(one).y); await page.mouse.down(); await page.mouse.move(line(one).x + 40, line(one).y, { steps: 4 }); await page.mouse.up(); await settle();
    await m(() => map.centreAt(300, 250, 1)); await settle();
    const a = await at('A'); await m(([x, y]) => map.contextMenu(x, y), [a.x, a.y]); await settle(); await m(() => map.pick(['Branch', 'Show this branch only'])); await settle();
    await m(() => map.focus()); await page.keyboard.press('Control+z'); await settle();
    await page.keyboard.press('Tab'); await settle(); await page.keyboard.press('Escape'); await settle();
    await m(() => map.focus()); await page.keyboard.press('Enter'); await settle(); await page.keyboard.press('Escape'); await settle();
    const b = await at('A'); await m(([x, y]) => map.contextMenu(x, y), [b.x, b.y]); await settle(); await m(() => map.pick(['Branch', 'Show all branches'])); await settle();
    same((await m(() => map.freeFrames())).length, 2, 'both are still frames');
    await page.close();
  });

  await part('free frame: brought back from a file while one branch is looked at alone (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = async () => { await m(() => map.doorsIdle()); await page.waitForTimeout(150); };
    const menu = async (name, path) => { const p = await at(name); await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]); await m((x) => map.pick(x), path); await settle(); };
    await m(() => { map.addFloating([{ id: 'plan', title: 'Plan', position: { x: 100, y: 200 }, children: { attached: [{ id: 'day', title: 'Day', children: { attached: [{ id: 'walk', title: 'Walk' }] } }] } }]); map.centreAt(300, 250, 1); }); await settle();
    await menu('Day', ['More', 'Move to its own file']);
    await m(() => map.selectIds(['day'])); await m(() => map.focus()); await page.keyboard.press('Alt+ArrowDown'); await settle();
    await m(() => { map.addNotes([{ text: 'Brought', x: 300, y: 400, width: 120 }]); map.select(['note:Brought']); map.command('boundary'); }); await settle(); await page.keyboard.press('Enter'); await settle();
    same((await m(() => map.freeFrames())).map((x) => x.inside), [['Brought']]);
    await m(() => map.focus()); await page.keyboard.press('Alt+ArrowUp'); await settle();
    await m(() => map.addNotes([{ text: 'Here', x: 300, y: 400, width: 120 }])); await settle();
    await menu('Plan', ['Branch', 'Show this only']);
    await menu('Day', ['More', 'Bring back into this map']);
    await menu('Plan', ['Branch', 'Show all branches']);
    same((await m(() => map.freeFrames())).map((x) => x.inside), [['Brought']], 'clear of the note that was out of sight');
    await page.close();
  });

  await part('free frame: a picture, a board and a frame in a frame; on a page; zoomed far out (desktop)', async () => {
    const { page, m, settle, frame, drag } = await setup(false);
    await m(() => {
      map.addPictures([{ file: 'none.png', w: 120, h: 80, x: 60, y: 420 }]);
      map.addFloating([{ id: 'board', title: 'Board', position: { x: 480, y: 480 }, formaKanban: { open: true, grouping: 'none' }, children: { attached: [{ id: 'c1', title: 'Card one' }, { id: 'c2', title: 'Card two' }] } }]);
      map.centreAt(380, 420, 1);
    }); await settle();
    const pic = (await m(() => map.freePictures()))[0].id;
    const place = () => m(([p]) => { const r = (id) => { const b = document.querySelector(`g[data-id="${id}"]`).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)]; }; return [r(p), r('board')]; }, [pic]);
    await m((p) => { map.selectIds([p]); map.command('boundary'); }, pic); await settle(); await page.keyboard.type('In'); await page.keyboard.press('Enter'); await settle();
    const inner = (await frame()).id;
    await m((ids) => { map.selectIds(ids); map.command('boundary'); }, [inner, 'board']); await settle(); await page.keyboard.type('Out'); await page.keyboard.press('Enter'); await settle();
    const outer = async () => (await m(() => map.freeFrames())).find((f) => f.name === 'Out');
    let f = await outer();
    same([f.inside.length, f.inside.includes('In'), f.inside.includes('Board')], [3, true, true], 'the small frame, its picture and the board');
    const was = await place();
    await drag(line(f), { x: line(f).x - 60, y: f.top + 30 });
    same(await place(), was.map(([x, y]) => [x - 60, y + 30]), 'carried: the picture and the board as far as the frame');
    // The board gets longer than the frame: the frame grows, in the same undo step.
    f = await outer();
    await m(() => map.addLeaf('board', 'Card three')); await m(() => { for (const t of ['x1', 'x2', 'x3', 'x4']) map.addLeaf('board', t); }); await settle();
    let longer = await outer();
    ok(longer.h > f.h && close(longer.top, f.top), `a longer board: the frame grew, at the bottom only: ${JSON.stringify([f, longer])}`);
    await m(() => map.centreAt(480, 600, 0.7)); await settle();
    longer = await outer();
    const top = (await place())[1];
    // A card added with the board's own button: its corner stays, and so does the frame's top.
    await page.getByRole('button', { name: /Add card/ }).first().click({ timeout: 3000 }); await page.keyboard.insertText('By hand'); await page.keyboard.press('Escape'); await settle();
    const more = await outer();
    ok(close((await place())[1][1], top[1]) && close(more.top, longer.top) && more.h > longer.h, `a card added by hand: ${JSON.stringify([top, await place(), longer, more])}`);
    // On a page: the same places beside each other; it cannot be carried over the page's title or off its left edge.
    await m(() => map.centreAt(400, 500, 1)); await settle();
    const [a, b] = await place();
    await page.keyboard.press('Escape');
    await m(() => map.command('turn-into-page')); await settle();
    await m(() => map.centreAt(400, 500, 1)); await settle();
    const [a2, b2] = await place();
    same([b2[0] - a2[0], b2[1] - a2[1]], [b[0] - a[0], b[1] - a[1]], 'turned into a page: together');
    f = await outer();
    await m((id) => map.selectIds([id]), f.id); await settle();
    f = await outer();
    await drag(line(f), { x: 5, y: 60 });
    const [title] = [await m(() => map.pageTitle())];
    f = await outer();
    ok(f.left >= title.box.left - 1 && f.top >= title.box.bottom - 1, `stopped at the page's edges: ${JSON.stringify([f, title.box])}`);
    const [a3, b3] = await place();
    same([b3[0] - a3[0], b3[1] - a3[1]], [b[0] - a[0], b[1] - a[1]], 'and still together');
    // Zoomed far out it is there, and selected by its line.
    await page.keyboard.press('Escape');
    await m(() => map.centreAt(400, 500, 0.12)); await settle();
    f = await outer();
    await page.mouse.click((f.left + f.right) / 2, f.bottom); await settle();
    same((await outer()).handles.length, 4, 'far out: a click on its line');
    await page.close();
  });

  await part('free frame: a picked set, name, corner, carry and pan with a finger (phone)', async () => {
    const { page, m, settle, frame } = await setup(true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const slide = async (from, to) => {
      await touch('touchStart', from);
      for (let i = 1; i <= 6; i++) await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 });
      await touch('touchEnd'); await settle();
    };
    await m(() => { map.addNotes([{ text: 'Hotel', x: 20, y: 160, width: 120 }, { text: 'Train', x: 180, y: 160, width: 100 }, { text: 'Other', x: 60, y: 330, width: 100 }]); map.centreAt(150, 250, 1); map.select(['note:Hotel']); map.setMulti(true); }); await settle();
    const train = await m(() => map.point('note:Train')); await page.touchscreen.tap(train.x, train.y); await settle();
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Boundary'])); await settle();
    ok(await m(() => map.boundaryInput()), 'its name is typed at once');
    await page.keyboard.press('Enter'); await settle();
    let f = await frame();
    same([f.inside, await m(() => map.multiMode()), await m(() => map.boundaryMenu())], [['Hotel', 'Train'], false, ['Rename', 'Cut', 'Copy', 'Remove boundary', '⋮']], 'round the two, its menu over it');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/free-phone.png` });
    // A corner with a finger: over the third note.
    const other = await m(() => map.rect('note:Other')), se = f.handles.find((h) => h.end === 'se');
    await slide({ x: se.x + 8, y: se.y + 8 }, { x: se.x + 8, y: other.bottom + 28 });
    f = await frame();
    same(f.inside, ['Hotel', 'Other', 'Train'], 'pulled with a finger');
    // None selected; a finger inside it moves the map.
    await page.touchscreen.tap(f.right - 30, f.bottom + 60); await settle();
    same([await m(() => map.boundaryMenu()), (await frame()).handles.length], [null, 0], 'a tap on blank');
    const inside = { x: f.right - 40, y: (f.top + f.bottom) / 2 + 20 };
    await slide(inside, { x: inside.x, y: inside.y - 60 });
    const g = await frame();
    ok(close(g.top, f.top - 60, 12) && close((await m(() => map.rect('note:Other'))).top - g.top, other.top - f.top), `the map moved with the finger: ${g.top - f.top}`);
    // A tap near its line selects it, though it has no name; then its line carries it with what is in it.
    await page.touchscreen.tap(line(g).x, g.top - 10); await settle();
    same((await frame()).handles.length, 4, 'a tap near its line');
    const from = await m(() => map.rect('note:Other'));
    await slide(line(g), { x: line(g).x + 30, y: g.top + 50 });
    const end = await frame(), to = await m(() => map.rect('note:Other'));
    ok(close(end.top - g.top, 50, 2) && close(to.top - from.top, 50, 2) && close(to.left - from.left, 30, 2), `carried: ${JSON.stringify([g, end])}`);
    same([end.inside.length, await m(() => map.multiMode()), (await m(() => map.boundaryMenu()))?.length], [3, false, 5]);
    await page.close();
  });

  await part('free frame: folded by its arrow, coloured, fitted; Boundary here (desktop)', async () => {
    const { page, m, settle, frame } = await setup(false);
    await m(() => {
      map.addNotes([{ text: 'Hotel', x: 60, y: 160, width: 140 }]);
      map.addFloating([{ id: 'board', title: 'Board', position: { x: 420, y: 200 }, formaKanban: { open: true, grouping: 'none' }, children: { attached: [{ id: 'c1', title: 'Card one' }] } }]);
      map.centreAt(300, 250, 1);
    }); await settle();
    await m(() => { map.select(['note:Hotel']); map.selectIds([...map.selectedIds(), 'board']); map.command('boundary'); }); await settle(); await page.keyboard.type('Trip'); await page.keyboard.press('Enter'); await settle();
    const open = await frame();
    const seen = () => page.evaluate(() => ['Hotel', 'Card one'].filter((t) => [...document.querySelectorAll('.xmind-trial *')].some((e) => !e.children.length && e.textContent === t && e.getBoundingClientRect().width > 0)));
    same(await seen(), ['Hotel', 'Card one']);
    const arrow = async () => { const b = await page.locator('path[data-fold]').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await settle(); };
    // A note that is selected when its frame folds is not selected any more: Delete does not reach what is out of sight.
    await m(() => map.select(['note:Hotel'])); await settle();
    await arrow();
    let f = await frame();
    same(await seen(), [], 'what was in it is out of sight');
    same(await m(() => map.selectedIds()), [], 'and not selected');
    await page.keyboard.press('Delete'); await settle();
    ok((await m(() => map.tree())).includes('Hotel'), 'Delete left the hidden note alone');
    ok(f.bottom - f.top < 45 && close(f.left, open.left) && close(f.top, open.top), `a bar where its top was: ${JSON.stringify([open, f])}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/free-folded.png` });
    await arrow();
    f = await frame();
    same(await seen(), ['Hotel', 'Card one'], 'opened again');
    ok(close(f.bottom, open.bottom) && close(f.right, open.right), 'as large as before');
    const menu = async (path) => { const at = await frame(); await page.mouse.click(line(at).x, line(at).y, { button: 'right' }); await settle(); await m((x) => map.pick(x), path); await settle(); };
    const colour = () => page.evaluate(() => document.querySelector('g[data-frame] > rect').getAttribute('stroke'));
    const grey = await colour();
    await m(() => map.selectIds([map.freeFrames()[0].id]));
    await menu(['Colour', 'Green']);
    ok((await colour()) !== grey, 'coloured');
    // Pulled large, then fitted to what is in it.
    await m(() => map.selectIds([map.freeFrames()[0].id])); await settle();
    const se = (await frame()).handles.find((h) => h.end === 'se');
    await page.mouse.move(se.x, se.y); await page.mouse.down(); await page.mouse.move(se.x + 90, se.y + 90, { steps: 4 }); await page.mouse.up(); await settle();
    await menu(['Fit to contents']);
    f = await frame();
    ok(close(f.right, open.right, 3) && close(f.bottom, open.bottom, 3), `fitted: ${JSON.stringify([open, f])}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/free-coloured.png` });
    // Right-click on the empty space: an empty frame there.
    await page.keyboard.press('Escape');
    await page.mouse.click(f.left + 40, f.bottom + 80, { button: 'right' }); await settle(); await m(() => map.pick(['Boundary here'])); await settle();
    await page.keyboard.press('Enter'); await settle();
    const all = await m(() => map.freeFrames());
    same([all.length, all[1].inside], [2, []]);
    ok(close(all[1].left, f.left + 40, 3) && close(all[1].top, f.bottom + 80, 3), `its corner where the click was: ${JSON.stringify(all[1])}`);
    await page.close();
  });

  await part('free frame: Boundary here and folded with a finger (phone)', async () => {
    const { page, m, settle, frame } = await setup(true);
    await m(() => { map.addNotes([{ text: 'Far', x: 20, y: 600, width: 100 }]); map.centreAt(180, 350, 1); map.select([]); }); await settle();
    await page.touchscreen.tap(60, 260); await settle(); await m(() => map.clickButton('Boundary here')); await settle();
    await page.keyboard.press('Enter'); await settle();
    let f = await frame();
    ok(f && f.inside.length === 0 && close(f.left, 60, 3), `a frame where the finger was: ${JSON.stringify(f)}`);
    const tapArrow = async () => { const b = await page.locator('path[data-fold]').boundingBox(); await page.touchscreen.tap(b.x + b.width / 2 - 12, b.y + b.height / 2 + 10); await settle(); };
    await tapArrow();
    const bar = await frame();
    ok(bar.bottom - bar.top < 45 && bar.top === f.top, `folded by a tap near the arrow: ${JSON.stringify(bar)}`);
    await tapArrow();
    ok((await frame()).bottom === f.bottom, 'and opened');
    await m(() => map.selectIds([map.freeFrames()[0].id])); await settle();
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Fold'])); await settle();
    ok((await frame()).bottom - f.top < 45, 'folded from the ⋮ of its menu');
    await page.close();
  });
}
