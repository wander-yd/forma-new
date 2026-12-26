// The calendars this device reads (docs/design/google-calendar.md, C4): which there are, when they are read, what was read
// last, and which events there are on some days. The address of each is a secret and is kept apart from the rest ([Secrets]:
// Obsidian's own store); what was read, the names and the colours are kept on this device ([Shelf]). Nothing of it goes into
// the vault. Only calculates: the web, the stores and the clock are handed in (src/obsidian/calendar.ts).
import { type Carried, isCode, isColour, nextColour, readAddress, readCode, writeCode } from './address';
import { type CalendarEvent, byTime, eventsOn } from './events';
import { type CalendarData, readInPieces } from './ical';

/** Where the addresses are: one text. null: nothing was ever put there, or it is gone. Both may throw. */
export interface Secrets { get(): string | null; set(text: string): void }

/** What is kept of a calendar beside its address. */
export interface Card {
  id: string; name: string; colour: string; on: boolean;
  /** When it was last read (ms), 0: not yet; and when what was read last differed from the time before. */
  readAt: number; changedAt?: number;
}
/** Where cards and events are kept; any of it may fail: then they are read again the next time. */
export interface Shelf {
  all(): Promise<{ card: unknown; data: unknown }[]>;
  /** [data] left out: what is kept stays. */
  put(card: Card, data?: CalendarData): Promise<void>;
  drop(id: string): Promise<void>;
}

/** Why a calendar could not be read: no (usable) answer, Google does not know the address, or what came is no calendar. */
export type Trouble = 'unreached' | 'address' | 'no-calendar';
/** Why nothing was added or changed. */
export type Refused = Trouble | 'no-address' | 'code' | 'already' | 'store';
/** Never says the address. */
export class CalendarError extends Error {
  constructor(readonly why: Refused) { super(`calendar: ${why}`); this.name = 'CalendarError'; }
}

export interface SourceDeps {
  /** null: this Obsidian cannot keep a secret, and there are no calendars. */
  secrets: Secrets | null;
  shelf: Shelf;
  /** Asks for an address; throws when there is no answer. */
  ask(address: string): Promise<{ status: number; text: string }>;
  now(): number;
  /** Lets the screen have a turn. */
  rest(): Promise<void>;
  newId(): string;
}

/** A calendar as Settings and the Daywheel's windows show it. */
export interface CalendarState extends Readonly<Card> {
  events: number; unread: number; trouble: Trouble | null; reading: boolean;
  /** Its address is not on this device any more: what was read last is still shown. */
  lost: boolean;
}
export interface ShownEvent extends CalendarEvent { calendar: { id: string; name: string; colour: string } }

/** Read again after this long (ms); sooner when there was no answer. */
export const EVERY = 15 * 60_000, AGAIN = 3 * 60_000;
/** What a calendar without a name is called. */
const NAMELESS = 'Calendar';
/** How many spans of days are remembered. */
const SPANS = 40;

interface Calendar { card: Card; address: string | null; data: CalendarData | null; trouble: Trouble | null; triedAt: number; busy: Promise<void> | null }

const cardOf = (x: unknown): Card | null => {
  const c = x as Partial<Card> | null;
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || typeof c.name !== 'string' || !isColour(c.colour)) return null;
  return { id: c.id, name: c.name, colour: c.colour, on: c.on !== false, readAt: Number(c.readAt) || 0, ...(c.changedAt ? { changedAt: c.changedAt } : {}) };
};
const dataOf = (x: unknown): CalendarData | null => (x && typeof x === 'object' && Array.isArray((x as CalendarData).entries) ? x as CalendarData : null);

export class CalendarSource {
  private readonly calendars = new Map<string, Calendar>();
  private readonly heard = new Set<(events: boolean) => void>();
  private readonly spans = new Map<string, ShownEvent[]>();
  private loaded: Promise<void> | null = null;

  constructor(private readonly deps: SourceDeps) {}

  /** Can this Obsidian keep a secret? */
  get able(): boolean { return this.deps.secrets !== null; }

  get list(): CalendarState[] {
    return [...this.calendars.values()].map((c) => ({
      ...c.card, events: c.data?.entries.filter((e) => !e.of).length ?? 0, unread: c.data?.unread ?? 0,
      trouble: c.trouble, reading: c.busy !== null, lost: c.address === null,
    }));
  }

  /** Tells of every change; [events]: also of what is on the days. Returns how to stop. */
  watch(f: (events: boolean) => void): () => void { this.heard.add(f); return () => { this.heard.delete(f); }; }
  private tell(events: boolean): void {
    if (events) this.spans.clear();
    for (const f of [...this.heard]) f(events);
  }

