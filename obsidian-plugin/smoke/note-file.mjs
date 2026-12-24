// A note box whose words are in an .md of the vault (docs/design/embedded-markdown.md, EM3; src/mapview/notefiles.ts): made
// from the menu, typed in where it stands, opened from its page mark, folded away when it is long, grey while the file is
// not there, and brought back. Real mouse, keys and touch in the real view; the files are the stand-in's.
export async function noteFileChecks({ part, open, ok, same }) {
  /** [text]: a note box with it, somewhere free. Returns its id. */
  const box = (m, text, more = {}) => m(([t, o]) => map.addNotes([{ text: t, x: 260, y: 300, ...o }])[0], [text, more]);
  const file = (m, id) => m((i) => map.noteFile(i), id);
  const settle = async (page, m) => { await page.waitForTimeout(450); await m(() => map.noteFilesIdle()); await page.waitForTimeout(100); };
  const rect = (m, id) => m((i) => map.noteBox(i), id);
  const same2 = (a, b) => Math.abs(a - b) < 1.5;

  await part('note file: turn a note box into an .md, type in it, bring it back (desktop)', async () => {
    const { page, m } = await open(false);
    const id = await box(m, 'Trip plan\n- [ ] book the hotel\nbring a map');
    await settle(page, m);
    const was = await rect(m, id);
    const menu = async (path) => { const r = await rect(m, id); await m(([x, y]) => map.contextMenu(x, y), [r.left + 30, r.top + 12]); await m((p) => map.pick(p), path); await settle(page, m); };
    await menu(['Turn into', 'Turn into Markdown file']);
    const md = 'Trip plan.md';
    same(await m((p) => map.textOf(p), md), 'Trip plan\n- [ ] book the hotel\nbring a map\n', 'the words are in a file named after the first line, beside the map');
    let f = await file(m, id);
    same([f.file, f.state, f.text], [md, 'open', 'Trip plan\n- [ ] book the hotel\nbring a map'], 'the box shows them');
    same(f.saved, { title: 'Trip plan', doc: md }, 'the map has the name only');
    const now = await rect(m, id);
    ok(same2(now.left, was.left) && same2(now.top, was.top) && same2(now.right, was.right) && same2(now.bottom, was.bottom), `it stays where and as big as it was (${JSON.stringify([was, now])})`);
    ok((await m(() => map.notices())).at(-1).includes(md), 'a notice names the file');
    // Ctrl+Z does not bring the words into the map again: the undo starts at the file.
    await m(() => map.focus()); await page.keyboard.press('Control+z'); await settle(page, m);
    same((await file(m, id)).file, md, 'no undo step');

    // Its page mark opens the file in a new tab.
    const mark = await m((i) => map.noteFilePoint(i, 'open'), id);
    await page.mouse.click(mark.x, mark.y); await settle(page, m);
    same((await m(() => map.openedFiles())).at(-1), { path: md, sub: null, newTab: true }, 'a click on the page mark opens the file in a new tab');

    // Typed in where it stands; the file gets it, and Ctrl+Z reaches the file.
    await page.mouse.dblclick(now.left + 40, now.bottom - 14); await page.waitForTimeout(450);
    await page.keyboard.press('End'); await page.keyboard.type(' and water');
    await page.keyboard.press('Escape'); await settle(page, m);
    same(await m((p) => map.textOf(p), md), 'Trip plan\n- [ ] book the hotel\nbring a map and water\n', 'what is typed in the box is in the file');
    await m(() => map.focus()); await page.keyboard.press('Control+z'); await settle(page, m);
    same(await m((p) => map.textOf(p), md), 'Trip plan\n- [ ] book the hotel\nbring a map\n', 'Ctrl+Z takes it back there too');
    // Changed in Obsidian: the box shows it.
    await m((p) => map.putText(p, 'Trip plan\n- [x] book the hotel\nbring a map\n'), md); await settle(page, m);
    same((await file(m, id)).text, 'Trip plan\n- [x] book the hotel\nbring a map', 'a change from outside shows');
    // Tab and Enter make no Node of it.
    await m((i) => map.selectIds([i]), id); await m(() => map.focus());
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await settle(page, m);
    same((await file(m, id))?.file, md, 'Tab and Enter leave it alone');
    await page.keyboard.press('Escape');

    await menu(['Bring back into this map']);
    f = await file(m, id);
    same([f.file, f.text, f.saved.doc], [null, 'Trip plan\n- [x] book the hotel\nbring a map', null], 'the words are in the map again');
    same(await m((p) => map.hasFile(p), md), false, 'nothing else needs the file: it is in the trash');
    const back = await rect(m, id);
    ok(same2(back.left, was.left) && same2(back.top, was.top), `and it did not move (${JSON.stringify([was, back])})`);
    await page.close();
  });

  await part('note file: a long one is folded away, a missing one is grey (desktop)', async () => {
    const { page, m } = await open(false);
    const md = 'Long.md', long = `Long\n${Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join('\n')}`;
    const id = await box(m, long);
    await m((i) => map.send({ do: 'doc', act: 'make', id: i }), id); await settle(page, m);
    let f = await file(m, id);
    same([f.file, f.row, f.h], [md, 'more', 600], 'a long text is 600 high, with Show all under it');
    await m((i) => { const r = map.noteFile(i); map.look(200, 280 + r.h - 300, 1); }, id); await page.waitForTimeout(200);
    const more = await m((i) => map.noteFilePoint(i, 'more'), id);
    await page.mouse.click(more.x, more.y); await settle(page, m);
    f = await file(m, id);
    ok(f.row === 'less' && f.h > 900, `Show all shows all of it (${f.h})`);
    await m((i) => map.send({ do: 'select', ids: [i] }), id);
    await m((i) => { const r = map.noteFile(i); map.look(200, 280 + r.h - 300, 1); }, id); await page.waitForTimeout(200);
    const less = await m((i) => map.noteFilePoint(i, 'less'), id);
    await page.mouse.click(less.x, less.y); await settle(page, m);
    same((await file(m, id)).h, 600, 'Show less folds it away');
    const r = await rect(m, id);
    ok(r.bottom > 0 && r.top < 800, 'and the box is in view');

    // The file is gone (synced away, moved by hand): a grey box, nothing written; it comes back by itself.
    const saved = await m(() => map.textOf('Long.md'));
    await m(() => map.putText('Long.md', null)); await settle(page, m);
    f = await file(m, id);
    same([f.state, f.row, f.saved.doc], ['gone', 'choose', md], 'grey, with Choose file…');
    await m(() => map.look(200, 280, 1)); await page.waitForTimeout(200);
    const g = await rect(m, id);
    await page.mouse.dblclick(g.left + 40, g.top + 14); await settle(page, m);
    same([await m(() => map.editing()), await m(() => map.hasFile('Long.md'))], [null, false], 'nothing to type in, and no file is made');
    await m((t) => map.putText('Long.md', t), saved); await settle(page, m);
    same((await file(m, id)).state, 'open', 'it is back when the file is');
    // Moved while nobody looked: found by what it held, when it is the only one.
    await m(() => map.putText('Long.md', null)); await settle(page, m);
    await m((t) => map.putText('Notes/Renamed.md', t), saved); await settle(page, m); await settle(page, m);
    f = await file(m, id);
    same([f.file, f.state, f.saved.doc], ['Notes/Renamed.md', 'open', 'Notes/Renamed.md'], 'a moved file is found again');
    // Another one chosen by hand.
    await m(() => { map.putText('Notes/Renamed.md', null); map.putText('Other.md', 'Quite another note\n'); }); await settle(page, m);
    const choose = await m((i) => map.noteFilePoint(i, 'choose'), id);
    await page.mouse.click(choose.x, choose.y); await settle(page, m);
    await page.keyboard.type('Other'); await page.keyboard.press('Enter'); await settle(page, m);
    f = await file(m, id);
    same([f.file, f.state, f.text], ['Other.md', 'open', 'Quite another note'], 'Choose file… shows the one picked');
    // Deleting the box leaves the file.
    await m((i) => map.selectIds([i]), id); await m(() => map.focus()); await page.keyboard.press('Delete'); await settle(page, m);
    same(await m(() => map.textOf('Other.md')), 'Quite another note\n', 'a deleted box leaves its file');
    ok((await m(() => map.notices())).at(-1).includes('Other.md'), 'and a notice says so');
    await page.close();
  });

  await part('note file: a file something else needs is asked about (desktop)', async () => {
    const { page, m } = await open(false);
    const id = await box(m, 'Shared words');
    await m((i) => map.send({ do: 'doc', act: 'make', id: i }), id); await settle(page, m);
    await m(() => { map.putText('Shared words.md', '---\nstatus: draft\n---\nShared words\n'); map.putText('Diary.md', 'see [[Shared words]]\n'); }); await settle(page, m);
    same((await file(m, id)).text, 'Shared words', 'the properties are not shown in the box');
    await m((i) => map.send({ do: 'doc', act: 'back', id: i }), id); await page.waitForTimeout(450);
    const d = (await m(() => map.dialogs())).at(-1);
    ok(d && d.text.includes('properties') && d.text.includes('Diary.md'), `the window says why (${JSON.stringify(d)})`);
    await page.keyboard.press('Enter'); await settle(page, m);
    const f = await file(m, id);
    same([f.file, f.text, await m(() => map.textOf('Shared words.md'))], [null, 'Shared words', '---\nstatus: draft\n---\nShared words\n'], 'Enter keeps the file, and the words are in the map');
    await page.close();
  });

  await part('note file: make, read, type and bring back with a finger (phone)', async () => {
    const { page, m } = await open(true);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page, m); };
    const id = await box(m, 'Buy\n- eggs', { x: 0, y: 1000, width: 180 });
    await m(() => map.look(-60, 900, 1)); await settle(page, m);
    const mid = async () => { const r = await rect(m, id); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; };
    await tap(await mid());
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Turn into Markdown file'])); await settle(page, m);
    same(await m(() => map.textOf('Buy.md')), 'Buy\n- eggs\n', 'the ⋮ menu makes the file');
    // The page mark of the selected note takes a finger, and opens the file.
    const mark = await m((i) => map.noteFilePoint(i, 'open'), id);
    ok(mark.w >= 43 && mark.h >= 43, `44 px for a finger (${mark.w} x ${mark.h})`);
    await tap(mark);
    same((await m(() => map.openedFiles())).at(-1), { path: 'Buy.md', sub: null, newTab: true }, 'a tap on the page mark opens the file');
    // The note page: named after the file; a tick and typing go into the file.
    await tap(await mid());
    if (!(await m(() => map.notePage()))) await tap(await mid());
    const p = await m(() => map.notePage());
    same([p?.id, p?.label], [id, 'Buy'], 'the note page names the file');
    await tap(await m(() => map.pagePoint('.fn-li', 0)));
    await page.keyboard.press('End'); await page.keyboard.type(' and milk');
    await m(() => document.querySelector('[data-note-page] .fn-page-back').click()); await settle(page, m);
    same(await m(() => map.textOf('Buy.md')), 'Buy\n- eggs and milk\n', 'what is typed in the page is in the file');
    // Gone: no page opens, Choose file… is there.
    await m(() => map.putText('Buy.md', null)); await settle(page, m);
    await tap(await mid()); await tap(await mid());
    same([(await file(m, id)).state, await m(() => map.notePage())], ['gone', null], 'a missing file has no page to read');
    await m(() => map.putText('Buy.md', 'Buy\n- eggs and milk\n')); await settle(page, m);
    await m((i) => map.selectIds([i]), id); await settle(page, m);
    await m(() => map.clickButton('⋮')); await m(() => map.pick(['Bring back into this map'])); await settle(page, m);
    const f = await file(m, id);
    same([f.file, f.text, await m(() => map.hasFile('Buy.md'))], [null, 'Buy\n- eggs and milk', false], 'the ⋮ menu brings it back');
    await page.close();
  });
}
