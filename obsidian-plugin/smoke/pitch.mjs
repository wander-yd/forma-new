// Pitch on a computer (docs/design/pitch-mode.md): a space shown full screen, part by part, with a real mouse and real keys.
// Which parts there are is checked in src/pitch/steps.test.ts; here: that each is drawn alone, large and in the middle, and
// that the map under it is afterwards what it was. map.pitch() is what is on the screen (null: no Pitch).
export async function pitchChecks({ part, open, ok, same }) {
  const N = (title, ...kids) => ({ id: title, title, ...(kids.length ? { children: { attached: kids } } : {}) });
  const japan = {
    id: 'root', title: 'Two weeks in Japan', children: { attached: [
      N('Before you go', N('Papers', N('Passport'), N('Insurance'), N('Train pass')), N('Money', N('Cash for small shops'), N('One card without fees')), N('Packing', N('Rain jacket'), N('Power plug'), N('Good shoes'))),
      N('Tokyo', N('Old town', N('Asakusa early'), N('Boat to Odaiba')), N('Museums', N('Ueno park'), N('Book teamLab ahead')), N('Food in Tokyo', N('Ramen in Shinjuku'), N('Fish market breakfast'))),
      N('Kyoto', N('Temples', N('Fushimi Inari at 7:00'), N('Kinkaku-ji'), N('Ryoan-ji garden')), N('Walks', N('Philosopher\'s Path'), N('Arashiyama bamboo'), N('Gion at night')), N('Food in Kyoto', N('Nishiki market'), N('Tofu lunch')), N('Day trip to Nara', N('Deer park'), N('Todai-ji'))),
      N('Osaka', N('Dotonbori', N('Street food evening')), N('Castle'), N('Day trip to Kobe')),
      N('What I would do again', N('Fewer cities, more days'), N('Send luggage ahead'), N('Start early, rest at noon')),
    ] },
  };
  /** The Japan map of the design, open, looked at from a place of its own. */
  const start = async () => {
    const o = await open(false);
    await o.m(async (root) => { map.putRoot('Trip.forma', root); await map.openPath('Trip.forma'); }, japan);
    await o.page.waitForTimeout(450);
    const settle = () => o.page.waitForTimeout(250);
    const seen = async () => { await settle(); return o.m(() => map.pitch()); };
    const press = async (key) => { await o.page.keyboard.press(key); return seen(); };
    return { ...o, settle, seen, press };
  };
  const menuAt = async ({ page, m }, x, y) => {
    await page.mouse.move(x, y, { steps: 2 });
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await m(([a, b]) => map.contextMenu(a, b), [x, y]);
  };
  const FIRST = ['Two weeks in Japan', 'Before you go', 'Tokyo', 'Kyoto', 'Osaka', 'What I would do again'];

  await part('desktop pitch: a mind map, part by part, full screen', async () => {
    const o = await start(), { m, press } = o;
    await m(() => map.command('pitch'));
    let s = await o.seen();
    same([s.path, s.count, s.full], ['Two weeks in Japan', '1 / 6', true], 'it starts at the whole space, full screen');
    same([...s.shown].sort(), [...FIRST].sort(), 'first the central Node and its branches, their Nodes folded away');
    const said = [], shown = [];
    for (let i = 0; i < 6; i++) {
      said.push(s.path);
      ok(s.words >= 19.9, `${s.path}: the smallest words are ${s.words} px, 1/40 of the screen or more`);
      ok(Math.abs(s.room.left - s.room.right) < 12 && Math.abs(s.room.top - s.room.bottom) < 24 && Math.min(s.room.left, s.room.top) >= 60, `${s.path}: in the middle, clear of the path and the buttons (${JSON.stringify(s.room)})`);
      shown.push(...s.shown.slice(i ? 1 : 0));
      if (i < 5) s = await press('ArrowRight');
    }
    same(said, ['Two weeks in Japan', ...FIRST.slice(1).map((t) => `Two weeks in Japan › ${t}`)], 'then each branch, in the order it is read');
    const all = (t) => [t.title, ...(t.children?.attached ?? []).flatMap(all)];
    same([...new Set(shown)].sort(), all(japan).sort(), 'and at the end every Node was shown');
    s = await press('ArrowRight');
    same(s.count, '6 / 6', 'the last step stays');
    same([(await press('ArrowLeft')).count, (await press('Shift+Space')).count, (await press('Space')).count, (await press('PageUp')).count, (await press('PageDown')).count], ['5 / 6', '4 / 6', '5 / 6', '4 / 6', '5 / 6'], 'the arrows, Space and Page Up and Down go through it');
    same([(await press('ArrowUp')).count, (await press('ArrowRight')).count, (await press('Home')).count], ['1 / 6', '2 / 6', '1 / 6'], '↑ goes to the level above, Home to the start');
    same(await m(() => map.pitchProblems()), [], 'each step is drawn as a full draw would');
    // Another window of the app has the keys: none of them is the Pitch's.
    await m(() => window.dispatchEvent(new Event('blur')));
    same((await press('ArrowRight')).count, '1 / 6', 'typed in another window');
    await m(() => window.dispatchEvent(new Event('focus')));
    same((await press('ArrowRight')).count, '2 / 6', 'back in this one');
    // (It leaves full screen before it goes there again.)
    const there = () => o.page.waitForFunction(() => document.fullscreenElement !== null && map.pitch()?.full, null, { timeout: 4000 }).then(() => o.page.waitForTimeout(250), () => {});
    await m(() => { document.querySelector('.forma-pitch-end').click(); map.command('pitch'); });
    await there(); s = await o.seen();
    same([s.count, s.full], ['1 / 6', true], 'started again at once: full screen too');
    await m(() => { const end = () => document.querySelector('.forma-pitch-end').click(); end(); map.command('pitch'); end(); map.command('pitch'); });
    await o.settle(); await there(); s = await o.seen();
    same([s.count, s.full], ['1 / 6', true], 'ended while it was still on its way there, and started again');
    await m(() => { document.querySelector('.forma-pitch-end').click(); }); await o.settle();
    await m(() => { map.command('pitch'); document.querySelector('.forma-pitch-end').click(); map.command('pitch'); });
    await o.settle(); await there(); s = await o.seen();
    same([s.count, s.full], ['1 / 6', true], 'the same from no full screen at all');
    await o.page.keyboard.press('Escape'); await o.settle();
    same(await m(() => [map.pitch(), document.fullscreenElement]), [null, null], 'Esc ends it, and full screen');
  });

  await part('desktop pitch: by the mouse, from a Node or from empty space', async () => {
    const o = await start(), { page, m } = o;
    const kyoto = await m(() => map.centreOf('Kyoto').box);
    await menuAt(o, kyoto.x, kyoto.y);
    await m(() => map.pick(['Pitch']));
    let s = await o.seen();
    same([s.path, s.count, s.shown.length], ['Kyoto', '1 / 1', 15], 'from a Node: its branch alone, the path starts there');
    await page.locator('.forma-pitch-end').click(); await o.settle();
    same(await m(() => map.pitch()), null, '✕ ends it');

    await menuAt(o, 1150, 760);
    await m(() => map.pick(['Pitch']));
    same((await o.seen()).count, '1 / 6', 'from empty space: the whole space');
    await page.mouse.click(600, 400);
    same((await o.seen()).count, '2 / 6', 'a click is the next step, on a Node too');
    await page.locator('.forma-pitch-next').click();
    same((await o.seen()).count, '3 / 6', '› too');
    await page.locator('.forma-pitch-back').click();
    same((await o.seen()).count, '2 / 6', '‹ goes back');
    await page.mouse.wheel(0, 300);
    same((await o.seen()).scale, (await m(() => map.pitch())).scale, 'the wheel does nothing');
    await page.evaluate(() => document.exitFullscreen()); await o.settle();
    same(await m(() => map.pitch()), null, 'leaving full screen (Esc, taken by the browser) ends it');
  });

  await part('desktop pitch: the map under it stays as it was', async () => {
    const o = await start(), { page, m } = o;
    await m(() => { map.look(-300, -120, 0.83); map.select(['Kyoto']); map.focus(); });
    await o.settle();
    const state = () => m(() => ({ pan: map.tabViewport(1), selected: map.selected(), files: map.everyFile(), writes: map.writes(), undo: map.canUndo(), tab: map.tabState(1), drawn: map.drawnNames(), focus: document.activeElement?.className }));
    const before = await state();
    await m(() => map.command('pitch'));
    await o.press('ArrowRight');
    // Keys and presses that would change the map if they reached it.
    for (const key of ['Delete', 'Enter', 'Tab', 'x', 'F2', 'ArrowDown', 'Control+a', 'Control+x', 'Alt+ArrowUp']) await page.keyboard.press(key);
    await page.mouse.dblclick(1100, 700);
    await m(() => map.command('pitch'));
    same([(await o.seen()).count, await page.locator('.forma-pitch').count()], ['4 / 6', 1], 'other keys do nothing, and there is one Pitch');
    await page.keyboard.press('Escape'); await o.settle();
    same(await state(), before, 'place, zoom, selection, folds, files, undo and focus');
  });

  await part('desktop pitch: a change comes in, the window changes, the file closes', async () => {
    const o = await start(), { page, m } = o;
    // (Where full screen is refused, it fills the window.)
    await m(() => { document.documentElement.requestFullscreen = () => Promise.reject(new TypeError('no')); map.command('pitch'); });
    await o.press('ArrowRight'); await o.press('ArrowRight');
    let s = await o.press('ArrowRight');
    same([s.path, s.full], ['Two weeks in Japan › Kyoto', false], 'at Kyoto, in the window');
    await m(() => map.editFile('Trip.forma', 'Kyoto', { title: 'Kyoto and Uji' }));
    await o.settle();
    await m(() => { map.select(['Tokyo']); map.send({ do: 'delete' }); });
    s = await o.seen();
    same([s.path, s.count, s.shown[0]], ['Two weeks in Japan › Kyoto and Uji', '3 / 5', 'Kyoto and Uji'], 'a change in the file shows at once, at the same Node');
    const was = s.scale;
    await page.setViewportSize({ width: 900, height: 600 });
    s = await o.seen();
    ok(s.path.endsWith('Kyoto and Uji') && s.scale < was && Math.min(s.room.left, s.room.top) >= 60, `a smaller window: the same Node, made to fit (${JSON.stringify([s.path, s.scale, was, s.room])})`);
    same(await m(() => map.pitchProblems()), [], 'each step is drawn as a full draw would');
    await m(() => map.openPath('Map.forma')); await o.settle();
    same(await m(() => map.pitch()), null, 'the tab shows another file: it ends');
  });

  await part('desktop pitch: boards, boundaries, a frame and notes in it', async () => {
    const { page, m } = await open(false);
    const day = (t, start, end) => ({ ...t, formaDate: { start, end } });
    const mixed = { id: 'root', title: 'Everything', children: { attached: [
      N('Plan', { ...N('Work', N('Lane one', N('Card a', N('Sub a')), N('Card b')), N('Lane two', N('Card c'))), formaKanban: { open: true } }, N('Leaf', N('Deeper'))),
      { ...N('Folded', N('x', N('y'))), branch: 'folded' },
      { ...N('Dates', day(N('g1'), '2026-12-01', '2026-12-10'), day(N('g2'), '2026-12-05', '2026-12-20')), formaGantt: { open: true } },
      { ...N('Framed', N('f1'), N('f2'), N('f3', N('f4'))), boundaries: [{ id: 'k', range: '(0,1)', title: 'Two of them' }] },
    ], detached: [
      { id: 'fr', title: 'My frame', position: { x: -1500, y: 500 }, formaFrame: { width: 500, height: 420 } },
      { ...N('In frame', N('i1')), position: { x: -1300, y: 640 } },
      { id: 'lost', title: 'Lost', position: { x: 900, y: 1500 }, formaNote: true, formaDoc: { file: 'Lost.md', view: 'note' } },
    ] } };
    await m(async (root) => { map.putRoot('Trip.forma', root); await map.openPath('Trip.forma'); map.addNotes([{ text: 'A note', x: -1480, y: 760 }]); }, mixed);
    await page.waitForTimeout(450);
    const seen = async () => { await page.waitForTimeout(250); return m(() => map.pitch()); };
    const all = async (from) => {
      await m((id) => map.send({ do: 'pitch', ...(id ? { id } : {}) }), from);
      const got = [];
      for (let s = await seen(); s && got.length < 20; s = await seen()) {
        got.push([s.path.split(' › ').slice(1).join(' › '), s.shown.join(', ')]);
        if (s.count.split(' / ')[0] === s.count.split(' / ')[1]) break;
        await page.keyboard.press(' ');
      }
      await page.keyboard.press('Escape');
      return got;
    };
    same(await all(null), [
      ['', 'Everything, Plan, Folded, Dates, Framed'], ['Plan', 'Plan, Work, Leaf, Deeper'], ['Plan › Work', 'Work'], ['Dates', 'Dates'],
      ['Framed', 'Framed, f1, f2, f3, f4'], ['My frame', 'In frame, i1, A note'], ['Lost', 'Lost'],
    ], 'a board is a Node on its branch, then a step of its own; a folded branch stays folded; a frame with what is in it');
    const lost = (over) => page.locator(`${over} g[data-id="lost"]`).first().textContent();
    const was = await lost('body');
    await m(() => map.send({ do: 'pitch', id: 'lost' })); await seen();
    same([await lost('.forma-pitch'), was.includes('Cannot find')], [was, true], 'a note whose file is gone says so');
    await page.keyboard.press('Escape');
    same(await all('fr'), [['', 'In frame, i1, A note']], 'a frame by itself');
    const key = await m(() => map.boundaryKeys()[0]);
    same(await all(key), [['', 'f1, f2']], 'a boundary by itself');
    same(await m(() => map.pitchProblems()), [], 'each step is drawn as a full draw would');
  });

  await part('desktop pitch: boards and Gantts as they are in the tab, cards from behind a door too', async () => {
    const { page, m } = await open(false);
    const day = (t, start, end) => ({ ...t, formaDate: { start, end } });
    await m(async ([root, other]) => {
      map.putRoot('Project.forma', other);
      map.putRoot('Trip.forma', root);
      await map.openPath('Trip.forma');
    }, [{ id: 'root', title: 'Everything', children: { attached: [
      { ...N('Work', N('Lane one', N('Card a', N('Sub a'))), { ...N('Project'), formaDoor: { file: 'Project.forma', id: 'proot' } }), formaKanban: { open: true } },
      { ...N('Dates', { ...N('g1', day(N('g11'), '2026-12-01', '2026-12-10')) }, day(N('g2'), '2026-12-05', '2026-12-20')), formaGantt: { open: true } },
    ] } }, { id: 'proot', title: 'Project', children: { attached: [N('Behind the door')] } }]);
    await page.waitForTimeout(450);
    const words = (over, name) => page.locator(`${over} [data-local-${name}]`).evaluateAll((all) => all.map((e) => e.textContent.replace(/[‹›⋯]|Today|Weeks|Months|Quarters|Display ▾|Display/g, '')));
    // In the tab: a card's subtasks folded, a row of the Gantt folded, its window moved on.
    await page.locator('[data-local-board] [data-task="Card a"] button[data-look]').first().click();
    await page.locator('[data-local-gantt] [data-fold="g1"]').click();
    await page.locator('[data-local-gantt] [data-act="later"]').click();
    await page.waitForTimeout(450);
    const board = await words('body', 'board'), gantt = await words('body', 'gantt');
    ok(board[0].includes('Behind the door') && !board[0].includes('Sub a') && !gantt[0].includes('g11'), `the tab: ${board[0]} | ${gantt[0]}`);
    await m(() => map.command('pitch'));
    for (const [name, was] of [['board', board], ['gantt', gantt]]) {
      await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
      same(await words('.forma-pitch', name), was, `the ${name} of the Pitch is the tab's`);
    }
    ok((await page.locator('.forma-pitch').textContent()).includes('Dates'), 'at the Gantt');
    await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(250);
    await m(() => map.editFile('Project.forma', 'Behind the door', { title: 'Changed behind it' }));
    for (let i = 0; i < 4; i++) await page.waitForTimeout(450);
    ok((await words('.forma-pitch', 'board'))[0].includes('Changed behind it'), 'a change behind the door shows');
    same(await m(() => map.pitchProblems()), [], 'each step is drawn as a full draw would');
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    // A search jumps into the board: it is closed on the map for now, so its Nodes are a branch in the Pitch too.
    await m(() => map.jumpTo('Card a')); await page.waitForTimeout(450);
    await m(() => map.command('pitch')); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
    const s = await m(() => map.pitch());
    same([s.path, s.shown.slice(0, 3)], ['Everything › Work', ['Work', 'Lane one', 'Card a']], 'a board closed for now is a branch');
    same(JSON.parse(await m(() => map.current()))[0].rootTopic.children.attached[0].formaKanban, { open: true }, 'and a board still in the file');
    await page.keyboard.press('Escape');
    // Hide Done: one shown because of a jump to it, one hidden, and the grey one above it.
    await m(() => map.openPath('Map.forma')); await page.waitForTimeout(250);
    await m(() => { map.setStatus(['A', 'A1', 'B'], 'done'); map.command('toggle-hide-done'); }); await page.waitForTimeout(250);
    await m(() => map.showTopic('B')); await page.waitForTimeout(250);
    const tab = await m(() => map.drawnNames().filter((n) => !n.startsWith('note:')).sort());
    await m(() => map.command('pitch')); await page.waitForTimeout(250);
    same(tab, ['A', 'A2', 'B', 'Central'], 'Hide Done: what the tab shows');
    same((await m(() => map.pitch())).shown.sort(), ['A', 'B', 'Central'], 'the same first step: B, though it is Done');
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
    same((await m(() => map.pitch())).shown.sort(), ['A', 'A2'], 'and A without A1');
    const faded = (name) => page.locator('.forma-pitch g[data-id]').filter({ hasText: new RegExp(`^${name}$`) }).first().evaluate((g) => g.getAttribute('opacity') ?? getComputedStyle(g).opacity, null, { timeout: 2000 });
    same([await faded('A'), await faded('A2')], ['0.5', '1'], 'grey as in the tab');
  });

  await part('desktop pitch: a dialog over it, a sound that plays, a long note', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(300);
    const [song, long] = await m((text) => {
      map.putText('song.mp3', 'a sound');
      return map.addNotes([{ text: '![[song.mp3]]', x: 200, y: 300 }, { text, x: 700, y: 300 }]);
    }, `Long\n${Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join('\n')}`);
    await m((id) => map.send({ do: 'doc', act: 'make', id }), long); await settle(); await m(() => map.noteFilesIdle());
    const count = async () => (await m(() => map.pitch())).count;
    await m((id) => map.send({ do: 'pitch', id }), long); await settle();
    const cut = await count();
    await page.keyboard.press('Escape'); await settle();
    // Show all, as in the tab.
    await m((id) => { map.look(300, map.noteFile(id).h - 100, 1); }, long); await settle();
    const more = await m((id) => map.noteFilePoint(id, 'more'), long);
    await page.mouse.click(more.x, more.y); await settle();
    await m(() => map.look(0, 0, 1)); await settle();
    const card = (await m((id) => map.cards(id), song))[0];
    await page.mouse.click(card.x, card.y); await settle();
    ok(await m(() => map.player()), 'the player of a sound is open');
    await m((id) => map.send({ do: 'pitch', id }), long); await settle();
    same(await m(() => map.player()), null, 'it closes: nothing could stop it under the Pitch');
    same([cut, await count()], ['1 / 4', '1 / 8'], 'the long note whole, as in the tab');
    // The window is left and comes back while a dialog is open, or one opened while it was away: the keys are the dialog's.
    for (const away of ['a dialog open before', 'a dialog opened meanwhile']) {
      await m((first) => {
        const go = (what) => window.dispatchEvent(new Event(what));
        if (first) map.appDialog();
        go('blur');
        if (!first) map.appDialog();
        go('focus');
      }, away.endsWith('before'));
      await page.keyboard.type('a b');
      same([await page.locator('.modal-container input').inputValue(), await count()], ['a b', '1 / 8'], `${away}: typed in it`);
      await page.keyboard.press('Escape'); await settle();
      same([await page.locator('.modal-container').count(), await count()], [0, '1 / 8'], `${away}: Esc closes it alone`);
    }
    await page.keyboard.press('ArrowRight'); await settle();
    same(await count(), '2 / 8', 'then the keys are the Pitch\'s again');
  });
}
