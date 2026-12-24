// Every button a finger meets on a phone is at least 44 px wide and 44 px tall (CLAUDE.md rule 13; UI review D1). Each
// state is measured whole, so a new button in one of these bars is held to it too.
export async function touchSizeChecks({ part, open, ok, same }) {
  await part('touch sizes: the buttons of a phone are 44 px or more (phone)', async () => {
    const { page, m, at } = await open(true, () => localStorage.setItem('forma-branch-tabs', 'on'));
    const settle = () => page.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    /** The buttons on screen now that are smaller, and how many there are in all (none seen would prove nothing). */
    const sizes = async (state) => {
      const got = await page.evaluate(() => {
        const all = [...document.querySelectorAll('button')].filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight && getComputedStyle(b).visibility !== 'hidden';
        });
        const small = all.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; });
        return { n: all.length, small: small.map((b) => { const r = b.getBoundingClientRect(); return `${b.getAttribute('aria-label') || b.textContent} ${Math.round(r.width)}x${Math.round(r.height)}`; }) };
      });
      ok(got.n > 0, `touch sizes: ${state}: there are buttons to measure`);
      same(got.small, [], `touch sizes: ${state}: none under 44 px`);
    };
    /** The middle of the last step of the path bar. */
    const lastStep = () => page.evaluate(() => { const r = [...document.querySelectorAll('.fn-fstep')].pop().getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });

    await tap(await at('A'));
    await sizes('a Node selected (its menu)');
    // Something to undo: the round undo and redo show.
    await m(() => map.timeEdit(map.idOf('A'), 'new'));
    await settle();
    ok((await m(() => map.undoButtons())) !== null, 'touch sizes: undo and redo are on screen');
    await sizes('after an edit (undo, redo)');
    await m(() => map.setMulti(true));
    await sizes('multi-select');
    await m(() => map.setMulti(false));

    await m(() => map.openCapture(['A'], true));
    await settle();
    await sizes('quick capture');
    await m(() => map.closeCapture());

    // Names of one letter: the narrowest steps a path can have.
    const DEEP = [{ id: 'w', title: 'W', kids: [{ id: 'wa', title: 'a', kids: [{ id: 'wa1', title: 'i', kids: [{ id: 'x', title: 'x' }] }] }] }];
    await m((d) => map.putTree('Deep.forma', d), DEEP);
    await m(() => map.openPath('Deep.forma'));
    await settle();
    for (let level = 1; level <= 4; level++) {
      await tap(await lastStep());
      await tap((await m(() => map.pathSheet())).items[0]);
    }
    same(await page.evaluate(() => document.querySelectorAll('.fn-fstep').length), 5, 'touch sizes: four levels down');
    await sizes('a path of short names');
    await page.close();
  });
}
