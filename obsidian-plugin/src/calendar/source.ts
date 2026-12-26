// The calendars this device reads (docs/design/google-calendar.md, C4): which there are, when they are read, what was read
// last, and which events there are on some days. The address of each is a secret and is kept apart from the rest ([Secrets]:
// Obsidian's own store); what was read, the names and the colours are kept on this device ([Shelf]). Nothing of it goes into
// the vault. Only calculates: the web, the stores and the clock are handed in (src/obsidian/calendar.ts).
import { type Carried, calendarOf, isCode, isColour, isPublic, nextColour, readAddress, readCode, writeCode } from './address';
import { type CalendarEvent, byTime, eventsOn } from './events';
import { type CalendarData, type Entry, readInPieces } from './ical';

/** Where the addresses are: one text. null: nothing was ever put there, or it is gone. Both may throw. */
export interface Secrets { get(): string | null; set(text: string): void }

/** What is kept of a calendar beside its address. */
export interface Card {
  id: string; name: string; colour: string; on: boolean;
  /** Which calendar of Google's it is (address.ts calendarOf). */
  of: string;
  /** When it was last read (ms), 0: not yet; and when what was read last differed from the time before. */
  readAt: number; changedAt?: number;
}
/** Where cards and events are kept; any of it may fail. */
export interface Shelf {
  all(): Promise<{ card: unknown; data: unknown }[]>;
  /** [data] left out: what is kept stays. */
  put(card: Card, data?: CalendarData): Promise<void>;
  drop(id: string): Promise<void>;
}

/** Why a calendar could not be read: no (usable) answer, Google does not know the address, or what came is no calendar. */
export type Trouble = 'unreached' | 'address' | 'no-calendar';
/** Why nothing was added or changed. */
export type Refused = Trouble | 'no-address' | 'code' | 'already' | 'store' | 'shelf' | 'lost';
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

interface Calendar { card: Card; address: string | null; data: CalendarData | null; trouble: Trouble | null; triedAt: number; busy: Promise<void> | null;
  /** What the shelf does not have yet, and how many times it was handed something. */
  owed: 'card' | 'data' | null; saves: number }

const cardOf = (x: unknown): Card | null => {
  const c = x as Partial<Card> | null;
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || typeof c.name !== 'string' || typeof c.of !== 'string' || !isColour(c.colour)) return null;
  return { id: c.id, name: c.name, colour: c.colour, on: c.on !== false, of: c.of, readAt: Number(c.readAt) || 0, ...(c.changedAt ? { changedAt: c.changedAt } : {}) };
};
const dataOf = (x: unknown): CalendarData | null => (x && typeof x === 'object' && Array.isArray((x as CalendarData).entries) ? x as CalendarData : null);

/** An entry as text, and the zones: the same in whatever order the file has them. */
const inOrder = (list?: Entry['not']): string[] | undefined => list?.map((m) => JSON.stringify(m)).sort();
const printOf = (e: Entry): string => JSON.stringify([{ ...e, not: undefined, also: undefined }, inOrder(e.not), inOrder(e.also)]);
const zonesOf = (d: CalendarData): string => JSON.stringify(Object.entries(d.zones).sort(([a], [b]) => (a < b ? -1 : 1)));

/** What came of a paste, by name. [unsure]: here with another address, and nobody could say which of the two works; it stays. */
export interface Added { added: string[]; unsure: string[] }

