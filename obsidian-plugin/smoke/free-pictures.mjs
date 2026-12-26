// Free pictures (docs/design/free-attachments.md, F1): a picture put straight on the Forma space, with no note box.
// Real mouse and keyboard on a desktop, real touch (CDP) on a phone at 411 x 917.
import { WEBM } from './webm.mjs';

export async function freePictureChecks({ part, open, ok, same, makePng }) {
  /** A map with two free pictures (their files are in the vault), looked at 1:1 from the map origin. */
  const begin = async (mobile) => {
    const ctx = await open(mobile);
    const { page, m } = ctx;
    await m((png) => { map.vaultPut('Attachments/pic.png', png); map.vaultPut('Attachments/pic2.png', png); }, [...makePng(200, 100, [200, 70, 70])]);
    const [one, two] = await m(() => map.addPictures([
      { file: 'pic.png', w: 200, h: 100, x: 300, y: 80 },
      { file: 'pic2.png', w: 120, h: 60, x: 300, y: 330 },
    ]));
    // (a phone is 411 wide: look from further right, so both pictures are in view)
    await m(([x, y]) => map.look(x, y, 1), mobile ? [250, -100] : [-100, -200]);
    await page.waitForTimeout(450);
    const rect = async (id) => (await m(() => map.freePictures())).find((f) => f.id === id).rect;
    const mid = async (id) => { const r = await rect(id); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
    return { ...ctx, one, two, rect, mid, settle: () => page.waitForTimeout(450) };
  };
  const near = (ok, a, b, what, tol = 2) => ok(Math.abs(a - b) <= tol, `${what} (got ${Math.round(a * 10) / 10}, want ${Math.round(b * 10) / 10})`);

  await part('free pictures desktop', async () => {
    const c = await begin(false);
    const { page, m, one, two, rect, mid, settle } = c;
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const drag = async (from, to, steps = 8) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps });
      await page.mouse.up();
      await settle();
    };

    // Drawn: at their stored sizes, loaded, clear of the map; the files are not asked for twice.
    const r1 = await rect(one);
    near(ok, r1.w, 200, 'drawn at its stored width'); near(ok, r1.h, 100, '…and height');
    ok((await m(() => map.freePictures())).every((f) => f.image), 'both pictures are drawn');
    same(await m(() => map.selected()), [], 'nothing is selected at first');

    // A click selects it, with four corner handles and no round one; the map keeps its place.
    const v0 = await m(() => map.viewport());
    const p1 = await mid(one);
    await page.mouse.click(p1.x, p1.y); await settle();
    same(await m(() => map.selectedIds()), [one], 'a click selects the picture');
    for (const g of ['nw', 'ne', 'sw', 'se']) ok(await m(([i, k]) => map.handleOf(i, k), [one, g]) !== null, `the ${g} corner handle shows`);
    same(await m(([i]) => map.handleOf(i, 'e'), [one]), null, 'no round handle with a mouse');
    same(await m(() => map.viewport()), v0, 'selecting does not move the map');
    ok((await m(() => map.pills())).topic === null, 'no phone menu with a mouse');
    same(await m(() => map.viewerOpen?.() ?? null), null, 'a single click does not open it');

    // Pressing and dragging anywhere on it moves it, one undo step; the line is not changed.
    const start = await pic(one);
    await drag(p1, { x: p1.x + 90, y: p1.y + 60 });
    const moved = await pic(one);
    near(ok, moved.position.x - start.position.x, 90, 'dragged right by the pointer'); near(ok, moved.position.y - start.position.y, 60, '…and down');
    same(moved.title, start.title, 'the line (its size) is the same');
    ok((await m(() => map.freePictures())).some((f) => f.id === one), 'it is a floating Node (in the space\'s detached list)');
    await m(() => map.undo()); await settle();
    same(await pic(one), start, 'one undo puts it back');
    same(await m(() => map.selectedIds()), [one], 'the picture stays selected');

    // The corner handle resizes it: shape kept, the opposite corner fixed, one undo step; a tap does nothing.
    const se = await m(([i]) => map.handleOf(i, 'se'), [one]);
    const before = await rect(one);
    await drag(se, { x: se.x + 100, y: se.y }, 6);
    same((await pic(one)).title, '![[pic.png|300x150]]', 'dragging the bottom-right corner 100 wider makes it 300 x 150');
    same((await pic(one)).position, start.position, '…its top-left corner stays');
    const after = await rect(one);
    near(ok, after.x, before.x, 'drawn: left edge stays'); near(ok, after.w, 300, 'drawn: 300 wide');
    await m(() => map.undo()); await settle();
    same(await pic(one), start, 'one undo takes the size back');
    const nw = await m(([i]) => map.handleOf(i, 'nw'), [one]);
    await drag(nw, { x: nw.x - 50, y: nw.y }, 6);
    const grown = await pic(one);
    same(grown.title, '![[pic.png|250x125]]', 'dragging the top-left corner 50 outwards makes it 250 x 125');
    near(ok, grown.position.x + 250, start.position.x + 200, 'the bottom-right corner stays (x)', 0.5);
    near(ok, grown.position.y + 125, start.position.y + 100, '…and (y)', 0.5);
    await m(() => map.undo()); await settle();
    // Escape in the middle of a drag puts it back and writes nothing.
    const se2 = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await page.mouse.move(se2.x, se2.y); await page.mouse.down();
    await page.mouse.move(se2.x + 80, se2.y + 10, { steps: 4 });
    ok((await rect(one)).w > 250, 'the picture follows the pointer while dragging');
    await page.keyboard.press('Escape');
    await page.mouse.up(); await settle();
    same(await pic(one), start, 'Escape puts it back and writes nothing');
    near(ok, (await rect(one)).w, 200, '…and it is drawn at its size again');
    // A press on the handle is not a press on the map: the picture is still selected and the map did not pan.
    const se3 = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await page.mouse.click(se3.x, se3.y); await settle();
    same(await pic(one), start, 'a click on a handle changes nothing');
    same(await m(() => map.selectedIds()), [one], '…and keeps it selected');
    // The width never goes under the least.
    await drag(se3, { x: se3.x - 400, y: se3.y }, 6);
    same((await pic(one)).title, '![[pic.png|24x12]]', 'dragged far smaller it stops at 24 wide');
    await m(() => map.undo()); await settle();
    // Two quick presses on a handle give the default size back (the file's own shape, at most 300 wide).
    const se4 = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await drag(se4, { x: se4.x + 100, y: se4.y }, 4);
    const se5 = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await page.mouse.click(se5.x, se5.y); await page.waitForTimeout(100); await page.mouse.click(se5.x, se5.y); await settle();
    same((await pic(one)).title, '![[pic.png|200x100]]', 'a double press on a handle is the default size again');
    await m(() => map.undo()); await m(() => map.undo()); await settle();

    // Crop (F5, like Canva): a bar in the middle of each edge cuts that side, the corners resize; the file is not changed.
    for (const e of ['left', 'right', 'top', 'bottom']) ok(await m(([i, k]) => map.handleOf(i, k), [one, e]) !== null, `the ${e} edge bar shows`);
    same(await m(([i]) => map.cropOf(i), [one]), { stored: null, view: '0 0 1 1' }, 'nothing is cropped at first');
    const edge = (e) => m(([i, k]) => map.handleOf(i, k), [one, e]);
    // An uncropped edge dragged outwards has nothing to bring back.
    let bar = await edge('right');
    await drag(bar, { x: bar.x + 40, y: bar.y }, 4);
    same(await pic(one), start, 'dragging an uncropped edge outwards changes nothing');
    // The right edge in by 50: 150 wide, the left edge and the top stay, a quarter is cut, the line has the shown size.
    bar = await edge('right');
    await drag(bar, { x: bar.x - 50, y: bar.y + 3 }, 6);
    same((await pic(one)).title, '![[pic.png|150x100]]', 'the right edge dragged 50 in shows 150 x 100');
    same((await pic(one)).position, start.position, '…the top-left corner stays');
    same(await m(([i]) => map.cropOf(i), [one]), { stored: { l: 0, t: 0, r: 0.25, b: 0 }, view: '0 0 0.75 1' }, '…and a quarter is cut off the right');
    const cropped = await rect(one);
    near(ok, cropped.w, 150, 'drawn 150 wide'); near(ok, cropped.x, r1.x, 'drawn: left edge stays');
    // Then the top edge in by 30 and the left edge in by 30: the picture itself does not move or scale.
    bar = await edge('top');
    await drag(bar, { x: bar.x, y: bar.y + 30 }, 6);
    bar = await edge('left');
    await drag(bar, { x: bar.x + 30, y: bar.y }, 6);
    const cut2 = await pic(one);
    same(cut2.title, '![[pic.png|120x70]]', 'then 30 off the top and the left: 120 x 70');
    near(ok, cut2.position.x, start.position.x + 30, 'the corner moved in with the left edge', 0.6); near(ok, cut2.position.y, start.position.y + 30, '…and the top edge', 0.6);
    const c2 = (await m(([i]) => map.cropOf(i), [one])).stored;
    near(ok, c2.l, 0.15, 'left 15 % cut', 0.001); near(ok, c2.t, 0.3, 'top 30 % cut', 0.001); near(ok, c2.r, 0.25, 'right 25 % cut', 0.001);
    // A corner still resizes (the cropped shape is kept, the crop stays).
    const seC = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await drag(seC, { x: seC.x + 60, y: seC.y }, 6);
    same((await pic(one)).title, '![[pic.png|180x105]]', 'a corner dragged 60 wider resizes the cropped picture');
    same((await m(([i]) => map.cropOf(i), [one])).stored, c2, '…the crop is the same');
    await m(() => map.undo()); await settle();
    same((await pic(one)).title, '![[pic.png|120x70]]', 'one undo takes the resize back');
    // An edge dragged back out gives back what was cut, never more than the whole picture.
    bar = await edge('left');
    await drag(bar, { x: bar.x - 200, y: bar.y }, 6);
    same((await pic(one)).title, '![[pic.png|150x70]]', 'the left edge dragged far out stops at the whole picture');
    same((await pic(one)).position, { x: start.position.x, y: cut2.position.y }, '…at the left edge of the picture');
    await m(() => map.undo()); await settle();
    // Escape in the middle of a crop puts it back and writes nothing.
    bar = await edge('bottom');
    await page.mouse.move(bar.x, bar.y); await page.mouse.down();
    await page.mouse.move(bar.x, bar.y - 20, { steps: 4 });
    ok((await rect(one)).h < 70, 'the picture follows the pointer while an edge is dragged');
    await page.keyboard.press('Escape'); await page.mouse.up(); await settle();
    same((await pic(one)).title, '![[pic.png|120x70]]', 'Escape puts the crop back');
    near(ok, (await rect(one)).h, 70, '…and it is drawn as before');
    // A double click on an edge bar shows the whole picture again, in the same place; one undo brings the crop back.
    bar = await edge('top');
    await page.mouse.click(bar.x, bar.y); await page.waitForTimeout(100); await page.mouse.click(bar.x, bar.y); await settle();
    same(await pic(one), start, 'a double click on an edge gives the whole picture back');
    same(await m(([i]) => map.cropOf(i), [one]), { stored: null, view: '0 0 1 1' }, '…with no crop left');
    await m(() => map.undo()); await settle();
    same((await pic(one)).title, '![[pic.png|120x70]]', 'one undo brings the crop back');
    await m(() => map.undo()); await m(() => map.undo()); await m(() => map.undo()); await settle();
    same(await pic(one), start, 'undoing every crop step gives the first state back');
    same(await m(([i]) => map.cropOf(i), [one]), { stored: null, view: '0 0 1 1' }, '…and no crop is drawn');

    // A double click opens it full screen; Escape closes it; the map under it did not change.
    const p2 = await mid(one);
    await page.mouse.dblclick(p2.x, p2.y); await settle();
    same(await m(() => map.pictureView()), 'pic.png', 'a double click opens the picture full screen');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.pictureView()), null, 'Escape closes it');
    same(await pic(one), start, 'nothing was changed');

    // Selected with a note and a Node: dragged together they all move; the Node lands by the map's rules (into B), the picture only moves.
    const [note] = await m(() => map.addNotes([{ text: 'Hello\nthere', x: 700, y: 80 }]));
    await m(([a, n]) => map.selectIds([a, n]), [one, note]); await settle();
    const q0 = await pic(one);
    const noteBox = await m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, [note]);
    const g1 = await mid(one);
    await drag(g1, { x: g1.x + 30, y: g1.y + 400 }, 8);
    const q1 = await pic(one);
    near(ok, q1.position.x - q0.position.x, 30, 'a picture dragged with a note moves with it (x)'); near(ok, q1.position.y - q0.position.y, 400, '…and (y)');
    const noteBox2 = await m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: r.left, y: r.top }; }, [note]);
    near(ok, noteBox2.x - noteBox.x, 30, 'the note moved with it'); 
    await m(() => map.undo()); await settle();
    // With the Node A2 and let go just right of B: A2 is B's child, the picture is still a free picture that only moved.
    await m(([a]) => map.selectIds([a, 'a2']), [one]);
    const bRect = await m(() => map.rect('B'));
    const g2 = await mid(one);
    await drag(g2, { x: bRect.right + 30, y: (bRect.top + bRect.bottom) / 2 }, 10);
    same(await m(() => map.tree().split(' [')[0]), 'Central(A(A1),B(A2))', 'the Node went into B by the map\'s rules');
    ok(await pic(one) !== null && (await m(() => map.freePictures())).some((f) => f.id === one), 'the picture is still a free picture');
    ok(!(await m(() => map.tree())).split(' [')[0].includes('![['), 'and not a child of anything');
    await m(() => map.undo()); await settle();
    same(await m(() => map.tree().split(' [')[0]), 'Central(A(A1,A2),B)', 'one undo puts both back');
    same(await pic(one), start, '…the picture too');
    // Nothing is dropped into a picture: a Node let go on it just floats where it is let go.
    const pt2 = await mid(two);
    const a1 = await c.at('A1');
    await drag(a1, pt2, 8);
    same((await m(() => map.tree())).split(' [')[0].includes('![['), false, 'a Node dragged onto a picture does not go into it');
    await m(() => map.undo()); await settle();

    // A box selection takes a picture; Delete removes it, one undo brings it back.
    await m(() => map.select([])); await settle();
    const rr = await rect(one);
    await page.mouse.move(rr.x - 20, rr.y - 20); await page.mouse.down();
    await page.mouse.move(rr.x + 60, rr.y + 60, { steps: 6 }); await page.mouse.up(); await settle();
    ok((await m(() => map.selectedIds())).includes(one), 'a box over a picture selects it');
    await m(([a]) => map.selectIds([a]), [one]);
    await page.keyboard.press('Delete'); await settle();
    ok(!(await m(() => map.freePictures())).some((f) => f.id === one), 'Delete removes it');
    ok('Attachments/pic.png' in (await m(() => map.vaultFiles())), '…but not its file');
    await m(() => map.undo()); await settle();
    same(await pic(one), start, 'one undo brings it back');

    // Copy and paste: a second picture of the same line, with its own id; cut and paste moves it.
    await m(([a]) => map.selectIds([a]), [one]);
    await m(() => map.focus());
    await m(() => map.key('Mod', 'C')); await page.waitForTimeout(200);
    // The copy carries the picture itself for other apps, beside its line as text.
    same(await m(() => map.clipboard()), '![[pic.png|200x100]]', 'the copy\'s text is the line');
    const img = await m(() => map.copiedImage());
    same(img?.type, 'image/png', 'the copy also holds the picture as a PNG');
    ok((img?.bytes ?? 0) > 50, 'the PNG is the picture file, not empty');
    await page.mouse.click(1100, 60); await settle();
    await m(() => map.key('Mod', 'V')); await page.waitForTimeout(300); await settle();
    const all = await m(() => map.freePictures());
    same(all.length, 3, 'copy and paste makes a third picture');
    same(all.filter((f) => f.title === '![[pic.png|200x100]]').length, 2, '…of the same line');
    same(new Set(all.map((f) => f.id)).size, 3, '…with its own id');
    await m(() => map.undo()); await settle();

    // Its right-click menu: no Status, Priority, Sprint, Kanban or Move to.
    const menuOn = async (id) => {
      const pm = await mid(id);
      await page.mouse.move(pm.x, pm.y, { steps: 2 });
      await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [pm.x, pm.y]);
      return m(() => map.menu());
    };
    const titles = (items) => items.map((i) => (i === '---' ? i : i.title));
    same(titles(await menuOn(one)), ['Cut', 'Copy', 'Duplicate', '---', 'Delete', '---', 'Connect to…', 'Boundary', '---', 'Open in Obsidian', 'Reset size', 'Put into note box'], 'the picture\'s own menu');
    same(await m(() => map.selectedIds()), [one], 'a right-click selects it');
    // Reset size from the menu
    await m(() => map.pick(['Reset size'])); await settle();
    same(await pic(one), start, '…Reset size on a picture at its default changes nothing');
    const se6 = await m(([i]) => map.handleOf(i, 'se'), [one]);
    await drag(se6, { x: se6.x + 120, y: se6.y }, 4);
    same((await pic(one)).title, '![[pic.png|320x160]]', 'resized to 320 wide');
    await menuOn(one);
    await m(() => map.pick(['Reset size'])); await settle();
    same((await pic(one)).title, '![[pic.png|200x100]]', 'Reset size gives the picture\'s own size back');
    await m(() => map.undo()); await m(() => map.undo()); await settle();

    // Text pasted with a picture selected goes where it goes on empty space: a note, not a child of the picture.
    await m(([a]) => map.selectIds([a]), [one]);
    await m(() => map.setClipboard('some words')); await m(() => map.focus());
    const notesWas = (await m(() => map.noteIds())).length;
    await m(() => map.key('Mod', 'V')); await page.waitForTimeout(300); await settle();
    same((await m(() => map.noteIds())).length, notesWas + 1, 'text pasted with a picture selected makes a note');
    same((await m(() => map.tree())).includes('![[pic.png|200x100]](') , false, '…and no child of the picture');
    await m(() => map.undo()); await settle();

    // Keys that edit a Node do nothing: Tab and Enter add nothing; the picture has no children.
    await m(([a]) => map.selectIds([a]), [one]);
    await m(() => map.focus());
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.keyboard.press('F2'); await settle();
    same(await m(() => map.tree()), 'Central(A(A1,A2),B) [note:Shopping/- eggs/- milk] [![[pic.png|200x100]]] [![[pic2.png|120x60]]] [note:Hello/there]', 'Tab, Enter and F2 add nothing');
    same(await m(() => map.editing()), null, '…and open no editor');

    // A file the vault lacks: a gray card at the stored size.
    const [gone] = await m(() => map.addPictures([{ file: 'nope.png', w: 120, h: 80, x: 600, y: 330 }]));
    await settle();
    const card = (await m(() => map.freePictures())).find((f) => f.id === gone);
    same(card.missing, 'Missing: nope.png', 'a picture that is not in the vault shows a gray "Missing" card');
    near(ok, card.rect.w, 120, '…of the stored width'); near(ok, card.rect.h, 80, '…and height');
    await page.close();
  });

  // Several selected pictures resize together: one handle box around them, every picture by the same ratio, one undo step.
  await part('free pictures resize together (desktop)', async () => {
    const c = await begin(false);
    const { page, m, one, two, rect, settle } = c;
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const drag = async (from, to, steps = 8) => {
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps }); await page.mouse.up(); await settle();
    };
    const first = await pic(one), second = await pic(two);
    // One picture selected: its own corners, no box around a group.
    await m(([a]) => map.selectIds([a]), [one]); await settle();
    same(await m(() => map.groupHandleOf('se')), null, 'one picture: no group handle');
    // Two selected: the group has the four corners (the pictures have none of their own).
    await m(([a, b]) => map.selectIds([a, b]), [one, two]); await settle();
    for (const g of ['nw', 'ne', 'sw', 'se']) ok(await m(([k]) => map.groupHandleOf(k), [g]) !== null, `the group's ${g} handle shows`);
    same(await m(([i]) => map.handleOf(i, 'se'), [one]), null, 'the pictures have no handles of their own');
    const se = await m(() => map.groupHandleOf('se'));
    const r1 = await rect(one), r2 = await rect(two);
    near(ok, se.x, Math.max(r1.x + r1.w, r2.x + r2.w), 'the handle is at the bottom-right corner of the group (x)', 1);
    near(ok, se.y, Math.max(r1.y + r1.h, r2.y + r2.h), '…and (y)', 1);
    // Dragging it by half the group's width: every picture 1.5 times as big, the group's top-left corner stays.
    await drag(se, { x: se.x + 100, y: se.y }, 6);
    same((await pic(one)).title, '![[pic.png|300x150]]', '200 wide becomes 300 wide');
    same((await pic(two)).title, '![[pic2.png|180x90]]', '120 wide becomes 180 wide: the same ratio, not the same width');
    same((await pic(one)).position, first.position, 'the group\'s top-left corner stays');
    near(ok, (await pic(two)).position.y - first.position.y, (second.position.y - first.position.y) * 1.5, 'the pictures keep their places in the group', 0.2);
    same(await m(() => map.selectedIds()), [one, two], 'both stay selected');
    const rr = await rect(two);
    near(ok, rr.w, 180, 'drawn: 180 wide');
    // One undo step puts both back.
    await m(() => map.undo()); await settle();
    same(await pic(one), first, 'one undo brings the first back');
    same(await pic(two), second, '…and the second');
    // Escape in the middle of a drag writes nothing.
    await m(([a, b]) => map.selectIds([a, b]), [one, two]); await settle(); // (an undo selects the one Node it was made on)
    const se2 = await m(() => map.groupHandleOf('se'));
    await page.mouse.move(se2.x, se2.y); await page.mouse.down();
    await page.mouse.move(se2.x + 60, se2.y, { steps: 4 });
    ok((await rect(two)).w > 130, 'both follow the pointer while dragging');
    await page.keyboard.press('Escape'); await page.mouse.up(); await settle();
    same(await pic(one), first, 'Escape: the first is as it was');
    same(await pic(two), second, '…and the second');
    // Far smaller: the smallest stops at its least width and the ratio holds for the other.
    await m(([a, b]) => map.selectIds([a, b]), [one, two]); await settle();
    const se3 = await m(() => map.groupHandleOf('se'));
    await drag(se3, { x: se3.x - 400, y: se3.y }, 6);
    same((await pic(two)).title, '![[pic2.png|24x12]]', 'dragged very small: the smaller picture stops at 24 wide');
    same((await pic(one)).title, '![[pic.png|40x20]]', '…and the other keeps the same ratio (40 wide)');
    await m(() => map.undo()); await settle();
    // A picture dragged in the group moves on its own as before: the box does not take presses on the pictures.
    // A selection with a card in it has no group handles.
    const [cardId] = await m(() => { map.vaultPut('Attachments/Report.pdf', new Array(2048).fill(1)); return map.addPictures([{ file: 'Report.pdf', x: 600, y: 80 }]); });
    await settle();
    await m(([a, b]) => map.selectIds([a, b]), [one, cardId]); await settle();
    same(await m(() => map.groupHandleOf('se')), null, 'with a PDF card in the selection there are no group handles');
    await page.close();
  });

  // A book (docs/design/read-books.md, E3): its card says how far it is read, Show cover makes it its cover. A computer
  // reads it in Forma's own tab beside the space; a phone hands it to another app.
  for (const phone of [false, true]) {
    await part(`a book card: progress, cover, open (${phone ? 'phone' : 'desktop'})`, async () => {
      const { page, m } = await open(phone);
      const [id] = await m(() => { map.vaultBook('Sea.epub', 45); return map.addPictures([{ file: 'Sea.epub', x: 300, y: 80 }]); });
      await m(([x, y]) => map.look(x, y, 1), phone ? [250, -100] : [-100, -200]);
      await page.waitForTimeout(450);
      const rect = async () => (await m(() => map.freePictures())).find((f) => f.id === id).rect;
      const words = () => page.evaluate(() => document.querySelector('.fn-free .fn-cd')?.textContent ?? '');
      same(await words(), '45% · Chapter 2 · yesterday', 'the card says where the phone is');
      const mid = async () => { const r = await rect(); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
      const menu = async (item) => {
        const p = await mid();
        if (phone) { await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(450); await m((l) => map.clickButton(l), '⋮'); }
        else await page.mouse.click(p.x, p.y, { button: 'right' });
        await page.waitForTimeout(100);
        await m((l) => map.pick([l]), item);
        await page.waitForTimeout(450);
      };
      await menu('Show cover');
      same((await m((i) => map.pictureOf(i), id)).title, '![[Sea.epub|200x200]]', 'the line holds the cover’s size');
      const cover = await rect();
      same([Math.round(cover.w), Math.round(cover.h)], [200, 200], 'drawn that large');
      same(await page.evaluate(() => [document.querySelector('[data-forma="file-face"] image')?.getAttribute('href')?.slice(0, 5), document.querySelector('[data-forma="file-face"] text')?.textContent]),
        ['blob:', '45% · yesterday'], 'the picture, and how far on it');
      const p = await mid();
      if (phone) { await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(500); if (!(await m(() => map.handed())).length) await page.touchscreen.tap(p.x, p.y); }
      else await page.mouse.dblclick(p.x, p.y);
      await page.waitForTimeout(100);
      same(await m(() => map.bookTabs()), phone ? [] : ['forma-book-view Attachments/Sea.epub'], 'the reader tab');
      same(await m(() => map.handed()), phone ? ['Attachments/Sea.epub'] : [], 'handed to another app');
      await menu('Show as card');
      same((await m((i) => map.pictureOf(i), id)).title, '![[Sea.epub]]', 'and a card again');
      await page.close();
    });
  }

  await part('free pictures resize together (phone)', async () => {
    const c = await begin(true);
    const { page, m, one, two, rect, settle } = c;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const finger = async (from, to, n = 6) => {
      await touch('touchStart', from);
      for (let i = 1; i <= n; i++) { await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }); await page.waitForTimeout(16); }
      await touch('touchEnd'); await settle();
    };
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const first = await pic(one), second = await pic(two);
    await m(([a, b]) => map.selectIds([a, b]), [one, two]); await settle();
    const h = await m(() => map.groupHandleOf('e'));
    ok(h !== null && h.w >= 43, `phone: one round handle for the group with a 44 px touch area (${h?.w})`);
    same(await m(() => map.groupHandleOf('se')), null, 'phone: no corner handles');
    await finger(h, { x: h.x + 40, y: h.y });
    same((await pic(one)).title, '![[pic.png|240x120]]', 'phone: 200 wide becomes 240');
    same((await pic(two)).title, '![[pic2.png|144x72]]', 'phone: 120 wide becomes 144: the same ratio');
    same((await pic(one)).position, first.position, 'phone: the group\'s top-left corner stays');
    await m(() => map.undo()); await settle();
    same(await pic(one), first, 'phone: one undo brings the first back');
    same(await pic(two), second, 'phone: …and the second');
    await page.close();
  });

  await part('free pictures phone', async () => {
    const c = await begin(true);
    const { page, m, one, two, rect, mid, settle } = c;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const finger = async (from, holdMs, to, n = 6) => {
      await touch('touchStart', from);
      await page.waitForTimeout(holdMs);
      for (let i = 1; i <= n; i++) { await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }); await page.waitForTimeout(16); }
      await touch('touchEnd'); await settle();
    };
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const start = await pic(one);

    // Tap selects (and shows the dark menu); the round handle shows at the middle of the right edge, 44 px to touch.
    await tap(await mid(one));
    same(await m(() => map.selectedIds()), [one], 'phone: a tap selects the picture');
    same(await m(() => map.pictureView()), null, 'phone: …and does not open it');
    ok((await m(() => map.pills())).topic !== null, 'phone: …and shows the dark menu');
    const h = await m(([i]) => map.handleOf(i, 'e'), [one]);
    ok(h !== null && h.w >= 43, `phone: a round handle with a 44 px touch area (${h?.w})`);
    const r = await rect(one);
    near(ok, h.x, r.x + r.w, 'phone: the handle is on the right edge', 3); near(ok, h.y, r.y + r.h / 2, 'phone: …in the middle', 3);
    same(await m(([i]) => map.handleOf(i, 'se'), [one]), null, 'phone: no corner handles');
    same(await m(([i]) => map.handleOf(i, 'left'), [one]), null, 'phone: no crop bars until Crop is chosen');

    // Dragging the handle resizes it (the top-left corner stays, the map does not pan); one undo.
    const v0 = await m(() => map.viewport());
    await finger(h, 0, { x: h.x + 60, y: h.y });
    same((await pic(one)).title, '![[pic.png|260x130]]', 'phone: the round handle made it 260 x 130');
    same((await pic(one)).position, start.position, 'phone: …its top-left corner stays');
    same(await m(() => map.viewport()), v0, 'phone: …and the map did not pan');
    await m(() => map.undo()); await settle();
    same(await pic(one), start, 'phone: one undo takes it back');

    // A hold lifts it and it follows the finger; a quick drag pans the map instead.
    const p = await mid(one);
    await finger(p, 400, { x: p.x + 40, y: p.y + 70 });
    const moved = await pic(one);
    near(ok, moved.position.x - start.position.x, 40, 'phone: a held drag moves it right', 3); near(ok, moved.position.y - start.position.y, 70, 'phone: …and down', 3);
    same(await m(() => map.viewport()), v0, 'phone: a held drag does not pan the map');
    await m(() => map.undo()); await settle();
    const pq = await mid(two);
    await finger(pq, 0, { x: pq.x + 30, y: pq.y });
    const panned = (await m(() => map.viewport())).tx - v0.tx;
    ok(panned > 15 && panned <= 30, `phone: a quick drag pans the map (${panned})`);
    same(await pic(two) !== null, true, 'phone: …and the picture stays');

    // The second tap on the selected picture opens it full screen; its ✕ closes it.
    await tap({ x: 380, y: 880 });
    await tap(await mid(one));
    same(await m(() => map.pictureView()), null, 'phone: the first tap only selects');
    await tap(await mid(one));
    same(await m(() => map.pictureView()), 'pic.png', 'phone: a second tap opens it full screen');
    const x = await m(() => { const r = document.querySelector('.fn-pview-x').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await tap(x);
    same(await m(() => map.pictureView()), null, 'phone: ✕ closes it');
    await page.close();
  });

  // Crop on a phone: ⋮ in the dark menu has Crop; the bars (44 px to touch) and Done show until Done is pressed.
  await part('free pictures crop (phone)', async () => {
    const c = await begin(true);
    const { page, m, one, rect, mid, settle } = c;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const finger = async (from, to, n = 6) => {
      await touch('touchStart', from);
      for (let i = 1; i <= n; i++) { await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }); await page.waitForTimeout(16); }
      await touch('touchEnd'); await settle();
    };
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const tapPill = async (label) => { await m((l) => map.clickButton(l), label); await page.waitForTimeout(50); await settle(); };
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const handle = (g) => m(([i, k]) => map.handleOf(i, k), [one, g]);
    const crop = () => m(([i]) => map.cropOf(i), [one]);
    const start = await pic(one);

    await tap(await mid(one));
    await tapPill('⋮');
    const items = (await m(() => map.menu())).map((i) => i.title ?? i);
    same(items, ['Crop', 'Duplicate', 'Open in Obsidian', 'Reset size', 'Put into note box', 'Connect to…', 'Boundary', 'Multi-select'], 'phone: ⋮ on a picture has Crop first, and no Status or Move to');
    await m(() => map.pick(['Crop'])); await settle();

    // Crop mode: the four bars have a 44 px touch area, Done shows, the round handle and the dark menu step aside.
    for (const e of ['left', 'right', 'top', 'bottom']) {
      const b = await handle(e);
      ok(b !== null && b.w >= 43 && b.h >= 43, `phone: the ${e} bar can be touched (${b?.w} x ${b?.h})`);
    }
    same(await handle('e'), null, 'phone: no round handle while cropping');
    const done = await handle('done');
    ok(done !== null && done.h >= 43, `phone: Done shows with a 44 px touch area (${done?.h})`);
    same((await m(() => map.pills())).topic, null, 'phone: the dark menu steps aside while cropping');
    same(await m(() => map.selectedIds()), [one], 'phone: the picture stays selected');

    // A finger on the left bar cuts that side: a fifth of the width; the top-left corner follows the cut; one undo.
    const left = await handle('left');
    await finger(left, { x: left.x + 40, y: left.y + 2 });
    same((await pic(one)).title, '![[pic.png|160x100]]', 'phone: the left bar dragged 40 in shows 160 x 100');
    same((await crop()).stored, { l: 0.2, t: 0, r: 0, b: 0 }, 'phone: …a fifth is cut off the left');
    ok((await handle('left')) !== null && (await handle('done')) !== null, 'phone: the bars and Done are still there for the next cut');
    const bottom = await handle('bottom');
    await finger(bottom, { x: bottom.x, y: bottom.y - 30 });
    same((await crop()).stored, { l: 0.2, t: 0, r: 0, b: 0.3 }, 'phone: the bottom bar cuts the bottom too');
    await m(() => map.undo()); await settle();
    same((await crop()).stored, { l: 0.2, t: 0, r: 0, b: 0 }, 'phone: one undo takes back the last cut only');
    // A quick double tap on a bar shows the whole picture again.
    const bar = await handle('left');
    await page.touchscreen.tap(bar.x, bar.y); await page.waitForTimeout(100); await page.touchscreen.tap(bar.x, bar.y); await settle();
    same((await crop()).stored, null, 'phone: a double tap on a bar shows the whole picture');
    same((await pic(one)).title, '![[pic.png|200x100]]', 'phone: …at its full size');

    // Done ends the crop mode and keeps the picture selected (with its round handle again).
    await tap(await handle('done'));
    same(await handle('left'), null, 'phone: Done takes the bars away');
    same(await handle('done'), null, 'phone: …and itself');
    same(await m(() => map.selectedIds()), [one], 'phone: …the picture stays selected');
    ok((await handle('e')) !== null, 'phone: …with the round handle again');
    ok((await m(() => map.pills())).topic !== null, 'phone: …and the dark menu');

    // Choosing another place ends it too: nothing is left in the crop mode.
    await tapPill('⋮'); await m(() => map.pick(['Crop'])); await settle();
    ok((await handle('left')) !== null, 'phone: Crop again shows the bars');
    await tap({ x: 380, y: 880 });
    same(await handle('left'), null, 'phone: a tap on empty space ends the crop mode');
    await tap(await mid(one));
    same(await handle('left'), null, 'phone: …and selecting the picture again does not bring it back');
    same((await pic(one)).position, start.position, 'phone: the picture never moved');
    await page.close();
  });

  // F2: a free picture let go on a note box goes into its text between two lines; a picture of the open note let go on
  // empty space comes out as a free picture; and the two right-click items that do the same for a lone picture.
  await part('free pictures into notes (desktop)', async () => {
    const c = await begin(false);
    const { page, m, one, two, rect, mid, settle } = c;
    const TEXT = 'Hello\nthere\nfriend';
    const [note] = await m(([t]) => map.addNotes([{ text: t, x: 640, y: 100, width: 260 }]), [TEXT]);
    await settle();
    const box = () => m(([i]) => map.noteBox(i), [note]);
    const drag = async (from, to, { up = true, steps = 10 } = {}) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps });
      if (up) { await page.mouse.up(); await settle(); }
    };
    const mark = () => m(() => { const l = document.querySelector('line[stroke="#2ebdff"]'); if (!l) return null; const r = l.getBoundingClientRect(); return { y: r.top, left: r.left, right: r.right }; });
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const src = () => m(([i]) => map.noteSource(i), [note]);
    const start = await pic(one);

    // While it is carried over the note, a line shows between the two lines nearest the pointer.
    const b = await box();
    const line = 6 + 13 * 1.4; // padding, then one line
    await drag(await mid(one), { x: b.left + 100, y: b.top + line + 3 }, { up: false });
    const m1 = await mark();
    ok(m1 !== null, 'a line shows over the note while the picture is carried');
    near(ok, m1.y, b.top + line, 'the line is between the first and second line', 3);
    near(ok, m1.left, b.left, 'it spans the note: left edge', 2); near(ok, m1.right, b.right, '…and right edge', 2);
    // Escape: nothing is written and the line goes.
    await page.keyboard.press('Escape');
    await page.mouse.up(); await settle();
    same(await mark(), null, 'Escape takes the line away');
    same(await src(), TEXT, 'Escape writes nothing to the note');
    same(await pic(one), start, 'and the picture is where it was');

    // Let go: the picture is a line of the note at its size, the Node is gone, the note is selected; one undo.
    await drag(await mid(one), { x: b.left + 100, y: b.top + line + 3 });
    same(await src(), 'Hello\n![[pic.png|200x100]]\nthere\nfriend', 'the picture became a line between the first and second line');
    same(await pic(one), null, 'the free picture is gone');
    same(await mark(), null, 'the line is gone');
    same(await m(() => map.selectedIds()), [note], 'the note is selected');
    await page.waitForTimeout(300);
    same(await m(([i]) => map.pictures(i).length, [note]), 1, 'the note shows the picture');
    const grown = await box();
    ok(grown.bottom - grown.top > b.bottom - b.top + 90, 'the note grew by about the picture');
    near(ok, grown.top, b.top, 'its top-left corner stayed (y)', 0.5); near(ok, grown.left, b.left, '…and (x)', 0.5);
    await m(() => map.undo()); await settle();
    same(await src(), TEXT, 'one undo takes the line out of the note');
    same(await pic(one), start, '…and the free picture is back where it was');

    // Below the text it goes to the end; on the very top, to the start.
    await drag(await mid(one), { x: b.left + 100, y: (await box()).bottom - 2 });
    same(await src(), TEXT + '\n![[pic.png|200x100]]', 'let go at the bottom of the note: the last line');
    await m(() => map.undo()); await settle();
    await drag(await mid(one), { x: b.left + 100, y: b.top + 7 });
    same(await src(), '![[pic.png|200x100]]\n' + TEXT, 'let go at the top of the note: the first line');
    await m(() => map.undo()); await settle();

    // Two pictures carried together go in as two lines, in order.
    await m(([a, z]) => map.selectIds([a, z]), [one, two]); await settle();
    await drag(await mid(one), { x: b.left + 100, y: b.top + line + 3 });
    same(await src(), 'Hello\n![[pic.png|200x100]]\n![[pic2.png|120x60]]\nthere\nfriend', 'two pictures: two lines');
    same((await m(() => map.freePictures())).length, 0, 'both free pictures are gone');
    await m(() => map.undo()); await settle();
    same((await m(() => map.freePictures())).length, 2, 'one undo brings both back');

    // Let go on empty space they only move; a Node dragged with a picture is not what goes into the note.
    await m(([a]) => map.selectIds([a]), [one]);
    await drag(await mid(one), { x: 300, y: 560 });
    same(await src(), TEXT, 'a picture let go on empty space is not in the note');
    ok(await pic(one) !== null, 'it is still a free picture');
    await m(() => map.undo()); await settle();
    await page.close();
  });

  await part('free pictures take out and put into note box (desktop)', async () => {
    const c = await begin(false);
    const { page, m, one, mid, settle } = c;
    const [note] = await m(() => map.addNotes([{ text: '![[pic.png|200x100]]', x: 640, y: 120 }]));
    const [words] = await m(() => map.addNotes([{ text: 'Hi\n![[pic.png|200x100]]', x: 640, y: 400 }]));
    await settle();
    const imgRect = (id) => m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] img`).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, [id]);
    const menu = async (id) => {
      const p = await m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [id]);
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]); await settle();
      return (await m(() => map.menu())).flatMap((e) => (e === '---' ? [e] : [e.title, ...(e.sub ?? []).map((s) => s.title)]));
    };
    const boxBefore = await m(([i]) => map.noteBox(i), [note]);
    const drawn = await imgRect(note);
    ok((await menu(note)).includes('Take out of note box'), 'a note that is only a picture offers Take out of note box');
    await m(() => map.pick(['More', 'Take out of note box'])); await settle();
    const free = (await m(() => map.freePictures())).find((f) => f.id === note);
    ok(!!free && free.image, 'it is a free picture now, drawn');
    near(ok, free.rect.x, drawn.x, 'the picture did not move (x)', 1); near(ok, free.rect.y, drawn.y, '…(y)', 1);
    near(ok, free.rect.w, 200, '…and kept its size', 0.5);
    same(await m(() => map.selectedIds()), [note], 'it stays selected');
    // And the way back.
    await page.mouse.move(free.rect.x + 50, free.rect.y + 50, { steps: 2 });
    await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [free.rect.x + 50, free.rect.y + 50]); await settle();
    ok((await m(() => map.menu())).map((e) => e.title ?? e).includes('Put into note box'), 'a free picture offers Put into note box');
    await m(() => map.pick(['Put into note box'])); await settle();
    same(await m(([i]) => map.noteSource(i), [note]), '![[pic.png|200x100]]', 'it is a note that holds only the picture');
    const boxAfter = await m(([i]) => map.noteBox(i), [note]);
    near(ok, boxAfter.left, boxBefore.left, 'the note box is where it was (x)', 0.5); near(ok, boxAfter.top, boxBefore.top, '…(y)', 0.5);
    const back = await imgRect(note);
    near(ok, back.x, drawn.x, 'and the picture is where it was drawn (x)', 1); near(ok, back.y, drawn.y, '…(y)', 1);
    await m(() => map.undo()); await m(() => map.undo()); await settle();
    same(await m(([i]) => map.noteSource(i), [note]), '![[pic.png|200x100]]', 'two undos: the note as it was');
    same((await m(() => map.freePictures())).length, 2, '…and no extra free picture');
    // Turn into one node on a note that is only a picture shows the picture (not the raw ![[…]] line), where it was drawn.
    const [lone] = await m(() => map.addNotes([{ text: '![[pic.png|200x100]]', x: 640, y: 700 }]));
    await settle();
    const loneDrawn = await imgRect(lone);
    ok((await menu(lone)).includes('Turn into one node'), 'a note that is only a picture offers Turn into one node');
    await m(() => map.pick(['Turn into', 'Turn into one node'])); await settle();
    const loneFree = (await m(() => map.freePictures())).find((f) => f.id === lone);
    ok(!!loneFree && loneFree.image, 'Turn into one node: the picture is drawn, not its line of text');
    near(ok, loneFree.rect.x, loneDrawn.x, '…it did not move (x)', 1); near(ok, loneFree.rect.y, loneDrawn.y, '…(y)', 1);
    await m(() => map.undo()); await settle();
    same(await m(([i]) => map.noteSource(i), [lone]), '![[pic.png|200x100]]', 'one undo: the note as it was');
    // A note with words is not offered it.
    ok(!(await menu(words)).includes('Take out of note box'), 'a note with other text is not offered Take out of note box');
    await m(() => map.closeMenu());
    await page.close();
  });

  // A cropped picture (picture-tools.md section 6): the note box draws only the part, and taking it out and putting it
  // back keep the crop (its size is the whole picture's in the note, the part's on the space).
  await part('cropped picture in a note box (desktop)', async () => {
    const c = await begin(false);
    const { page, m, settle } = c;
    const LINE = '![[pic.png|200x100]]<!--crop:0.25,0,0.25,0-->';
    const [note] = await m(([t]) => map.addNotes([{ text: t, x: 640, y: 120 }]), [LINE]);
    await settle();
    const drawn = () => m(([i]) => {
      const box = document.querySelector(`g[data-id="${i}"] .fn-crop`), img = box?.querySelector('img');
      if (!img) return null;
      const a = box.getBoundingClientRect(), b = img.getBoundingClientRect();
      return { x: a.left, y: a.top, w: a.width, h: a.height, imgX: b.left - a.left, imgW: b.width, loaded: img.naturalWidth > 0 };
    }, [note]);
    const inNote = await drawn();
    ok(!!inNote?.loaded, 'the note shows the cropped picture');
    near(ok, inNote.w, 100, 'half of it is cut away: drawn 100 wide', 1); near(ok, inNote.h, 100, '…and 100 high', 1);
    near(ok, inNote.imgW, 200, 'the picture itself is drawn whole, 200 wide', 1); near(ok, inNote.imgX, -50, '…moved left by the cut quarter', 1);
    const pick = async (label) => {
      const p = await m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [note]);
      await page.mouse.click(p.x, p.y, { button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]); await settle();
      await m((l) => map.pick([l]), label); await settle();
    };
    await pick('Take out of note box');
    same((await m(([i]) => map.pictureOf(i), [note]))?.title, '![[pic.png|100x100]]', 'taken out, its title says the size shown');
    same(await m(([i]) => map.cropOf(i), [note]), { stored: { l: 0.25, t: 0, r: 0.25, b: 0 }, view: '0.25 0 0.5 1' }, '…and it is still cropped');
    const free = (await m(() => map.freePictures())).find((f) => f.id === note).rect;
    near(ok, free.x, inNote.x, 'it did not move (x)', 1); near(ok, free.y, inNote.y, '…(y)', 1); near(ok, free.w, 100, '…or change size', 1);
    await pick('Put into note box');
    same(await m(([i]) => map.noteSource(i), [note]), LINE, 'put back, the line is as it was');
    await page.close();
  });

  await part('free pictures drag out of a note being typed in (desktop)', async () => {
    const c = await begin(false);
    const { page, m, settle } = c;
    const [note] = await m(() => map.addNotes([{ text: 'Trip\n![[pic.png|200x100]]\nend', x: 640, y: 120, width: 300 }]));
    await settle();
    // Open the note for typing, then pick the picture up with the mouse and let go on empty space.
    const before = (await m(() => map.freePictures())).map((f) => f.id);
    const first = await m(([i]) => { const r = document.querySelector(`g[data-id="${i}"] .fn-note p`).getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 }; }, [note]);
    await page.mouse.click(first.x, first.y); await settle();
    const pic = await m(() => { const r = document.querySelector('.fn-editor img').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.click(pic.x, pic.y); await settle();
    same(await m(() => document.querySelector('.fn-editor .ProseMirror-selectednode') !== null), true, 'the picture is selected in the open note');
    // Pressed 30 px from where it was clicked: a press at the same spot soon after the click is a double click to the
    // browser, which then picks up no picture (the clock of this page is not the real one).
    const grab = { x: pic.x + 30, y: pic.y + 10 };
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x - 8, grab.y + 4, { steps: 2 });
    await page.mouse.move(pic.x - 300, pic.y + 200, { steps: 12 });
    await page.mouse.up(); await settle();
    const frees = await m(() => map.freePictures());
    same(frees.length, 3, 'a free picture was made (the two there were, and this one)');
    const made = frees.find((f) => !before.includes(f.id));
    same(made.title, '![[pic.png|200x100]]', 'with the same line and size');
    near(ok, made.rect.x, pic.x - 300, 'its top-left corner is where it was let go (x)', 4); near(ok, made.rect.y, pic.y + 200, '…(y)', 4);
    same(await m(([i]) => map.noteSource(i), [note]), 'Trip\nend', 'the note is the text without the picture');
    same(await m(() => map.noteEditor()), null, 'the note is closed');
    same(await m(() => map.selectedIds()), [made.id], 'the picture is selected');
    await m(() => map.undo()); await settle();
    same(await m(([i]) => map.noteSource(i), [note]), 'Trip\n![[pic.png|200x100]]\nend', 'one undo puts the picture back in the note');
    same((await m(() => map.freePictures())).length, 2, '…and the free picture is gone');
    await page.close();
  });

  // A Node whose title is a table opens in the table editor (A1); a picture written with the table is not taken out by a drag
  // onto empty space: that drop writes a note box's text, which would turn the Node into a note box.
  await part('free pictures not taken out of a table Node (desktop)', async () => {
    const c = await begin(false);
    const { page, m, settle } = c;
    const title = '![[pic.png|200x100]]\n| A | B |\n| --- | --- |\n| C | D |';
    await m((t) => { map.addFloating([{ id: 'tbl', title: t, position: { x: 760, y: 180 } }]); map.select([t]); map.focus(); }, title);
    await settle();
    await page.keyboard.press('F2'); await settle();
    ok(await m(() => map.noteEditorOpen()), 'the table Node is open in the table editor');
    const pic = await m(() => { const i = document.querySelector('.fn-editor img'); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    ok(pic !== null, 'the picture shows in the editor');
    await page.mouse.click(pic.x, pic.y); await settle();
    const grab = { x: pic.x + 30, y: pic.y + 10 };
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x - 8, grab.y + 4, { steps: 2 });
    await page.mouse.move(pic.x - 300, pic.y + 300, { steps: 12 });
    await page.mouse.up(); await settle();
    same((await m(() => map.freePictures())).length, 2, 'no free picture was made');
    await m(() => { map.focus(); }); await page.keyboard.press('Escape'); await settle();
    same(await m((t) => map.topicNote(t), title), null, 'the table Node has no note written into it');
    ok(await m((t) => { try { map.noteIdOf(t); return true; } catch { return false; } }, title), 'the table Node keeps its title');
    await page.close();
  });

  // F2 on a phone: a held free picture dragged onto a note box goes into its text, like with a mouse.
  await part('free pictures into notes (phone)', async () => {
    const c = await begin(true);
    const { page, m, one, mid, settle } = c;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const [note] = await m(() => map.addNotes([{ text: 'Hello\nthere\nfriend', x: 250, y: 330, width: 200 }]));
    await settle();
    const b = await m(([i]) => map.noteBox(i), [note]);
    const from = await mid(one);
    const to = { x: b.left + 60, y: b.top + 6 + 13 * 1.4 + 3 };
    await touch('touchStart', from);
    await page.waitForTimeout(400);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }); await page.waitForTimeout(16); }
    ok(await m(() => document.querySelector('line[stroke="#2ebdff"]') !== null), 'phone: a line shows over the note while the picture is held');
    await touch('touchEnd'); await settle();
    same(await m(([i]) => map.noteSource(i), [note]), 'Hello\n![[pic.png|200x100]]\nthere\nfriend', 'phone: the picture went into the note between the first and second line');
    same(await m(([i]) => map.pictureOf(i), [one]), null, 'phone: the free picture is gone');
    await m(() => map.undo()); await settle();
    same(await m(([i]) => map.noteSource(i), [note]), 'Hello\nthere\nfriend', 'phone: one undo takes it out again');
    await page.close();
  });

  // ------------------------------------------------------------------ F4: free file cards

  /** A map with three free file cards (a PDF, a video, a spreadsheet; their files are in the vault) and a missing one, looked at 1:1. */
  const beginCards = async (mobile, init) => {
    const ctx = await open(mobile, init);
    const { page, m } = ctx;
    await m(() => {
      map.vaultPut('Attachments/Report.pdf', new Array(2048).fill(1));
      map.vaultPut('Attachments/clip.mp4', new Array(3 * 1024 * 1024).fill(7));
      map.vaultPut('Attachments/budget.xlsx', new Array(900).fill(2));
    });
    const [pdf, vid, xls, gone] = await m(() => map.addPictures([
      { file: 'Report.pdf', x: 300, y: 80 },
      { file: 'clip.mp4', x: 300, y: 230 },
      { file: 'budget.xlsx', x: 300, y: 400 },
      { file: 'nope.pdf', x: 300, y: 500 },
    ]));
    await m(([x, y]) => map.look(x, y, 1), mobile ? [250, -100] : [-100, -200]);
    await page.waitForTimeout(450);
    const rect = async (id) => (await m(() => map.freePictures())).find((f) => f.id === id).rect;
    const mid = async (id) => { const r = await rect(id); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
    return { ...ctx, pdf, vid, xls, gone, rect, mid, settle: () => page.waitForTimeout(450) };
  };

  // F3: a free picture let go on a Node becomes its child, which shows only the picture; dragged out to empty space it is a
  // free picture again, its top-left corner where it was let go.
  await part('free pictures onto a Node (desktop)', async () => {
    const c = await begin(false);
    const { page, m, one, two, rect, mid, settle } = c;
    await m(() => map.addFloating([{ id: 'host', title: 'Host', position: { x: 700, y: 330 } }]));
    await settle();
    const kids = () => m(() => map.childPictures());
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const drag = async (from, to, steps = 10) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps });
      await page.mouse.up(); await settle();
    };
    const start = await pic(one);

    // Carried over the Node, the usual blue block shows where it would go; Escape puts it back and writes nothing.
    const host = await m(() => map.point('Host'));
    const hostRect = await m(() => map.rect('Host'));
    const slot = { x: hostRect.right + 40, y: (hostRect.top + hostRect.bottom) / 2 };
    await page.mouse.move((await mid(one)).x, (await mid(one)).y);
    await page.mouse.down();
    await page.mouse.move(slot.x, slot.y, { steps: 10 });
    ok(await m(() => { const r = document.querySelector('rect.xmind-drop-marker'); return !!r && r.style.display !== 'none'; }), 'the block shows where the picture would go');
    await page.keyboard.press('Escape');
    await page.mouse.up(); await settle();
    same(await pic(one), start, 'Escape leaves the picture where it was');
    same(await kids(), [], 'and nothing became a child');

    // Let go beside the Node: the picture is its child, at its size, drawn, with no position; the Node is not a free picture any more.
    await drag(await mid(one), slot);
    const k = await kids();
    same(k.map((x) => [x.id, x.parent, x.title, x.hasPosition, x.image]), [[one, 'host', '![[pic.png|200x100]]', false, true]], 'the picture is a child of Host that shows the picture');
    near(ok, k[0].rect.w, 200, 'drawn at its stored width'); near(ok, k[0].rect.h, 100, '…and height');
    ok(k[0].rect.x > hostRect.right, 'it sits to the right of Host, in the tree');
    same((await m(() => map.freePictures())).map((f) => f.id), [two], 'only the other picture is still free');
    same(await m(() => map.selectedIds()), [one], 'the child stays selected');
    // A click on it selects it again, with its corner handles (it resizes like a free picture).
    await page.mouse.click(k[0].rect.x + 100, k[0].rect.y + 50); await settle();
    const se = await m(([i]) => map.handleOf(i, 'se'), [one]);
    ok(se !== null, 'a child picture has its corner handles');
    await drag(se, { x: se.x + 100, y: se.y }, 6);
    same((await kids())[0].title, '![[pic.png|300x150]]', 'resized in place: 300 x 150');
    same((await kids())[0].hasPosition, false, '…and still no position');
    await m(() => map.undo()); await settle();
    same((await kids())[0].title, '![[pic.png|200x100]]', 'one undo takes the size back');

    // One undo takes it out of Host: the free picture is back where it was.
    await m(() => map.undo()); await settle();
    same(await kids(), [], 'one undo: no child');
    same(await pic(one), start, '…the free picture is back at its place');
    await m(() => map.redo()); await settle();
    same((await kids()).length, 1, 'redo puts it back under Host');

    // Dragged out to empty space, it is a free picture again with its top-left corner there.
    const was = (await kids())[0].rect;
    const from = { x: was.x + was.w / 2, y: was.y + was.h / 2 };
    await drag(from, { x: from.x - 150, y: from.y + 220 });
    same(await kids(), [], 'dragged out: not a child any more');
    const back = await pic(one);
    ok(back !== null && (await m(() => map.freePictures())).some((f) => f.id === one), 'it is a free picture again');
    const r2 = await rect(one);
    near(ok, r2.x, was.x - 150, 'its top-left corner moved with the drag (x)', 1.5); near(ok, r2.y, was.y + 220, '…and (y)', 1.5);
    await page.close();
  });

  await part('free pictures onto a Node (phone)', async () => {
    const c = await begin(true);
    const { page, m, one, mid, settle } = c;
    await m(() => map.addFloating([{ id: 'host', title: 'Host', position: { x: 520, y: 330 } }]));
    await settle();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const finger = async (from, holdMs, to, n = 8) => {
      await touch('touchStart', from);
      await page.waitForTimeout(holdMs);
      for (let i = 1; i <= n; i++) { await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }); await page.waitForTimeout(16); }
      await touch('touchEnd'); await settle();
    };
    const hostRect = await m(() => map.rect('Host'));
    // A hold lifts the picture, and let go beside Host it becomes Host's child.
    await finger(await mid(one), 400, { x: hostRect.right + 30, y: (hostRect.top + hostRect.bottom) / 2 });
    const k = await m(() => map.childPictures());
    same(k.map((x) => [x.id, x.parent, x.image]), [[one, 'host', true]], 'phone: a held picture let go beside Host is its child');
    // Held again and carried to empty space: a free picture again.
    const was = k[0].rect;
    // (the picture's right half is off the 411 px screen: hold on its left part)
    await finger({ x: was.x + 40, y: was.y + was.h / 2 }, 400, { x: was.x + 20, y: was.y + was.h / 2 + 180 });
    same(await m(() => map.childPictures()), [], 'phone: carried out to empty space it is not a child');
    ok((await m(() => map.freePictures())).some((f) => f.id === one), 'phone: …it is a free picture again');
    await page.close();
  });

  // F3b: a Node that is only a picture is a picture card on a board; a free picture let go in a cell is a card there, and let go
  // on a card's middle it is that card's child.
  await part('free pictures onto a board (desktop)', async () => {
    const c = await begin(false);
    const { page, m, one, two, mid, settle } = c;
    page.setDefaultTimeout(2500);
    await m(() => map.addFloating([{ id: 'board', title: 'Board', position: { x: 820, y: 260 }, formaKanban: { open: true, grouping: 'none' }, children: { attached: [
      { id: 'ka', title: 'Card A' },
      { id: 'kb', title: 'Card B', formaTask: { status: 'done' } },
      { id: 'pc', title: '![[pic2.png|120x60]]', formaFile: {} },
    ] } }]));
    await settle();
    const board = page.locator('[data-local-board="board"]');
    const cellOf = (status) => board.locator(`[data-row="direct"] [data-column="${status}"]`);
    const ids = async (status) => cellOf(status).locator('[data-task]').evaluateAll((es) => es.map((e) => e.dataset.task));
    const topic = async (id) => { const f = (t) => (t.id === id ? t : [...(t.children?.attached ?? []), ...(t.children?.detached ?? [])].map(f).find(Boolean)); return f(JSON.parse(await m(() => map.current()))[0].rootTopic); };
    const centre = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const drag = async (from, to, steps = 10) => {
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps }); await page.mouse.up(); await settle();
    };
    if (process.env.SMOKE_BOARD_PIC_SHOT) await page.screenshot({ path: process.env.SMOKE_BOARD_PIC_SHOT });

    // A Node that is only a picture is drawn as the picture: no line of text, at the size its line stores, loaded.
    same(await ids('backlog'), ['ka', 'pc'], 'the picture Node is a card of the Backlog column');
    const pc = board.locator('[data-task="pc"]');
    same(await pc.locator('.fk-text').count(), 0, 'a picture card has no text');
    const img = pc.locator('img.fk-pimg');
    ok(await img.evaluate((e) => e.complete && e.naturalWidth > 0), 'the picture is loaded');
    const box = await pc.locator('.fk-pic').boundingBox();
    ok(Math.abs(box.width - 120) < 1.5 && Math.abs(box.height - 60) < 1.5, `drawn at its stored size (${box.width} x ${box.height})`);
    ok(!(await pc.textContent()).includes('![['), 'no embed text shows');

    // A double click opens it full screen, not the card editor; Escape closes it.
    const pcMid = await centre(pc);
    await page.mouse.dblclick(pcMid.x, pcMid.y); await settle();
    same(await m(() => map.pictureView()), 'pic2.png', 'a double click opens the picture full screen');
    same(await page.locator('.fk-editor').count(), 0, '…and no card editor');
    await page.keyboard.press('Escape'); await settle();

    // Its menu: Open, no Move to, no Status.
    await page.mouse.click(pcMid.x, pcMid.y, { button: 'right' });
    same((await m(() => map.menu())).filter((i) => i !== '---').map((i) => i.title), ['Open', 'Copy link', 'More'], "a picture card's menu opens with Open");
    for (const t of ['Move to…', 'Edit', 'Add subtask']) same(await m((x) => map.menuItem(x), t), null, `…and has no ${t}`);
    await page.keyboard.press('Escape'); await settle();

    // Carried over the cell the column is marked; Escape puts the picture back and writes nothing.
    const start = await m(([i]) => map.pictureOf(i), [one]);
    const wipMid = await centre(cellOf('wip'));
    await page.mouse.move((await mid(one)).x, (await mid(one)).y); await page.mouse.down();
    await page.mouse.move(wipMid.x, wipMid.y, { steps: 10 });
    ok(await cellOf('wip').evaluate((e) => e.classList.contains('fk-target')), 'the column is marked while the picture is over it');
    await page.keyboard.press('Escape'); await page.mouse.up(); await settle();
    same(await m(([i]) => map.pictureOf(i), [one]), start, 'Escape leaves the picture where it was');
    same(await ids('wip'), [], '…and nothing went into the board');
    same(await board.locator('.fk-target').count(), 0, '…and no mark is left');

    // Let go in a cell (WIP, empty): the free picture is a card there, in that column, with no position of its own.
    const wip = cellOf('wip');
    await drag(await mid(one), await centre(wip));
    same(await ids('wip'), [one], 'a free picture let go in the WIP column is a card there');
    same(await m(([i]) => map.pictureOf(i), [one]), null, '…it is no free picture any more');
    const t1 = await topic(one);
    same([t1.title, t1.position, t1.formaFile !== undefined, t1.formaTask?.status], ['![[pic.png|200x100]]', undefined, true, 'wip'], '…the same line, no position, WIP');
    ok(await board.locator(`[data-task="${one}"] img.fk-pimg`).evaluate((e) => e.complete && e.naturalWidth > 0), '…and it is drawn');
    same(await m(() => map.selectedIds()), [one], 'the card is selected');
    await m(() => map.undo()); await settle();
    same(await m(([i]) => map.pictureOf(i)?.position, [one]) !== null, true, 'one undo: a free picture again');
    same(await ids('wip'), [], '…and no card');
    await m(() => map.redo()); await settle();
    same(await ids('wip'), [one], 'redo puts the card back');

    // A picture card moves between columns like any card.
    await drag(await centre(board.locator(`[data-task="${one}"]`)), await centre(cellOf('done')));
    ok((await ids('done')).includes(one), 'the picture card is in Done');
    same((await topic(one)).formaTask?.status, 'done', '…its status is Done');
    same((await topic('board')).formaTask, undefined, 'the board\'s Node got no status');

    // Let go on the middle of a card: the picture becomes that card's child, and the card stays what it was.
    const a = board.locator('[data-task="ka"]');
    const aMid = await centre(a);
    await page.mouse.move((await mid(two)).x, (await mid(two)).y); await page.mouse.down();
    await page.mouse.move(aMid.x, aMid.y, { steps: 10 });
    ok(await a.evaluate((e) => e.classList.contains('fk-onto')), 'the card is marked while the picture is over its middle');
    await page.mouse.up(); await settle();
    same((await topic('ka')).children?.attached?.map((t) => t.id), [two], 'the picture is a child of Card A');
    same((await topic('ka')).formaTask, undefined, '…Card A has no status written and no Progress');
    same(await ids('backlog'), ['ka', 'pc'], '…Card A is still a card of Backlog');
    ok(await board.locator(`[data-task="ka"] [data-sub="${two}"] img.fk-pimg`).evaluate((e) => e.complete && e.naturalWidth > 0), '…and the picture is drawn inside it');
    same(await board.locator('[data-task="ka"] .fk-progress').count(), 0, '…with no Progress badge');
    // Over the picture already inside the card, a second one still goes into the card (a picture takes no picture).
    const three = 'three';
    await m(() => map.addFloating([{ id: 'three', title: '![[pic.png|100x50]]', position: { x: 300, y: 450 }, formaFile: {}, formaKanban: null }]));
    await settle();
    await drag(await mid(three), await centre(board.locator(`[data-task="ka"] [data-sub="${two}"]`)));
    same((await topic('ka')).children?.attached?.map((t) => t.id), [two, three], 'a picture let go on the picture inside Card A is another child of Card A');
    await m(() => map.undo()); await settle();
    await m(() => map.undo()); await settle();
    same(await m(([i]) => map.pictureOf(i) !== null, [two]), true, 'one undo: a free picture again');
    await page.close();
  });

  await part('free file cards desktop', async () => {
    const c = await beginCards(false);
    const { page, m, pdf, vid, xls, gone, rect, mid, settle } = c;
    const pic = (id) => m(([i]) => map.pictureOf(i), [id]);
    const card = async (id) => (await m(() => map.freePictures())).find((f) => f.id === id);
    const drag = async (from, to, steps = 8) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps });
      await page.mouse.up();
      await settle();
    };

    // Drawn as the card of a note: icon, name, type and size, at the default card size, with the line holding no size.
    same((await card(pdf)).card, { icon: '📄', name: 'Report.pdf', detail: 'PDF · 2 KB', play: null }, 'a PDF is a card');
    // (these bytes are no real video: it is drawn dark with its name and a ▶; a real one is checked below, "free video in place")
    same((await card(vid)).card, null, 'a video is not a small file card');
    ok(!!(await m(([i]) => map.videoOf(i), [vid]))?.play, '…it shows a ▶');
    same((await card(xls)).card, { icon: '📎', name: 'budget.xlsx', detail: 'XLSX · 900 B', play: null }, 'any other file is a card');
    const r0 = await rect(pdf);
    near(ok, r0.w, 260, 'drawn at the card width'); near(ok, r0.h, 64, '…and height');
    same((await pic(pdf)).title, '![[Report.pdf]]', 'its line has no size');
    same((await card(gone)).missing, 'Missing: nope.pdf', 'a file the vault lacks is the gray "Missing" card');

    if (process.env.SMOKE_FREE_CARDS_SHOT) { await m(([v]) => map.selectIds([v]), [vid]); await settle(); await page.screenshot({ path: process.env.SMOKE_FREE_CARDS_SHOT }); await m(() => map.selectIds([])); await settle(); }

    // A click selects it (a PDF has no handles: its size is fixed) and opens nothing; a drag moves it, one undo.
    const v0 = await m(() => map.viewport());
    const p1 = await mid(pdf);
    await page.mouse.click(p1.x, p1.y); await settle();
    same(await m(() => map.selectedIds()), [pdf], 'a click selects the card');
    same(await m(() => map.vaultLinks()), [], '…and does not open the file');
    same(await m(([i]) => map.handleOf(i, 'se'), [pdf]), null, 'a PDF card has no resize handles');
    same(await m(() => map.viewport()), v0, 'selecting does not move the map');
    const start = await pic(pdf);
    await drag(p1, { x: p1.x + 80, y: p1.y + 40 });
    const moved = await pic(pdf);
    near(ok, moved.position.x - start.position.x, 80, 'dragged right by the pointer'); near(ok, moved.position.y - start.position.y, 40, '…and down');
    same(moved.title, start.title, 'the line is the same');
    await m(() => map.undo()); await settle();
    same(await pic(pdf), start, 'one undo puts it back');

    // A double click opens a PDF or other file in Obsidian (not the full-screen picture view); the card stays selected.
    const p2 = await mid(pdf);
    await page.mouse.dblclick(p2.x, p2.y); await settle();
    same(await m(() => map.vaultLinks()), ['Report.pdf'], 'a double click on a PDF card opens the file');
    same(await m(() => map.pictureView()), null, '…not the picture view');
    same(await m(() => map.selectedIds()), [pdf], '…and the card stays selected');
    const px = await mid(xls);
    await page.mouse.dblclick(px.x, px.y); await settle();
    same((await m(() => map.vaultLinks())).at(-1), 'budget.xlsx', 'a double click on another file opens it too');

    // Right-click: the picture's menu with Open in Obsidian, and no Reset size for a card that cannot be resized.
    await page.mouse.move(p2.x, p2.y, { steps: 2 });
    await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [p2.x, p2.y]);
    same((await m(() => map.menu())).map((i) => (i === '---' ? i : i.title)), ['Cut', 'Copy', 'Duplicate', '---', 'Delete', '---', 'Connect to…', 'Boundary', '---', 'Open in Obsidian', 'Put into note box'], "a PDF card's menu: no Reset size, no Status, but it can go into a note");
    await m(() => map.pick(['Open in Obsidian'])); await settle();
    same((await m(() => map.vaultLinks())).at(-1), 'Report.pdf', '…Open in Obsidian opens the file');

    // Text pasted with a card selected goes where it goes on empty space: a note, never a child of the card.
    await m(([a]) => map.selectIds([a]), [pdf]);
    await m(() => map.setClipboard('some words')); await m(() => map.focus());
    const notesWas = (await m(() => map.noteIds())).length;
    await m(() => map.key('Mod', 'V')); await page.waitForTimeout(300); await settle();
    same((await m(() => map.noteIds())).length, notesWas + 1, 'text pasted with a card selected makes a note');
    same((await pic(pdf)).title, '![[Report.pdf]]', '…and the card is still a card (no child)');
    same((await card(pdf)).card?.name, 'Report.pdf', '…drawn as a card');
    await m(() => map.undo()); await settle();

    // A screen recording copied in Snipping Tool (a file on the clipboard, no text): Ctrl+V on empty space makes a video card.
    await m(() => map.selectIds([]));
    await m(() => map.setClipboardFiles([{ name: 'Screen Recording.mp4', type: 'video/mp4', bytes: [0, 0, 0, 24, 102, 116, 121, 112] }])); await m(() => map.focus());
    const cardsWas = (await m(() => map.freePictures())).length;
    await m(() => map.key('Mod', 'V'));
    for (let i = 0; i < 30 && (await m(() => map.freePictures())).length === cardsWas; i++) await page.waitForTimeout(100);
    await settle();
    const pasted = (await m(() => map.freePictures())).filter((f) => f.title === '![[Screen Recording.mp4]]');
    same(pasted.length, 1, 'a video copied in Snipping Tool, pasted with Ctrl+V on empty space, is a free video');
    ok(!!(pasted[0] && (await m(([i]) => map.videoOf(i), [pasted[0].id]))?.play), '…with a ▶');
    await m(() => map.undo()); await settle();
    same((await m(() => map.freePictures())).length, cardsWas, 'one undo takes it away');
    await m(() => map.setClipboard(''));

    // A video: a double click plays it where it is, 16:9, at its size; the player follows the map; Escape closes it.
    const pv = await mid(vid);
    await page.mouse.dblclick(pv.x, pv.y); await settle();
    let pl = await m(() => map.player());
    ok(pl && pl.kind === 'video', `a double click on a video card opens the player (${JSON.stringify(pl)})`);
    const vr = await rect(vid);
    ok(pl && Math.abs(pl.x - vr.x) < 3 && Math.abs(pl.y - vr.y) < 3 && Math.abs(pl.w - vr.w) < 3, 'the player sits on the card');
    ok(pl && Math.abs((pl.w * 9) / 16 - pl.h) < 2, `…16:9 (${pl?.w} x ${pl?.h})`);
    await m(() => map.look(-60, -150, 1)); await settle();
    pl = await m(() => map.player());
    const vr2 = await rect(vid);
    ok(pl && Math.abs(pl.x - vr2.x) < 3 && Math.abs(pl.y - vr2.y) < 3, 'the map moved and the player stayed on its card');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.player()), null, 'Escape closes the player');
    same(await m(() => map.mediaElements()), 0, '…and nothing is left playing');

    // A video can be resized by its corner: it keeps its shape.
    await m(([v]) => map.selectIds([v]), [vid]); await settle();
    const se = await m(([i]) => map.handleOf(i, 'se'), [vid]);
    ok(se !== null, 'a video card has corner handles');
    const startV = await pic(vid);
    await drag(se, { x: se.x + 260, y: se.y }, 6);
    same((await pic(vid)).title, '![[clip.mp4|560x315]]', 'dragging the corner 260 wider makes the video 560 x 315');
    same((await pic(vid)).position, startV.position, '…its top-left corner stays');
    near(ok, (await rect(vid)).w, 560, 'drawn 560 wide');
    await m(() => map.undo()); await settle();
    same(await pic(vid), startV, 'one undo takes the size back');
    const se2 = await m(([i]) => map.handleOf(i, 'se'), [vid]);
    await drag(se2, { x: se2.x - 400, y: se2.y }, 6);
    same((await pic(vid)).title, '![[clip.mp4|120x68]]', 'dragged far smaller it stops at 120 wide');
    await m(() => map.undo()); await settle();

    // Reset size of a resized video card; saving and reopening keeps the cards.
    await drag(se2, { x: se2.x + 100, y: se2.y }, 4);
    const pm = await mid(vid);
    await page.mouse.move(pm.x, pm.y, { steps: 2 });
    await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [pm.x, pm.y]);
    await m(() => map.pick(['Reset size'])); await settle();
    same((await pic(vid)).title, '![[clip.mp4|300x169]]', 'Reset size gives the default video size again');
    await m(() => map.timeOpen()); await settle();
    same((await card(pdf)).card?.name, 'Report.pdf', 'reopened, the cards are there');
    await page.close();
  });

  await part('free file cards phone', async () => {
    const c = await beginCards(true);
    const { page, m, pdf, vid, rect, mid, settle } = c;
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };

    // A tap selects a card (nothing opens); the second tap opens a PDF in Obsidian.
    await tap(await mid(pdf));
    same(await m(() => map.selectedIds()), [pdf], 'phone: a tap selects the PDF card');
    same(await m(() => map.vaultLinks()), [], 'phone: …and opens nothing');
    same(await m(([i]) => map.handleOf(i, 'e'), [pdf]), null, 'phone: a PDF card has no round handle');
    await tap(await mid(pdf));
    same(await m(() => map.vaultLinks()), ['Report.pdf'], 'phone: a second tap opens the file');

    // A video card: a round handle with a 44 px touch area, and the second tap plays it.
    await tap(await mid(vid));
    const h = await m(([i]) => map.handleOf(i, 'e'), [vid]);
    ok(h !== null && h.w >= 43, `phone: a video card has a round handle with a 44 px touch area (${h?.w})`);
    await tap(await mid(vid));
    const pl = await m(() => map.player());
    ok(pl && pl.kind === 'video', 'phone: a second tap plays the video over its card');
    const r = await rect(vid);
    ok(pl && Math.abs(pl.x - r.x) < 3 && Math.abs(pl.w - r.w) < 3, 'phone: …on the card');
    await page.close();
  });

  // A free video looks like a picture: its first frame with a ▶, and it plays where it is, at the same size, with no × button.
  // (A real VP8 file, 640x360, one plain red frame: the headless browser has no H.264.)
  const beginVideo = async (mobile, init) => {
    const ctx = await open(mobile, init);
    const { page, m } = ctx;
    await m((b64) => map.vaultPut('Attachments/film.webm', [...atob(b64)].map((c) => c.charCodeAt(0))), WEBM);
    // (the second line is what a resized video card of before wrote: a card's shape)
    const [vid, old] = await m(() => map.addPictures([
      { file: 'film.webm', x: 300, y: 80 },
      { file: 'film.webm', w: 520, h: 128, x: 300, y: 320 },
    ]));
    await m(([x, y]) => map.look(x, y, 1), mobile ? [250, -100] : [-100, -200]);
    const settle = () => page.waitForTimeout(450);
    await page.waitForFunction(([i, j]) => map.videoOf(i)?.frame && map.videoOf(j)?.frame, [vid, old], { timeout: 8000 }).catch(() => undefined);
    await settle();
    const video = (id) => m(([i]) => map.videoOf(i), [id]);
    return { ...ctx, vid, old, video, settle };
  };
  /** The colour in the middle of the picture at [url] (a frame). */
  const colourOf = (m, url) => m((u) => new Promise((done) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); done([...x.getImageData(img.width / 2, img.height / 2, 1, 1).data.slice(0, 3)]); };
    img.onerror = () => done(null);
    img.src = u;
  }), url);
  const red = (rgb) => !!rgb && rgb[0] > 150 && rgb[1] < 110 && rgb[2] < 110;

  await part('free video in place (desktop)', async () => {
    const c = await beginVideo(false);
    const { page, m, vid, old, video, settle } = c;
    let v = await video(vid);
    ok(v !== null && !v.card, `a free video is not a small file card (${JSON.stringify(v && { ...v, frame: v.frame.slice(0, 30) })})`);
    near(ok, v.w, 300, 'as wide as a new picture'); near(ok, v.h, 169, "…in the video's own shape (16:9)");
    ok(red(await colourOf(m, v.frame)), 'it shows its first frame');
    ok(v.play !== null && v.play.w >= 40, 'with a ▶ to press');
    const was = await video(old);
    near(ok, was.w, 520, 'a video card resized before keeps its width'); near(ok, was.h, 293, "…and takes the video's shape");
    if (process.env.SHOT) { await m(([v]) => map.selectIds([v]), [vid]); await settle(); await page.screenshot({ path: process.env.SHOT + 'rest.png' }); await page.mouse.click(v.play.x, v.play.y); await settle(); await page.screenshot({ path: process.env.SHOT + 'play.png' }); await page.keyboard.press('Escape'); await m(() => map.selectIds([])); await settle(); }

    // A click beside the ▶ only selects; the ▶ plays it in place: the same rectangle, no × button.
    await page.mouse.click(v.x + 30, v.y + 20); await settle();
    same([await m(() => map.selectedIds()), await m(() => map.player())], [[vid], null], 'a click on the frame selects the video and plays nothing');
    await m(() => map.selectIds([])); await settle();
    v = await video(vid);
    await page.mouse.click(v.play.x, v.play.y); await settle();
    let pl = await m(() => map.player());
    ok(pl && pl.kind === 'video', `a click on ▶ plays it (${JSON.stringify(pl && { ...pl, src: '' })})`);
    ok(pl && Math.abs(pl.x - v.x) < 2 && Math.abs(pl.y - v.y) < 2 && Math.abs(pl.w - v.w) < 2 && Math.abs(pl.h - v.h) < 2, `…in place, at the same size (${pl?.w} x ${pl?.h} on ${v.w} x ${v.h})`);
    same(await m(() => map.playerCloses()), false, '…with no × button');
    same(await m(() => map.selectedIds()), [vid], '…and the video is selected');
    // The map moved and zoomed: the player stays on the video, at its size.
    await m(() => map.look(-60, -150, 0.5)); await settle();
    pl = await m(() => map.player()); v = await video(vid);
    ok(pl && Math.abs(pl.x - v.x) < 2 && Math.abs(pl.w - v.w) < 2 && Math.abs(pl.h - v.h) < 2, `zoomed out, the player is the video's size (${pl?.w} x ${pl?.h} on ${v.w} x ${v.h})`);
    await page.keyboard.press('Escape'); await settle();
    same([await m(() => map.player()), await m(() => map.mediaElements())], [null, 0], 'Escape stops it; the frame is back');
    await m(() => map.look(-100, -200, 1)); await settle();

    // A double click anywhere on it plays it too, and a press elsewhere stops it.
    v = await video(vid);
    await m(() => map.selectIds([])); await settle();
    await page.mouse.dblclick(v.x + 30, v.y + 20); await settle();
    ok((await m(() => map.player()))?.kind === 'video', 'a double click plays it');
    await page.mouse.click(v.x - 80, v.y - 30); await settle();
    same(await m(() => map.player()), null, 'a press elsewhere stops it');

    // Its corners resize it, in the video's own shape.
    await m(([i]) => map.selectIds([i]), [vid]); await settle();
    const se = await m(([i]) => map.handleOf(i, 'se'), [vid]);
    ok(se !== null, 'a video has corner handles');
    await page.mouse.move(se.x, se.y); await page.mouse.down(); await page.mouse.move(se.x + 100, se.y, { steps: 6 }); await page.mouse.up(); await settle();
    same((await m(([i]) => map.pictureOf(i), [vid])).title, '![[film.webm|400x225]]', 'dragged 100 wider: 400 x 225');
    v = await video(vid);
    near(ok, v.w, 400, 'drawn 400 wide'); ok(!!v.frame, 'still with its frame');
    same(await m(([i]) => map.handleOf(i, 'left'), [vid]), null, 'a video is not cropped');
    await page.close();
  });

  await part('free video in place (phone)', async () => {
    const c = await beginVideo(true);
    const { page, m, vid, video, settle } = c;
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    let v = await video(vid);
    ok(v !== null && !v.card && !!v.frame, 'phone: the first frame shows');
    await tap(v.play);
    same([await m(() => map.selectedIds()), await m(() => map.player())], [[vid], null], 'phone: the first tap selects the video, even on ▶');
    v = await video(vid);
    await tap(v.play);
    const pl = await m(() => map.player());
    ok(pl && pl.kind === 'video', 'phone: the second tap plays it');
    ok(pl && Math.abs(pl.x - v.x) < 2 && Math.abs(pl.y - v.y) < 2 && Math.abs(pl.w - v.w) < 2 && Math.abs(pl.h - v.h) < 2, `phone: …in place (${pl?.w} x ${pl?.h} on ${v.w} x ${v.h})`);
    same(await m(() => map.playerCloses()), false, 'phone: …with no × button');
    await page.close();
  });

  // A video in a note box or among the words of a Node's title looks and plays like the free one: its first frame with a
  // ▶, played in place at the same size.
  const noteVideos = async (mobile) => {
    const ctx = await open(mobile);
    const { page, m } = ctx;
    const settle = () => page.waitForTimeout(450);
    await m((b64) => map.vaultPut('Attachments/film.webm', [...atob(b64)].map((c) => c.charCodeAt(0))), WEBM);
    const [note] = await m(() => map.addNotes([{ text: 'Trip\n![[film.webm]]\nafter', x: 300, y: 80 }]));
    await m(() => map.graft('a', { id: 'vt', title: 'clip ![[film.webm]]' }));
    await m(() => map.select([]));
    const video = (id) => m(([i]) => map.shownVideo(i), [id]);
    const show = async (what) => {
      if (what === 'note') await m(([x, y]) => map.look(x, y, 1), mobile ? [250, -100] : [-100, -200]);
      else await m(() => map.lookAt('clip ![[film.webm]]', 1));
      await page.waitForFunction((i) => map.shownVideo(i)?.frame, what === 'note' ? note : 'vt', { timeout: 8000 }).catch(() => undefined);
      await settle();
      return video(what === 'note' ? note : 'vt');
    };
    return { ...ctx, note, video, show, settle };
  };
  const inPlaceOf = (pl, v) => !!pl && !!v && Math.abs(pl.x - v.x) < 2 && Math.abs(pl.y - v.y) < 2 && Math.abs(pl.w - v.w) < 2 && Math.abs(pl.h - v.h) < 2;

  await part('free video look in a note box and a Node (desktop)', async () => {
    const { page, m, note, show, settle } = await noteVideos(false);
    let v = await show('note');
    ok(v !== null && (await m(([i]) => map.cards(i), [note])).length === 0, 'a video in a note box is not a small file card');
    near(ok, v?.w, 300, 'as wide as a new picture'); near(ok, v?.h, 169, "…in the video's own shape");
    ok(!!v && v.inside && red(await colourOf(m, v.frame)), 'it shows its first frame, inside the note box');
    ok(v?.play && v.play.w >= 40, 'with a ▶ to press');
    await page.mouse.click(v.play.x, v.play.y); await settle();
    let pl = await m(() => map.player());
    ok(pl?.kind === 'video' && inPlaceOf(pl, v), `▶ in a note box plays it in place (${pl?.w} x ${pl?.h} on ${v.w} x ${v.h})`);
    same([await m(() => map.playerCloses()), await m(() => map.editing())], [false, null], '…with no × button, and the note is not typed in');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.player()), null, 'Escape stops it');
    v = await show('note');
    await page.mouse.click(v.x + 20, v.y + 20); await settle();
    same(await m(() => map.player()), null, 'a press beside the ▶ plays nothing');
    // Typed in, a press on the video picks it, as any attachment.
    const film = () => m(() => { const el = document.querySelector('.fn-editor .fn-video'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, picked: !!el.closest('.ProseMirror-selectednode') }; });
    const at = await film();
    if (at) { await page.mouse.click(at.x, at.y); await settle(); }
    same((await film())?.picked, true, 'typed in, a press on the video picks it');
    await page.keyboard.press('Escape'); await settle();
    await page.keyboard.press('Escape'); await m(() => map.select([])); await settle();

    v = await show('vt');
    ok(v !== null && v.inside && !!v.frame && !!v.play, 'a video among the words of a Node shows its frame, inside the Node');
    near(ok, v?.w / v?.h, 16 / 9, "…in the video's shape");
    await page.mouse.click(v.x + 8, v.y + 8); await settle();
    same([await m(() => map.selectedIds()), await m(() => map.player())], [['vt'], null], 'a click on the frame selects the Node and plays nothing');
    await m(() => map.select([])); await settle();
    v = await show('vt');
    await page.mouse.click(v.play.x, v.play.y); await settle();
    pl = await m(() => map.player());
    ok(pl?.kind === 'video' && inPlaceOf(pl, v), `▶ in a Node plays it in place (${pl?.w} x ${pl?.h} on ${v.w} x ${v.h})`);
    same([await m(() => map.playerCloses()), await m(() => map.selectedIds())], [false, ['vt']], '…with no ×, and the Node selected');
    // The map zoomed: the player stays on the video, at its size.
    await m(() => map.lookAt('clip ![[film.webm]]', 0.6)); await settle();
    const small = await m(() => map.shownVideo('vt'));
    ok(inPlaceOf(await m(() => map.player()), small), 'zoomed, the player is still the video\'s size');
    await page.keyboard.press('Escape'); await settle();
    // Typed in, the frame stays shown, without a ▶ (a press there picks it).
    await m(() => map.lookAt('clip ![[film.webm]]', 1)); await m(() => map.focus()); await page.keyboard.press('F2'); await settle();
    const typed = await m(() => { const el = document.querySelector('.fn-editor .fn-video'); const b = el?.querySelector('[data-video-play]'); return el ? { frame: !!el.dataset.poster, play: !!b && b.getBoundingClientRect().width > 0 } : null; });
    same(typed, { frame: true, play: false }, 'while typing the frame shows, and no ▶');
    await page.close();
  });

  await part('free video look in a note box and a Node (phone)', async () => {
    const { page, m, note, show, video, settle } = await noteVideos(true);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    let v = await show('vt');
    ok(!!v?.frame && v.inside, 'phone: the video in a Node shows its frame');
    await tap(v.play);
    same([await m(() => map.selectedIds()), await m(() => map.player())], [['vt'], null], 'phone: the first tap selects the Node');
    v = await show('vt');
    await tap(v.play);
    ok(inPlaceOf(await m(() => map.player()), v), 'phone: the second tap plays it in place');
    await page.keyboard.press('Escape'); await m(() => map.select([])); await settle();
    // Typed in (a double tap), a tap picks the video: "Show link" shows, and there is no ▶ under it to cover.
    v = await show('vt');
    await page.touchscreen.tap(v.x + 12, v.y + 12); await page.waitForTimeout(60); await page.touchscreen.tap(v.x + 12, v.y + 12); await settle();
    const film = () => m(() => { const el = document.querySelector('.fn-editor .fn-video'), b = document.querySelector('.fn-source-open'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, button: !!b && b.getBoundingClientRect().width > 0, play: el.querySelector('[data-video-play]').getBoundingClientRect().width > 0 }; });
    const at = await film();
    if (at) await tap(at);
    const picked = await film();
    same(picked && [picked.button, picked.play], [true, false], 'phone: typed in, a tap on the video shows "Show link", and no ▶');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + 'link.png' });
    await page.keyboard.press('Escape'); await m(() => map.select([])); await settle();

    v = await show('note');
    ok(!!v?.frame && !!v.play, 'phone: the video in a note box shows its frame and ▶');
    await tap(v.play);
    ok(inPlaceOf(await m(() => map.player()), v), 'phone: ▶ in a note box plays it in place');
    await page.keyboard.press('Escape'); await settle();
    // The note's page (a tap beside the ▶ selects the box, another opens it): the same frame, and it plays there at its size.
    v = await video(note);
    await tap({ x: v.x + 12, y: v.y + 12 });
    v = await video(note);
    await tap({ x: v.x + 12, y: v.y + 12 });
    const onPage = await video('page');
    ok(!!onPage?.frame && !!onPage.play, 'phone: the note page shows the frame and ▶');
    await tap(onPage.play);
    const media = await m(() => { const el = document.querySelector('[data-note-page] video'); if (!el) return null; const r = el.getBoundingClientRect(); return { w: r.width, h: r.height }; });
    ok(!!media && Math.abs(media.w - onPage.w) < 2 && Math.abs(media.h - onPage.h) < 2, `phone: it plays in the page at the same size (${media?.w} x ${media?.h} on ${onPage.w} x ${onPage.h})`);
    await page.close();
  });

  // The same file under two link texts (its name, and its path): both take its shape.
  await part('free video in place: two links to one file', async () => {
    const TALL = 'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAALhEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggEfTbuMU6uEHFO7a1OsggLL7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjAuMTYuMTAwV0GNTGF2ZjYwLjE2LjEwMESJiECPQAAAAAAAFlSua8KuAQAAAAAAADnXgQFzxYg5ph65yW2D75yBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhAvrwgDgirCBtLqCAUCagQISVMNn/HNzoGPAgGfImkWjh0VOQ09ERVJEh41MYXZmNjAuMTYuMTAwc3PWY8CLY8WIOaYeucltg+9nyKFFo4dFTkNPREVSRIeUTGF2YzYwLjMxLjEwMiBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAxLjAwMDAwMDAwMAAfQ7Z1QSXngQCjQKOBAACA0A8AnQEqtABAAQBHCIWFiIWEiAICAnWqA/gD+gIGtqT3BoFkn2vbmyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eyc4eycuAP7wRd//jmTcwxP+Obf/Uav1QG//qDwAo52BAMgAsQIAARAQABgAGFgv9AAIgCVjGpFkPu8AAKOdgQGQALECAAEQEAAYABhYL/QACIAlYxqRZD7vAACjnYECWACxAgABEBAAGAAYWC/0AAiAJWMakWQ+7wAAo52BAyAAsQIAARAQABgAGFgv9AAIgCVjGpFkPu8AABxTu2uRu4+zgQC3iveBAfGCAaDwgQM=';
    const { page, m } = await open(false);
    await m((b64) => map.vaultPut('Attachments/tall.webm', [...atob(b64)].map((c) => c.charCodeAt(0))), TALL);
    const ids = await m(() => map.addPictures([{ file: 'tall.webm', x: 300, y: 80 }, { file: 'Attachments/tall.webm', x: 500, y: 80 }]));
    await m(() => map.look(-100, -200, 1));
    await page.waitForFunction((v) => v.every((i) => map.videoOf(i)?.frame), ids, { timeout: 8000 }).catch(() => undefined);
    await page.waitForTimeout(450);
    const sizes = await m((v) => v.map((i) => { const r = map.videoOf(i); return [Math.round(r.w), Math.round(r.h)]; }), ids);
    same(sizes, [[180, 320], [180, 320]], 'a portrait video stands upright under either link');
    // …and in two note boxes, each asking while the file is still being read.
    await m((b64) => map.vaultPut('Attachments/up.webm', [...atob(b64)].map((c) => c.charCodeAt(0))), TALL);
    const boxes = await m(() => map.addNotes([{ text: 'One\n![[up.webm]]', x: 300, y: 500 }, { text: 'Two\n![[Attachments/up.webm]]', x: 700, y: 500 }]));
    await page.waitForFunction((v) => v.every((i) => map.shownVideo(i)?.frame), boxes, { timeout: 8000 }).catch(() => undefined);
    await page.waitForTimeout(450);
    const inBoxes = await m((v) => v.map((i) => { const r = map.shownVideo(i); return r && [Math.round(r.w), Math.round(r.h)]; }), boxes);
    same(inBoxes, [[180, 320], [180, 320]], '…and in note boxes too');
    await page.close();
  });

  // A frame the app will not let the page read from the file's own address (another origin) is read from the file's bytes.
  await part('free video in place: a protected frame', async () => {
    const c = await beginVideo(false, () => {
      const real = HTMLCanvasElement.prototype.toDataURL;
      let refused = 0;
      HTMLCanvasElement.prototype.toDataURL = function (...a) {
        if (refused++ === 0) throw new DOMException('tainted', 'SecurityError');
        return real.apply(this, a);
      };
    });
    const v = await c.video(c.vid);
    ok(red(await colourOf(c.m, v?.frame ?? '')), 'the frame shows all the same');
    await c.page.close();
  });

  // The browser now and then says it has sought and then draws nothing: that blank picture must not be kept as the frame.
  await part('free video in place: a blank first draw', async () => {
    const c = await beginVideo(false, () => {
      const real = CanvasRenderingContext2D.prototype.drawImage;
      let blank = 0;
      CanvasRenderingContext2D.prototype.drawImage = function (...a) {
        if (a[0] instanceof HTMLVideoElement && blank++ === 0) return undefined;
        return real.apply(this, a);
      };
    });
    const v = await c.video(c.vid);
    ok(red(await colourOf(c.m, v?.frame ?? '')), 'the frame is drawn again, not kept black');
    await c.page.close();
  });

  // Getting a file out to other apps: a file card's menu has Copy file (Windows), Show in folder and Open in default app on a
  // desktop and Share on a phone. The page's Electron (require) and share are stand-ins that write down what they were asked.
  const desktopApp = () => {
    window.__out = [];
    window.require = (n) => (n === 'os' ? { platform: () => 'win32' }
      : n === 'child_process' ? { execFile: (f, a, o, done) => { window.__out.push(['copy', f, o.env.FORMA_COPY_FILE, a.includes('-STA')]); done(null); } }
      : n === 'electron' ? { shell: { showItemInFolder: (p) => window.__out.push(['show', p]), openPath: async (p) => { window.__out.push(['open', p]); return ''; } } }
      : undefined);
  };
  await part('free file cards out to other apps (desktop)', async () => {
    const c = await beginCards(false, desktopApp);
    const { page, m, vid, mid, settle } = c;
    const rightClick = async (id) => {
      const p = await mid(id);
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
      return (await m(() => map.menu())).filter((i) => i !== '---').map((i) => i.title);
    };
    const out = () => m(() => window.__out);
    const titles = await rightClick(vid);
    same(titles.slice(titles.indexOf('Open in Obsidian'), titles.indexOf('Open in Obsidian') + 4), ['Open in Obsidian', 'Copy file', 'Show in folder', 'Open in default app'], 'a video card: the three items after Open in Obsidian');
    await m(() => map.pick(['Copy file'])); await settle();
    same(await out(), [['copy', 'powershell.exe', '\\vault\\Attachments\\clip.mp4', true]], 'Copy file runs PowerShell (single-threaded) with the file\'s full path, Windows slashes');
    ok((await m(() => map.notices())).includes('Forma: file copied.'), 'and says it copied');
    await rightClick(vid);
    await m(() => map.pick(['Show in folder'])); await settle();
    await rightClick(vid);
    await m(() => map.pick(['Open in default app'])); await settle();
    same((await out()).slice(1), [['show', '/vault/Attachments/clip.mp4'], ['open', '/vault/Attachments/clip.mp4']], 'Show in folder and Open in default app ask the system');
    await page.close();
  });

  await part('picture has no file items; no Electron means none (desktop)', async () => {
    const c = await begin(false);
    const { page, m, one, mid } = c;
    const p = await mid(one);
    await page.mouse.move(p.x, p.y, { steps: 2 });
    await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
    const t = (await m(() => map.menu())).map((i) => i.title);
    ok(!t.includes('Copy file') && !t.includes('Show in folder') && !t.includes('Share'), 'a picture has none of the file items');
    await page.close();
    const d = await beginCards(false);
    const q = await d.mid(d.vid);
    await d.page.mouse.move(q.x, q.y, { steps: 2 });
    await d.page.mouse.down({ button: 'right' }); await d.page.mouse.up({ button: 'right' });
    await d.m(([x, y]) => map.contextMenu(x, y), [q.x, q.y]);
    const u = (await d.m(() => map.menu())).map((i) => i.title);
    ok(!u.includes('Copy file') && !u.includes('Show in folder') && !u.includes('Open in default app'), 'a page with no Electron has no file items');
    await d.page.close();
  });

  await part('free file cards share (phone)', async () => {
    const withShare = () => { window.__out = []; navigator.share = async (d) => { window.__out.push(['share', d.files[0].name, d.files[0].type, d.files[0].size]); }; };
    const c = await beginCards(true, withShare);
    const { page, m, vid, mid, settle } = c;
    await page.touchscreen.tap((await mid(vid)).x, (await mid(vid)).y); await settle();
    await m((l) => map.clickButton(l), '⋮'); await page.waitForTimeout(50); await settle();
    const items = (await m(() => map.menu())).map((i) => i.title ?? i);
    same(items, ['Duplicate', 'Open in Obsidian', 'Share', 'Reset size', 'Put into note box', 'Connect to…', 'Boundary', 'Multi-select'], 'phone: ⋮ on a video card has Share');
    await m(() => map.pick(['Share'])); await settle();
    same(await m(() => window.__out), [['share', 'clip.mp4', 'video/mp4', 3 * 1024 * 1024]], 'Share hands the file to the share sheet');
    await page.close();
    // A phone that cannot share says so and opens the file in Obsidian.
    const none = await beginCards(true, () => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
    await none.page.touchscreen.tap((await none.mid(none.vid)).x, (await none.mid(none.vid)).y); await none.settle();
    await none.m((l) => map.clickButton(l), '⋮'); await none.page.waitForTimeout(50); await none.settle();
    await none.m(() => map.pick(['Share'])); await none.settle();
    ok((await none.m(() => map.notices())).some((n) => n.includes('cannot share')), 'a phone with no share says so (and opens the file in Obsidian)');
    await none.page.close();
  });

  // A picture written among the words of a Node's title (text![[pic.png|200x100]]) is drawn as a picture under the words
  // when the Node is not being typed in; the symbols show only while typing.
  await part('pictures among the words of a Node title (desktop)', async () => {
    const ctx = await open(false);
    const { page, m } = ctx;
    await m((png) => { map.vaultPut('Attachments/pic.png', png); }, [...makePng(200, 100, [200, 70, 70])]);
    await m(() => map.addFloating([{ id: 'mixed', title: 'i cant edit the table in the node![[pic.png|200x100]]', position: { x: 300, y: 100 } }]));
    await m(() => map.look(-100, -50, 1));
    await page.waitForTimeout(450);
    const shown = () => m(() => [...document.querySelectorAll('img[data-forma="title-picture"]')].map((i) => ({ href: i.getAttribute('src'), w: i.offsetWidth, h: i.offsetHeight })));
    const pics = await shown();
    same(pics.length, 1, 'the picture in the title is drawn');
    same([pics[0].w, pics[0].h], [200, 100], '…at the size in its line');
    ok(!(await m(() => [...document.querySelectorAll('svg text, .fn-title')].some((t) => t.textContent.includes('![[')))), 'no symbols are drawn');
    const at = await m(() => map.point('i cant edit the table in the node![[pic.png|200x100]]'));
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(450);
    same((await shown()).length, 1, 'selected, the picture is still there');
    await page.keyboard.press('F2');
    await page.waitForTimeout(450);
    same((await shown()).length, 0, 'typed in: the symbols show instead of the picture');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(450);
    same((await shown()).length, 1, 'after Escape the picture is back');

    // Ctrl+C on the Node: the words go as text without the symbols, and as HTML with the picture inside (for Word, WeChat).
    await m(() => map.setClipboard(''));
    await m(() => map.focus());
    await m(() => map.key('Mod', 'C')); await page.waitForTimeout(450);
    same(await m(() => map.clipboard()), 'i cant edit the table in the node', 'the copy\'s text is the words, no ![[...]]');
    const copiedHtml = (await m(() => map.clipboardHtml())).replace(/ data-forma-text="[^"]*"/, '');
    ok(/<img src="data:image\/png;base64,[A-Za-z0-9+/=]{20,}"[^>]*width="200" height="100"/.test(copiedHtml), 'the copy\'s HTML holds the picture as a data address at its size');
    ok(copiedHtml.indexOf('i cant edit the table in the node') < copiedHtml.indexOf('<img'), '…after the words');
    ok(!copiedHtml.includes('![['), '…and no symbols');
    same(await m(() => map.copiedImage()), null, 'words and a picture together: no PNG beside it');
    // Forma\'s own paste still makes the Node, picture and all.
    await page.mouse.click(1100, 60); await page.waitForTimeout(450);
    await m(() => map.key('Mod', 'V')); await page.waitForTimeout(450);
    same((await m(() => map.tree())).split('![[pic.png|200x100]]').length - 1, 2, 'pasting in Forma gives the whole Node again');

    // Copy picture: right-click on the picture alone copies it; the Node around it is not copied.
    const rightClick = async (x, y) => {
      await page.mouse.move(x, y, { steps: 2 });
      await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
      await m(([a, b]) => map.contextMenu(a, b), [x, y]);
      await page.waitForTimeout(450);
    };
    const titles = async () => (await m(() => map.menu())).map((i) => (i === '---' ? i : i.title));
    const box = await page.evaluate(() => { const r = document.querySelector('img[data-forma="title-picture"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await m(() => map.setClipboard(''));
    await rightClick(box.x, box.y);
    ok((await titles()).includes('Copy picture'), 'right-click on the picture in a Node offers Copy picture');
    await m(() => map.pick(['Copy picture'])); await page.waitForTimeout(450);
    same((await m(() => map.copiedImage()))?.type, 'image/png', 'Copy picture puts the picture on the clipboard');
    ok(((await m(() => map.copiedImage()))?.bytes ?? 0) > 50, '…the PNG, not empty');
    same(await m(() => map.clipboard()), '', '…and only the picture: no Node text');
    // The words are the first row; the picture is stacked under them.
    const words = await page.evaluate(() => { const r = document.querySelector('img[data-forma="title-picture"]').getBoundingClientRect(); return { x: r.x + 10, y: r.y - 10 }; });
    await rightClick(words.x, words.y);
    ok(!(await titles()).includes('Copy picture'), 'right-click on the words of the same Node: no Copy picture');

    // A note box: the picture under the pointer.
    await m((png) => { map.vaultPut('Attachments/other.png', png); }, [...makePng(120, 60, [70, 70, 200])]);
    const [note] = await m(() => map.addNotes([{ text: 'Words\n![[pic.png|200x100]]\n![[other.png|120x60]]\n![[gone.png|50x50]]', x: 900, y: 100 }]));
    await m(() => map.look(-100, -50, 1));
    await page.waitForTimeout(450);
    const imgAt = (name) => page.evaluate((n) => { const i = [...document.querySelectorAll('img.fn-img')].find((x) => x.dataset.embed === n); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, name);
    const second = await imgAt('other.png');
    ok(second !== null, 'the note box draws its second picture');
    await m(() => map.setClipboard(''));
    await rightClick(second.x, second.y);
    ok((await titles()).includes('Copy picture'), 'right-click on a picture of a note box offers Copy picture');
    await m(() => map.pick(['Copy picture'])); await page.waitForTimeout(450);
    const first = await m(() => map.copiedImageData());
    await m(() => map.setClipboard(''));
    const firstPic = await imgAt('pic.png');
    await rightClick(firstPic.x, firstPic.y);
    await m(() => map.pick(['Copy picture'])); await page.waitForTimeout(450);
    ok(first !== null && (await m(() => map.copiedImageData())) !== first, 'with two pictures in one note, each right-click copies its own');
    await m(() => map.setClipboard('keep'));
    const gone = await imgAt('gone.png');
    ok(gone === null, 'a picture the vault does not have draws as a card, not an image');

    // Typed in: the editor's own right-click menu has it for a picture line.
    await m(([id]) => map.selectIds([id]), [note]);
    await m(() => map.focus());
    await page.keyboard.press('F2'); await page.waitForTimeout(450);
    const inEditor = await page.evaluate(() => { const i = document.querySelector('.fn-editor img.fn-img'); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    ok(inEditor !== null, 'the note being typed in shows its picture');
    await m(() => map.setClipboard('keep'));
    await rightClick(inEditor.x, inEditor.y);
    ok((await titles()).includes('Copy picture'), 'right-click on a picture in the note editor offers Copy picture');
    await m(() => map.pick(['Copy picture'])); await page.waitForTimeout(450);
    same((await m(() => map.copiedImage()))?.type, 'image/png', 'the editor\'s Copy picture puts the picture on the clipboard');
    await page.keyboard.press('Escape'); await page.waitForTimeout(450);
    await m(() => map.setClipboard('keep'));

    // A picture whose file is gone: a notice, and the clipboard stays as it was.
    await m(() => map.addFloating([{ id: 'lost', title: 'lost![[nope.png|80x40]]', position: { x: 300, y: 400 } }]));
    await m(() => map.look(-100, -300, 1));
    await page.waitForTimeout(450);
    const lost = await page.evaluate(() => { const r = document.querySelector('g[data-id="lost"] .fn-missing')?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; });
    ok(lost !== null, 'a missing picture in a Node title draws as a gray card');
    await rightClick(lost.x, lost.y);
    await m(() => map.pick(['Copy picture'])); await page.waitForTimeout(450);
    ok((await m(() => map.notices())).includes('Could not copy the picture'), 'a missing file says so');
    same(await m(() => map.clipboard()), 'keep', '…and the clipboard is left alone');
    await page.close();
  });

  // Resizing the pictures among the words of a Node's title: click a picture, drag a corner; the size is written into the
  // title's ![[pic|WxH]], one undo step; several picked together scale by one ratio; the map does not move.
  await part('resize pictures in Node titles (desktop)', async () => {
    const ctx = await open(false);
    const { page, m } = ctx;
    await m((png) => { map.vaultPut('Attachments/pic.png', png); map.vaultPut('Attachments/pic2.png', png); }, [...makePng(200, 100, [200, 70, 70])]);
    await m(() => map.addFloating([
      { id: 'one', title: 'photo![[pic.png|200x100]]', position: { x: 300, y: 100 } },
      { id: 'two', title: '![[pic.png|200x100]]\nand\n![[pic2.png|120x60]]', position: { x: 300, y: 500 } },
    ]));
    await m(() => map.look(-100, -50, 1));
    const settle = () => page.waitForTimeout(450);
    await settle();
    const drawn = (id) => m(() => map.titlePictures()).then((l) => l.filter((p) => p.id === id));
    const topic = (id) => m(([i]) => map.topicOf(i), [id]);
    const drag = async (from, to, steps = 8) => {
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps });
      await page.mouse.up(); await settle();
    };
    same(await m(() => map.titleHandle('se')), null, 'no handles before a picture is picked');

    // A click on the picture picks it: four corners and a box; the map does not move.
    const v0 = await m(() => map.viewport());
    const [p1] = await drawn('one');
    await page.mouse.click(p1.x, p1.y); await settle();
    for (const g of ['nw', 'ne', 'sw', 'se']) ok(await m(([k]) => map.titleHandle(k), [g]) !== null, `the ${g} corner handle shows`);
    same(await m(() => map.titleHandle('e')), null, 'no round handle with a mouse');
    same(await m(() => map.titleFrames()), 1, 'a box is drawn around the picture');
    same(await m(() => map.viewport()), v0, 'picking does not move the map');

    // Drag the bottom-right corner 50 wider: the shape is kept, the line says so, one undo step puts it back.
    const se = await m(() => map.titleHandle('se'));
    await drag(se, { x: se.x + 50, y: se.y }, 6);
    same((await topic('one')).title, 'photo![[pic.png|250x125]]', 'the corner dragged 50 wider writes 250x125 into the title');
    same((await topic('one')).customWidth, null, '…no wider Node is needed');
    const [after] = await drawn('one');
    same([after.w, after.h], [250, 125], 'drawn at the new size');
    same(await m(() => map.viewport()), v0, 'resizing does not move the map');
    same(await m(() => map.selectedIds()), ['one'], 'the Node stays selected');
    await m(() => map.undo()); await settle();
    same((await topic('one')).title, 'photo![[pic.png|200x100]]', 'one undo brings the old size back');

    // Far beyond the Node's width: the Node grows wider with it (and goes back with the undo).
    const se2 = await m(() => map.titleHandle('se'));
    await drag(se2, { x: se2.x + 250, y: se2.y }, 10);
    same((await topic('one')).title, 'photo![[pic.png|450x225]]', 'dragged far: 450 wide');
    same((await topic('one')).customWidth, 474, '…and the Node is as wide as the picture and its paddings');
    same((await drawn('one'))[0].w, 450, 'drawn at 450, not held to the old width');
    await m(() => map.undo()); await settle();
    same(await topic('one'), { title: 'photo![[pic.png|200x100]]', customWidth: null }, 'one undo takes back the size and the width');

    // Escape in the middle of a drag, and a tap on a handle, write nothing.
    const se3 = await m(() => map.titleHandle('se'));
    await page.mouse.move(se3.x, se3.y); await page.mouse.down();
    await page.mouse.move(se3.x + 60, se3.y, { steps: 5 });
    await page.waitForTimeout(100);
    same((await drawn('one'))[0].w, 260, 'while dragging the picture follows the pointer');
    await page.keyboard.press('Escape'); await page.mouse.up(); await settle();
    same((await topic('one')).title, 'photo![[pic.png|200x100]]', 'Escape puts it back');
    same((await drawn('one'))[0].w, 200, '…also on the screen');
    const se4 = await m(() => map.titleHandle('se'));
    await page.mouse.click(se4.x, se4.y); await settle();
    same((await topic('one')).title, 'photo![[pic.png|200x100]]', 'a tap on a handle changes nothing');

    // The top-left corner pulled outwards, and in a tiny picture the least width.
    const nw = await m(() => map.titleHandle('nw'));
    await drag(nw, { x: nw.x - 50, y: nw.y }, 6);
    same((await topic('one')).title, 'photo![[pic.png|250x125]]', 'the top-left corner pulled 50 outwards: 250x125');
    await m(() => map.undo()); await settle();
    const se5 = await m(() => map.titleHandle('se'));
    await drag(se5, { x: se5.x - 400, y: se5.y }, 8);
    same((await topic('one')).title, 'photo![[pic.png|24x12]]', 'dragged very small: stops at 24 wide');
    await m(() => map.undo()); await settle();

    // Pressing elsewhere lets go of the pick.
    await page.mouse.click(700, 60); await settle();
    same(await m(() => map.titleHandle('se')), null, 'a click elsewhere: no handles');

    // A pick does not outlive its selection: picking, then selecting another Node by key and back, shows no handles.
    await page.mouse.click(p1.x, p1.y); await settle();
    ok(await m(() => map.titleHandle('se')) !== null, 'picked again');
    await m(() => map.selectIds(['two'])); await settle();
    await m(() => map.selectIds(['one'])); await settle();
    same(await m(() => map.titleHandle('se')), null, 'selected again without a click on the picture: no handles');
    await page.mouse.click(700, 60); await settle();

    // Two pictures of one Node, picked together (Ctrl): one dashed box, one ratio, one undo step.
    const [a, b] = await drawn('two');
    await page.mouse.click(a.x, a.y); await settle();
    await page.keyboard.down('Control'); await page.mouse.click(b.x, b.y); await page.keyboard.up('Control'); await settle();
    same(await m(() => map.titleFrames()), 1, 'two picked: one box around both');
    const gse = await m(() => map.titleHandle('se'));
    const before = await topic('two');
    await drag(gse, { x: gse.x + 40, y: gse.y }, 6);
    const t = (await topic('two')).title;
    ok(/^!\[\[pic\.png\|2[0-9]{2}x1[0-9]{2}\]\]\nand\n!\[\[pic2\.png\|1[0-9]{2}x[0-9]{2}\]\]$/.test(t), `both pictures are written, the words kept (${JSON.stringify(t)})`);
    const w1 = Number(/pic\.png\|(\d+)x/.exec(t)[1]), w2 = Number(/pic2\.png\|(\d+)x/.exec(t)[1]);
    ok(Math.abs(w1 / 200 - w2 / 120) < 0.02, `the same ratio for both (${w1}/200 and ${w2}/120)`);
    await m(() => map.undo()); await settle();
    same(await topic('two'), before, 'one undo for both');
    await page.close();
  });

  await part('resize pictures in Node titles (phone)', async () => {
    const ctx = await open(true);
    const { page, m } = ctx;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    await m((png) => { map.vaultPut('Attachments/pic.png', png); }, [...makePng(200, 100, [200, 70, 70])]);
    await m(() => map.addFloating([{ id: 'one', title: 'photo![[pic.png|120x60]]', position: { x: 100, y: 100 } }]));
    await m(() => map.look(-20, -50, 1));
    const settle = () => page.waitForTimeout(450);
    await settle();
    const [p1] = await m(() => map.titlePictures());
    await page.touchscreen.tap(p1.x, p1.y); await settle();
    const h = await m(() => map.titleHandle('e'));
    ok(h !== null && h.w >= 43, `phone: one round handle with a 44 px touch area (${h?.w})`);
    same(await m(() => map.titleHandle('se')), null, 'phone: no corner handles');
    await touch('touchStart', h);
    for (let i = 1; i <= 6; i++) { await touch('touchMove', { x: h.x + (40 * i) / 6, y: h.y }); await page.waitForTimeout(16); }
    await touch('touchEnd'); await settle();
    same((await m(() => map.topicOf('one'))).title, 'photo![[pic.png|160x80]]', 'phone: a finger drag 40 wider writes 160x80');
    await m(() => map.undo()); await settle();
    same((await m(() => map.topicOf('one'))).title, 'photo![[pic.png|120x60]]', 'phone: one undo');
    await page.close();
  });
}
