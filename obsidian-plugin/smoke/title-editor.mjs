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

    // F2 opens the formatted editor with the whole title picked, like the text box did.
    await edit('A1');
    ok(await m(() => !!document.querySelector('.fn-editor-wrap.fn-title-editor .fn-editor')), 'a Node title opens in the note editor');
    same(await page.evaluate(() => String(getSelection())), 'A1', 'the whole title is picked');
    // The top bar is live for words, grey for what a title has no use for.
    same(await topOff(page, 'bold'), false, 'bold in the top bar works while a title is typed in');
    same(await topOff(page, 'bullet'), true, 'bullets are grey in a title');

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
    await m(() => map.addFloating([{ id: 'loose', title: 'Loose', position: { x: 900, y: 400 } }])); await settle();
    const before = await m(() => map.rect('Loose'));
    await edit('Loose');
    const wrapBox = () => m(() => document.querySelector('.fn-title-editor').getBoundingClientRect().toJSON());
    const opened = await wrapBox();
    await page.keyboard.press('End');
    await page.keyboard.type(' and a much longer title');
    await settle();
    const typing = await wrapBox();
    ok(Math.abs(typing.left - opened.left) <= 1 && Math.abs(typing.top - opened.top) <= 1, `the editor does not move while the title grows (${opened.left},${opened.top} → ${typing.left},${typing.top})`);
    await page.keyboard.press('Enter'); await settle();
    const after = await m(() => map.rect('Loose and a much longer title'));
    ok(Math.abs(after.left - before.left) <= 1 && Math.abs(after.top - before.top) <= 1, `the Node keeps its top-left corner (${before.left},${before.top} → ${after.left},${after.top})`);
    ok(after.right > before.right + 50, 'and grows to the right');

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
    // A file pasted into a title: a picture goes in (as with the text box), any other file does not (a title has no file cards).
    await edit('B');
    await page.keyboard.press('End');
    await m(() => map.pasteFile('report.pdf', 'application/pdf', [37, 80, 68, 70, 45, 49, 46, 52]));
    await page.waitForTimeout(400);
    same(await m(() => map.editing()), 'B', 'a PDF pasted into a title is not put in it');
    await page.keyboard.press('Escape'); await settle();

    // Formatted words: the corner stays too (the size drawn after saving is measured from the drawing, not the editor).
    await m(() => map.addFloating([{ id: 'fmt', title: 'Fmt', position: { x: 900, y: 700 } }])); await settle();
    const fmtBefore = await m(() => map.rect('Fmt'));
    await edit('Fmt');
    await page.keyboard.type('**Heavy words here** and ==marked words== too');
    await page.keyboard.press('Enter'); await settle();
    const fmtAfter = await m(() => map.rect('**Heavy words here** and ==marked words== too'));
    ok(Math.abs(fmtAfter.left - fmtBefore.left) <= 1 && Math.abs(fmtAfter.top - fmtBefore.top) <= 1, `a formatted title keeps the corner too (${fmtBefore.left},${fmtBefore.top} → ${fmtAfter.left},${fmtAfter.top})`);

    // A floating Node with its own branch: the branch moves with it while its title grows, never under it.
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
}
