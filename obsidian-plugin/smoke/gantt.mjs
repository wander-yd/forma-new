// A branch shown as a Gantt in place (docs/design/planner-levels.md section 7, G1), with real mouse and touch input: turned into one
// and back from the menu, the scales, ‹ › and Today, a drag on the time axis, folding, a row's menu; on a phone a swipe
// sideways moves the time, up and down the map. On a desktop bars are dragged, and drawn on empty rows (G2). Where bars and columns are is worked out in src/gantt/gantt.test.ts.
import { isWebkit } from './engine.mjs';

export async function ganttChecks({ part, open, same, ok }) {
  const at = (time, more = {}) => ({ formaDate: time, ...more });
  const plan = (more = {}) => ({
    id: 'thesis', title: 'Thesis', position: { x: 1700, y: 1000 }, formaKanban: null, ...more,
    children: { attached: [
      { id: 'ch2', title: 'Chapter 2', ...at({ in: '2027-Q3' }) },
      { id: 'ethics', title: 'Ethics form', ...at({ start: '2027-08-09', end: '2027-08-09' }) },
      { id: 'field', title: 'Field work', children: { attached: [
        { id: 'talk', title: 'Interviews', ...at({ start: '2027-08-09', end: '2027-08-20' }) },
        { id: 'read', title: 'Analysis', ...at({ start: '2027-08-23', end: '2027-09-10' }), formaTask: { status: 'done' } },
      ] } },
      { id: 'viva', title: 'Viva', ...at({ start: '2028-02-07', end: '2028-02-07' }) },
      { id: 'write', title: 'Write up' },
    ] },
  });
  const find = (t, id) => (t.id === id ? t : [...(t.children?.attached ?? []), ...(t.children?.detached ?? [])].map((c) => find(c, id)).find(Boolean));
  const session = async (mobile) => {
    const ctx = await open(mobile), { page, m } = ctx;
    page.setDefaultTimeout(2500);
    // Today is Thursday 12 August 2027.
    await m(() => {
      const Real = Date, off = new Real(2027, 7, 12, 10).getTime() - Real.now();
      window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } };
    });
    const gantt = page.locator('[data-local-gantt="thesis"]');
    const settle = () => page.waitForTimeout(450);
    const paper = gantt.locator('.fg-paper'); // (its own box: a group's takes in what its inner svg cuts off)
    const file = async (id) => find(JSON.parse(await m(() => map.current()))[0].rootTopic, id);
    const saved = async (id) => find(JSON.parse(await m(() => map.saved()))[0].rootTopic, id);
    const names = () => gantt.locator('.fg-rowname').evaluateAll((es) => es.map((e) => e.firstChild.textContent));
    const heads = () => gantt.locator('.fg-heads .fg-top').allTextContents();
    const bar = async (id) => { const b = await gantt.locator(`[data-bar="${id}"] .fg-tint`).boundingBox(); return b && { x: b.x, y: b.y, w: b.width, mid: { x: b.x + b.width / 2, y: b.y + b.height / 2 } }; };
    const middle = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    return { ...ctx, gantt, paper, settle, file, saved, names, heads, bar, middle };
  };
  const words = (menu) => (menu ?? []).filter((i) => i !== '---').map((i) => i.title);

  await part('a branch becomes a Gantt and comes back (desktop)', async () => {
    const { page, m, at: where, gantt, paper, settle, file, saved, names, heads, bar } = await session(false);
    await m((p) => { map.addFloating([p]); map.look(1100, 640, 1); }, plan());
    const p = await where('Thesis');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await m(() => map.pick(['Turn into', 'Turn into Gantt']));
    await settle();
    same(await names(), ['Thesis', 'Chapter 2', 'Ethics form', 'Field work', 'Interviews', 'Analysis', 'Viva', 'Write up'], 'one row for each Node, in map order');
    same((await saved('thesis')).formaGantt, { open: true }, 'the file remembers it');
    same(await gantt.locator('.fg-loose').count(), 1, 'one striped bar: some time in Q3');
    same(await gantt.locator('.fg-exact').count(), 3, 'three solid ones');
    same(await gantt.locator('.fg-span').count(), 2, 'a bracket for each Node with only times under it');
    same(await gantt.locator('[data-off="viva"]').textContent(), 'Mon 7 Feb 2028 ›', 'a bar out of sight says when it is');
    ok((await gantt.locator('[data-bar="ch2"] text').textContent()) === 'some time in Q3 2027', 'a striped bar says what it means');

    // What points to a bar shows it; Today comes back; ‹ › go by a month.
    await gantt.locator('[data-off="viva"]').click();
    ok((await bar('viva')) !== null && (await heads()).includes('February 2028'), 'a press on it goes there');
    await gantt.getByRole('button', { name: 'Today' }).click();
    ok((await heads()).includes('August') && await gantt.locator('.fg-today').count() === 1, 'Today comes back, with its red line');
    await gantt.getByRole('button', { name: 'Later' }).click();
    same((await heads())[0], 'August', '› starts at the next month');
    await gantt.getByRole('button', { name: 'Later' }).click();
    same((await heads())[0], 'September', 'and the one after');
    await gantt.getByRole('button', { name: 'Earlier' }).click();
    same((await heads())[0], 'August', '‹ goes back');

    // Weeks: wider days, one undo step; the box stays where it is.
    const home = await paper.boundingBox(), narrow = (await bar('ethics')).w;
    await gantt.getByRole('button', { name: 'Weeks' }).click();
    await settle();
    same((await saved('thesis')).formaGantt, { open: true, scale: 'weeks' }, 'the scale is in the file');
    await gantt.getByRole('button', { name: 'Today' }).click();
    ok((await bar('ethics')).w > narrow * 3, 'a day is wider at Weeks');
    const now = await paper.boundingBox();
    ok(Math.hypot(now.x - home.x, now.y - home.y) < 1, 'the Gantt stays where it was');

    // The mouse takes hold of the time axis: the bars go with it, the map stays.
    const view = await m(() => map.viewport()), before = await bar('ethics');
    const axis = await gantt.locator('.fg-axis').boundingBox();
    await page.mouse.move(axis.x + 200, axis.y + 30);
    await page.mouse.down();
    await page.mouse.move(axis.x + 270, axis.y + 32, { steps: 4 });
    await page.mouse.up();
    ok(Math.abs((await bar('ethics')).x - before.x - 70) < 1.5, 'a drag on the axis moves the time');
    same(await m(() => map.viewport()), view, 'and not the map');

    await m(() => map.undo());
    await settle();
    same((await file('thesis')).formaGantt, { open: true }, 'one undo takes the scale back');
    await m(() => map.undo());
    await settle();
    same([await gantt.count(), (await file('thesis')).formaGantt ?? null], [0, null], 'and one more turns it back into branches');
    await m(() => map.redo());
    await settle();

    // Kanban and back: never both.
    const row = await gantt.locator('.fg-name').boundingBox();
    await page.mouse.click(row.x + 5, row.y + 5, { button: 'right' });
    await m(() => map.pick(['Turn into', 'Turn into Kanban']));
    await settle();
    same([await gantt.count(), await page.locator('[data-local-board="thesis"]').count()], [0, 1], 'a Gantt turns into a board');
    const board = await page.locator('[data-local-board="thesis"] .fk-name').boundingBox();
    await page.mouse.click(board.x + 5, board.y + 5, { button: 'right' });
    await m(() => map.pick(['Turn into', 'Turn into Gantt']));
    await settle();
    same([await gantt.count(), await page.locator('[data-local-board="thesis"]').count()], [1, 0], 'and a board into a Gantt');
    await gantt.getByRole('button', { name: 'More' }).click();
    await m(() => map.pick(['Turn into', 'Turn into Mind Map']));
    await settle();
    same([await gantt.count(), (await saved('thesis')).formaGantt ?? null], [0, null], 'its ⋯ turns it back into the mind map');
    ok(await m(() => map.laidOut('Interviews')) !== null, 'with its Nodes on the map');
    await page.close();
  });

  await part('Add view: a Gantt beside a branch (desktop)', async () => {
    const { page, m, at: where, paper, settle, file, saved } = await session(false);
    await m((p) => { map.addFloating([p]); map.look(1500, 640, 0.8); map.select([]); }, plan({ position: { x: 1500, y: 1000 } }));
    const p = await where('Thesis');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    const before = await m(() => map.mapText());
    await m(() => map.pick(['Add view', 'Gantt']));
    await settle();
    const root = async () => JSON.parse(await m(() => map.current()))[0].rootTopic;
    const view = async () => (await root()).children.detached.find((t) => t.formaView);
    const box = await view();
    same(box.formaView, { of: 'thesis', as: 'gantt' }, 'one field on a floating Node');
    const beside = page.locator(`[data-local-gantt="${box.id}"]`), names = () => beside.locator('.fg-rowname').evaluateAll((es) => es.map((e) => e.firstChild.textContent));
    same([await names(), await beside.locator('.fg-name').textContent(), await beside.locator('.fg-kind').textContent()],
      [['Thesis', 'Chapter 2', 'Ethics form', 'Field work', 'Interviews', 'Analysis', 'Viva', 'Write up'], 'Thesis', '· Gantt view'], 'the same Nodes, named after the branch');
    same((await file('thesis')).formaGantt ?? null, null, 'the branch is as it was');
    const boxAt = () => beside.locator('.fg-paper').boundingBox();
    const seen = await boxAt(), tree = await m(() => ['Thesis', 'Write up'].map((t) => map.laidOut(t)));
    ok(tree.every((r) => r.right < seen.x || r.bottom < seen.y || r.top > seen.y + seen.height), 'beside the branch, over nothing');
    await m(() => map.undo());
    same(await m(() => map.mapText()), before, 'Add view is one undo step');
    await m(() => map.send({ do: 'redo' }));
    await settle();

    // Its scale is its own, and its corner stays.
    const corner = await boxAt();
    await beside.getByRole('button', { name: 'Weeks' }).click();
    await settle();
    same([(await view()).formaView.display, (await saved('thesis')).formaGantt ?? null], [{ scale: 'weeks' }, null], 'the scale is the box\'s');
    const after = await boxAt();
    ok(Math.hypot(after.x - corner.x, after.y - corner.y) < 1, 'its corner stays');

    // Its bars are dragged as in place (G2): the Node gets the days, once.
    await beside.getByRole('button', { name: 'Today' }).click();
    const bar = async () => (await beside.locator('[data-bar="talk"] .fg-tint').boundingBox());
    const from = await bar();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + from.width / 12 * 2, from.y + from.height / 2, { steps: 4 });
    await page.mouse.up();
    await settle();
    same([(await file('talk')).formaDate, await m(() => map.selected())], [{ start: '2027-08-11', end: '2027-08-22' }, ['Interviews']], 'two days later, and selected');
    await m(() => map.undo());
    await settle();
    same((await file('talk')).formaDate, { start: '2027-08-09', end: '2027-08-20' }, 'one undo takes it back');

    // A row and its Node on the map: the one pressed has the mark, the other a pale one.
    const row = (id, frame = box.id) => page.locator(`[data-local-gantt="${frame}"] [data-gantt-row="${id}"]`);
    const press = async (id, frame, more = {}) => { const b = await row(id, frame).locator('.fg-rowname').boundingBox(); await page.mouse.click(b.x + 8, b.y + b.height / 2, more); await settle(); };
    const edge = (title) => m((t) => map.edge(t), title);
    await press('ethics');
    same([await m(() => map.selected()), await row('ethics').getAttribute('data-selected'), await edge('Ethics form')], [['Ethics form'], 'true', 'pale'], 'picked in the box');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await settle();
    same([await m(() => map.editing()), (await names()).length], [null, 8], 'nothing is typed or added in it');
    const node = await where('Ethics form');
    await page.mouse.click(node.x, node.y);
    await settle();
    same([await row('ethics').getAttribute('data-selected'), await edge('Ethics form')], ['other', 'full'], 'picked on the map: the other way round');

    // Turned into a Gantt too: two Gantts of the same Nodes, each with its own mark.
    await m(() => map.send({ do: 'toggle-gantt', id: 'thesis' }));
    await settle();
    await m(() => map.look(1000, 400, 0.55));
    await settle();
    await press('viva', 'thesis');
    same([await row('viva', 'thesis').getAttribute('data-selected'), await row('viva').getAttribute('data-selected')], ['true', 'other'], 'in place and beside it');
    await press('viva');
    same([await row('viva', 'thesis').getAttribute('data-selected'), await row('viva').getAttribute('data-selected')], ['other', 'true'], 'and the other way');
    await m(() => map.send({ do: 'toggle-kanban', id: 'thesis' }));
    await settle();
    const card = page.locator('[data-local-board="thesis"] [data-task="talk"]');
    await press('talk');
    same(await card.getAttribute('data-selected'), 'other', 'the card of a board in place has the pale edge too');
    // Also after a button of the bar was pressed, Enter and Tab open no card: it was picked in the Gantt.
    await page.getByRole('button', { name: /^Status/ }).first().click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await settle();
    same([await m(() => map.noteEditorOpen()), await page.locator('[data-local-board="thesis"] textarea, [data-local-board="thesis"] [contenteditable=true]').count()], [false, 0], 'nothing is typed');
    await card.locator('.fk-text').first().click();
    await settle();
    same([await card.getAttribute('data-selected'), await row('talk').getAttribute('data-selected')], ['true', 'other'], 'picked on the card: the row has the pale mark');
    await m(() => map.send({ do: 'toggle-kanban', id: 'thesis' }));
    await settle();

    // A row folded away in the box, of a branch that is folded on the map: the row above is selected, never a Node out of sight.
    await m(() => { map.select(['Thesis']); map.send({ do: 'fold' }); });
    await settle();
    await press('talk');
    await beside.locator('[data-fold="field"]').click();
    await settle();
    same(await m(() => map.selected()), ['Field work'], 'folded away in the box');
    await beside.locator('[data-fold="field"]').click();
    await m(() => { map.select(['Thesis']); map.send({ do: 'fold' }); });
    await settle();

    // The menus: a row's has Open in map; the box's own is Open in map and Remove view.
    await press('ethics', box.id, { button: 'right' });
    const menu = words(await m(() => map.menu()));
    ok(menu.includes('When') && menu.includes('Open in map') && !menu.includes('Edit'), `a row's menu (${menu})`);
    await page.keyboard.press('Escape');
    const titles = async () => (await m(() => map.menu())).map((i) => i.title ?? i);
    await beside.getByRole('button', { name: 'More' }).click();
    same(await titles(), ['Open in map', '---', 'Remove view'], '⋯ is the box\'s menu');
    await page.keyboard.press('Escape');
    const head = await boxAt();
    await page.mouse.click(head.x + head.width * 0.3, head.y + 12, { button: 'right' });
    same(await titles(), ['Open in map', '---', 'Remove view'], 'and so is a right-click on its title bar');
    await page.keyboard.press('Escape');
    await beside.locator('.fg-home').click();
    await settle();
    same(await m(() => map.selected()), ['Thesis'], 'the name goes to the branch on the map');

    // Delete on a row deletes the Node; the branch deleted, the box says so.
    await press('viva');
    await page.keyboard.press('Delete');
    await settle();
    same([await file('viva') ?? null, await row('viva').count()], [null, 0], 'gone from the map and from the box');
    await m(() => map.undo());
    await settle();
    await m(() => { map.select(['Thesis']); map.send({ do: 'delete' }); });
    await settle();
    const lost = page.locator(`[data-lost-view="${box.id}"]`);
    same([await lost.locator('.fk-losttext').innerText(), await beside.count()], ['Thesis was deleted', 0], 'the box stays and says what happened');
    await m(() => map.undo());
    await settle();
    same([await lost.count(), (await names()).length], [0, 8], 'undo: the Gantt is back');
    same(await m(() => map.drawProblems()), [], 'the drawing is what a full draw would show');
    ok(await paper.count() === 0 && (await file('thesis')).children.attached.length === 5, 'the branch was never turned');
    await page.close();
  });

  await part('Add view: a Gantt beside a branch (phone)', async () => {
    const { page, m, settle } = await session(true);
    await m((p) => { map.addFloating([p]); map.look(1700, 1000, 1); map.select([]); }, plan());
    const tap = async (target) => { const b = await target.boundingBox(); await page.touchscreen.tap(b.x + Math.min(20, b.width / 2), b.y + b.height / 2); await settle(); };
    const n = await m(() => map.point('Thesis'));
    await page.touchscreen.tap(n.x, n.y);
    await settle();
    await m(() => map.clickButton('⋮'));
    await m(() => map.pick(['Add view', 'Gantt']));
    await settle();
    const id = JSON.parse(await m(() => map.current()))[0].rootTopic.children.detached.find((t) => t.formaView).id;
    const beside = page.locator(`[data-local-gantt="${id}"]`), box = await beside.locator('.fg-paper').boundingBox(), width = page.viewportSize().width;
    ok(Math.abs(box.x - 8) < 2 && Math.abs(box.width - (width - 16)) < 3, `the view goes to the Gantt, as wide as the screen (${box.x}, ${box.width})`);
    // TEMPORARY diagnostics for the WebKit failure; removed before merge.
    console.log('DIAG2', JSON.stringify(await page.evaluate(() => {
      const row = document.querySelector('[data-local-gantt] [data-gantt-row="ethics"]'), r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
      const back = row.querySelector('.fg-rowback'), name = row.querySelector('.fg-rowname'), b = back.getBoundingClientRect(), bb = name.getBBox();
      return { back: r(back), name: r(name), bbox: [bb.x, bb.y, bb.width, bb.height], attrs: [name.getAttribute('x'), name.getAttribute('y')], at: [20, 40, 60, 90].map((dx) => document.elementFromPoint(b.x + dx, b.y + b.height / 2)?.getAttribute('class')) };
    })));
    const diag = async (what, target) => {
      const b = await target.boundingBox(), x = b.x + Math.min(20, b.width / 2), y = b.y + b.height / 2;
      const at = await page.evaluate(([x, y]) => {
        window.__ev = [];
        const say = (e) => window.__ev.push([e.type, e.target?.getAttribute?.('class') ?? e.target?.tagName]);
        if (!window.__heard) { window.__heard = true; for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'click']) window.addEventListener(t, say, true); }
        return document.elementsFromPoint(x, y).slice(0, 3).map((e) => e.getAttribute('class'));
      }, [x, y]);
      console.log('DIAG', what, JSON.stringify({ b, x, y, at }));
      await tap(target);
      console.log('DIAG', what, 'after', JSON.stringify({ ev: await page.evaluate(() => window.__ev), sel: await m(() => map.selected()) }));
    };
    await diag('row', beside.locator('[data-gantt-row="ethics"] .fg-rowback'));
    same(await m(() => map.selected()), ['Ethics form'], 'a tap on a row of the view selects its Node');
    // (On WebKit a tap on a card row opens no menu: smoke/engine.mjs, WEBKIT_KNOWN "phone card menu: Show note".)
    if (!isWebkit) ok((await m(() => map.menu()))?.some((i) => i.title === 'Open in map'), 'a tapped row offers Open in map');
    await page.keyboard.press('Escape');
    const home = beside.locator('.fg-home .fg-hit');
    ok((await home.boundingBox()).height >= 43, 'the branch\'s name is a 44 px touch area');
    await diag('home', home);
    same(await m(() => map.selected()), ['Thesis'], 'and goes to the branch');
    await m(([box]) => { map.selectIds([box]); map.clickButton('⋮'); }, [id]);
    same((await m(() => map.menu())).map((i) => i.title ?? i), ['Open in map', '---', 'Remove view'], '⋮ on the box');
    await page.close();
  });

  await part('rows of a Gantt (desktop)', async () => {
    const { page, m, gantt, paper, settle, file, saved, names, bar, middle, heads } = await session(false);
    await m((p) => { map.addFloating([p]); map.look(1100, 750, 1); }, plan({ formaGantt: { open: true } }));
    await settle();
    // Fold a row: here only; the Gantt keeps its corner.
    const home = await paper.boundingBox();
    await gantt.locator('[data-fold="field"]').click();
    await settle();
    same((await names()).length, 6, 'the arrow folds a row');
    same((await file('field')).branch ?? null, null, 'in the Gantt only, not in the file');
    const now = await paper.boundingBox();
    ok(Math.hypot(now.x - home.x, now.y - home.y) < 1, `the corner stays (${home.x},${home.y} to ${now.x},${now.y})`);
    await gantt.locator('[data-fold="field"]').click();
    await settle();

    // Unfold all on another branch, with nothing folded in it, leaves the Gantt working.
    await m(() => { map.addFloating([{ id: 'other', title: 'Other', position: { x: 1400, y: 1260 }, children: { attached: [{ id: 'o1', title: 'O1' }] } }]); return null; });
    await settle();
    const other = await m(() => map.point('Other'));
    await page.mouse.click(other.x, other.y, { button: 'right' });
    await m(() => map.pick(['Branch', 'Unfold all']));
    await settle();
    await gantt.getByRole('button', { name: 'Later' }).click();
    ok((await heads())[0] !== undefined && !(await heads()).includes('July'), `› still works (${await heads()})`);
    await gantt.getByRole('button', { name: 'Today' }).click();

    // The Gantt itself selected: no Node is added that could not be typed in, by key or button.
    const was = await m(() => map.mapText());
    await m(() => map.selectIds(['thesis']));
    await page.keyboard.press('Tab');
    await settle();
    const bars = await page.locator('button').evaluateAll((es) => es.filter((e) => e.offsetParent).map((e) => e.textContent.trim()));
    same([await m(() => map.mapText()), bars.includes('More'), bars.filter((b) => ['Sibling', 'Child', 'Edit'].includes(b))], [was, true, []], 'nothing is added to a Gantt, and the bar does not offer it');

    // A click selects, on the name and on the bar; typing keys do nothing to a row; the bar at the top offers no typing.
    let q = await middle(gantt.locator('[data-gantt-row="ethics"] .fg-rowname'));
    await page.mouse.click(q.x, q.y);
    await settle();
    same(await m(() => map.selected()), ['Ethics form'], 'a click on a name selects the Node');
    same(await gantt.locator('[data-gantt-row="ethics"]').getAttribute('data-selected'), 'true', 'and marks its row');
    await m(() => map.selectIds(['thesis']));
    await page.keyboard.down('Shift');
    await page.mouse.click(q.x, q.y);
    await page.keyboard.up('Shift');
    await settle();
    same(await m(() => map.selected()), ['Ethics form'], 'Shift+click after the whole branch: only the row, so Delete cannot take the branch');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await settle();
    same([await names().then((n) => n.length), await m(() => map.editing())], [8, null], 'Enter and Tab change nothing');
    const first = await middle(gantt.locator('[data-gantt-row="viva"] .fg-rowname'));
    await page.keyboard.down('Control');
    await page.mouse.click(first.x, first.y);
    await page.keyboard.up('Control');
    await settle();
    same(await m(() => map.selected()), ['Ethics form', 'Viva'], 'Ctrl+click adds a row, never the whole branch');
    // On a Mac Ctrl+click is a right-click: the system asks for the menu on the press. The row's menu opens, for it alone.
    await m(() => map.selectIds(['ethics']));
    await page.keyboard.down('Control');
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    await page.evaluate(([x, y]) => document.elementFromPoint(x, y).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ctrlKey: true, clientX: x, clientY: y })), [first.x, first.y]);
    await page.mouse.up();
    await page.keyboard.up('Control');
    same([await m(() => map.selected()), words(await m(() => map.menu())).includes('When')], [['Viva'], true], 'Ctrl+click on a Mac: the menu of that row');
    await m(() => map.pick(['When', 'No time'])).catch(() => {});
    await m(() => map.undo());
    await settle();

    // What points to a bar out of sight is its row too.
    await gantt.getByRole('button', { name: 'Today' }).click();
    const off = await middle(gantt.locator('[data-off="viva"]'));
    await page.mouse.click(off.x, off.y, { button: 'right' });
    same([await m(() => map.selected()), words(await m(() => map.menu())).includes('When')], [['Viva'], true], 'a right-click on the words that point to a bar: its row');
    await page.keyboard.press('Escape');

    // A drag that starts beside a bar, or on a span, moves the time.
    const held = await bar('talk'), span = await middle(gantt.locator('[data-bar="field"] .fg-hit'));
    for (const from of [{ x: held.x + held.w + 90, y: held.mid.y }, span]) {
      const x = (await bar('talk')).x;
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 40, from.y, { steps: 4 });
      await page.mouse.up();
      ok(Math.abs((await bar('talk')).x - x - 40) < 1.5, 'a drag beside a bar or on a span moves the time');
    }
    same((await file('talk')).formaDate, { start: '2027-08-09', end: '2027-08-20' }, 'and no Node');
    await gantt.getByRole('button', { name: 'Today' }).click();
    q = (await bar('talk')).mid;
    await page.mouse.click(q.x, q.y);
    await settle();
    same(await m(() => map.selected()), ['Interviews'], 'a click on a bar too');

    // Its menu gives it a time.
    q = await middle(gantt.locator('[data-gantt-row="write"] .fg-rowname'));
    await page.mouse.click(q.x, q.y, { button: 'right' });
    const menu = words(await m(() => map.menu()));
    ok(menu.includes('When') && !menu.includes('Edit') && !menu.includes('Turn into'), `a row's menu: When, no typing (${menu})`);
    await m(() => map.pick(['When', 'This week']));
    await settle();
    same((await saved('write')).formaDate, { in: '2027-W32' }, 'When in the menu gives it a time');
    same(await gantt.locator('[data-bar="write"].fg-loose').count(), 1, 'and it has a bar');

    // Folding a row over the selected Node selects that row, not the whole branch.
    await m(() => map.selectIds(['talk']));
    await gantt.locator('[data-fold="field"]').click();
    await settle();
    same(await m(() => map.selected()), ['Field work'], 'what is folded away becomes the row it is under');
    await gantt.locator('[data-fold="field"]').click();
    await settle();

    // The next day: Today is that day, though nothing was edited since.
    const line = async () => (await gantt.locator('.fg-today').first().boundingBox()).x - (await bar('ethics')).x;
    const before = await line();
    await page.clock.runFor(26 * 3600 * 1000);
    await gantt.getByRole('button', { name: 'Today' }).click();
    await settle();
    ok(await line() > before + 5, 'past midnight the red line is on the new day');

    // Nor does a card dragged off a board, let go on the names or the title bar.
    await m(() => { map.addFloating([{ id: 'plan', title: 'Plan', position: { x: 1900, y: 1300 }, formaKanban: { open: true, grouping: 'none' }, children: { attached: [{ id: 'card', title: 'Card' }] } }]); return null; });
    await settle();
    const card = await middle(page.locator('[data-task="card"]')), name = await middle(gantt.locator('[data-gantt-row="ethics"] .fg-rowname'));
    await page.mouse.move(card.x, card.y);
    await page.mouse.down();
    await page.mouse.move(card.x, card.y - 30, { steps: 4 });
    await page.mouse.move(name.x, name.y, { steps: 5 });
    await page.mouse.up();
    await settle();
    same([(await names()).length, (await file('plan')).children.attached.length], [8, 1], 'a card let go on a Gantt stays on its board');

    // A Node dragged over a Gantt does not go in; search goes to a Node on the map.
    const pin = await m(() => { map.addFloating([{ id: 'pin', title: 'Pin', position: { x: 1700, y: 640 } }]); return null; });
    await settle();
    const from = await m(() => map.point('Pin')), to = (await bar('talk')).mid;
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 20, { steps: 3 });
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
    await settle();
    same([pin, (await names()).length], [null, 8], 'a Node let go on a Gantt is not put in it');
    await page.close();
  });

  await part('bars of a Gantt are dragged (desktop)', async () => {
    const { page, m, gantt, settle, file, saved, bar, heads } = await session(false);
    await m((p) => { map.addFloating([p]); map.look(1100, 750, 1); map.select([]); }, plan({ formaGantt: { open: true } }));
    await settle();
    const DAY = 7; // px at Months
    const press = async (from) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); };
    const drag = async (from, dx, dy = 0) => { await press(from); await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 }); await page.mouse.up(); await settle(); };
    const label = (id) => gantt.locator(`[data-bar="${id}"] text`).textContent();
    const view = await m(() => map.viewport());
    let top = await heads();

    // A solid bar by its middle: the days go with it, seen before it is let go; its length stays; one undo step.
    let b = await bar('talk');
    await press(b.mid);
    await page.mouse.move(b.mid.x + 3 * DAY, b.mid.y + 14, { steps: 6 });
    same([await label('talk'), await label('field')], ['12 – 23 Aug', '12 Aug – 10 Sep'], 'while it is dragged it says its new days, and the span above goes with it');
    same((await file('talk')).formaDate, { start: '2027-08-09', end: '2027-08-20' }, 'nothing is written yet');
    await page.mouse.up();
    await settle();
    same((await saved('talk')).formaDate, { start: '2027-08-12', end: '2027-08-23' }, 'let go, it is in the file');
    ok(Math.abs((await bar('talk')).x - b.x - 3 * DAY) < 1 && Math.abs((await bar('talk')).w - b.w) < 1, 'the bar is where it was let go');
    same([await m(() => map.selected()), await m(() => map.viewport()), await heads()], [['Interviews'], view, top], 'its Node is selected; the map and the time stay');
    await m(() => map.undo());
    await settle();
    same((await file('talk')).formaDate, { start: '2027-08-09', end: '2027-08-20' }, 'one undo takes it back');

    // Its ends; past the other end it stops.
    b = await bar('talk');
    await drag({ x: b.x + b.w - 2, y: b.mid.y }, 4 * DAY);
    same((await saved('talk')).formaDate, { start: '2027-08-09', end: '2027-08-24' }, 'its end');
    await drag({ x: b.x + 2, y: b.mid.y }, -2 * DAY);
    same((await saved('talk')).formaDate, { start: '2027-08-07', end: '2027-08-24' }, 'its start');
    b = await bar('talk');
    await drag({ x: b.x + b.w + 3, y: b.mid.y }, -40 * DAY);
    same((await saved('talk')).formaDate, { start: '2027-08-07' }, 'one day is the least');
    // A bar of one day is moved by its middle, and made longer from just beside it.
    b = await bar('ethics');
    await drag(b.mid, 2 * DAY);
    same((await saved('ethics')).formaDate, { start: '2027-08-11' }, 'one day goes to another day');
    b = await bar('ethics');
    await drag({ x: b.x + b.w + 3, y: b.mid.y }, 3 * DAY);
    same((await saved('ethics')).formaDate, { start: '2027-08-11', end: '2027-08-14' }, 'and becomes more days');

    // Escape puts it back, and the mouse that is still down does nothing more.
    b = await bar('talk');
    await press(b.mid);
    await page.mouse.move(b.mid.x + 60, b.mid.y, { steps: 4 });
    await page.keyboard.press('Escape');
    ok(Math.abs((await bar('talk')).x - b.x) < 1, 'Escape puts the bar back');
    await page.mouse.move(b.mid.x + 90, b.mid.y, { steps: 2 });
    await page.mouse.up();
    await settle();
    same((await file('talk')).formaDate, { start: '2027-08-07' }, 'and writes nothing');

    // A finger on the touch screen of a computer moves the time, as on a phone.
    const cdp = await page.context().newCDPSession(page), touch = (type, dx) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: dx === null ? [] : [{ x: b.mid.x + dx, y: b.mid.y, id: 1 }] });
    await touch('touchStart', 0);
    for (const dx of [10, 20, 30, 42]) await touch('touchMove', dx);
    await touch('touchEnd', null);
    await settle();
    ok((await bar('talk')).x - b.x > 25, 'a finger on a bar moves the time');
    same((await file('talk')).formaDate, { start: '2027-08-07' }, 'and not the bar');
    await gantt.getByRole('button', { name: 'Today' }).click();
    top = await heads();
    b = await bar('talk');

    // An empty row: the days the mouse goes over.
    const chart = await gantt.locator('.fg-axis').boundingBox(), row = await gantt.locator('[data-line="write"]').boundingBox(), y = row.y + row.height / 2;
    const day = (iso) => b.x + ((Date.parse(iso) - Date.parse('2027-08-07')) / 864e5 + 0.5) * DAY;
    await drag({ x: day('2027-09-01'), y }, 5 * DAY);
    same((await saved('write')).formaDate, { start: '2027-09-01', end: '2027-09-06' }, 'a bar drawn on an empty row gives it dates');
    same([await heads(), await m(() => map.selected())], [top, ['Write up']], 'the time stays, its Node is selected');
    await page.mouse.click(day('2027-09-20'), y);
    same((await file('write')).formaDate, { start: '2027-09-01', end: '2027-09-06' }, 'a click beside it changes nothing');

    // A striped one goes from period to period; an end makes it exact.
    b = await bar('ch2');
    await drag({ x: b.x + b.w - 20, y: b.mid.y }, 60);
    same((await saved('ch2')).formaDate, { in: '2027-Q4' }, 'a striped bar goes to the next quarter');
    await m(() => map.undo());
    await settle();
    b = await bar('ch2');
    await drag({ x: b.x + b.w - 2, y: b.mid.y }, -7 * DAY);
    same((await saved('ch2')).formaDate, { start: '2027-06-28', end: '2027-09-26' }, 'its end makes it exact days');

    // Held at the side of the window the time moves along, and the bar with it.
    b = await bar('write');
    await press(b.mid);
    await page.mouse.move(chart.x + chart.width - 4, y, { steps: 6 });
    await page.waitForTimeout(700);
    await page.mouse.up();
    await settle();
    ok((await saved('write')).formaDate.start > '2027-10-29', `at the side the time moves along (${JSON.stringify((await file('write')).formaDate)})`);
    ok((await bar('write')) !== null, 'and the bar stays in sight');
    await page.close();
  });

  await part('the first bar of a Gantt without times, zoomed out (desktop)', async () => {
    const { page, m, gantt, settle, saved, bar, heads } = await session(false);
    await m(() => { map.addFloating([{ id: 'thesis', title: 'Thesis', position: { x: 1700, y: 1000 }, formaGantt: { open: true }, children: { attached: [{ id: 'one', title: 'One' }, { id: 'two', title: 'Two' }] } }]); map.look(800, 500, 0.5); map.select([]); });
    await settle();
    const { scale } = await m(() => map.viewport()), top = await heads(), line = await gantt.locator('[data-line="one"]').boundingBox();
    const x = line.x + 300 * scale, y = line.y + line.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 70 * scale, y, { steps: 5 });
    await page.mouse.up();
    await settle();
    const b = await bar('one'), { start, end } = (await saved('one')).formaDate;
    same((Date.parse(end) - Date.parse(start)) / 864e5, 10, 'ten days further at half the size');
    ok(b.x <= x && x - b.x < 8 * scale && Math.abs(b.w - 77 * scale) < 1, `the bar is where it was drawn (${b.x}, ${x})`);
    same(await heads(), top, 'and the time has not jumped');
    await page.close();
  });

  await part('a Gantt of a Node with two sides (desktop)', async () => {
    const { page, m, at: where, gantt, settle, names, file } = await session(false);
    await m((p) => { map.addFloating([p]); map.look(1100, 640, 1); map.select([]); }, { ...plan({ formaBalanced: 1 }) });
    await settle();
    const p = await where('Thesis');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await m(() => map.pick(['Turn into', 'Turn into Gantt']));
    await settle();
    same((await names()).length, 8, 'balanced: every Node has its row');
    ok(await gantt.locator('.fg-span').count() === 2, 'and the span of them all');
    await m(() => map.undo());
    await settle();
    same((await file('thesis')).formaBalanced, 1, 'it is balanced again after Undo');
    await page.close();
  });

  await part('Hide Done after going into a Gantt (desktop)', async () => {
    const { page, m, gantt, settle } = await session(false);
    await m((p) => { map.addFloating([p]); map.look(1100, 640, 1); map.select([]); }, plan({ formaGantt: { open: true } }));
    await settle();
    await m(() => map.showTopic('Interviews'));
    await settle();
    same(await gantt.count(), 0, 'going to a Node inside shows the branch as a map');
    // Turned into a board then, it is one piece again: nothing in it counts as hidden.
    await m(() => map.send({ do: 'toggle-kanban', id: 'thesis' }));
    await m(() => map.command('toggle-hide-done'));
    await settle();
    same([await page.locator('[data-local-board="thesis"]').count(), await page.locator('.fn-hidmark').count()], [1, 0], 'a board after a Gantt that was closed for now');
    await m(() => map.command('toggle-hide-done'));
    await m(() => map.undo());
    await settle();
    await m(() => map.command('toggle-hide-done'));
    await settle();
    const shown = await page.locator('g[data-id]').evaluateAll((es) => es.map((e) => e.dataset.id));
    ok(shown.includes('talk') && !shown.includes('read'), `Hide Done works on it (${shown})`);
    await page.close();
  });

  await part('a Gantt made while one branch is shown alone (desktop)', async () => {
    const { page, m, settle } = await session(false);
    await m(() => { for (const id of ['c', 'd', 'e', 'f']) map.graft('root', { id, title: id.toUpperCase(), children: { attached: [{ id: id + '1', title: id + '1' }] } }); map.look(-600, -400, 1); map.select([]); });
    await settle();
    const lefts = () => m(() => { const c = map.point('Central').x; return ['A', 'B', 'C', 'D', 'E', 'F'].filter((t) => map.point(t).x < c); });
    const before = await lefts();
    ok(before.length === 3, `three branches on each side (${before})`);
    await m(() => map.send({ do: 'focus-branch', id: 'f' }));
    await settle();
    await m(() => map.send({ do: 'toggle-gantt', id: 'f1' }));
    await m(() => map.graft('f1', { id: 'f2', title: 'f2' }));
    await m(() => map.send({ do: 'toggle-gantt', id: 'f1' }));
    await settle();
    ok(await page.locator('[data-local-gantt="f1"]').count() === 1, 'a Node of the branch is a Gantt');
    await m(() => map.send({ do: 'focus-branch', id: null }));
    await settle();
    same(await lefts(), before, 'back on the whole map every branch is on its side');
    await page.close();
  });

  await part('a door in a Gantt (desktop)', async () => {
    const { page, m, gantt, settle, names, bar, middle } = await session(false);
    const RA = 'Areas/RA.forma';
    await m((ra) => {
      map.putForma(ra, [{ id: 'drj', title: 'Dr J' }, { id: 'dry', title: 'Dr Y' }]);
      map.editFile(ra, 'drj', { formaDate: { start: '2027-08-09', end: '2027-08-20' } });
      map.addFloating([{ id: 'thesis', title: 'Thesis', position: { x: 1700, y: 1000 }, formaGantt: { open: true }, children: { attached: [
        { id: 'mine', title: 'Mine', formaDate: { in: '2027-Q3' } }, { id: 'door', title: 'RA', formaDoor: { file: ra, id: 'root-' + ra } },
      ] } }]);
      map.look(1100, 640, 1); map.select([]);
    }, RA);
    await settle(); await settle();
    same(await names(), ['Thesis', 'Mine', 'RA', 'Dr J', 'Dr Y'], 'the Nodes of the file behind it are rows');
    ok((await bar('drj')) !== null && (await gantt.locator('[data-bar="door"].fg-span').count()) === 1, 'with their times, and the door has their span');
    const text = await m(() => map.mapText());
    // A bar of that file is not dragged here: the time moves.
    const theirs = await bar('drj');
    await page.mouse.move(theirs.mid.x, theirs.mid.y);
    await page.mouse.down();
    await page.mouse.move(theirs.mid.x + 30, theirs.mid.y, { steps: 4 });
    await page.mouse.up();
    await settle();
    same([Math.round((await bar('drj')).x - theirs.x), Math.round((await bar('drj')).w - theirs.w), await m(() => map.mapText())], [30, 0, text], 'a bar of the file behind it is not changed here');
    const q = await middle(gantt.locator('[data-gantt-row="drj"] .fg-rowname'));
    await page.mouse.click(q.x, q.y, { button: 'right' });
    same(words(await m(() => map.menu())), ['Open in RA'], 'such a row opens its own file');
    await page.mouse.click(q.x, q.y);
    // A quick key over it means it, not the Node that is selected.
    await m(() => map.selectIds(['mine']));
    await page.mouse.move(q.x + 2, q.y, { steps: 2 });
    await page.keyboard.press('1');
    await settle();
    same(await m(() => map.mapText()), text, 'a quick key over it does not change the selected Node');
    await page.mouse.click(q.x, q.y);
    await page.keyboard.press('Delete');
    await settle();
    same([await m(() => map.mapText()), (await names()).length], [text, 5], 'and nothing here changes it');
    await page.close();
  });

  await part('a row that is a Sprint card too (desktop)', async () => {
    const { page, m, at: where, settle, middle } = await session(false);
    await m(() => map.setMaster(true));
    const a = await where('A');
    await page.mouse.click(a.x, a.y, { button: 'right' });
    await m(() => map.pick(['Turn into', 'Turn into Gantt']));
    await m(() => { map.makeSprint(['A1']); map.look(-200, -150, 1); map.command('show-sprint'); map.look(-200, -150, 1); });
    await settle();
    const card = await middle(page.locator('.fsb [data-scard="a1"] .fs-title'));
    await page.mouse.click(card.x, card.y);
    await page.keyboard.press('Tab');
    ok(await m(() => map.noteEditorOpen()), 'picked in the Sprint box, Tab adds a subtask there');
    await page.keyboard.press('Escape');
    await settle();
    const text = await m(() => map.mapText());
    await page.keyboard.press('Enter');
    await settle();
    same(await m(() => map.mapText()), text, 'Enter there adds no Node out of sight');
    await m(() => { map.look(-300, -200, 1); });
    await settle();
    const row = await middle(page.locator('[data-local-gantt="a"] [data-gantt-row="a1"] .fg-rowname'));
    await page.mouse.click(row.x, row.y);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await settle();
    same([await m(() => map.selected()), await m(() => map.mapText()), await m(() => map.noteEditorOpen())], [['A1'], text, false], 'picked in the Gantt it does nothing');
    // With its row folded away, the card is still itself: not the row above it, whose branch Delete would take.
    await page.locator('[data-local-gantt="a"] [data-fold="a"]').click();
    await m(() => { map.command('show-sprint'); });
    await settle();
    const again = await middle(page.locator('.fsb [data-scard="a1"] .fs-title'));
    await page.mouse.click(again.x, again.y);
    await settle();
    same(await m(() => map.selected()), ['A1'], 'a card whose row is folded away stays selected');
    const now = await m(() => map.mapText());
    await page.keyboard.press('Enter');
    await page.keyboard.press('/');
    await settle();
    same(await m(() => map.mapText()), now, 'and Enter and / write nothing there either');
    await page.close();
  });

  await part('a Gantt on a phone', async () => {
    const { page, m, gantt, paper, settle, saved, heads, bar, middle, names } = await session(true);
    await m((p) => { map.addFloating([p]); map.select([]); map.look(1520, 760, 1); }, plan({ formaGantt: { open: true } }));
    await settle();
    const b = await paper.boundingBox(), v = await m(() => map.viewport());
    await m(([tx, ty, s]) => map.look(-tx / s, -ty / s, s), [v.tx + 8 - b.x, v.ty + 110 - b.y, v.scale]);
    await settle();
    const box = await paper.boundingBox();
    ok(Math.abs(box.width - 360) < 1 && Math.abs(box.x - 8) < 1, `one phone wide (${box.x}, ${box.width})`);
    const rows = await gantt.locator('.fg-row .fg-rowback').evaluateAll((es) => es.map((e) => e.getBoundingClientRect().height));
    ok(rows.every((h) => h >= 43.9), 'a row is 44 px high');
    same(await gantt.getByRole('button', { name: 'More' }).count(), 0, 'no ⋯: the phone has its own');

    const cdp = await page.context().newCDPSession(page);
    const swipe = async (a, c, n = 8) => {
      const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
      await touch('touchStart', a);
      for (let i = 1; i <= n; i++) { await touch('touchMove', { x: a.x + ((c.x - a.x) * i) / n, y: a.y + ((c.y - a.y) * i) / n }); await page.waitForTimeout(16); }
      await touch('touchEnd');
      await settle();
    };
    const view = async () => { const w = await m(() => map.viewport()); return [Math.round(w.tx), Math.round(w.ty)]; };
    const view0 = await view(), bar0 = await bar('talk');
    await swipe(bar0.mid, { x: bar0.mid.x + 60, y: bar0.mid.y + 10 });
    const went = (await bar('talk')).x - bar0.x; // (less what the finger moved before it was more than a tap)
    ok(went > 40 && went < 61, 'a swipe sideways moves the time');
    same([await view(), await m(() => map.selected())], [view0, []], 'not the map, and selects nothing');
    const start = (await bar('talk')).mid;
    await swipe(start, { x: start.x + 8, y: start.y - 90 });
    const view1 = await view();
    ok(view1[1] < view0[1] - 60, `up and down the map moves (${view0} to ${view1})`);

    // Buttons, an arrow and a row by finger.
    const tap = async (loc) => { const p = await middle(loc); await page.touchscreen.tap(p.x, p.y); await settle(); };
    await tap(gantt.locator('[data-fold="field"]'));
    same((await names()).length, 6, 'a tap on an arrow folds');
    await tap(gantt.locator('[data-off="viva"]'));
    ok((await heads()).some((h) => h.includes('2028')), 'a tap on what points to a bar goes there');
    await tap(gantt.getByRole('button', { name: 'Quarters' }));
    same((await saved('thesis')).formaGantt, { open: true, scale: 'quarters' }, 'a tap on Quarters');
    await tap(gantt.locator('[data-gantt-row="ethics"] .fg-rowname'));
    same(await m(() => map.selected()), ['Ethics form'], 'a tap on a row selects it');
    const menu = words(await m(() => map.menu()));
    ok(menu.includes('When…') && !menu.includes('Edit'), `and opens its menu (${menu})`);
    // Multi-select begun on the Gantt itself: a tap on a row picks the row alone, so Delete cannot take the branch.
    await m(() => { map.selectIds(['thesis']); map.send({ do: 'multi-select' }); });
    await settle();
    await tap(gantt.locator('[data-gantt-row="ethics"] .fg-rowname'));
    same(await m(() => map.selected()), ['Ethics form'], 'in Multi-select a row is picked without the branch it is in');
    await page.close();
  });
}
