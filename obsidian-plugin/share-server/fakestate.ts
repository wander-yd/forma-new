// A Durable Object's storage for the unit tests: the same SQLite, in memory, and the alarm as a number. (Node's own
// SQLite. The real thing is workerd: test.mjs.) Not part of the server.
import { DatabaseSync } from 'node:sqlite';
import { SharedSpace, worker, type Env, type SpaceState } from './server';

export interface FakeSpace { space: SharedSpace; alarm: number | null; db: DatabaseSync }

/** A share server in memory. [spaces]: every Durable Object somebody asked for. */
export class FakeServer {
  readonly spaces = new Map<string, FakeSpace>();
  readonly env: Env;
  /** Every request's method, address, headers and body, as the server saw them. */
  readonly seen: { method: string; url: string; token: string | null; body: Uint8Array }[] = [];

  constructor(owner: string | undefined, private readonly version = '1.0.0') {
    this.env = { OWNER: owner, LOCATION: 'apac-se', SPACES: { idFromName: (n) => n, get: (id) => this.at(id as string).space } };
  }

  at(id: string): FakeSpace {
    let one = this.spaces.get(id);
    if (!one) {
      const made: FakeSpace = { space: null as unknown as SharedSpace, alarm: null, db: new DatabaseSync(':memory:') };
      made.space = new SharedSpace(stateOf(made));
      this.spaces.set(id, one = made);
    }
    return one;
  }

  async ask(method: string, path: string, body?: Uint8Array, token?: string): Promise<{ status: number; bytes: Uint8Array; headers: Headers }> {
    this.seen.push({ method, url: path, token: token ?? null, body: body ?? new Uint8Array(0) });
    const r = await worker(this.version).fetch(new Request(`https://share.test/${path}`, { method, ...(body ? { body: body as Uint8Array<ArrayBuffer> } : {}), headers: token ? { Authorization: `Bearer ${token}` } : {} }), this.env);
    return { status: r.status, bytes: new Uint8Array(await r.arrayBuffer()), headers: r.headers };
  }

  /** The tables of space [id]: names and rows. */
  rows(id: string, table: string): Record<string, unknown>[] {
    const { db } = this.at(id);
    return db.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").all(table).length === 0 ? [] : db.prepare(`SELECT * FROM ${table}`).all();
  }
}

function stateOf(one: FakeSpace): SpaceState {
  return {
    storage: {
      sql: {
        exec: (query, ...values) => {
          const rows = one.db.prepare(query).all(...values).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Uint8Array ? v.slice().buffer : v]))); // (Cloudflare gives an ArrayBuffer)
          return { toArray: () => rows };
        },
      },
      transactionSync: (work) => {
        one.db.exec('BEGIN');
        try { const out = work(); one.db.exec('COMMIT'); return out; } catch (e) { one.db.exec('ROLLBACK'); throw e; }
      },
      getAlarm: async () => one.alarm,
      setAlarm: async (at) => { one.alarm = at; },
      deleteAlarm: async () => { one.alarm = null; },
      deleteAll: async () => { one.db.close(); one.db = new DatabaseSync(':memory:'); },
    },
  };
}
