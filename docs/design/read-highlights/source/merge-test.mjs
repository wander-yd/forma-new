// Three devices, each with a file of its own; files arrive late, in any order, whole. Do all end with the same marks, and is no deleted one back?
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
// A device's file: only marks it made or changed itself. What counts: for each id the entry with the latest `changed` (then the larger device id).
const later = (x, y) => !y || x.changed > y.changed || (x.changed === y.changed && x.by > y.by);
const all = (files) => { const o = {}; for (const f of Object.values(files)) for (const m of Object.values(f)) if (later(m, o[m.id])) o[m.id] = m; return o; };
let bad = 0, back = 0, backThoughSeen = 0, marks = 0, lost = 0; const RUNS = 2000;
for (let r = 0; r < RUNS; r++) {
  const D = ['a', 'b', 'c'], sees = Object.fromEntries(D.map((d) => [d, { a: {}, b: {}, c: {} }])), skew = { a: 0, b: (rnd() - 0.5) * 20, c: (rnd() - 0.5) * 20 }; let t = 100, n = 0; const made = new Set(), gone = new Set();
  for (let s = 0; s < 60; s++) { t += rnd() * 5; const d = pick(D), own = sees[d][d], now = all(sees[d]), live = Object.values(now).filter((m) => !m.deleted), x = rnd();
    // A change is always later than what it changes, also when this device's clock is behind.
    const put = (m) => { own[m.id] = { ...m, sawDeleted: !!m.deleted || !!now[m.id]?.deleted, by: d, changed: Math.max(t + skew[d], (now[m.id]?.changed ?? 0) + 0.001) }; };
    if (x < 0.25) { const id = `${d}${n++}`; made.add(id); put({ id, colour: 'yellow' }); } else if (x < 0.4 && live.length) put({ ...pick(live), colour: pick(['blue', 'pink']) }); else if (x < 0.5 && live.length) { const m = pick(live); gone.add(m.id); put({ id: m.id, deleted: true }); } else { const o = pick(D); if (o !== d) sees[d][o] = structuredClone(sees[o][o]); } }
  for (const d of D) for (const o of D) sees[d][o] = structuredClone(sees[o][o]);
  const end = D.map((d) => JSON.stringify(Object.entries(all(sees[d])).sort())); if (new Set(end).size !== 1) bad++;
  const e = all(sees.a); marks += made.size; for (const id of made) { if (!e[id]) lost++; if (gone.has(id) && !e[id].deleted) { back++; if (e[id].sawDeleted) backThoughSeen++; } }
}
console.log({ runs: RUNS, marks, differ: bad, lost, deletedButBack: back, ofThoseDeletionWasKnown: backThoughSeen });
