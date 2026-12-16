// The numbers the web version trial is about (docs/design/web-shell.md section 4): how long from starting the page to a space being
// drawn, and the steps in between. Kept on this device (the last runs of each kind) and shown in a panel as text that can be copied
// and sent back. No page here, so a test can check it.

/** What was timed: 'load' the page started to the first space drawn; 'resume' coming back to the front to the map usable; 'folder'
 *  the folder was used and its list shown; 'open' a space asked for to the space drawn. */
export type RunKind = 'load' | 'resume' | 'folder' | 'open';
export const RUN_KINDS: readonly RunKind[] = ['load', 'resume', 'folder', 'open'];

export interface Run { kind: RunKind; ms: number; at: number; note?: string }
export interface TimingStore { get(): string | null; set(value: string): void }

const LABELS: Record<RunKind, string> = {
  load: 'load (page started to first space drawn)',
  resume: 'resume (back to the front to space usable)',
  folder: 'folder (the page asked for the folder to its names listed)',
  open: 'open (space asked for to space drawn)',
};

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export class Timings {
  private all: Run[] = [];
  private readonly listeners = new Set<() => void>();

  /** [keep]: how many runs of each kind are remembered. */
  constructor(private readonly store: TimingStore, private readonly keep = 20) {
    try {
      const parsed: unknown = JSON.parse(store.get() ?? '[]');
      if (Array.isArray(parsed)) {
        this.all = parsed.filter((r): r is Run => !!r && typeof r === 'object' && RUN_KINDS.includes((r as Run).kind) && Number.isFinite((r as Run).ms) && typeof (r as Run).ms === 'number');
      }
    } catch { /* a store that does not read: start again */ }
  }

  add(kind: RunKind, ms: number, note?: string, at = Date.now()): void {
    this.all.push({ kind, ms: Math.round(ms), at, ...(note ? { note } : {}) });
    const same = this.all.filter((r) => r.kind === kind);
    if (same.length > this.keep) this.all.splice(this.all.indexOf(same[0]), 1);
    this.save();
  }

  runs(kind: RunKind): Run[] { return this.all.filter((r) => r.kind === kind); }

  median(kind: RunKind): number | null { return median(this.runs(kind).map((r) => r.ms)); }

  clear(): void {
    this.all = [];
    this.save();
  }

  /** [f] runs when a run is added or the numbers are cleared (the open panel shows the new numbers). Returns the way to stop. */
  onChange(f: () => void): () => void {
    this.listeners.add(f);
    return () => { this.listeners.delete(f); };
  }

  /** The panel's text: what to copy and send back. [device]: one line about the phone and the browser. */
  text(version: string, device: string, now = new Date()): string {
    const lines = [`Forma web ${version} · ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`, device, ''];
    for (const kind of RUN_KINDS) {
      const runs = this.runs(kind);
      if (runs.length === 0) { lines.push(`${kind}: none yet`); continue; }
      lines.push(`${kind} ${runs.map((r) => r.ms).join(', ')} ms, median ${this.median(kind)} ms`);
      lines.push(`  (${LABELS[kind]})`);
      const notes = runs.filter((r) => r.note);
      if (notes.length > 0) lines.push(`  last: ${notes[notes.length - 1].note}`);
    }
    return lines.join('\n');
  }

  private save(): void {
    this.store.set(JSON.stringify(this.all));
    for (const f of [...this.listeners]) f();
  }
}
