// Pitch on a computer (docs/design/pitch-mode.md): a space shown full screen, part by part, with a real mouse and real keys.
// Which parts there are is checked in src/pitch/steps.test.ts; here: that each is drawn alone, large and in the middle, and
// that the map under it is afterwards what it was. map.pitch() is what is on the screen (null: no Pitch).
import { WEBM } from './webm.mjs';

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

  await part('desktop pitch: one by one, remembered on this device', async () => {
    const o = await start(), { page, m, press, seen } = o;
    const names = (s) => [...s.shown].sort();
    const places = () => page.evaluate(() => ['root', 'Before you go'].map((id) => { const r = document.querySelector(`.forma-pitch-map g[data-id="${id}"] rect`).getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width)]; }));
    const button = page.locator('.forma-pitch-one');
    await m(() => map.command('pitch'));
    let s = await seen();
    same([s.shown.length, await button.getAttribute('aria-pressed')], [6, 'false'], 'normally a part comes whole');
    const whole = await places();
    await button.click();
    s = await seen();
    same([names(s), s.count, await button.getAttribute('aria-pressed')], [['Before you go', 'Two weeks in Japan'], '1 / 6', 'true'], 'one by one: the Node and its first item');
    same(await places(), whole, 'where they are in the whole part');
    s = await press('ArrowRight');
    same([names(s), s.count], [['Before you go', 'Tokyo', 'Two weeks in Japan'], '1 / 6'], 'the next press brings the second');
    same(await places(), whole, 'and the first does not move');
    let presses = 2;
    while (presses < 30 && !(s.count === '6 / 6' && await page.locator('.forma-pitch-next.is-off').count())) { s = await press('Space'); presses++; }
    same(presses, 21, 'the whole map takes 21 presses');
    s = await press('ArrowLeft');
    same([s.count, s.shown.length], ['5 / 6', 5], '‹ goes to the part before, which is whole');
    s = await press('ArrowRight');
    same([s.count, s.shown.length], ['6 / 6', 2], '› from there: the next part from its first item');
    s = await press('Home');
    same([s.count, names(s)], ['1 / 6', ['Before you go', 'Two weeks in Japan']], 'Home: from the start again');
    // A click on the map is a press too.
    await page.mouse.click(600, 400);
    same((await seen()).shown.length, 3, 'a click brings the next item');
    same(await m(() => map.pitchProblems()), [], 'each is drawn as a full draw would');
    await page.keyboard.press('Escape'); await o.settle();
    await m(() => map.command('pitch'));
    s = await seen();
    same([s.shown.length, await button.getAttribute('aria-pressed')], [2, 'true'], 'the choice is remembered');
    await button.click();
    same((await seen()).shown.length, 6, 'pressed again: whole');
    await page.keyboard.press('Escape'); await o.settle();
    await m(() => map.command('pitch'));
    same((await seen()).shown.length, 6, 'and that is remembered too');
  });

  await part('desktop pitch: one by one, a summary bracket waits for its Node, a fold opens one by one', async () => {
    const { page, m } = await open(false);
    await m(async (root) => { map.putRoot('Trip.forma', root); await map.openPath('Trip.forma'); }, { id: 'root', title: 'Talk', children: { attached: [
      { ...N('Start'), children: { attached: [N('a'), N('b'), { ...N('More', N('m1'), N('m2')), branch: 'folded' }], summary: [N('All three')] }, summaries: [{ id: 's', range: '(0,2)', topicId: 'All three' }] },
    ] } });
    await page.waitForTimeout(450);
    const seen = async () => { await page.waitForTimeout(250); return m(() => map.pitch()); };
    const brackets = () => page.locator('.forma-pitch-map g[data-frame] path[stroke-linecap="round"]').count();
    await m(() => map.send({ do: 'pitch', id: 'Start' }));
    let s = await seen();
    const all = await brackets();
    ok(all > 0, 'the whole part has the bracket');
    await page.locator('.forma-pitch-one').click();
    for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
    s = await seen();
    same([s.shown, await brackets()], [['Start', 'a', 'b', 'More'], 0], 'the three, and no bracket before its Node');
    await page.keyboard.press('ArrowRight');
    s = await seen();
    same([s.shown.includes('All three'), await brackets()], [true, all], 'they come together');
    const at = await m(() => map.pitchSpot('fold', 'More'));
    await page.mouse.click(at.x, at.y);
    s = await seen();
    same(s.shown, ['More', 'm1'], 'a fold opened comes one by one');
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
      ['', 'Everything, Plan, Folded, Dates, Framed'], ['Plan', 'Plan, Work, Leaf, Deeper'], ['Plan › Work', 'Work'], ['Plan › Work', 'Work'], ['Dates', 'Dates'],
      ['Framed', 'Framed, f1, f2, f3, f4'], ['My frame', 'In frame, i1, A note'], ['Lost', 'Lost'],
    ], 'a board is a Node on its branch, then steps of its own (too wide for this window: two); a folded branch stays folded; a frame with what is in it');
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
    for (const [name, was, steps] of [['board', board, 1], ['gantt', gantt, 2]]) {
      for (let i = 0; i < steps; i++) await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(250);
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
    const card = (await m((id) => map.cards(id), song))[0];
    await page.mouse.click(card.x, card.y); await settle();
    ok(await m(() => map.player()), 'the player of a sound is open');
    await m((id) => map.send({ do: 'pitch', id }), long); await settle();
    same(await m(() => map.player()), null, 'it closes: nothing could stop it under the Pitch');
    same(await count(), '1 / 7', 'the long note whole, though the tab shows only its start');
    // Every screen of it begins and ends between two lines.
    for (let i = 0; i < 7; i++) {
      const half = await page.evaluate(() => {
        const map = document.querySelector('.forma-pitch-map'), svg = map.querySelector('svg'), [top, , bottom] = svg.style.clipPath.match(/[\d.]+(?=px)/g).map(Number);
        const cut = [], walk = document.createTreeWalker(map.querySelector('.fn-note'), NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const range = document.createRange(); range.selectNodeContents(n);
          for (const r of range.getClientRects()) if ([top, innerHeight - bottom].some((y) => r.top < y - 3 && r.bottom > y + 3)) cut.push(n.textContent);
        }
        return cut;
      });
      same(half, [], `screen ${i + 1} cuts no line in two`);
      if (i < 6) await page.keyboard.press(' '); await page.waitForTimeout(60);
    }
    await page.keyboard.press('Home'); await settle();
    // A table that would be over the edge of a screen is whole on one.
    const lines = (n) => Array.from({ length: n }, (_, i) => `row ${i + 1}`).join('\n');
    const [mixed] = await m((text) => map.addNotes([{ text, x: 1300, y: 300 }]), `${lines(16)}\n\n| a | b |\n|---|---|\n${'| c | d |\n'.repeat(6)}\n${lines(30)}`);
    await page.keyboard.press('Escape'); await settle();
    await m((id) => map.send({ do: 'pitch', id }), mixed); await settle();
    let whole = 0, over = 0;
    for (let i = 0, n = +(await count()).split(' / ')[1]; i < n; i++) {
      const [top, bottom, a, b] = await page.evaluate(() => {
        const map = document.querySelector('.forma-pitch-map'), [t, , u] = map.querySelector('svg').style.clipPath.match(/[\d.]+(?=px)/g).map(Number), at = map.querySelector('table').getBoundingClientRect();
        return [t, innerHeight - u, at.top, at.bottom];
      });
      if (a >= top - 1 && b <= bottom + 1) whole++;
      if ((a < bottom - 3 && b > bottom + 3)) over++;
      await page.keyboard.press(' '); await page.waitForTimeout(60);
    }
    ok(whole >= 1 && over === 0, `the table is whole on ${whole} screens and cut at the foot of ${over}`);
    await page.keyboard.press('Escape'); await settle();
    await m((id) => map.send({ do: 'pitch', id }), long); await settle();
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
      same([await page.locator('.modal-container input').inputValue(), await count()], ['a b', '1 / 7'], `${away}: typed in it`);
      await page.keyboard.press('Escape'); await settle();
      same([await page.locator('.modal-container').count(), await count()], [0, '1 / 7'], `${away}: Esc closes it alone`);
    }
    await page.keyboard.press('ArrowRight'); await settle();
    same(await count(), '2 / 7', 'then the keys are the Pitch\'s again');
  });

  /** A space with things to open, and the files behind its doors; [hit] presses what is found of a Node (map.pitchSpot). */
  const opens = async (setup) => {
    const { page, m } = await open(false), problems = [];
    await m(() => { map.putRoot('Thesis.forma', { id: 'troot', title: 'Thesis', children: { attached: [
      { id: 't1', title: 'Methods', children: { attached: [{ id: 't11', title: 'Survey' }] } }, { id: 't2', title: 'Results', children: { attached: [{ id: 't21', title: 'Table' }] } },
    ] } }); });
    await m(async (root) => { map.putRoot('Talk.forma', root); await map.openPath('Talk.forma'); }, setup);
    await page.waitForTimeout(450);
    const seen = async () => { await page.waitForTimeout(230); const s = await m(() => map.pitch()); return s && [s.path.split(' › ').slice(1).join(' › '), s.count, s.shown.join(', ')]; };
    const hit = async (what, id) => {
      const p = await m(([w, i]) => map.pitchSpot(w, i), [what, id]);
      if (!p) { problems.push(`no ${what} on ${id}`); return seen(); }
      await page.mouse.click(p.x, p.y);
      return seen();
    };
    const press = async (key) => { await page.keyboard.press(key); return seen(); };
    const go = async (what = {}) => { await m((w) => map.send({ do: 'pitch', ...w }), what); return seen(); };
    const files = () => m(() => [map.everyFile(), map.writes(), map.canUndo()]);
    const done = async () => { same([problems, await m(() => map.pitchProblems())], [[], []], 'all of it was found, and each step is drawn as a full draw would'); };
    return { page, m, seen, hit, press, go, files, done };
  };
  const folded = (t) => ({ ...t, branch: 'folded' });

  await part('desktop pitch: a click opens what is folded, and goes to what comes later', async () => {
    const o = await opens({ id: 'root', title: 'Talk', children: { attached: [
      N('Start', N('s1')), folded(N('More', N('m1', N('m11')), folded(N('m2', N('deep'))))), N('End', N('e1')),
    ] } }), { hit, press } = o;
    const before = await o.files();
    same(await o.go(), ['', '1 / 3', 'Talk, Start, More, End'], 'at the start');
    same(await hit('later', 'End'), ['End', '3 / 3', 'End, e1'], 'the number of a branch that comes later: there at once');
    same(await press('ArrowLeft'), ['', '1 / 3', 'Talk, Start, More, End'], '‹ comes back');
    same(await hit('fold', 'More'), ['More', '2 / 4', 'More, m1, m11, m2'], 'the number of a folded one: it is opened, a step of its own');
    same(await hit('fold', 'm2'), ['More › m2', '3 / 5', 'm2, deep'], 'what is folded in it too');
    same(await press('ArrowRight'), ['Start', '4 / 5', 'Start, s1'], '› goes on after the step where it was clicked');
    same((await press('ArrowLeft'))[0], 'More › m2', '‹ goes back');
    same((await press('ArrowUp'))[0], 'More', '↑ to what it is in');
    same(await press('End'), await press('End'), 'a key that does nothing');
    await o.done();
    await press('Escape');
    same(await o.files(), before, 'nothing in the files changed');
    same((await o.m(() => map.drawnNames())).includes('m1'), false, 'and the map did not unfold');
  });

  await part('desktop pitch: one by one, a link and a door', async () => {
    const o = await opens({ id: 'root', title: 'Talk', children: { attached: [
      N('Start', { id: 'a', title: 'a [[#^c|to c]]' }, N('b'), N('c')), { ...N('Work'), formaDoor: { file: 'Thesis.forma', id: 'troot' } }, N('End', N('e1')),
    ] } }), { page, m, hit, press } = o;
    await o.go({ id: 'Start' });
    await page.locator('.forma-pitch-one').click();
    same((await o.seen())[2].split(', ').length, 2, 'the Node and its first item');
    same((await hit('#^c', 'a'))[2].split(', ').length, 4, 'a link to what has not come yet shows the step whole');
    await press('Escape');
    // A door whose file is slow to read, and a press that goes on meanwhile: the door is let be.
    await m(() => map.slowFile('Thesis.forma'));
    await o.go({ id: 'root' });
    for (let i = 0; i < 6 && !(await o.seen())[2].includes('Thesis'); i++) await press('ArrowRight');
    const at = await hit('door', 'Work');
    const on = await press('ArrowRight');
    ok(on[2] !== at[2] || on[1] !== at[1], `› went on (${on})`);
    await page.evaluate(() => window.openSlow()); await page.waitForTimeout(500);
    same(await o.seen(), on, 'the door read late does not pull back');
    await press('Escape');
    // (The choice is the device's: the other parts start whole.)
    await o.go(); await page.locator('.forma-pitch-one').click();
  });

  await part('desktop pitch: a folded boundary opens in place of its bar', async () => {
    const o = await opens({ id: 'root', title: 'Talk', children: { attached: [N('Start', N('s1'))], detached: [
      { id: 'fr', title: 'Extras', position: { x: -1500, y: 700 }, formaFrame: { width: 400, height: 300, folded: ['x1'] } },
      { ...N('x1', N('x2')), position: { x: -1400, y: 800 } },
    ] } });
    await o.go();
    let s = await o.press('ArrowRight');
    for (let i = 0; i < 4 && s[0] !== 'Extras'; i++) s = await o.press('ArrowRight');
    ok(s[0] === 'Extras' && !s[2].includes('x1'), `its bar alone (${s})`);
    ok((await o.hit('fold', 'fr'))[2].includes('x1, x2'), 'then what is in it');
    await o.done();
  });

  await part('desktop pitch: through a door and back', async () => {
    const o = await opens({ id: 'root', title: 'Talk', children: { attached: [
      N('Start', N('s1')), { ...N('Work'), formaDoor: { file: 'Thesis.forma', id: 'troot' } }, { ...N('Lost'), formaDoor: { file: 'Gone.forma', id: 'x' } }, N('End', N('e1')),
    ] } }), { page, m, hit, press } = o;
    const before = await o.files();
    const first = await o.go();
    same(first[1], '1 / 3', 'what is behind a door is not counted before it is opened');
    const inside = await hit('door', 'Work');
    same([inside[0], inside[2]], ['Thesis', 'Thesis, Methods, Results'], 'the file behind it, the path goes on');
    same([(await press('ArrowRight'))[0], (await press('ArrowRight'))[0], (await press('ArrowRight'))[0]], ['Thesis › Methods', 'Thesis › Results', 'Start'], 'its steps, then on in the first file');
    same((await press('ArrowLeft'))[0], 'Thesis › Results', '‹ goes in again');
    await m(() => { map.editFile('Thesis.forma', 't21', { title: 'Two tables' }); map.fileChanged('Thesis.forma'); });
    for (let i = 0; i < 8 && !(await o.seen())[2].includes('Two'); i++);
    same((await o.seen())[2], 'Results, Two tables', 'a change in that file shows');
    same([(await press('ArrowUp'))[0], (await press('ArrowUp'))[0], (await press('ArrowUp'))[0]], ['Thesis', '', ''], '↑ comes out of it');
    await m(() => map.takeNotices?.());
    same((await hit('door', 'Lost'))[1], '1 / 6', 'a door to a file that is gone leads nowhere');
    ok((await m(() => map.notices())).some((n) => n.includes('cannot find Gone')), 'and it says so');
    await o.done();
    // Pressed, and the Pitch ends before the file is read.
    const at = await m(() => map.pitchSpot('door', 'Work'));
    await press('Escape'); await o.go();
    await page.mouse.click(at.x, at.y); await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    same([await m(() => map.pitch()), await page.locator('.forma-pitch-map').count()], [null, 0], 'ended at once: nothing stays');
    const after = await o.files();
    same([after[1], after[2]], [before[1], before[2]], 'nothing was saved or can be undone');
  });

  await part('desktop pitch: a file behind a door of a file behind a door', async () => {
    const o = await opens({ id: 'root', title: 'Talk', children: { attached: [{ ...N('Work'), formaDoor: { file: 'Mid.forma', id: 'mid' } }] } }), { page, m } = o;
    await m(() => map.putRoot('Mid.forma', { id: 'mid', title: 'Mid', children: { attached: [{ id: 'on', title: 'On', formaDoor: { file: 'Thesis.forma', id: 'troot' } }] } }));
    await page.waitForTimeout(700);
    await o.go();
    same((await o.hit('door', 'Work'))[0], 'Mid', 'through the first');
    const mark = () => page.locator('.forma-pitch-map:not(.is-away) g[data-id="on"]').textContent();
    ok((await mark()).includes('2'), `its door says how many there are (${await mark()})`);
    await m(() => map.editFile('Thesis.forma', 'troot', { children: { attached: ['x', 'y', 'z'].map((id) => ({ id, title: id })) } }));
    for (let i = 0; i < 8 && !(await mark()).includes('3'); i++) await page.waitForTimeout(250);
    ok((await mark()).includes('3'), `and follows that file (${await mark()})`);
    same((await o.hit('door', 'on'))[2], 'Thesis, x, y, z', 'through the second');
    await o.done();
  });

  await part('desktop pitch: links and the mark of a note', async () => {
    const o = await opens({ id: 'root', title: 'Talk', children: { attached: [
      { ...N('Start', N('s1')), notes: { plain: { content: 'Said about the start [web](https://example.com/in)' } } }, folded(N('More', N('m1'))),
      { ...N('Work', N('Lane', N('Card'))), formaKanban: { open: true } },
    ], detached: [
      { id: 'see', title: 'See [web](https://example.com/out), [[#^m1|more]], [[#^Card|a card]], [[#^nowhere|none]] and [[Other]]', position: { x: 900, y: 900 }, formaNote: true },
    ] } }), { page, m, hit, press } = o;
    await o.go();
    const note = page.locator('.forma-pitch .fn-preview');
    await hit('note', 'Start');
    ok((await note.textContent()).includes('Said about the start'), 'the mark of a note opens it');
    await page.mouse.move(20, 700); await page.waitForTimeout(400);
    ok(await note.isVisible(), 'it stays when the mouse goes');
    await page.mouse.move(600, 762); await page.waitForTimeout(400);
    ok(await note.isVisible(), 'also to the buttons');
    await note.locator('a').first().click(); await page.waitForTimeout(100);
    same(await m(() => map.opened()), ['https://example.com/in'], 'a web link in it goes to the browser');
    await hit('note', 'Start');
    ok(await note.locator('.fn-note').evaluate((e) => (parseFloat(getComputedStyle(e).fontSize) * e.getBoundingClientRect().width) / e.offsetWidth) >= 19.9, 'its words are as large as those of a step');
    const box = await note.boundingBox();
    ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1200 && box.y + box.height <= 800, `it is all on the screen (${JSON.stringify(box)})`);
    await page.mouse.click(60, 600); await page.waitForTimeout(100);
    same([await note.isVisible(), (await o.seen())[1]], [false, '1 / 5'], 'the next click closes it, and that is all');
    let s = await press('ArrowRight');
    for (let i = 0; i < 5 && !s[2].startsWith('See'); i++) s = await press('ArrowRight');
    same(s[2].startsWith('See'), true, `at the note box (${s})`);
    same([(await hit('example.com/out', 'see'))[1], await m(() => map.opened())], [s[1], ['https://example.com/in', 'https://example.com/out']], 'a web link: the browser, and the same step');
    same((await hit('Card', 'see'))[0], 'Work', 'a link to a card: its board');
    same((await press('ArrowLeft'))[1], s[1], '‹ comes back to the link');
    same((await hit('m1', 'see'))[0], 'More', 'a link into a folded branch opens it');
    s = await press('ArrowLeft');
    ok(s[2].startsWith('See'), '‹ comes back');
    await m(() => { while (map.notices().length) map.notices().pop(); });
    same([(await hit('nowhere', 'see'))[1], (await hit('Other', 'see'))[1]], [s[1], s[1]], 'nothing there, and another note: they stay closed');
    await o.done();
  });

  await part('desktop pitch: a sound on the space plays, a note fits an upright screen', async () => {
    const o = await opens({ id: 'root', title: 'Talk', children: { attached: [
      { ...N('Start'), notes: { plain: { content: `A note with a line that is long enough to want all of the width there is, and then some more\n\n${Array.from({ length: 40 }, (_, i) => `row ${i}`).join('\n\n')}` } } },
    ] } }), { page, m, hit } = o;
    await m(() => map.putText('song.mp3', 'a sound'));
    const [song] = await m(() => map.addPictures([{ file: 'song.mp3', x: 300, y: 400 }]));
    await page.waitForTimeout(300);
    await m((id) => map.send({ do: 'pitch', id }), song); await page.waitForTimeout(300);
    await hit('play', song);
    same([await page.locator('.forma-pitch .fn-player.fn-audio').count(), (await o.seen())[1]], [1, '1 / 1'], 'a click on its card plays it');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await page.setViewportSize({ width: 700, height: 1200 }); await page.waitForTimeout(200);
    await o.go(); await hit('note', 'Start');
    const box = await page.locator('.forma-pitch .fn-preview').boundingBox();
    const bar = await page.locator('.forma-pitch-bar').boundingBox();
    ok(box.x >= 0 && box.x + box.width <= 700 && box.width > 500 && box.y > 42 && box.y + box.height <= bar.y, `all of the note is on the screen (${JSON.stringify(box)})`);
    await o.done();
  });

  await part('desktop pitch: a video plays where it is', async () => {
    const o = await opens({ id: 'root', title: 'Talk', children: { attached: [{ ...N('Clip'), title: 'Clip\n![[film.webm]]' }, N('End', N('e1'))] } }), { page, m, hit, press } = o;
    await m((b64) => map.vaultPut('Attachments/film.webm', [...atob(b64)].map((c) => c.charCodeAt(0))), WEBM); await page.waitForTimeout(400);
    const video = () => page.locator('.forma-pitch video');
    const first = await o.go(); await page.waitForTimeout(300);
    same((await hit('play', 'Clip'))[1], first[1], '▶ plays it, on the same step');
    ok(await video().evaluate((v) => !v.paused || v.ended), 'it plays');
    await video().click(); await page.waitForTimeout(100);
    same([(await o.seen())[1], await page.evaluate(() => document.activeElement.className)], [first[1], 'forma-pitch'], 'a click in the player is the player\'s, the keys stay the Pitch\'s');
    await press('ArrowRight');
    same(await video().count(), 0, 'the next step stops it');
    await o.done();
  });

  await part('desktop pitch: the menu of a Sprint box', async () => {
    const { page, m } = await open(false);
    await m(() => { map.setMaster(true); map.makeSprint(['A1']); map.look(-300, -250, 1); map.command('show-sprint'); map.look(-300, -250, 1); map.select([]); });
    await page.waitForTimeout(450);
    const words = (over) => page.locator(`${over} [data-sprint-box]`).first().textContent(), was = await words('body');
    const box = await page.locator('[data-sprint-box]').first().boundingBox();
    await menuAt({ page, m }, box.x + box.width / 2, box.y + 5);
    await m(() => map.pick(['Pitch'])); await page.waitForTimeout(400);
    same([(await m(() => map.pitch()))?.count, await page.locator('.forma-pitch [data-sprint-box]').count(), await words('.forma-pitch')], ['1 / 1', 1, was], 'the Sprint alone, as the box it is');
    // A card in the box that is selected has the menu of a card.
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    const card = await page.locator('[data-sprint-box] [data-scard]').first().boundingBox().catch(() => null);
    ok(!!card, 'a card is there');
    if (!card) return;
    await menuAt({ page, m }, box.x + box.width / 2, box.y + 5);
    same((await m(() => map.menu()))[0].title, 'Pitch', 'the menu of the box');
    await menuAt({ page, m }, card.x + card.width / 2, card.y + card.height / 2);
    ok(!(await m(() => map.menu())).some((i) => i.title === 'Pitch'), 'none in the menu of a card in it');
  });

  await part('desktop pitch: the menu of a Daywheel, of the space and beside a branch', async () => {
    const { page, m, at } = await open(false);
    page.setDefaultTimeout(2800);
    const settle = () => page.waitForTimeout(400);
    await m(() => { map.setMaster(true); map.graft('a', { id: 'day', title: 'Wheel day', formaDate: { start: '2026-12-01', end: '2026-12-02' } }); });
    await menuAt({ page, m }, 330, 300); await m(() => map.pick(['Daywheel here'])); await settle();
    const wheel = async (name) => {
      // Moved on from today: so is the Pitch.
      const first = await page.locator('.fdw').last().textContent();
      await page.locator('.fdw').last().locator('.fpl-arrow').last().click(); await settle();
      ok(await page.locator('.fdw').last().textContent() !== first, `${name}: another day or month`);
      const box = page.locator('.fdw').last(), r = await box.boundingBox(), words = (el) => el.evaluate((e) => e.textContent.replace(/[⋯\s]+/g, ' ').trim()), was = await words(box);
      await menuAt({ page, m }, r.x + r.width / 2, r.y + 8);
      const files = await m(() => map.everyFile());
      await m(() => map.pick(['Pitch'])); await settle();
      const there = page.locator('.forma-pitch .fdw');
      same([(await m(() => map.pitch()))?.count, await there.count(), await words(there)], ['1 / 1', 1, was], `${name}: alone, as it is`);
      // (Its buttons are under the cover: a click there is the next step.)
      const b = await there.boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await settle();
      await page.keyboard.press('Escape'); await settle();
      same([await m(() => map.pitch()), await m(() => map.everyFile())], [null, files], `${name}: nothing changed`);
    };
    await wheel('the Daywheel');
    await m(() => map.look(0, 0, 1)); await settle();
    const a = await at('A');
    await menuAt({ page, m }, a.x, a.y); await m(() => map.pick(['Add view', 'Daywheel'])); await settle();
    await wheel('the view of a branch');
  });

  // ------------------------------------------------------------ a phone

  /** A phone with a map open; fingers are Chrome's own touch events, so two of them can spread. */
  const onPhone = async (root) => {
    const o = await open(true), { page, m } = o;
    await m(async (r) => { map.putRoot('Trip.forma', r); await map.openPath('Trip.forma'); }, root);
    await page.waitForTimeout(450);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const settle = () => page.waitForTimeout(250);
    const seen = async () => { await settle(); return m(() => map.pitch()); };
    const tap = async (x, y) => { await page.touchscreen.tap(x, y); return seen(); };
    const drag = async (from, to) => {
      await touch('touchStart', from);
      for (let i = 1; i <= 5; i++) await touch('touchMove', [from[0] + ((to[0] - from[0]) * i) / 5, from[1] + ((to[1] - from[1]) * i) / 5]);
      // (A finger that stops before it lifts: one that flies off leaves the browser a fling, and the next tap only stops it.)
      await new Promise((r) => setTimeout(r, 120));
      await touch('touchMove', to);
      await touch('touchEnd');
      return seen();
    };
    const press = async (sel) => { const b = await page.locator(sel).boundingBox(); return tap(b.x + b.width / 2, b.y + b.height / 2); };
    return { ...o, touch, settle, seen, tap, drag, press };
  };

  await part('phone pitch: from empty space, a swipe turns the page, the back button ends it', async () => {
    const o = await onPhone(japan), { page, m, seen, tap, drag, press } = o;
    const state = () => m(() => ({ files: map.everyFile(), writes: map.writes(), undo: map.canUndo(), windows: map.openWindows() }));
    const before = await state();
    await tap(380, 480);
    ok((await m(() => map.pills())).blank?.includes('Pitch'), 'a tap on empty space offers it');
    await m(() => map.clickButton('Pitch'));
    let s = await seen();
    same([s.path, s.full], ['Two weeks in Japan', false], 'it fills the window: full screen is not asked for');
    same([...s.shown].sort(), [...FIRST].sort(), 'first the central Node and its branches');
    ok(await page.evaluate(() => {
      const map = document.querySelector('.forma-pitch-map'), at = (id) => map.querySelector(`g[data-id="${id}"]`).getBoundingClientRect();
      return ['Before you go', 'Tokyo', 'Kyoto', 'Osaka'].every((id) => at(id).left > at('root').left + at('root').width / 2);
    }), 'the branches all on the right of an upright screen');
    ok(s.words >= 11.9, `the first step: ${s.words} px, bold titles from 12`);
    same(await page.locator('.forma-pitch').getAttribute('data-ignore-swipe'), 'true', 'a swipe on it is not Obsidian\'s');
    const count = (x) => x.count.split(' / ')[0];
    s = await drag([330, 500], [90, 520]);
    same(count(s), '2', 'a swipe to the left is the next step');
    ok(s.words >= 14.9, `${s.path}: ${s.words} px, 15 or more`);
    same(count(await drag([330, 500], [90, 500])), '3', 'and again');
    same(count(await drag([90, 500], [330, 500])), '2', 'to the right goes back');
    same(count(await drag([200, 300], [190, 620])), '2', 'up and down does nothing');
    same(count(await tap(12, 760)), '2', 'nor does a tap beside everything');
    same([count(await press('.forma-pitch-next')), count(await press('.forma-pitch-back'))], ['3', '2'], '› and ‹');
    same(count(await press('.forma-pitch-path')), '1', 'the path goes to the level above');
    await m(() => map.androidBack());
    same([await seen(), await page.locator('.forma-pitch').count()], [null, 0], 'the back button ends it');
    await m(() => map.command('pitch'));
    await press('.forma-pitch-end');
    same(await page.locator('.forma-pitch').count(), 0, '✕ too');
    same(await state(), before, 'nothing saved, nothing to undo, no window left behind');
  });

  await part('phone pitch: one by one with the button, a swipe brings the next', async () => {
    const o = await onPhone(japan), { page, m, seen, drag, press } = o;
    await m(() => map.command('pitch'));
    await seen();
    const box = await page.locator('.forma-pitch-one').boundingBox();
    ok(box.width >= 44 && box.height >= 44 && box.x + box.width <= 412, `44 px, on the screen (${JSON.stringify(box)})`);
    let s = await press('.forma-pitch-one');
    same([...s.shown].sort(), ['Before you go', 'Two weeks in Japan'], 'the Node and its first item');
    s = await drag([330, 500], [90, 520]);
    same([s.shown.length, s.count.split(' / ')[0]], [3, '1'], 'a swipe brings the second');
    s = await press('.forma-pitch-next');
    same(s.shown.length, 4, '› the third');
    same(await m(() => map.pitchProblems()), [], 'drawn as a full draw would');
  });

  await part('phone pitch: from ⋮, a finger beside a number, two fingers zoom', async () => {
    const o = await onPhone({ id: 'root', title: 'Talk', children: { attached: [N('Start', { ...N('More', N('m1'), N('m2')), branch: 'folded' }), N('End', N('e1'))] } });
    const { page, m, seen, tap, drag, press, touch, settle } = o;
    const start = await m(() => map.centreOf('Start').box);
    await tap(start.x, start.y);
    await m(() => map.clickButton('⋮')); await settle();
    await m(() => map.pick(['Pitch']));
    let s = await seen();
    same([s.path, s.count], ['Start', '1 / 1'], 'from a Node, by ⋮');
    const at = await m(() => map.pitchSpot('fold', 'More'));
    s = await drag([at.x + 4, at.y + 19], [at.x + 16, at.y + 19]);
    same([s.path, s.shown], ['Start › More', ['More', 'm1', 'm2']], 'a finger a little under the number, and not quite still, opens the fold');
    s = await press('.forma-pitch-back');
    const was = s.scale, mid = [205, 450];
    await touch('touchStart', [mid[0] - 40, mid[1]], [mid[0] + 40, mid[1]]);
    for (let i = 1; i <= 4; i++) await touch('touchMove', [mid[0] - 40 - 10 * i, mid[1]], [mid[0] + 40 + 10 * i, mid[1]]);
    await touch('touchEnd');
    s = await seen();
    ok(Math.abs(s.scale / was - 2) < 0.15, `two fingers spread to twice apart: ${s.scale / was} times as large`);
    const left = s.room.left;
    s = await drag([150, 450], [320, 450]);
    ok(s.room.left > left + 50 && s.count === '1 / 2', `one finger then moves it and turns no page (${left} to ${s.room.left}, ${s.count})`);
    same(await m(() => map.pitchProblems()), [], 'drawn as a full draw would');
    s = await press('.forma-pitch-next');
    s = await press('.forma-pitch-back');
    same(Math.round((s.scale / was) * 100), 100, 'another step: not zoomed any more');
    // The status bar and the navigation bar stay, and nothing is under them.
    await page.evaluate(() => { document.body.style.setProperty('--safe-area-inset-top', '40px'); document.body.style.setProperty('--safe-area-inset-bottom', '30px'); });
    await settle();
    const [path, bar, end] = [await page.locator('.forma-pitch-path').boundingBox(), await page.locator('.forma-pitch-bar').boundingBox(), await page.locator('.forma-pitch-end').boundingBox()];
    ok(path.y >= 40 && end.y >= 40 && bar.y + bar.height <= 917 - 30, `clear of them (${path.y}, ${end.y}, ${bar.y + bar.height})`);
    ok(path.height >= 44 && end.height >= 44, 'what a finger presses is 44 px');
  });
}
