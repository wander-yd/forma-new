// Forma core speed log: how long the steps of opening, editing and saving took, on this device, for the
// "Debug: copy speed report" command (docs/design/speed-review.md, Q0). Plain data and text: no Obsidian, no DOM.

export interface SpeedEntry {
  /** Wall-clock time (ms since 1970) the step ended. */
  at: number;
  /** What was timed: "open read", "open parse", "draw", "edit", "compress", "disk read", "write", "versions"... */
  kind: string;
  ms: number;
  /** A few words with it (a size, why it ran). */
  note?: string;
}

export interface SpeedSummary { kind: string; count: number; median: number; max: number }

export interface SpeedOptions {
  /** A clock for timing, in ms. Default performance.now. */
  now?: () => number;
  /** The time of day for an entry. Default Date.now. */
  wall?: () => number;
  /** Entries kept for the list at the end of the report. Default 60. */
  keep?: number;
}

/** Samples kept per kind for the median (the newest). */
const SAMPLES = 200;

export class SpeedLog {
  private list: SpeedEntry[] = [];
  private samples = new Map<string, { count: number; ms: number[]; max: number }>();
  private readonly now: () => number;
  private readonly wall: () => number;
  private readonly keep: number;

  constructor(options: SpeedOptions = {}) {
    this.now = options.now ?? (() => performance.now());
    this.wall = options.wall ?? (() => Date.now());
    this.keep = options.keep ?? 60;
  }

  /** Notes that a step took [ms]. */
  add(kind: string, ms: number, note?: string): void {
    this.list.push(note === undefined ? { at: this.wall(), kind, ms } : { at: this.wall(), kind, ms, note });
    if (this.list.length > this.keep) this.list.shift();
    let s = this.samples.get(kind);
    if (!s) this.samples.set(kind, (s = { count: 0, ms: [], max: 0 }));
    s.count++;
    s.max = Math.max(s.max, ms);
    s.ms.push(ms);
    if (s.ms.length > SAMPLES) s.ms.shift();
  }

  /** Runs [f] and notes how long it took (also when it throws). */
  time<T>(kind: string, f: () => T, note?: string): T {
    const start = this.now();
    try {
      return f();
    } finally {
      this.add(kind, this.now() - start, note);
    }
  }

  /** The last entries, oldest first. */
  entries(): SpeedEntry[] { return [...this.list]; }

  /** Per kind: how many times, the median of the newest samples, the longest ever. Kinds in alphabetical order. */
  summary(): SpeedSummary[] {
    return [...this.samples.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([kind, s]) => {
      const sorted = [...s.ms].sort((a, b) => a - b);
      const mid = sorted.length >> 1;
      return { kind, count: s.count, median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2, max: s.max };
    });
  }

  /** The report: [head] lines first, then the summary, then the last entries. Plain text to paste into a chat. */
  report(head: string[]): string {
    const one = (n: number): string => n.toFixed(1);
    const out = [...head, ''];
    const sum = this.summary();
    if (sum.length === 0) {
      out.push('nothing measured yet: open a map, change something, then run the report again');
    } else {
      out.push('kind | count | median ms | max ms', ...sum.map((s) => `${s.kind} | ${s.count} | ${one(s.median)} | ${one(s.max)}`));
      out.push('', 'last steps, oldest first: time (UTC) | kind | ms | note');
      for (const e of this.list) out.push([new Date(e.at).toISOString().slice(11, 23), e.kind, one(e.ms), ...(e.note === undefined ? [] : [e.note])].join(' | '));
    }
    return out.join('\n');
  }
}

/** What a device keeps of the versions (src/store/saves.ts), all maps together. */
export interface VersionStats { versions: number; maps: number; bytes: number }

/** The line of the report about the versions kept; null: the store could not say. */
export function versionsLine(s: VersionStats | null): string {
  if (!s) return 'versions kept on this device: ?';
  return `versions kept on this device: ${s.versions} of ${s.maps} ${s.maps === 1 ? 'map' : 'maps'}, ${(s.bytes / 1048576).toFixed(1)} MB`;
}

/** The one log of this plugin: the steps that are timed add to it, the report command reads it. */
export const speed = new SpeedLog();
