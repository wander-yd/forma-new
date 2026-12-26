// PR B. Exercise real keys and the actual SVG, including the delayed reveal window.
export async function tableChecks({ part, open, ok, same }) {
  const table = '| Item | Next |\n|---|---|\n|  | X |';
  const begin = async (text, zoom, nearRoot = false) => {
    const ctx = await open(false);
    const { page, m } = ctx;
    const id = await m(([t, z, near]) => {
      const [x, y] = near ? [300, 200] : [2700, 1300];
      const [i] = map.addNotes([{ text: t, x, y }, { text: 'Pin', x: x + 300, y: y + 150 }]);
      map.look(near ? -150 : x - 200, near ? -120 : y - 150, z);
      return i;
    }, [text, zoom, nearRoot]);
    const box = () => m(i => map.note(i).box, id);
    const pin = () => m(() => [map.viewport(), map.rect('note:Pin')]);
    const before = await pin(), origin = await box();
    const check = async label => {
      for (const wait of [0, 450]) {
        if (wait) await page.waitForTimeout(wait);
        same(await pin(), before, label + ' viewport + reference after ' + wait);
        const b = await box();
        ok(Math.hypot(b.x - origin.x, b.y - origin.y) * zoom < 1, label + ' fixed corner');
      }
    };
    const r = await page.locator('g[data-id="' + id + '"] rect').first().boundingBox();
    await page.mouse.click(r.x + 12, r.y + 10);
    return { ...ctx, id, box, check };
  };

  // Step 7. The table tools are in the top bar (design table-tools.md, T2): the ▦ button puts a table in a blank line, and
  // while the caret is in a table the group of table buttons shows next to it.
  const tools = (page) => {
    const bar = page.locator('.fn-top');
    const toggle = bar.locator('[data-top="table"]');
    const group = bar.locator('[data-group="table"]');
    const run = async (label) => {
      if (!label) await toggle.click({ timeout: 2000 });
      else if (/^Insert/.test(label)) await bar.getByRole('button', { name: label, exact: true }).click({ timeout: 2000 });
      else {
        // Delete and the sizes are in the menus of the Delete and Column width buttons.
        await bar.locator(/^Delete/.test(label) ? '[data-top="tbl-delete"]' : '[data-top="tbl-size"]').click({ timeout: 2000 });
        await bar.locator('.fn-top-menu').getByRole('button', { name: label, exact: true }).click({ timeout: 2000 });
      }
      ok(await page.locator('.fn-editor:focus').count() === 1, (label || 'Insert') + ' keeps focus');
    };
    const grid = page.locator('.fn-editor table');
    const values = () => grid.evaluate(t => Array.from(t.rows, r => Array.from(r.cells, c => c.textContent)));
    return { bar, toggle, group, run, grid, values };
  };

  await part('desktop create a table in a blank note', async () => {
    const { page, m, id, check } = await begin('Draft', 1.5);
    const { toggle, group, run, grid, values } = tools(page);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    ok(await toggle.isVisible() && !(await group.isVisible()), 'the table button, and no table tools, on an empty line');
    await run();
    same(await values(), Array(3).fill(['', '', '']), '3 by 3 empty table');
    same(await grid.locator('th').count(), 3, 'one header');
    const bounds = await grid.boundingBox();
    const empty = await m(i => map.note(i).box, id);
    ok(empty.h * 1.5 >= bounds.height, 'blank rows fit the live note');
    await check('insert');
    await page.keyboard.press('Control+z');
    same(await m(() => map.editing()), '', 'one undo removes the new table');
    await check('undo insert');
    await page.keyboard.press('Control+y');
    await check('redo insert');
    await page.keyboard.type('Name');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Next');
    await page.keyboard.press('Shift+Tab');
    same(await m(() => getSelection().anchorNode.parentElement.closest('th')?.cellIndex), 0, 'back to first header');
    same(await page.locator('.fn-sel-bar:visible').count(), 0, 'Tab into a cell selects its words but shows no format bar');
    await grid.locator('td').first().click();
    await page.keyboard.type('- one');
    await page.keyboard.press('Tab');
    same((await values())[1][0], '\t• one', 'new cell list indents');
    await page.keyboard.press('Shift+Tab');
    same((await values())[1][0], '• one', 'new cell list outdents');
    await grid.locator('td').last().click();
    await page.keyboard.press('Tab');
    await page.keyboard.type('End');
    same(await values(), [['Name','Next',''],['• one','',''],['','',''],['End','','']], 'last Tab added a row');
    await check('new table Tab');
    const md = await m(() => map.editing());
    ok(md.startsWith('| Name | Next |') && md.includes('| --- | --- | --- |'), 'pipe Markdown');
    await page.keyboard.press('Escape');
    await check('save table');
    const blank = await page.locator('g[data-id="' + id + '"] tr').nth(2).boundingBox();
    ok(blank.height >= 18 * 1.5, 'a saved blank row keeps its line height');
    same(await page.locator('.fn-table-bar').count(), 0, 'table list holder removed on close');
    ok(!(await group.isVisible()), 'the table tools go with the note');
    const note = await m(i => map.note(i), id);
    ok(note.tags.includes('table') && note.fits && note.scrollFits && note.text.includes('End'), 'new table fits saved note');
    // The rendered SVG note ignores pointer events. Use a real click at the header.
    const header = await page.locator('g[data-id="' + id + '"] th').first().boundingBox();
    await page.mouse.click(header.x + 8, header.y + 8);
    same(await m(() => map.editing()), md, 'reopen keeps exact Markdown');
    same((await values())[3][0], 'End', 'reopen keeps last row');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(450);
    const pin = () => m(() => [map.viewport(), map.rect('note:Pin')]);
    const before = await pin();
    const title = 'note:| Name |';
    const mid = await m(t => map.point(t), title);
    await page.mouse.move(mid.x, mid.y);
    const grip = await m(t => map.point(t, 'grip'), title);
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.click(grip.x, grip.y, { button: 'right' });
    await m(p => map.contextMenu(p.x, p.y), grip);
    await m(() => map.pick(['Turn into', 'Turn into one node']));
    same(await pin(), before, 'convert keeps viewport and reference');
    await page.waitForTimeout(450);
    same(await pin(), before, 'convert keeps viewport and reference after 450ms');
    const node = await m(i => map.note(i), id);
    ok(!(await m(() => map.noteIds())).includes(id), 'converted the note into a Node');
    ok(node.tags.includes('table') && node.fits && node.scrollFits && node.text.includes('End') && !node.text.includes('|'), 'new table fits one Node');
    await page.close();
  });

  await part('desktop edit table rows and columns', async () => {
    for (const z of [1, 1.5]) {
      const { page, m, check } = await begin('Before\n| A | B |\n|:---|---:|\n| C | D |\nAfter', z, z === 1);
      const { run, grid, values } = tools(page);
      const original = await m(() => map.editing());
      for (const [label, expected] of [
        ['Insert row above', [['A','B'],['',''],['C','D']]],
        ['Insert row below', [['A','B'],['C','D'],['','']]],
        ['Insert column left', [['A','','B'],['C','','D']]],
        ['Insert column right', [['A','B',''],['C','D','']]],
        ['Delete row', [['A','B']]],
        ['Delete column', [['A'],['C']]],
        ['Delete table', null],
      ]) {
        await grid.locator('td').last().click();
        await run(label);
        if (expected) same(await values(), expected, label + ' targets D');
        else same(await m(() => map.editing()), 'Before\nAfter', 'delete only the table');
        await check(label);
        await page.keyboard.press('Control+z');
        same(await m(() => map.editing()), original, 'undo ' + label + ' restores alignment and text');
        await check('undo ' + label);
      }
      await grid.locator('th').first().click();
      await run('Insert row above');
      same(await grid.locator('th').allTextContents(), ['', ''], 'new top row is the only header');
      same(await grid.locator('td').allTextContents(), ['A','B','C','D'], 'old header becomes data');
      ok((await m(() => map.editing())).includes('| :--- | ---: |'), 'alignment survives new header');
      await grid.locator('th').first().click();
      await run('Delete row');
      same(await grid.locator('th').allTextContents(), ['A','B'], 'promote next row on header deletion');
      await check('header edits');
      await page.close();
    }
  });

  await part('desktop scroll a table menu in a short pane', async () => {
    const { page, m } = await begin(table, 1);
    await page.setViewportSize({ width: 840, height: 200 });
    await page.waitForTimeout(450);
    await m(() => map.look(2500, 1220, 1));
    const { toggle, grid } = tools(page);
    await grid.locator('th').first().click();
    await page.waitForTimeout(450);
    const before = await m(() => map.viewport());
    await toggle.click();
    const menu = page.locator('.fn-table-menu');
    ok(await menu.evaluate(el => el.scrollHeight > el.clientHeight), 'short pane constrains menu height');
    await menu.hover();
    await page.mouse.wheel(0, 220);
    await page.waitForTimeout(450);
    ok(await menu.evaluate(el => el.scrollTop > 0), 'wheel scrolls the menu');
    same(await m(() => map.viewport()), before, 'scrolling table actions does not pan the map');
    await page.keyboard.press('Escape');
    ok(!(await menu.isVisible()) && (await m(() => map.editing())) === table, 'Escape closes just the menu');
    await page.close();
  });

  await part('desktop insert a column in a header-only table', async () => {
    const { page, check } = await begin('| H |\n|---|', 1);
    const { run, grid } = tools(page);
    await grid.locator('th').first().click();
    await run('Insert column right');
    same(await grid.locator('th').allTextContents(), ['H', ''], 'new header cell is a header before reload');
    await grid.locator('th').first().click();
    await run('Insert column left');
    same(await grid.locator('th').allTextContents(), ['', 'H', ''], 'left and right header cells match');
    await check('header-only column');
    await page.close();
  });

  await part('desktop note grows on trailing spaces', async () => {
    for (const z of [1, 1.5]) {
      const { page, m, box, check } = await begin('A long enough line', z);
      await page.keyboard.press('Control+End');
      const before = await box();
      await page.keyboard.press('Space');
      const one = await box();
      for (let i = 0; i < 5; i++) await page.keyboard.press('Space');
      const six = await box();
      ok(one.w > before.w && six.w > one.w, 'spaces grow immediately ' + JSON.stringify([before,one,six]));
      ok((await m(() => map.editing())).endsWith('      '), 'six spaces actually entered');
      await check('spaces');
      await page.keyboard.press('Escape');
      await check('close');
      await page.close();
    }
  });

  await part('desktop longest cell grows on spaces', async () => {
    const { page, box, check } = await begin(table.replace(' X |', ' Longest cell here |'), 1.5);
    const cell = page.locator('.fn-editor td').last();
    await cell.click();
    await page.keyboard.press('End');
    const initial = await box();
    await page.keyboard.press('Space');
    const one = await box();
    for (let i = 0; i < 5; i++) await page.keyboard.press('Space');
    const six = await box();
    same(await cell.textContent(), 'Longest cell here      ', 'spaces entered at end of last cell');
    ok(one.w > initial.w && six.w > one.w, 'cell spaces grow immediately ' + JSON.stringify([initial, one, six]));
    await check('cell spaces');
    await page.close();
  });

  await part('desktop bold bullet depth survives reload', async () => {
    const { page, m, id, check } = await begin(table.replace(' X |', ' **• bold** |'), 1);
    const cell = page.locator('.fn-editor td').last();
    await cell.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Tab');
    same(await cell.textContent(), '\t• bold', 'indented the bold bullet');
    await page.keyboard.press('Escape');
    await check('bold item');
    const drawn = await m(i => map.note(i), id);
    ok(drawn.text?.includes('\t• bold') && drawn.tags.includes('strong'), 'formatted item retains its indent after saving');
    const r = await page.locator('g[data-id="' + id + '"] rect').first().boundingBox();
    await page.mouse.click(r.x + 12, r.y + 10);
    same(await cell.textContent(), '\t• bold', 'formatted item keeps its depth on reopen');
    await page.close();
  });

  await part('desktop cell bullets and Tab priority', async () => {
    const { page, m, id, check } = await begin(table, 1.5);
    const cells = page.locator('.fn-editor td');
    await cells.first().click();
    const active = () => m(() => [...document.querySelectorAll('.fn-editor td')].findIndex(td => td.contains(getSelection().anchorNode)));
    await page.keyboard.type('- first');
    ok((await cells.first().innerText()).includes('• first'), 'dash + space becomes a bullet');
    await page.keyboard.press('Tab');
    same(await active(), 0, 'Tab stays on a list item');
    const indented = await m(() => map.editing());
    await page.keyboard.press('Shift+Tab');
    same(await active(), 0, 'Shift+Tab stays on a list item');
    ok(indented !== await m(() => map.editing()), 'outdent changes the saved depth');
    await page.keyboard.press('Tab');
    await check('cell indent');
    await page.keyboard.press('Escape');
    await check('save list');
    const saved = await m(i => map.note(i), id);
    ok(saved.text.includes('\t• first'), 'saved list displays a bullet');
    await page.close();
  });

  await part('desktop plain table navigation', async () => {
    const { page, m, check } = await begin(table, 1);
    const cells = page.locator('.fn-editor td');
    await cells.first().click();
    const active = () => m(() => [...document.querySelectorAll('.fn-editor td')].findIndex(td => td.contains(getSelection().anchorNode)));
    for (const [key, index] of [['Tab',1],['Shift+Tab',0],['Tab',1],['Tab',2]]) {
      await page.keyboard.press(key);
      same(await active(), index, 'plain cell ' + key);
    }
    same(await cells.count(), 4, 'Tab appended one row');
    await check('add row');
    await page.close();
  });

  await part('central table contrasts with a light theme', async () => {
    const { page, m } = await open(false);
    await m(() => {
      document.body.style.setProperty('--text-normal', '#222');
      document.body.style.setProperty('--background-primary', '#fff');
      document.body.style.setProperty('--background-secondary', '#eee');
      map.select(['Central']);
      map.focus();
    });
    await page.keyboard.press('F2');
    await page.keyboard.insertText(table);
    await page.keyboard.press('Enter');
    const colors = await m(() => {
      const grid = document.querySelector('g[data-id] .fn-note:has(td)');
      if (!grid) return null;
      return [getComputedStyle(grid).backgroundColor, getComputedStyle(grid.querySelector('td')).color,
        getComputedStyle(grid.querySelector('th')).backgroundColor];
    });
    same(colors, ['rgb(255, 255, 255)', 'rgb(34, 34, 34)', 'rgb(238, 238, 238)'], 'central table pairs theme text with theme backgrounds');
    await page.close();
  });

  await part('ordinary SVG performance', async () => {
    for (const mobile of [false, true]) {
      const { page, m } = await open(mobile);
      const info = await m(() => {
        map.look(2500, 1150, 1);
        const counts = map.noteCounts();
        map.addFloating(Array.from({length: 100}, (_, i) => ({
          id: 'svg' + i, title: 'Plain | ' + i, position: { x: 2700, y: 1450 + i * 60 }
        })));
        for (let i = 0; i < 5; i++) map.select(['Plain | ' + i]);
        map.startTiming();
        for (let i = 0; i < 51; i++) map.select(['Plain | ' + i]);
        const { render } = map.stopTiming();
        const median = render.sort((a, b) => a - b)[Math.floor(render.length / 2)];
        const g = document.querySelector('g[data-id="svg0"]'), t = g.querySelector('text');
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.font = '600 16px sans-serif';
        return [map.noteCounts().drawn - counts.drawn, document.querySelectorAll('g[data-id^="svg"] foreignObject').length,
          t?.textContent, t?.getAttribute('font-size'), t?.getAttribute('font-weight'), map.note('svg0').box.w,
          Math.ceil(ctx.measureText('Plain | 0').width) + 24, map.note('svg0').box.h, median];
      });
      const median = info.pop();
      console.log('100 plain nodes median redraw (ms), mobile=' + mobile + ': ' + median);
      ok(median < 16.7, 'ordinary redraw within one 60Hz frame');
      same(info, [0,0,'Plain | 0','16','600',info[6],info[6],36.8], 'ordinary nodes keep SVG, size and zero extra HTML builds');
      await page.close();
    }
  });

  await part('table in one node and viewport on resize', async () => {
    for (const mobile of [false, true]) {
      const { page, m } = await open(mobile);
      await m(() => {
        map.look(2500, 1150, 1);
        map.addFloating([{ id: 'svg0', title: 'Plain | 0', position: { x: 2700, y: 1450 } }]);
      });
      const before = await m(() => [map.viewport(), map.rect('Plain | 0')]);
      const title = table.replace('  | X', ' A<br>B | X');
      await m(t => map.addFloating([{ id: 'grid', title: t, position: { x: 2700, y: 1300 } }]), title);
      const n = await m(() => map.note('grid'));
      ok(n.tags.includes('table') && n.svgText === 0 && n.fits && n.scrollFits, 'one node shows a fitted table');
      ok(n.text?.includes('A') && n.text.includes('B') && !/[|]|<br>/.test(n.text), 'no raw Markdown');
      await page.waitForTimeout(450);
      same(await m(() => [map.viewport(), map.rect('Plain | 0')]), before, 'table keeps reference and viewport');
      if (mobile) {
        // A phone keeps the plain text box over the title's Markdown.
        await m(t => { map.select([t]); map.focus(); }, title);
        await page.keyboard.press('F2');
        ok(await page.locator('.fn-editor table').count() === 0, 'a phone does not open the table editor in a Node');
        same(await page.locator('textarea').last().inputValue(), title, 'a phone edits the title as its Markdown');
        await page.keyboard.press('Escape');
      }
      if (!mobile) {
        await m(t => { map.select([t]); map.focus(); }, title);
        await page.keyboard.press('F2');
        // The table in a Node opens in the table editor, as in a note box: click a cell, type, Tab from the last cell
        // adds a row, Escape saves into the Node's title.
        ok(await page.locator('.fn-editor table').count() === 1, 'a table Node opens in the table editor, not a plain text box');
        ok(await page.locator('.fn-top [data-group="table"]').isVisible(), 'with the table tools');
        const last = page.locator('.fn-editor td').last();
        await last.click();
        await page.keyboard.press('End');
        await page.keyboard.type(' two');
        await page.keyboard.press('Tab');
        await page.keyboard.type('replacement');
        for (const wait of [0, 450]) {
          if (wait) await page.waitForTimeout(wait);
          same(await page.locator('.fn-editor tr').count(), 3, 'Tab in the last cell added a row ' + wait);
          same(await m(() => [map.viewport(), map.rect('Plain | 0')]), before, 'typing in the Node keeps viewport and pin ' + wait);
        }
        await page.keyboard.press('Escape');
        await page.waitForTimeout(450);
        const grid = await m(() => map.note('grid'));
        ok(grid.box.h > n.box.h && grid.text?.includes('X two') && grid.text.includes('replacement'), 'the edit is in the Node: ' + grid.text);
        ok(grid.tags.includes('table') && !/[|]|<br>/.test(grid.text), 'still drawn as a table');
        same(await m(() => [map.viewport(), map.rect('Plain | 0')]), before, 'saving keeps viewport and pin');
        await page.keyboard.press('Control+z');
        await page.waitForTimeout(450);
        same(await m(() => map.note('grid').box), n.box, 'undo restores table bounds');
        same(await m(() => [map.viewport(), map.rect('Plain | 0')]), before, 'undo does not pan');
      }
      await page.close();
    }
  });

  // The central Node's table sits on its dark fill: its table editor has the same white page as the drawn table, so it can be read.
  await part('central Node table editor is readable (desktop)', async () => {
    const { page, m } = await open(false);
    const rootTitle = await m(() => map.selected()[0] ?? null);
    await m(() => { map.focus(); });
    const centre = await m(() => { const r = document.querySelector('g[data-id] rect').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.click(centre.x, centre.y);
    await page.keyboard.press('F2');
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText('| A | B |\n| --- | --- |\n| C | D |');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    const drawn = await m(() => { const t = document.querySelector('.fn-central-table'); return t ? getComputedStyle(t.querySelector('.fn-note')).backgroundColor : null; });
    ok(drawn !== null && drawn !== 'rgba(0, 0, 0, 0)', `the central Node's table is drawn on a page of its own (${drawn}, title was ${rootTitle})`);
    await page.keyboard.press('F2');
    await page.waitForTimeout(100);
    ok(await m(() => map.noteEditorOpen()), 'the central Node\'s table opens in the table editor');
    const typing = await m(() => { const e = document.querySelector('.fn-editor'); return e ? getComputedStyle(e).backgroundColor : null; });
    same(typing, drawn, 'the table being typed in has the same page as the drawn one');
    await page.keyboard.press('Escape');
    await page.close();
  });

  // A total (design tables-and-excel.md, C1): its cell is drawn again as the numbers over it are typed, and the caret
  // stays where the typing is.
  await part('desktop a table total follows typed numbers', async () => {
    const md = (tea, sum) => `| Item | Cost |\n| --- | --- |\n| tea | ${tea} |\n| rice | 4 |\n| Total | <!--f:sum above-->${sum} |`;
    const { page, m, check } = await begin(md('', '4'), 1.5);
    const { grid } = tools(page);
    // What is seen: a formula's cell also holds the hidden formula.
    const values = () => grid.evaluate(t => Array.from(t.rows, r => Array.from(r.cells, c => c.innerText.trim())));
    await page.locator('.fn-editor td').nth(1).click();
    await page.keyboard.type('125');
    same((await values()).map((r) => r[1]), ['Cost', '125', '4', '129'], 'every digit in the same cell, and the total');
    same(await m(() => map.editing()), md('125', '129'), 'the note holds the new total');
    await check('total');
    await page.keyboard.press('Control+z');
    same((await values()).map((r) => r[1]), ['Cost', '', '4', '4'], 'one undo takes both back');
    await page.close();
  });

  // Typing a formula (design tables-and-excel.md, C2): "=sum" is the answer once the caret leaves, the formula again
  // when it comes back, one undo gives the words; Σ types it.
  await part('desktop type a table sum', async () => {
    const md = (total) => `| Item | Cost |\n| --- | --- |\n| tea | RM 3 |\n| rice | RM 4.50 |\n| Total | ${total} |`;
    const made = md('<!--f:sum above-->RM 7.50');
    const { page, m, id, check } = await begin(md(''), 1.5);
    const { bar, grid } = tools(page);
    const cells = page.locator('.fn-editor td');
    const total = cells.nth(5);
    const tag = bar.locator('.fn-top-calc');
    // What the cell shows: the words drawn, a formula's answer in place of the formula.
    const shows = () => total.evaluate((td) => td.innerText.trim());
    await total.click();
    await page.keyboard.type('=sum');
    same(await shows(), '=sum', 'typed words stay while the caret is there');
    same(await tag.innerText(), '2 counted', 'how many it adds up, by the table buttons');
    await cells.first().click();
    same(await shows(), 'RM 7.50', 'leaving the cell shows the sum');
    ok(!(await tag.isVisible()), 'the count goes with the caret');
    same(await m(() => map.editing()), made, 'the note holds the formula and its answer');
    await page.keyboard.press('Control+z');
    same(await shows(), '=sum', 'one undo gives back the words typed');
    same(await m(() => map.editing()), md('=sum'), 'plain words again');
    await page.keyboard.press('Control+y');
    same(await shows(), 'RM 7.50', 'redo');
    await total.click();
    same(await shows(), '=sum', 'clicking back shows the formula');
    same(await tag.innerText(), '2 counted', 'and the count');
    await page.keyboard.type(' left');
    await cells.first().click();
    same(await shows(), '0', 'the formula was edited: words to its left are not numbers');
    await total.click();
    await page.keyboard.press('Control+a');
    await check('sum');
    // Σ in the emptied cell, from the bar.
    await total.click();
    for (let i = 0; i < '=sum left'.length; i++) await page.keyboard.press('Backspace');
    const sigma = bar.locator('[data-top="tbl-sum"]');
    same(await sigma.getAttribute('aria-disabled'), 'false', 'Σ is offered in an empty cell');
    await sigma.click();
    same(await shows(), '=sum', 'Σ types =sum');
    ok(await page.locator('.fn-editor:focus').count() === 1, 'the note keeps the focus');
    await page.keyboard.press('Escape');
    same((await m((i) => map.note(i), id)).text?.includes('RM 7.50'), true, 'saved and drawn as the sum');
    // Opened again: the answer shows, a press in the cell the formula.
    const r = await page.locator('g[data-id="' + id + '"] th').first().boundingBox();
    await page.mouse.click(r.x + 8, r.y + 8);
    same(await m(() => map.editing()), made, 'reopen keeps the formula');
    same(await shows(), 'RM 7.50', 'and shows the answer');
    ok((await grid.boundingBox()) !== null, 'the table is there');
    await page.close();
  });

  await part('phone type a table sum', async () => {
    const { page, m, at } = await open(true);
    const settle = () => page.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const [id] = await m(() => map.addNotes([{ text: 'Sums\n| Item | Cost |\n| --- | --- |\n| tea | 3 |\n| rice | 4 |\n| Total | |', x: 0, y: 1000, width: 260 }]));
    await m(() => map.look(-10, 950, 0.7));
    await settle();
    await tap(await at('note:Sums'));
    await tap(await at('note:Sums'));
    ok((await m(() => map.notePage()))?.id === id, 'the page is open');
    await tap(await m(() => map.pagePoint('.fn-p', 0, 'Sums')));
    const total = page.locator('[data-note-page] .fn-editor td').nth(5);
    const press = async () => { const b = await total.boundingBox(); await tap({ x: b.x + b.width / 2, y: b.y + b.height / 2 }); };
    await press();
    // The table button's list has Σ.
    await page.locator('[data-note-page] .fn-fmt[data-format="table"]').evaluate((b) => b.scrollIntoView({ inline: 'center' }));
    const tableButton = await page.locator('[data-note-page] .fn-fmt[data-format="table"]').boundingBox();
    await tap({ x: tableButton.x + tableButton.width / 2, y: tableButton.y + tableButton.height / 2 });
    const sigma = page.locator('[data-note-page] .fn-ctx').getByRole('button', { name: 'Σ Sum', exact: true });
    await sigma.evaluate((b) => b.scrollIntoView({ block: 'center' }));
    const s = await sigma.boundingBox();
    ok(s.height >= 44, 'a 44 px button (' + s.height + ')');
    await tap({ x: s.x + s.width / 2, y: s.y + s.height / 2 });
    same(await total.evaluate((td) => td.innerText.trim()), '=sum', 'Σ types =sum');
    const tag = page.locator('[data-note-page] .fn-page-calc span');
    same(await tag.innerText(), '2 counted', 'the count shows over the format bar');
    const [t, bar] = [await tag.boundingBox(), await page.locator('[data-note-page] .fn-page-fmt').boundingBox()];
    ok(t.y + t.height <= bar.y && t.x + t.width <= 411, 'above the bar, on screen');
    await tap(await m(() => map.pagePoint('.fn-p', 0, 'Sums')));
    same(await total.evaluate((td) => td.innerText.trim()), '7', 'leaving the cell shows the sum');
    ok(await page.locator('.fn-page-calc').count() === 0, 'the count goes');
    await tap(await m(() => map.pagePoint('.fn-page-done', 0)));
    ok((await m((i) => map.noteTextOf(i), id)).includes('<!--f:sum above-->7'), 'saved with its formula');
    await page.close();
  });

  // Cell colour (PR 9): Shading button, palette, right-click menu, several cells, undo, copy out, save and reopen.
  await part('desktop colour table cells', async () => {
    const md = '| A | B |\n| --- | --- |\n| C | D |';
    const { page, m, id, check } = await begin('| A | B |\n|---|---|\n| C | D |', 1.5);
    const { bar, grid } = tools(page);
    const cells = page.locator('.fn-editor td');
    const fillOf = loc => loc.evaluate(el => [el.dataset.fill ?? null, getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)']);
    const shade = bar.locator('[data-top="tbl-shade"]');
    const colours = bar.locator('[data-top="tbl-shade-more"]');
    await grid.locator('th').first().click();
    ok(await shade.isVisible(), 'Shading shows in a table');
    // The palette: eight colours and No colour.
    await cells.first().click();
    await colours.click();
    same(await bar.locator('.fn-top-menu .fn-palette button.fn-sw').count(), 8, 'eight colours');
    await bar.getByRole('button', { name: 'Yellow', exact: true }).click();
    same(await fillOf(cells.first()), ['yellow', true], 'C is yellow and drawn with a colour');
    same(await m(() => map.editing()), md.replace('| C |', '| <!--bg:yellow-->C |'), 'the marker is in the text');
    ok(await page.locator('.fn-editor:focus').count() === 1, 'the editor keeps focus');
    await check('colour');
    // The button applies the colour used last.
    await cells.last().click();
    await shade.click();
    same(await fillOf(cells.last()), ['yellow', true], 'Shading repeats the last colour');
    // Two cells selected by dragging: both change at once.
    const a = await cells.first().boundingBox(), b = await cells.last().boundingBox();
    await page.mouse.move(a.x + 6, a.y + 6);
    await page.mouse.down();
    await page.mouse.move(b.x + 6, b.y + 6, { steps: 4 });
    await page.mouse.up();
    same(await page.locator('.fn-editor .selectedCell').count(), 2, 'two cells selected');
    await colours.click();
    await bar.getByRole('button', { name: 'Blue', exact: true }).click();
    same([await fillOf(cells.first()), await fillOf(cells.last())], [['blue', true], ['blue', true]], 'both cells are blue');
    await check('colour two cells');
    // Right-click: the colours and the table actions at the pointer; the cell under it gets the caret.
    await grid.locator('th').first().click();
    const d = await cells.last().boundingBox();
    await page.mouse.click(d.x + 6, d.y + 6, { button: 'right' });
    const ctx = page.locator('.fn-ctx');
    ok(await ctx.isVisible(), 'right-click in a cell opens the menu');
    ok(await ctx.getByRole('button', { name: 'Delete row', exact: true }).count() === 1, 'with the table actions');
    await ctx.getByRole('button', { name: 'Green', exact: true }).click();
    same([await fillOf(cells.first()), await fillOf(cells.last())], [['blue', true], ['green', true]], 'only the cell under the pointer changed');
    ok(!(await ctx.count()), 'the menu closed');
    await page.mouse.click(d.x + 6, d.y + 6, { button: 'right' });
    await page.locator('.fn-ctx').getByRole('button', { name: 'No colour', exact: true }).click();
    same(await fillOf(cells.last()), [null, false], 'No colour clears it');
    // Undo and redo.
    await page.keyboard.press('Control+z');
    same(await fillOf(cells.last()), ['green', true], 'undo brings the colour back');
    await page.keyboard.press('Control+y');
    same(await fillOf(cells.last()), [null, false], 'redo clears it again');
    await check('colour menu');
    // Copy: the HTML carries a solid colour and, for a paste back into Forma, the markers; the text has none.
    await page.evaluate(() => { window.__copied = null; document.addEventListener('copy', e => { window.__copied = [e.clipboardData.getData('text/html'), e.clipboardData.getData('text/plain')]; }); });
    await page.mouse.move(a.x + 6, a.y + 6);
    await page.mouse.down();
    await page.mouse.move(b.x + 6, b.y + 6, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press('Control+c');
    const [html, plain] = await page.evaluate(() => window.__copied ?? ['', '']);
    ok(/background-color:\s*rgb\(194, 218, 251\)/.test(html), 'copied HTML has the solid blue (#c2dafb), not the tint: ' + html.slice(0, 160));
    ok(plain.trim() !== '' && !plain.includes('<!--') && !plain.includes('|') && !plain.includes('<br>'), 'copied text is the words only: ' + plain);
    ok(/^<div data-forma="1" data-forma-text="[^"]*(<|&lt;)!--bg:blue--/.test(html), 'the HTML carries the text as written: ' + html.slice(0, 160));
    // Pasted back over the whole note: what was written comes back (colours and all), not the words that went out.
    const whole = await m(() => map.editing());
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Backspace');
    ok((await m(() => map.editing())) !== whole, 'the note is emptied first');
    await page.keyboard.press('Control+v');
    await page.waitForTimeout(100);
    same(await m(() => map.editing()), whole, 'a copy pasted back keeps its formatting');
    // Save and reopen.
    const text = await m(() => map.editing());
    await page.keyboard.press('Escape');
    await check('save coloured table');
    const note = await m(i => map.note(i), id);
    ok(note.tags.includes('table') && !note.text.includes('bg:'), 'the saved note shows the table, no marker text');
    ok((await page.locator('g[data-id="' + id + '"] td[data-fill], g[data-id="' + id + '"] th[data-fill]').count()) >= 1, 'the saved note draws the colour');
    const r = await page.locator('g[data-id="' + id + '"] th').first().boundingBox();
    await page.mouse.click(r.x + 8, r.y + 8);
    same(await m(() => map.editing()), text, 'reopen keeps the colours');
    await page.close();
  });

  // Headings are blue by level, numbered lists show 1. a. i. by depth, and copy keeps those numbers.
  await part('desktop heading colours and list levels', async () => {
    const text = '# One\n## Two\n1. A\n\t1. B\n\t\t1. C\n\t\t\t1. D';
    const { page, m, id } = await begin(text, 1.5);
    const colour = (tag) => page.locator('.fn-editor ' + tag).first().evaluate(el => getComputedStyle(el).color);
    const [c1, c2] = [await colour('h1'), await colour('h2')];
    ok(c1 !== c2, 'h1 and h2 differ: ' + c1 + ' ' + c2);
    ok(/^rgb\((\d+), (\d+), (\d+)\)$/.test(c1) && Number(/, (\d+)\)$/.exec(c1)[1]) > Number(/^rgb\((\d+)/.exec(c1)[1]), 'headings are blue, not the text colour: ' + c1);
    const marks = await page.locator('.fn-editor .fn-li .fn-mark').allTextContents();
    same(marks, ['1.', 'a.', 'i.', '1)'], 'the editor numbers by depth');
    same(await m(() => map.editing()), text, 'the Markdown is as typed');
    await page.evaluate(() => { window.__copied = null; document.addEventListener('copy', e => { window.__copied = e.clipboardData.getData('text/html'); window.__plain = e.clipboardData.getData('text/plain'); }); });
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+c');
    const html = await page.evaluate(() => window.__copied);
    const copied = [...String(html).matchAll(/class="fn-mark"[^>]*>([^<]*)</g)].map(x => x[1]);
    same(copied, ['1.', 'a.', 'i.', '1)'], 'copied HTML keeps the numbers');
    // Words that happen to be the same as that copy, from another app (no HTML): they paste as they are.
    await page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', window.__plain); (document.querySelector('.fn-editor[contenteditable]') ?? document.querySelector('.fn-editor [contenteditable]')).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
    ok(!(await m(() => map.editing())).startsWith('#'), 'text from elsewhere is not read as the last copy: ' + (await m(() => map.editing())));
    await page.close();
  });

  // Review 2026-12-14 B1: the caret is off screen (first line of a long note, view scrolled down to the table).
  // Dragging a border or the corner, or double-clicking a border, changes the document but not the caret:
  // the view must stay where it is, not pan back to the caret 200 ms later.
  for (const zoom of [1, 1.5]) {
    await part(`desktop resize table with the caret off screen at ${zoom}x`, async () => {
      const lines = Array.from({ length: 45 }, (_, i) => 'Line ' + i).join('\n\n');
      const md = lines + '\n\n| A | B |\n|---|---|\n| C | D |\n\nEnd';
      const { page, m, box } = await begin(md, zoom);
      const th = page.locator('.fn-editor th'), td = page.locator('.fn-editor td');
      await page.waitForTimeout(450); // the reveal that opening the editor asks for has run
      // Scroll the map so the table is in the middle of the view, far from the caret on the first line.
      const t0 = await th.first().boundingBox();
      ok(t0.y > (await page.evaluate(() => window.innerHeight)) * 0.5, 'the table starts below the first screen: ' + t0.y);
      await m(([dy]) => { const v = map.viewport(); map.look(-v.tx / v.scale, (-v.ty + dy) / v.scale, v.scale); }, [t0.y - 300]);
      await page.waitForTimeout(450);
      const caret = await page.evaluate(() => { const s = window.getSelection(); return s.rangeCount ? s.getRangeAt(0).getBoundingClientRect().bottom : null; });
      ok(caret !== null, 'the editor still has a caret');
      ok(caret < 0, 'the caret is above the screen now: ' + caret);
      const pin = () => m(() => map.viewport());
      const still = async (what) => {
        const before = await pin();
        await page.waitForTimeout(450);
        same(await pin(), before, what + ': the view stays when the pause ends');
      };
      const view0 = await pin(), corner0 = await box();
      const size = () => page.evaluate(() => { const t = document.querySelector('.fn-editor table'); return [t.offsetWidth, t.offsetHeight]; });
      // A column border.
      let a = await th.first().boundingBox();
      const s0 = await size();
      await page.mouse.move(a.x + a.width - 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + a.width + 40, a.y + a.height / 2, { steps: 6 });
      await page.waitForTimeout(450); // paused with the button down
      same(await pin(), view0, 'column drag: the view stays while the button is down');
      await page.mouse.up();
      const s1 = await size();
      ok(s1[0] !== s0[0], 'the column drag resized the table: ' + s0 + ' -> ' + s1);
      await still('column drag');
      // A row border.
      const r = await td.first().boundingBox();
      await page.mouse.move(r.x + 10, r.y + r.height - 2);
      await page.mouse.down();
      await page.mouse.move(r.x + 10, r.y + r.height + 30, { steps: 5 });
      await page.waitForTimeout(450);
      same(await pin(), view0, 'row drag: the view stays while the button is down');
      await page.mouse.up();
      ok((await size())[1] > s1[1], 'the row drag made the table taller');
      await still('row drag');
      // The corner.
      const tb = await page.locator('.fn-editor table').boundingBox();
      const s15 = await size();
      await page.mouse.move(tb.x + tb.width - 4, tb.y + tb.height - 4);
      await page.mouse.down();
      await page.mouse.move(tb.x + tb.width + 30, tb.y + tb.height + 20, { steps: 5 });
      await page.waitForTimeout(450);
      same(await pin(), view0, 'corner drag: the view stays while the button is down');
      await page.mouse.up();
      const s2 = await size();
      ok(s2[0] !== s15[0] || s2[1] !== s15[1], 'the corner drag resized the table: ' + s15 + ' -> ' + s2);
      await still('corner drag');
      // Double-click on a border: fit to content.
      a = await th.first().boundingBox();
      await page.mouse.dblclick(a.x + a.width - 2, a.y + a.height / 2);
      await still('double-click a border');
      same(await pin(), view0, 'the view never moved');
      const corner1 = await box();
      ok(Math.hypot(corner1.x - corner0.x, corner1.y - corner0.y) * zoom < 1, 'the note keeps its top-left corner');
    });
  }

  // Column width and row height (design 2026-12-14): real mouse drags on the borders, double-click, undo, reset, save.
  await part('desktop resize table columns and rows', async () => {
    const md = '| A | B |\n|---|---|\n| C | D |';
    const { page, m, id, check } = await begin(md, 1.5);
    const { toggle } = tools(page);
    const th = page.locator('.fn-editor th'), td = page.locator('.fn-editor td');
    const widthOf = loc => loc.evaluate(el => el.offsetWidth);
    const heightOf = loc => loc.evaluate(el => el.parentElement.offsetHeight);
    const text = () => m(() => map.editing());
    const w0 = await widthOf(th.first());
    // Hover on the border: the cursor says so.
    let a = await th.first().boundingBox();
    await page.mouse.move(a.x + a.width - 2, a.y + a.height / 2);
    ok(await page.locator('.fn-editor.fn-col-resize').count() === 1, 'the border shows a resize cursor');
    // Drag it 60 screen px (40 table px at zoom 1.5): every column gets a width, the first one wider.
    await page.mouse.down();
    await page.mouse.move(a.x + a.width + 58, a.y + a.height / 2, { steps: 6 });
    ok((await widthOf(th.first())) > w0 + 30, 'the column follows the mouse while dragging');
    await page.mouse.up();
    const wide = await widthOf(th.first());
    ok(Math.abs(wide - (w0 + 40)) <= 3, `the first column is 40 px wider (${w0} -> ${wide})`);
    const t1 = await text();
    ok(/^\| <!--w:\d+-->A \| <!--w:\d+-->B \|/.test(t1), 'both columns are set: ' + t1);
    same(Number(/<!--w:(\d+)-->A/.exec(t1)[1]), wide, 'the marker holds the width');
    await check('drag column');
    // One undo takes the whole drag back; redo puts it back.
    await page.keyboard.press('Control+z');
    same(await text(), md, 'one undo takes the whole drag back');
    await check('undo drag');
    await page.keyboard.press('Control+y');
    same(await text(), t1, 'redo');
    // Double-click the border: the column fits its content (narrower than the dragged width).
    a = await th.first().boundingBox();
    await page.mouse.dblclick(a.x + a.width - 2, a.y + a.height / 2);
    const fit = await widthOf(th.first());
    ok(fit < wide && fit >= 20, `double-click fits the column (${wide} -> ${fit})`);
    await check('fit column');
    // Drag the bottom border of the data row: a minimum height.
    const h0 = await heightOf(td.first());
    const r = await td.first().boundingBox();
    await page.mouse.move(r.x + 10, r.y + r.height - 2);
    ok(await page.locator('.fn-editor.fn-row-resize').count() === 1, 'the bottom border shows a resize cursor');
    await page.mouse.down();
    await page.mouse.move(r.x + 10, r.y + r.height + 28, { steps: 5 });
    await page.mouse.up();
    const tall = await heightOf(td.first());
    ok(Math.abs(tall - (h0 + 20)) <= 3, `the row is 20 px taller (${h0} -> ${tall})`);
    ok(/\| <!--h:\d+-->C \|/.test(await text()), 'the height is in the first cell: ' + await text());
    await check('drag row');
    // Text that needs more room still makes the row taller than its minimum.
    await td.first().click();
    await page.keyboard.type('a very long first cell that has to wrap onto several lines');
    ok((await heightOf(td.first())) > tall, 'the row grows with its text');
    await page.keyboard.press('Control+z');
    // Double-click the row's border: automatic again.
    const r2 = await td.first().boundingBox();
    await page.mouse.dblclick(r2.x + 10, r2.y + r2.height - 2);
    ok(!/<!--h:/.test(await text()), 'double-click on a row border sets it to automatic');
    // Reset: the table menu takes every width and height away.
    await th.first().click();
    await toggle.click();
    const reset = page.locator('.fn-table-menu').getByRole('button', { name: 'Reset widths and heights', exact: true });
    ok(!(await reset.isDisabled()), 'the menu offers Reset when a table has a size');
    await reset.click();
    same(await text(), md, 'reset: the original text');
    await toggle.click();
    ok(await page.locator('.fn-table-menu').getByRole('button', { name: 'Reset widths and heights', exact: true }).isDisabled(), 'and not when it has none');
    await page.keyboard.press('Escape');
    // A click on a cell's border (no drag) still puts the caret in the cell, as it did before sizes.
    const edgeCell = await td.last().boundingBox();
    await page.mouse.click(edgeCell.x + edgeCell.width - 2, edgeCell.y + 6);
    await page.keyboard.type('Z');
    ok((await text()).includes('Z'), 'a click on a cell border places the caret: ' + await text());
    ok((await td.last().textContent()).includes('Z'), 'in the cell that was clicked');
    await page.keyboard.press('Control+z');
    // A very wide table: the note box grows to hold it (no 600 px cap, nothing cut off), and it is saved and reopened.
    await page.setViewportSize({ width: 1900, height: 900 });
    await page.waitForTimeout(450);
    a = await th.last().boundingBox();
    await page.mouse.move(a.x + a.width - 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width + 1000, a.y + a.height / 2, { steps: 8 });
    await page.mouse.up();
    const saved = await text();
    await page.keyboard.press('Escape');
    await check('save sized table');
    const note = await m(i => map.note(i), id);
    ok(note.tags.includes('table') && note.fits && note.scrollFits && !note.text.includes('w:'), 'the saved note shows the table and no marker text');
    const drawn = await page.locator('g[data-id="' + id + '"] table').first().evaluate(t => [t.offsetWidth, t.parentElement.parentElement.offsetWidth]);
    ok(drawn[0] > 600 && drawn[0] <= drawn[1] + 1, 'the saved table is wider than 600 px and inside its box ' + JSON.stringify(drawn));
    const hd = await page.locator('g[data-id="' + id + '"] th').first().boundingBox();
    await page.mouse.click(hd.x + 8, hd.y + 8);
    same(await text(), saved, 'reopen keeps the sizes');
    await page.close();
  });

  // A note whose width was set by hand and a table wider than that: the box grows to hold the table.
  await part('desktop sized table wider than a fixed-width note', async () => {
    const { page, m } = await open(false);
    const id = await m(() => {
      const [i] = map.addNotes([{ text: 'Fixed\n| <!--w:400-->A | <!--w:300-->B |\n|---|---|\n| x | y |', x: 2700, y: 1300, width: 220 }]);
      map.look(2500, 1200, 1);
      return i;
    });
    await page.waitForTimeout(450);
    const box = await m(i => map.note(i).box, id);
    ok(box.w >= 700, 'the box is as wide as the table (' + box.w + ')');
    const note = await m(i => map.note(i), id);
    ok(note.fits && note.scrollFits, 'and nothing is cut off');
    // A plain note of that width keeps it.
    const [plain] = await m(() => map.addNotes([{ text: 'Plain text', x: 2700, y: 1600, width: 220 }]));
    ok((await m(i => map.note(i).box.w, plain)) === 220, 'a note with no sized table keeps the width that was set');
    await page.close();
  });

  // The whole table (design 2026-12-14): a square in its bottom-right corner scales every column and row together.
  await part('desktop resize a whole table from its corner', async () => {
    const start = '| <!--w:100-->A | <!--w:200-->B |\n|---|---|\n| <!--h:30-->C | D |';
    const { page, m, check } = await begin(start, 1.5);
    const th = page.locator('.fn-editor th'), td = page.locator('.fn-editor td');
    const handle = page.locator('.fn-editor .fn-thandle');
    const text = () => m(() => map.editing());
    const widths = () => th.evaluateAll(els => els.map(e => e.offsetWidth));
    const heights = () => page.locator('.fn-editor tr').evaluateAll(els => els.map(e => e.offsetHeight));
    const w0 = await widths(), h0 = await heights();
    await th.first().hover();
    ok(await handle.isVisible(), 'the corner square shows when the mouse is on the table');
    let c = await handle.boundingBox();
    // Right only: columns keep their proportions, rows are left alone.
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2 + 90, c.y + c.height / 2, { steps: 6 });
    await page.mouse.up();
    const w1 = await widths();
    ok(Math.abs(w1[0] + w1[1] - (w0[0] + w0[1] + 60)) <= 3, `the table is 60 px wider (${w0} -> ${w1})`);
    ok(Math.abs(w1[0] / w1[1] - w0[0] / w0[1]) < 0.05, 'the columns keep their proportions');
    ok(/<!--w:\d+-->A \| <!--w:\d+-->B/.test(await text()) && !/<!--h:\d+-->C[\s\S]*<!--h:/.test(await text()), 'only the widths changed: ' + await text());
    await check('corner right');
    await page.keyboard.press('Control+z');
    same(await text(), start, 'one undo takes the whole drag back');
    await page.keyboard.press('Control+y');
    // Down: every row is set and scaled together.
    await th.first().hover();
    c = await handle.boundingBox();
    const before = await heights();
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2 + 45, { steps: 6 });
    await page.mouse.up();
    const after = await heights();
    ok(Math.abs(after[0] + after[1] - (before[0] + before[1] + 30)) <= 3, `the table is 30 px taller (${before} -> ${after})`);
    ok(Math.abs(after[0] / after[1] - before[0] / before[1]) < 0.08, 'the rows keep their proportions');
    ok((await text()).match(/<!--h:\d+-->/g)?.length === 2, 'both rows have a height now: ' + await text());
    await check('corner down');
    await page.keyboard.press('Control+z');
    ok((await text()).match(/<!--h:\d+-->/g)?.length === 1, 'one undo takes the drag back');
    await page.close();
  });

  // Fit to note width: the table menu spreads the columns over the note's width, keeping their proportions.
  await part('desktop fit a table to the note width', async () => {
    const { page, m } = await open(false);
    const id = await m(() => {
      const [i] = map.addNotes([{ text: '| A | B |\n|---|---|\n| one | two three four |', x: 2700, y: 1300, width: 520 }]);
      map.look(2500, 1200, 1);
      return i;
    });
    await page.waitForTimeout(450);
    const r = await page.locator('g[data-id="' + id + '"] rect').first().boundingBox();
    await page.mouse.click(r.x + 12, r.y + 10);
    const { toggle } = tools(page);
    const th = page.locator('.fn-editor th');
    await th.first().click();
    const wrap = await page.locator('.fn-editor').evaluate(e => e.clientWidth);
    const w0 = await th.evaluateAll(els => els.map(e => e.offsetWidth));
    ok(w0[0] + w0[1] < wrap - 40, `the table is narrower than the note at first (${w0}, note ${wrap})`);
    await toggle.click();
    await page.locator('.fn-table-menu').getByRole('button', { name: 'Fit to note width', exact: true }).click();
    const w1 = await th.evaluateAll(els => els.map(e => e.offsetWidth));
    ok(Math.abs(w1[0] + w1[1] - wrap) <= 2, `now it is as wide as the note (${w1}, note ${wrap})`);
    ok(Math.abs(w1[0] / w1[1] - w0[0] / w0[1]) < 0.08, 'the columns kept their proportions');
    await toggle.click();
    ok(await page.locator('.fn-table-menu').getByRole('button', { name: 'Fit to note width', exact: true }).isDisabled(), 'greyed out when it already fits');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    same(await m(() => map.editing()), '| A | B |\n|---|---|\n| one | two three four |', 'one undo');
    await page.close();
  });
}
