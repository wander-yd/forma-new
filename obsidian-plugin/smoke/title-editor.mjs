// A Node's title typed in the note box's editor on the desktop (design node-title-editing.md, option A, step A2):
// format keys, the link box and the top bar work in a title; list and heading signs stay words; Enter ends the title,
// Shift+Enter starts a new line, Esc leaves it as it was; a free-floating Node keeps its top-left corner as its title grows.
export async function titleEditorChecks({ part, open, ok, same }) {
  const topOff = async (page, id) => (await page.locator(`.fn-top [data-top="${id}"]`).first().getAttribute('aria-disabled')) === 'true';

  await part('Node title in the note editor (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(150);
    const edit = async (title) => { await m((t) => { map.select([t]); map.focus(); }, title); await page.keyboard.press('F2'); await settle(); };
    const tree = () => m(() => map.tree());
    // Places in map units: the view may pan to the caret while typing or saving.
    const at = (t) => m((t) => { const r = map.rect(t), v = map.viewport(); return { x: (r.left - v.tx) / v.scale, y: (r.top - v.ty) / v.scale, right: (r.right - v.tx) / v.scale }; }, t);
    const near = (a, b) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;
    // Only what is near the screen is drawn: look at a place (map units) before working there.
    const show = async (x, y) => { await m(([x, y]) => map.look(x - 300, y - 250, 1), [x, y]); await settle(); };

    // F2 opens the formatted editor with the whole title picked, like the text box did.
    await edit('A1');
    ok(await m(() => !!document.querySelector('.fn-editor-wrap.fn-title-editor .fn-editor')), 'a Node title opens in the note editor');
    same(await page.evaluate(() => String(getSelection())), 'A1', 'the whole title is picked');
    // The top bar is live for words, grey for what a title has no use for.
    same(await topOff(page, 'bold'), false, 'bold in the top bar works while a title is typed in');
    same(await topOff(page, 'bullet'), true, 'bullets are grey in a title');

    // No table tools in the bar for a title (a title has no tables of its own).
    same(await m(() => { const b = document.querySelector('.fn-top [data-group="table"]'); return !!b && b.offsetParent !== null; }), false, 'no table tools for a title');

    // Ctrl+B makes the picked words bold; Enter ends the title and saves it.
    await page.keyboard.type('plan');
    await page.keyboard.press('Shift+Home');
    await page.keyboard.press('Control+b');
    await page.keyboard.press('Enter'); await settle();
    ok((await tree()).includes('A(**plan**,A2)'), `Ctrl+B in a title saves bold words (${await tree()})`);
    same(await m(() => map.noteEditorOpen()), false, 'Enter ends the title');

    // Ctrl+K opens the link box.
    await edit('**plan**');
    await page.keyboard.press('Control+k'); await settle();
    ok(await m(() => !!document.querySelector('.fn-linkbox')), 'Ctrl+K opens the link box in a title');
    await page.keyboard.press('Escape'); await settle();
    // Esc leaves the title as it was.
    await page.keyboard.type('gone');
    await page.keyboard.press('Escape'); await settle();
    ok((await tree()).includes('A(**plan**,A2)'), `Esc leaves the title as it was (${await tree()})`);

    // List and heading signs stay words; Shift+Enter starts a new line.
    await edit('A2');
    await page.keyboard.type('1. step');
    same(await m(() => document.querySelectorAll('.fn-editor ol, .fn-editor ul, .fn-editor h1').length), 0, '"1. " does not start a list in a title');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('# not a heading');
    await page.keyboard.press('Enter'); await settle();
    ok((await tree()).includes('A(**plan**,1. step\n# not a heading)'), `the title keeps its signs as words, on two lines (${JSON.stringify(await tree())})`);

    // A free-floating Node keeps its top-left corner while its title grows and after it is saved.
    await show(900, 400);
    await m(() => map.addFloating([{ id: 'loose', title: 'Loose', position: { x: 900, y: 400 } }])); await settle();
    const before = await at('Loose');
    await edit('Loose');
    const wrapAt = () => m(() => { const r = document.querySelector('.fn-title-editor').getBoundingClientRect(), v = map.viewport(); return { x: (r.left - v.tx) / v.scale, y: (r.top - v.ty) / v.scale }; });
    const opened = await wrapAt();
    await page.keyboard.press('End');
    await page.keyboard.type(' and a much longer title');
    await settle();
    const typing = await wrapAt();
    ok(near(typing, opened), `the editor does not move while the title grows (${JSON.stringify([opened, typing])})`);
    await page.keyboard.press('Enter'); await settle();
    const after = await at('Loose and a much longer title');
    ok(near(after, before), `the Node keeps its top-left corner (${JSON.stringify([before, after])})`);
    ok(after.right > before.right + 30, 'and grows to the right');

    // A press on the blank space ends the title and keeps what was typed (as the text box did).
    await edit('B');
    await page.keyboard.type('Beta');
    await page.mouse.click(30, 300); await settle();
    same(await m(() => map.noteEditorOpen()), false, 'a press on the blank space ends the title');
    ok((await tree()).includes(',Beta)'), `…and keeps what was typed (${await tree()})`);
    await m(() => map.undo()); await settle();

    // Undo takes the whole edit back in one step.
    await m(() => map.undo()); await settle();
    ok((await tree()).includes('[Loose]'), `one undo takes the edit back (${await tree()})`);
    // Moved from outside while its title is typed in (a reload from disk): it stays where it was moved, also after saving.
    await show(600, 300);
    await m(() => map.addFloating([{ id: 'drift', title: 'Drift', position: { x: 600, y: 300 } }])); await settle();
    await edit('Drift');
    await page.keyboard.press('End');
    await page.keyboard.type(' longer');
    await settle();
    const unmoved = await at('Drift');
    const moved = { x: unmoved.x, y: unmoved.y + 100 };
    await m(() => map.movedOutside('drift', 0, 100)); await settle();
    const movedWhileTyping = await at('Drift');
    ok(near(movedWhileTyping, moved), `a Node moved from outside while typed in is drawn where it was moved (${JSON.stringify([unmoved, movedWhileTyping])})`);
    await page.keyboard.press('Enter'); await settle();
    const movedSaved = await at('Drift longer');
    ok(near(movedSaved, moved), `…and keeps the move when saved (${JSON.stringify([moved, movedSaved])})`);

    // A floating Node with no stored place (an older file): it does not jump when its title is saved.
    await show(0, 600);
    await m(() => map.addFloating([{ id: 'old', title: 'Old' }])); await settle();
    await edit('Old');
    await page.keyboard.press('End');
    await page.keyboard.type(' and longer');
    await settle();
    const oldTyping = await at('Old');
    await page.keyboard.press('Enter'); await settle();
    const oldSaved = await at('Old and longer');
    ok(near(oldSaved, oldTyping), `a Node with no stored place does not jump on save (${JSON.stringify([oldTyping, oldSaved])})`);

    // A floating Node just left of the central Node grows its branches left; a longer title does not flip them right.
    await show(-20, 1200);
    await m(() => map.addFloating([{ id: 'west', title: 'W', position: { x: -20, y: 1200 }, children: { attached: [{ id: 'westkid', title: 'Kid' }] } }])); await settle();
    const westBefore = await m(() => [map.rect('W'), map.rect('Kid')]);
    ok(westBefore[1].right <= westBefore[0].left, 'its branch is on its left');
    await edit('W');
    await page.keyboard.press('End');
    await page.keyboard.type(' with a much much longer title');
    await page.keyboard.press('Enter'); await settle();
    const [west, kid] = await m(() => [map.rect('W with a much much longer title'), map.rect('Kid')]);
    ok(kid.right <= west.left, `its branch stays on its left after a longer title (${JSON.stringify([west, kid])})`);

    // Shift+Enter right after opening (the whole title picked): the title becomes a line break, as in the text box.
    await edit('Drift longer');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('fresh');
    same(await m(() => map.editing()), '\nfresh', 'Shift+Enter on the picked title starts a new line in its place');
    await page.keyboard.press('Escape'); await settle();

    // A Node with a note: the words being typed stop before its page icon and wrap where the drawn title will.
    await show(300, 200);
    await m(() => map.setNoteOf('B', 'a note'));
    await settle();
    await edit('B');
    await page.keyboard.type('a title long enough to wrap onto a second line in the editor of this Node with a note');
    await settle();
    const fit = await m(() => {
      const w = document.querySelector('.fn-title-editor').getBoundingClientRect(), r = map.rect('B'), v = map.viewport();
      const t = document.querySelector('.fn-title-editor .fn-editor').getBoundingClientRect();
      return { wrapRight: w.right, iconLeft: r.right - 20 * v.scale, textH: t.height / v.scale, boxH: (r.bottom - r.top) / v.scale };
    });
    ok(fit.wrapRight <= fit.iconLeft + 1, `the words stop before the page icon (${JSON.stringify(fit)})`);
    ok(fit.boxH - fit.textH < 30, `the box is as tall as the lines shown (${JSON.stringify(fit)})`);
    await page.keyboard.press('Escape'); await settle();
    await m(() => map.setNoteOf('B', ''));

    // Lines cut from a note carry their line ids; a title has none, so they are left out.
    await edit('B');
    await m(() => map.pasteText('Buy milk ^ab12cd'));
    await settle();
    same(await m(() => map.editing()), 'Buy milk', 'a line cut from a note comes into a title without its line id');
    await page.keyboard.press('Escape'); await settle();

    // An input method (Chinese, Japanese) confirming a word with Enter does not end the title.
    await edit('B');
    await page.keyboard.type('ni');
    const composingEnter = await m(() => {
      const ed = document.querySelector('.fn-title-editor .fn-editor');
      ed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 229, isComposing: true, bubbles: true, cancelable: true }));
      return map.editing();
    });
    same(composingEnter, 'ni', 'Enter while an input method is composing leaves the title open');
    await page.keyboard.press('Escape'); await settle();

    // The top bar's Picture button in a title takes pictures, not videos.
    await edit('B');
    await page.keyboard.press('End');
    const pictureBtn = page.locator('.fn-top [data-top="picture"]:visible').first();
    await pictureBtn.waitFor();
    same(await pictureBtn.getAttribute('aria-disabled'), 'false', 'the Picture button works in a title');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), pictureBtn.click()]);
    await chooser.setFiles([{ name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from([0, 0, 0, 24, 102, 116, 121, 112]) }]);
    await page.waitForTimeout(500);
    same(await m(() => map.editing()), 'B', 'a video picked with the Picture button does not go into a title');
    await page.keyboard.press('Escape'); await settle();

    // Esc closes the bar's colours first; the title stays open with what was typed.
    await show(300, 200);
    await edit('B');
    await page.keyboard.type('Buy milk');
    await page.keyboard.press('Shift+Home'); await settle();
    const more = await m(() => { const r = document.querySelector('.fn-sel-bar [data-sel="colours"]')?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; });
    ok(more !== null, 'the bar beside the picked words shows in a title');
    await page.mouse.click(more.x, more.y); await settle();
    same(await m(() => !!document.querySelector('.fn-sel-palette:not([hidden])')), true, 'its colours open');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => !!document.querySelector('.fn-sel-palette:not([hidden])')), false, 'Esc closes the colours');
    same(await m(() => map.editing()), 'Buy milk', '…and keeps the title open with what was typed');
    await page.keyboard.press('Escape'); await settle();

    // The central Node's title: white words and a white caret on its dark fill.
    await edit('Central');
    same(await m(() => { const e = document.querySelector('.fn-title-editor .fn-note'); const c = getComputedStyle(e); return [c.color, c.caretColor]; }), ['rgb(255, 255, 255)', 'rgb(255, 255, 255)'], 'the central Node\'s words and caret are white');
    await page.keyboard.press('Escape'); await settle();

    // A heading, list or table pasted from a web page: its words, as lines (the same as a drop), no signs.
    await edit('B');
    await m(() => map.pasteHtml('<h2>Plan</h2><ul><li>one</li></ul><table><tr><td>A</td><td>B</td></tr></table>', 'Plan\none\nA B'));
    await settle();
    const pastedTitle = await m(() => map.editing());
    ok(!/[#|]|^- /m.test(pastedTitle) && pastedTitle.includes('Plan') && pastedTitle.includes('one'), `a pasted heading, list and table come in as words (${JSON.stringify(pastedTitle)})`);
    await page.keyboard.press('Escape'); await settle();

    // A table or list dragged in from a web page: lines of words in a title, never a table or list.
    await edit('B');
    await page.keyboard.press('End');
    await m(() => {
      const ed = document.querySelector('.fn-title-editor .fn-editor');
      const r = ed.getBoundingClientRect();
      const dt = new DataTransfer();
      dt.setData('text/html', '<ul><li>one</li></ul><table><tr><td>A</td><td>B</td></tr></table>');
      dt.setData('text/plain', 'one\nA B');
      ed.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: r.right - 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
    });
    await settle();
    same(await m(() => document.querySelectorAll('.fn-title-editor table, .fn-title-editor ul, .fn-title-editor ol').length), 0, 'a dropped table or list is no table or list in a title');
    ok(!(await m(() => map.editing())).includes('| A |'), `…and is not written as a table (${JSON.stringify(await m(() => map.editing()))})`);
    await page.keyboard.press('Escape'); await settle();

    // A file pasted into a title: a picture goes in (as with the text box), any other file does not (a title has no file cards).
    await edit('B');
    await page.keyboard.press('End');
    await m(() => map.pasteFile('report.pdf', 'application/pdf', [37, 80, 68, 70, 45, 49, 46, 52]));
    await page.waitForTimeout(400);
    same(await m(() => map.editing()), 'B', 'a PDF pasted into a title is not put in it');
    await page.keyboard.press('Escape'); await settle();

    // Formatted words: the corner stays too (the size drawn after saving is measured from the drawing, not the editor).
    await show(900, 700);
    await m(() => map.addFloating([{ id: 'fmt', title: 'Fmt', position: { x: 900, y: 700 } }])); await settle();
    const fmtBefore = await at('Fmt');
    await edit('Fmt');
    await page.keyboard.type('**Heavy words here** and ==marked words== too');
    await page.keyboard.press('Enter'); await settle();
    const fmtAfter = await at('**Heavy words here** and ==marked words== too');
    ok(near(fmtAfter, fmtBefore), `a formatted title keeps the corner too (${JSON.stringify([fmtBefore, fmtAfter])})`);

    // A floating Node with its own branch: the branch moves with it while its title grows, never under it.
    await show(300, 900);
    await m(() => map.addFloating([{ id: 'tree', title: 'Tree', position: { x: 300, y: 900 }, children: { attached: [{ id: 'twig', title: 'Twig' }] } }])); await settle();
    await edit('Tree');
    await page.keyboard.press('End');
    await page.keyboard.type(' with a much longer title');
    await settle();
    const [treeBox, twigBox] = await m(() => [map.rect('Tree'), map.rect('Twig')]);
    ok(twigBox.left >= treeBox.right, `the branch stays clear of the Node while its title grows (Node right ${treeBox.right}, branch left ${twigBox.left})`);
    await page.keyboard.press('Escape'); await settle();

    await page.close();
  });

  // A floating Node whose branch holds a board: the board kept its corner when it grew (the map was shifted on screen
  // for this session); saving a longer title of the Node does not move the map by that shift again.
  await part('Node title in the note editor: a branch with a board (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = () => page.waitForTimeout(450);
    const place = (t) => m((t) => { const r = map.rect(t), v = map.viewport(); return { x: (r.left - v.tx) / v.scale, y: (r.top - v.ty) / v.scale }; }, t);
    await m(() => {
      map.addFloating([{ id: 'island', title: 'Island', position: { x: 600, y: 300 }, children: { attached: [
        { id: 'plan', title: 'Plan board', children: { attached: [{ id: 'work', title: 'Work', children: { attached: [{ id: 'one', title: 'Card one' }, { id: 'two', title: 'Card two' }] } }] } },
      ] } }]);
      map.look(300, 0, 1);
    });
    await settle();
    const p = await at('Plan board');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await m(() => map.pick(['Turn into', 'Turn into Kanban'])); await settle();
    // A card made taller: the board keeps its corner, so the map it is in is shifted on screen.
    await page.locator('[data-task="one"]').dblclick(); await settle();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('more words under the card\nand more\nand more');
    await page.keyboard.press('Escape'); await settle();
    const before = await place('Island');
    await m(() => { map.select(['Island']); map.focus(); });
    await page.keyboard.press('F2'); await settle();
    await page.keyboard.press('End');
    await page.keyboard.type(' longer');
    await page.keyboard.press('Enter'); await settle();
    const after = await place('Island longer');
    ok(Math.abs(after.x - before.x) <= 1 && Math.abs(after.y - before.y) <= 1, `the Node keeps its corner (${JSON.stringify([before, after])})`);
    await page.close();
  });
}
