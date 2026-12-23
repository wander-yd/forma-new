// The numbers of a numbered list on the Nodes it became (decided 2026-12-23): drawn before the title, counted again
// when a Node is dragged, "Show numbers" on the parent turns them off and on, and the title editor starts after them.
export async function numberChecks({ part, open, ok, same }) {
  /** A note box holding [content] turned into a map, the way a person does it. */
  const seed = async (m, content) => {
    await m((content) => map.addFloating([{ id: 'plan', title: '# Plan', notes: { plain: { content } }, formaNote: true, position: { x: -100, y: 220 } }]), content);
  };
  /** Each number drawn, as "number title". */
  const numbers = () => [...document.querySelectorAll('[data-forma="number"]')].map((n) => `${n.textContent} ${[...n.parentNode.querySelectorAll(':scope > text:not([data-forma])')].map((t) => t.textContent).join(' ')}`).sort();

  await part('numbers on Nodes from a numbered list (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(150);
    const menu = async (title) => {
      await m(() => map.closeMenu()); await settle();
      let p = await m((t) => map.point(t), title);
      // A note's middle edits its text; its grip (shown on hover) selects it.
      if (title.startsWith('note:')) { await page.mouse.move(p.x, p.y, { steps: 2 }); p = await m((t) => map.point(t, 'grip'), title); }
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
      await settle();
    };
    await seed(m, '1. alpha\n2. beta\n3. gamma'); await settle();
    await menu('note:# Plan');
    await m(() => map.pick(['Turn into', 'Turn into mind map'])); await settle();
    same(await page.evaluate(numbers), ['1. alpha', '2. beta', '3. gamma'], 'a numbered note turned into a map shows its numbers');

    // The number stands left of the words, inside the Node.
    const sits = await page.evaluate(() => [...document.querySelectorAll('[data-forma="number"]')].every((n) => {
      const g = n.parentNode, box = g.querySelector(':scope > rect').getBoundingClientRect();
      const a = n.getBoundingClientRect(), b = g.querySelector(':scope > text:not([data-forma])').getBoundingClientRect();
      return a.left >= box.left && a.right <= b.left + 0.5 && b.right <= box.right + 0.5;
    }));
    ok(sits, 'each number is left of its title and inside the Node');

    // The title editor starts where the words do, not over the number.
    await m(() => { map.select(['beta']); map.focus(); });
    const words = await page.evaluate(() => [...document.querySelectorAll('text')].find((t) => t.textContent === 'beta').getBoundingClientRect().left);
    await page.keyboard.press('F2'); await settle();
    const editorLeft = await page.evaluate(() => document.querySelector('.fn-editor-wrap .fn-editor').getBoundingClientRect().left);
    ok(Math.abs(editorLeft - words) < 2, `the editor starts at the words (${editorLeft}, ${words})`);
    await page.keyboard.press('Escape'); await settle();

    // Dragged above the first: counted again.
    const from = await m(() => map.point('gamma')), to = await m(() => map.point('alpha'));
    const top = await page.evaluate(() => [...document.querySelectorAll('text')].find((t) => t.textContent === 'alpha').parentNode.querySelector('rect').getBoundingClientRect().top);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, top - 2, { steps: 12 });
    await page.mouse.up(); await settle();
    same(await page.evaluate(numbers), ['1. gamma', '2. alpha', '3. beta'], 'a dragged Node: the numbers are counted again');

    // Right-click on the parent: off, and on again.
    await menu('Plan');
    await m(() => map.pick(['Show numbers'])); await settle();
    same(await page.evaluate(numbers), [], 'Show numbers off: no numbers');
    await menu('Plan');
    await m(() => map.pick(['Show numbers'])); await settle();
    same((await page.evaluate(numbers)).length, 3, 'and on again');
    await page.keyboard.press('Control+z'); await settle();
    same(await page.evaluate(numbers), [], 'it is one undo step');
    await page.keyboard.press('Control+z'); await settle();

    // Back to note gives the numbered list.
    await menu('Plan');
    await m(() => map.pick(['Turn into', 'Back to note'])); await settle();
    ok((await m(() => map.tree())).includes('1. gamma/2. alpha/3. beta'), `Back to note writes the list in the new order (${await m(() => map.tree())})`);
    await page.close();
  });

  await part('numbers on Nodes from a numbered list (phone)', async () => {
    const { page, m, at } = await open(true);
    const settle = () => page.waitForTimeout(150);
    const cdp = await page.context().newCDPSession(page);
    const tap = async (p) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(400);
    };
    await m(() => map.addFloating([{ id: 'list', title: 'List', position: { x: 0, y: 160 }, formaNumbers: true, children: { attached: [{ id: 'one', title: 'one' }, { id: 'two', title: 'two' }] } }]));
    await m(() => map.look(-195, -200, 1)); await settle();
    same(await page.evaluate(numbers), ['1. one', '2. two'], 'phone: the numbers are drawn');
    await tap(await at('List'));
    await m(() => [...document.querySelectorAll('button')].find((b) => b.textContent === '⋮')?.click()); await settle();
    await m(() => map.pick(['Show numbers'])); await settle();
    same(await page.evaluate(numbers), [], 'phone: ⋮ › Show numbers turns them off');
    await page.close();
  });
}
