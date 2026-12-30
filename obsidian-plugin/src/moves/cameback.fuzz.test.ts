// Two devices and a sync between them that does as Syncthing says it does (moves/cameback.ts): the computer moves a space
// and changes it, the phone changes it where it knows it, or moves it, and they are not always connected. Whatever happens
// in whatever order, nothing that was written on either of them is lost. Run with `npm test`.
import assert from 'node:assert/strict';
import { readMap } from '../forma';
import type { RawTopic } from '../xmind';
import { QUIET_MS } from './cameback';
import { App, changed, saved, titles } from './cameback.samples';
import { Disk, node } from './disk.samples';

type Seen = { bytes: Uint8Array | null; pc: number; phone: number; at: number };
const same = (a: Uint8Array | null, b: Uint8Array | null): boolean => a === b || (a !== null && b !== null && a.length === b.length && a.every((x, i) => x === b[i]));

/** One device as the sync knows it: every file with how often each device had changed it (gone: null). */
class Side {
  readonly known = new Map<string, Seen>();
  constructor(readonly name: 'pc' | 'phone', readonly disk: Disk) {}
  scan(): void {
    for (const path of new Set([...this.known.keys(), ...this.disk.map.keys()])) {
      const f = this.disk.map.get(path), was = this.known.get(path), bytes = f?.bytes ?? null;
      if (was ? same(was.bytes, bytes) : bytes === null) continue;
      const v = was ?? { bytes: null, pc: 0, phone: 0, at: 0 };
      this.known.set(path, { ...v, bytes, at: f?.at ?? this.disk.clock, [this.name]: v[this.name] + 1 });
    }
  }
  take(path: string, s: Seen): void {
    this.known.set(path, { ...s });
    if (s.bytes === null) this.disk.map.delete(path); else this.disk.map.set(path, { bytes: s.bytes, at: s.at });
  }
}

let copies = 0;
/** What is new on one side goes to the other; [gone]: files that went too (they are sent last, and may not be sent before the line is cut). */
function sync(a: Side, b: Side, gone: boolean): void {
  a.scan(); b.scan();
  const none: Seen = { bytes: null, pc: 0, phone: 0, at: 0 };
  for (const path of new Set([...a.known.keys(), ...b.known.keys()])) {
    const x = a.known.get(path) ?? none, y = b.known.get(path) ?? none;
    if (x.pc === y.pc && x.phone === y.phone) continue;
    const newer = x.pc >= y.pc && x.phone >= y.phone ? [x, b] as const : y.pc >= x.pc && y.phone >= x.phone ? [y, a] as const : null;
    if (newer) { if (newer[0].bytes !== null || gone) newer[1].take(path, newer[0]); continue; }
    // Both changed it: a file that went loses; of two that differ the older one is kept beside it.
    const both = { pc: Math.max(x.pc, y.pc), phone: Math.max(x.phone, y.phone) };
    const win = x.bytes === null ? y : y.bytes === null ? x : x.at >= y.at ? x : y, lose = win === x ? y : x;
    for (const s of [a, b]) s.take(path, { ...win, ...both });
    if (lose.bytes === null || same(lose.bytes, win.bytes)) continue;
    const copy = path.replace(/\.forma$/, `.sync-conflict-20261230-${String(100000 + copies++)}-ABCDEFG.forma`);
    for (const s of [a, b]) s.take(copy, { ...lose, pc: 1, phone: 1 });
  }
}

async function round(seed: number): Promise<{ merged: number; back: boolean }> {
  let x = seed * 2654435761 % 2 ** 32;
  const pick = (n: number): number => { x = (x * 1664525 + 1013904223) % 2 ** 32; return Math.floor((x / 2 ** 32) * n); };
  const pc = new Disk(), phone = new Disk();
  for (const d of [pc, phone]) { d.clock = 1_000_000; for (const f of ['P', 'Q', 'R']) d.folders.add(f); }
  pc.put('P/Week.forma', saved('week', [node('a', 'A')]));
  const app = new App(pc), a = new Side('pc', pc), b = new Side('phone', phone);
  sync(a, b, true);
  const written: string[] = [], did: string[] = [];
  let back = false, n = 0;
  const spaces = (d: Disk): string[] => [...d.map.keys()].filter((p) => /\/Week\.forma$/.test(p));
  const time = (ms: number): void => { pc.clock = phone.clock = Math.max(pc.clock, phone.clock) + ms; };
  const write = (t: RawTopic[]): void => { const w = `w${++n}`; written.push(w); t.push(node(w, w)); };
  for (let i = 0; i < 9; i++) {
    time(1000);
    const here = spaces(pc), there = spaces(phone), what = pick(8);
    if (what <= 1 && here.length > 0) { const p = here[pick(here.length)]; did.push(`pc writes ${p}`); await app.edit(p, write); }
    else if (what === 2 && here.length > 0) {
      const p = here[pick(here.length)], to = ['P', 'Q', 'R'][pick(3)];
      did.push(`pc moves ${p} to ${to}`);
      if (here.length > 1) back = true; // (one of the two is taken in hand: it stays a file of its own)
      if (!p.startsWith(to)) await app.move([p], to);
    } else if (what <= 4 && there.length > 0) { const p = there[pick(there.length)]; did.push(`phone writes ${p}`); phone.put(p, changed(phone.map.get(p)!.bytes, `ph${seed}-${n}`, write)); }
    else if (what === 5 && there.length > 0 && pick(3) === 0) {
      const p = there[pick(there.length)], to = `${['P', 'Q', 'R'][pick(3)]}/Week.forma`;
      if (!phone.map.has(to)) { did.push(`phone moves ${p} to ${to}`); phone.rename(p, to); back = true; }
    } else if (what === 6) { const gone = pick(3) > 0; did.push(gone ? 'sync' : 'sync, cut off'); sync(a, b, gone); await app.pass(pick(2) * QUIET_MS * 1.5); }
    else { did.push('time'); await app.pass(QUIET_MS * 1.5); }
  }
  for (let i = 0; i < 3; i++) { time(1000); sync(a, b, true); await app.pass(QUIET_MS * 2); }
  sync(a, b, true);
  const all = [...pc.map.keys()].filter((p) => p.endsWith('.forma')), has = new Set(all.flatMap((p) => titles(pc, p)));
  for (const w of written) assert.ok(has.has(w), `seed ${seed}: ${w} is lost\n${did.join('\n')}\n${all.map((p) => `${p}: ${titles(pc, p).join()}`).join('\n')}\n${app.told.join('\n')}`);
  for (const p of all) assert.ok(readMap(pc.map.get(p)!.bytes), p);
  if (!back) assert.equal(spaces(pc).length, 1, `seed ${seed}: one space\n${did.join('\n')}\n${all.join(' | ')}\n${app.both.map((q) => JSON.stringify(q)).join()}`);
  return { merged: app.trashed.length, back };
}

async function run(): Promise<void> {
  let merged = 0;
  for (let seed = 1; seed <= 300; seed++) merged += (await round(seed)).merged;
  assert.ok(merged > 20, `it happens at all: ${merged}`);
  console.log('moves/cameback fuzz: all checks passed');
}
void run().catch((e) => { console.error(e); process.exit(1); });
