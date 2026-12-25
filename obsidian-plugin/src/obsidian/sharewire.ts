// Asks the owner's share server (src/share/wire.ts) with Obsidian's requestUrl, handed in by the caller: the server lets
// no web page of another address in, and requestUrl is not one. Nothing else in the plugin sends to it.

import type { Wire } from '../share/wire';

/** requestUrl, as far as this needs it. */
export type Request = (param: { url: string; method: string; body?: ArrayBuffer; contentType?: string; headers?: Record<string, string>; throw: boolean }) => Promise<{ status: number; arrayBuffer: ArrayBuffer }>;

/** After this long (ms) without an answer there is none: one request carries 4 MB at most. */
const PATIENCE = 120_000;

/** A [Wire] to the server at [address] ("https://forma-share.name.workers.dev"). */
export function shareWire(address: string, request: Request, patience = PATIENCE): Wire {
  return async (method, path, body, token) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('no answer')), patience); });
    try {
      const a = await Promise.race([late, request({
        url: `${address}/${path}`, method, throw: false,
        // (Its own bytes only: [body] may be a part of something larger.)
        ...(body ? { body: body.slice().buffer as ArrayBuffer, contentType: 'application/octet-stream' } : {}),
        ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      })]);
      return { status: a.status, bytes: new Uint8Array(a.arrayBuffer) };
    } finally { clearTimeout(timer); }
  };
}