  /** What this device kept, read once. */
  start(): Promise<void> { return this.loaded ??= this.load(); }
  private async load(): Promise<void> {
    if (!this.deps.secrets) return;
    const kept = await this.deps.shelf.all().catch(() => []);
    // (Obsidian refuses: what was read is still shown, and nothing is thrown away.)
    let addresses = new Map<string, string>();
    try { addresses = this.addresses(); } catch { /* every calendar is a lost one for now */ }
    const cards = new Map<string, { card: Card; data: CalendarData | null }>();
    for (const k of kept) { const card = cardOf(k.card); if (card) cards.set(card.id, { card, data: dataOf(k.data) }); }
    const add = (id: string, address: string | null): void => {
      const { card, data } = cards.get(id) ?? { card: { id, name: NAMELESS, colour: nextColour(this.colours()), on: true, readAt: 0 }, data: null };
      this.calendars.set(id, { card: data ? card : { ...card, readAt: 0 }, address, data, trouble: null, triedAt: 0, busy: null });
    };
    for (const [id, address] of addresses) add(id, address);
    for (const id of cards.keys()) if (!addresses.has(id)) add(id, null);
    if (this.calendars.size) this.tell(true);
  }

  private colours(): string[] { return [...this.calendars.values()].map((c) => c.card.colour); }

  /** Id and address of every calendar in the store; what is no address is passed over. Throws when Obsidian does. */
  private addresses(): Map<string, string> {
    const out = new Map<string, string>(), text = this.deps.secrets?.get();
    let list: unknown = [];
    try { list = JSON.parse(text || '[]'); } catch { /* nothing that can be used */ }
    for (const one of Array.isArray(list) ? list as unknown[] : []) {
      const [id, a] = Array.isArray(one) ? one as unknown[] : [], address = typeof a === 'string' ? readAddress(a) : null;
      if (typeof id === 'string' && address) out.set(id, address);
    }
    return out;
  }

  /** Changes the addresses in the store, and looks whether they are there. */
  private keep(change: (all: Map<string, string>) => void): void {
    try {
      const all = this.addresses();
      change(all);
      const text = JSON.stringify([...all]);
      this.deps.secrets!.set(text);
      if (this.deps.secrets!.get() !== text) throw new Error('not kept');
    } catch { throw new CalendarError('store'); }
  }

  private save(c: Calendar, data?: CalendarData): void { void this.deps.shelf.put({ ...c.card }, data).catch(() => {}); }

  /** Adds what was pasted: the address of a calendar, read before it is kept, or the text of another device. Says which. */
  async add(pasted: string): Promise<string[]> {
    await this.start();
    if (!this.deps.secrets) throw new CalendarError('store');
    if (isCode(pasted)) return this.take(pasted);
    const address = readAddress(pasted);
    if (!address) throw new CalendarError('no-address');
    const there = (): boolean => [...this.calendars.values()].some((c) => c.address === address);
    if (there()) throw new CalendarError('already');
    const data = await this.fetch(address);
    if (there()) throw new CalendarError('already'); // (added twice at once)
    const c = this.put({ address, name: data.name, colour: '', on: true });
    c.data = data;
    c.card.readAt = c.triedAt = this.deps.now();
    this.save(c, data);
    this.tell(true);
    return [c.card.name];
  }

  /** The calendars of another device that are not here yet. They are kept at once and read after. */
  private take(pasted: string): string[] {
    const all = readCode(pasted);
    if (!all) throw new CalendarError('code');
    const here = new Set([...this.calendars.values()].map((c) => c.address)), fresh = all.filter((c) => !here.has(c.address) && here.add(c.address));
    if (!fresh.length) throw new CalendarError('already');
    const added = fresh.map((one) => { const c = this.put(one); this.save(c); return c.card.name; });
    this.tell(true);
    void this.refresh();
    return added;
  }

  /** A calendar with its address in the store. One of that name that lost its address gets it back. */
  private put(one: Carried): Calendar {
    const name = one.name || NAMELESS, lost = [...this.calendars.values()].find((c) => c.address === null && c.card.name === name);
    const id = lost?.card.id ?? this.deps.newId();
    this.keep((all) => all.set(id, one.address));
    if (lost) { lost.address = one.address; lost.card.readAt = 0; return lost; }
    const c: Calendar = { card: { id, name, colour: one.colour || nextColour(this.colours()), on: one.on, readAt: 0 }, address: one.address, data: null, trouble: null, triedAt: 0, busy: null };
    this.calendars.set(id, c);
    return c;
  }

  /** The address and everything read from it leave this device. */
  async remove(id: string): Promise<void> {
    await this.start();
    if (!this.calendars.has(id)) return;
    this.keep((all) => all.delete(id));
    this.calendars.delete(id);
    this.tell(true);
    await this.deps.shelf.drop(id).catch(() => {});
  }