/** A public address may show less than a secret one of the same calendar. */
const better = (address: string, than: string): boolean => !isPublic(address) && isPublic(than);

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

  /** What this device kept, read once. Throws when it cannot be read: then nothing is guessed, and the next call tries again. */
  start(): Promise<void> {
    return this.loaded ??= this.load().catch(() => { this.loaded = null; throw new CalendarError('shelf'); });
  }
  private async load(): Promise<void> {
    if (!this.deps.secrets) return;
    const kept = await this.deps.shelf.all();
    // (Obsidian refuses: what was read is still shown, and nothing is thrown away.)
    let addresses = new Map<string, string>();
    try { addresses = this.addresses(); } catch { /* every calendar is a lost one for now */ }
    const cards = new Map<string, { card: Card; data: CalendarData | null }>();
    for (const k of kept) { const card = cardOf(k.card); if (card) cards.set(card.id, { card, data: dataOf(k.data) }); }
    const show = (address: string | null, card: Card, data: CalendarData | null): void => {
      this.calendars.set(card.id, { card: data ? card : { ...card, readAt: 0 }, address, data, trouble: null, triedAt: 0, busy: null, owed: null, saves: 0 });
    };
    for (const [id, address] of addresses) { const k = cards.get(id); if (k) show(address, k.card, k.data); else this.bare(id, address); }
    for (const [id, { card, data }] of cards) if (!addresses.has(id)) show(null, card, data);
    if (this.calendars.size) this.tell(true);
  }

  /** An address with no card: what was read is gone from the device, and is read anew. */
  private bare(id: string, address: string): void {
    const card: Card = { id, name: NAMELESS, colour: nextColour(this.colours()), on: true, of: calendarOf(address), readAt: 0 };
    this.calendars.set(id, { card, address, data: null, trouble: null, triedAt: 0, busy: null, owed: null, saves: 0 });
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

  /** Keeps the card, and with [news] what was read; what could not be kept goes with the next one. Was it? */
  private async save(c: Calendar, news = false): Promise<boolean> {
    const mine = ++c.saves;
    if (news || !c.owed) c.owed = news ? 'data' : 'card';
    try { await this.deps.shelf.put({ ...c.card }, c.owed === 'data' && c.data ? c.data : undefined); } catch { return false; }
    if (c.saves === mine) c.owed = null;
    return true;
  }

  /** Adds what was pasted: the address of a calendar, read before it is kept, or the text of another device. Says which. */
  async add(pasted: string): Promise<Added> {
    await this.start();
    if (!this.deps.secrets) throw new CalendarError('store');
    this.lookAgain();
    if (isCode(pasted)) return this.take(pasted);
    const address = readAddress(pasted);
    if (!address) throw new CalendarError('no-address');
    if (this.has(address)) throw new CalendarError('already');
    // (A public address may show less: it does not take the place of a secret one that works.)
    const here = this.known(address);
    if (here?.address && better(here.address, address) && !await this.dead(here.address)) throw new CalendarError('already');
    const data = await this.fetch(address);
    if (this.has(address)) throw new CalendarError('already'); // (added twice at once)
    const [c] = this.put([{ address, name: data.name, colour: '', on: true }]);
    c.data = data;
    c.card.name = data.name || c.card.name;
    c.card.readAt = c.triedAt = this.deps.now();
    void this.save(c, true);
    this.tell(true);
    return { added: [c.card.name], unsure: [] };
  }

  private has(address: string): boolean { return [...this.calendars.values()].some((c) => c.address === address); }
  private known(address: string): Calendar | undefined { const of = calendarOf(address); return [...this.calendars.values()].find((c) => c.card.of === of); }

  /** Is it an address that Google does not know any more? It is asked: nobody may have looked since. Throws when nobody can say. */
  private async dead(address: string): Promise<boolean> {
    try { await this.fetch(address); return false; } catch (e) {
      if (e instanceof CalendarError && e.why === 'address') return true;
      throw e;
    }
  }

  /** The calendars of another device that are not here yet, or cannot be read here any more. They are kept at once and read after. */
  private async take(pasted: string): Promise<Added> {
    const all = readCode(pasted);
    if (!all) throw new CalendarError('code');
    const fresh = new Map<string, Carried>();
    const unsure: string[] = [];
    let why: unknown = null;
    for (const one of all) {
      const here = this.known(one.address);
      if (this.has(one.address)) continue;
      // (Nobody can say which of the two works: that one stays as it is, and holds up no other.)
      try {
        if (!here?.address || (better(one.address, here.address) ? !await this.dead(one.address) : await this.dead(here.address))) fresh.set(calendarOf(one.address), one);
      } catch (e) { unsure.push(here!.card.name); why = e; }
    }
    if (!fresh.size) throw why ?? new CalendarError('already');
    const added = this.put([...fresh.values()]);
    for (const c of added) void this.save(c);
    this.tell(true);
    void this.refresh().catch(() => {});
    return { added: added.map((c) => c.card.name), unsure };
  }

  /** Calendars with their addresses in the store: all of them, or none. One that is here gets the new address and stays what it was. */
  private put(ones: Carried[]): Calendar[] {
    const placed = ones.map((one) => ({ one, here: this.known(one.address), id: this.known(one.address)?.card.id ?? this.deps.newId() }));
    this.keep((all) => { for (const { one, id } of placed) all.set(id, one.address); });
    return placed.map(({ one: { address, name, colour, on }, here, id }) => {
      if (here) { here.address = address; here.trouble = null; here.busy = null; here.card.readAt = here.triedAt = 0; return here; }
      const c: Calendar = { card: { id, name: name || NAMELESS, colour: colour || nextColour(this.colours()), on, of: calendarOf(address), readAt: 0 }, address, data: null, trouble: null, triedAt: 0, busy: null, owed: null, saves: 0 };
      this.calendars.set(id, c);
      return c;
    });
  }

  /** The address and everything read from it leave this device. */
  async remove(id: string): Promise<void> {
    await this.start();
    const c = this.calendars.get(id);
    if (!c) return;
    this.keep((all) => all.delete(id));
    // (It is in the list until its events are gone from the device, so that it can be removed once more. Added again meanwhile, it stays.)
    Object.assign(c, { address: null, data: null, busy: null, owed: null });
    try { await this.deps.shelf.drop(id); if (c.address === null) this.calendars.delete(id); } catch { throw new CalendarError('shelf'); } finally { this.tell(true); }
  }

  /** Off: it is neither shown nor read. */
  async setOn(id: string, on: boolean): Promise<void> {
    await this.start();
    const c = this.calendars.get(id);
    if (!c || c.card.on === on) return;
    c.card.on = on;
    this.tell(true);
    const kept = await this.save(c);
    if (on) await this.refresh();
    if (!kept) throw new CalendarError('shelf');
  }

  /** The text that carries the calendars to another device: a secret itself. [without]: those whose address is not here. */
  code(): { text: string; without: string[] } {
    this.lookAgain();
    const without = this.list.filter((c) => c.lost).map((c) => c.name);
    if (without.length === this.calendars.size) throw new CalendarError('lost');
    const text = writeCode([...this.calendars.values()].flatMap(({ card, address }) => (address ? [{ address, name: card.name, colour: card.colour, on: card.on }] : [])));
    return { text, without };
  }

  /** Reads the calendars whose time has come; [now]: all that are on. */
  async refresh(now = false): Promise<void> {
    await this.start();
    this.lookAgain();
    for (const c of this.calendars.values()) if (c.owed) void this.save(c);
    await Promise.all([...this.calendars.values()].map((c) => (c.busy ?? (c.card.on && c.address && (now || this.due(c)) ? this.read(c) : undefined))));
  }

  /** Which addresses are in the store now: one may have been deleted in Obsidian's settings, or be there again (a keychain that was locked). */
  private lookAgain(): void {
    let all: Map<string, string>;
    try { all = this.addresses(); } catch { return; } // (nobody can say)
    let other = false;
    for (const c of this.calendars.values()) {
      const address = all.get(c.card.id) ?? null;
      if (c.address !== address) { Object.assign(c, { address, busy: null }); other = true; }
    }
    for (const [id, address] of all) if (!this.calendars.has(id)) { this.bare(id, address); other = true; }
    if (other) this.tell(false);
  }

  private due(c: Calendar): boolean {
    const now = this.deps.now(), last = Math.max(0, ...[c.card.readAt, c.triedAt].filter((t) => t <= now)); // (one of later: the clock was put back)
    return now - last >= (c.trouble === 'unreached' ? AGAIN : EVERY);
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
        void this.save(c, news);
      } catch (e) {
        if (c.address === address) c.trouble = e instanceof CalendarError ? e.why as Trouble : 'no-calendar';
      } finally {
        // (With another address meanwhile, that one is read by itself.)
        if (c.address === address) { c.triedAt = this.deps.now(); c.busy = null; }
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
    // (A 403 can be a proxy, or too many questions: no reason to say that the address is dead.)
    if ([400, 404, 410].includes(answer.status)) throw new CalendarError('address');
    if (answer.status !== 200) throw new CalendarError('unreached');
    for (const pieces = readInPieces(answer.text); ;) {
      const step = pieces.next();
      if (!step.done) { await this.deps.rest(); continue; }
      if (!step.value) throw new CalendarError('no-calendar');
      return step.value;
    }
  }

  /** Is there the same in both, in whatever order? */
  private async same(a: CalendarData, b: CalendarData): Promise<boolean> {
    if (a.name !== b.name || a.unread !== b.unread || a.entries.length !== b.entries.length || zonesOf(a) !== zonesOf(b)) return false;
    const had = new Set<string>();
    for (const [i, e] of a.entries.entries()) { had.add(printOf(e)); if (i % 500 === 499) await this.deps.rest(); }
    for (const [i, e] of b.entries.entries()) { if (!had.has(printOf(e))) return false; if (i % 500 === 499) await this.deps.rest(); }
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