  /** Off: it is neither shown nor read. */
  async setOn(id: string, on: boolean): Promise<void> {
    await this.start();
    const c = this.calendars.get(id);
    if (!c || c.card.on === on) return;
    c.card.on = on;
    this.save(c);
    this.tell(true);
    if (on) await this.refresh();
  }

  /** The text that carries every calendar to another device: a secret itself. */
  code(): string {
    return writeCode([...this.calendars.values()].flatMap(({ card, address }) => (address ? [{ address, name: card.name, colour: card.colour, on: card.on }] : [])));
  }

  /** Reads the calendars whose time has come; [now]: all that are on. */
  async refresh(now = false): Promise<void> {
    await this.start();
    this.findLost();
    await Promise.all([...this.calendars.values()].map((c) => (c.busy ?? (c.card.on && c.address && (now || this.due(c)) ? this.read(c) : undefined))));
  }

  /** Obsidian may have refused the addresses for a while (a locked keychain). */
  private findLost(): void {
    const lost = [...this.calendars.values()].filter((c) => c.address === null);
    if (!lost.length) return;
    try {
      const all = this.addresses();
      for (const c of lost) c.address = all.get(c.card.id) ?? null;
    } catch { /* still */ }
  }

  private due(c: Calendar): boolean {
    const since = this.deps.now() - Math.max(c.card.readAt, c.triedAt);
    return since < 0 || since >= (c.trouble === 'unreached' ? AGAIN : EVERY); // (below 0: the clock was put back)
  }

  private read(c: Calendar): Promise<void> {
    const work = async (): Promise<void> => {
      const address = c.address!;
      let changed = false;
      try {
        const data = await this.fetch(address), had = c.data;
        const news = !had || !await this.same(had, data);
        // (Taken away while it was read.)
        if (this.calendars.get(c.card.id) !== c || c.address !== address) return;
        c.card.readAt = this.deps.now();
        if (news) {
          c.data = data;
          if (had) c.card.changedAt = c.card.readAt;
        }
        if (data.name) c.card.name = data.name;
        c.trouble = null;
        changed = news;
        this.save(c, news ? data : undefined);
      } catch (e) {
        c.trouble = e instanceof CalendarError ? e.why as Trouble : 'no-calendar';
      } finally {
        c.triedAt = this.deps.now();
        c.busy = null;
        this.tell(changed);
      }
    };
    c.busy = work();
    this.tell(false);
    return c.busy;
  }

  /** What stands at [address]. Throws a CalendarError, which does not say where. */
  private async fetch(address: string): Promise<CalendarData> {
    let answer: { status: number; text: string };
    try { answer = await this.deps.ask(address); } catch { throw new CalendarError('unreached'); }
    if (answer.status === 429 || answer.status >= 500) throw new CalendarError('unreached');
    if (answer.status !== 200) throw new CalendarError('address');
    for (const pieces = readInPieces(answer.text); ;) {
      const step = pieces.next();
      if (!step.done) { await this.deps.rest(); continue; }
      if (!step.value) throw new CalendarError('no-calendar');
      return step.value;
    }
  }

  /** Is there the same in both, in whatever order? */
  private async same(a: CalendarData, b: CalendarData): Promise<boolean> {
    if (a.name !== b.name || a.unread !== b.unread || a.entries.length !== b.entries.length || JSON.stringify(a.zones) !== JSON.stringify(b.zones)) return false;
    const had = new Set<string>();
    for (const [i, e] of a.entries.entries()) { had.add(JSON.stringify(e)); if (i % 500 === 499) await this.deps.rest(); }
    for (const [i, e] of b.entries.entries()) { if (!had.has(JSON.stringify(e))) return false; if (i % 500 === 499) await this.deps.rest(); }
    return true;
  }

  /** The events of every calendar that is on, on the days [from] to [to], in order; one that is in two calendars comes once. From what was read last: never waits. */
  on(from: string, to: string): readonly ShownEvent[] {
    // (The device can be carried to another time zone.)
    const span = `${from} ${to} ${Intl.DateTimeFormat().resolvedOptions().timeZone}`;
    let events = this.spans.get(span);
    if (!events) {
      const found = new Map<string, ShownEvent>();
      for (const { card, data } of this.calendars.values()) if (card.on && data) for (const e of eventsOn(data, from, to)) if (!found.has(e.key)) found.set(e.key, { ...e, calendar: { id: card.id, name: card.name, colour: card.colour } });
      if (this.spans.size >= SPANS) this.spans.clear();
      this.spans.set(span, events = [...found.values()].sort(byTime));
    }
    return events;
  }
}
