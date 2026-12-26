// Puts the share server and the friend's page on the owner's Cloudflare account. It runs on GitHub
// (.github/workflows/share-server.yml) with three secrets the owner entered there; nobody runs it by hand. The log is
// public: it says neither the address of the server, nor whose account it is on, nor any of the secrets.
//   node share-server/deploy.mjs --check   are the secrets there and whole? (ready=true or false in GITHUB_OUTPUT)
//   node share-server/deploy.mjs           puts it there (after build:share-server and npm ci in share-server/deploy/)
import { spawn } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SECRETS = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'SHARE_OWNER'];

/** The owner's mark in what Settings ▸ Sharing ▸ Copy server lock gave (src/sharing/setup.ts serverLock). Throws with what to do. */
export function ownerOf(text) {
  const t = text.replace(/\s+/g, '');
  if (t.startsWith('forma-setup-')) throw new Error('SHARE_OWNER holds the setup code, which only your own devices may know. Put the server lock there instead (Forma settings, Sharing, Copy server lock). Then remove the setup code from your devices and make a new one.');
  const mark = /^forma-lock-([A-Za-z0-9_-]{43})$/.exec(t)?.[1];
  if (!mark) throw new Error('SHARE_OWNER is not a whole server lock. Copy it again: Forma settings, Sharing, Copy server lock. It starts with forma-lock-');
  return mark;
}

/** What is still missing of the setup, or null when nothing was set up at all (then this is not used, which is fine). */
export function missing(env) {
  const out = SECRETS.filter((name) => !env[name]?.trim());
  return out.length === SECRETS.length ? null : out;
}

/** [text] without where the server is, and without emails and long ids. */
export const masked = (text) => text.replace(/(?:[a-z0-9-]+\.)+workers\.dev/gi, '***.workers.dev').replace(/[^\s"'<>@]+@[^\s"'<>@]+/g, '***').replace(/\b[0-9a-f]{32}\b/gi, '***');

/**
 * What may be shown of a run that failed: each error and the indented lines under it. A line that speaks of an account may
 * name it (Cloudflare calls an account by the owner's name or email), and so may those under it: only its error code stays.
 */
export function errorsIn(log) {
  const out = [];
  let under = false;
  for (const line of log.split('\n')) {
    const error = /error\b|\[code: \d+\]/i.test(line);
    if (!error && !(under && /^(?:\s+\S|\s*$)/.test(line))) { under = false; continue; }
    if (/account/i.test(line.replace(/\/accounts\//g, ''))) {
      under = false;
      if (error) out.push(`An error about the account ${/\[code: \d+\]/i.exec(line)?.[0] ?? ''}`.trim());
      continue;
    }
    under = true;
    if (line.trim() !== '') out.push(line);
  }
  return masked(out.join('\n'));
}

/** What the owner can do about it, for the failures that a first try is likely to meet; '' for others. */
export function advice(log) {
  if (/code: 10063|register a workers\.dev subdomain/i.test(log)) return 'Open Workers & Pages once in the Cloudflare dashboard (it gives your account its workers.dev name), then run this again.';
  if (/code: (?:10000|10001|9109|6003)|Authentication error|Unable to authenticate|Invalid access token/i.test(log)) return 'Cloudflare did not accept the key. Check CLOUDFLARE_API_TOKEN (template "Edit Cloudflare Workers", for this account) and CLOUDFLARE_ACCOUNT_ID.';
  return '';
}

const say = (kind, text) => console.log(`::${kind} title=Share server::${text}`);

function check(env) {
  const gone = missing(env);
  if (gone === null) { say('notice', 'Sharing is not set up in this repository: nothing was put on the internet.'); return false; }
  if (gone.length > 0) throw new Error(`Still missing among the repository secrets: ${gone.join(', ')}`);
  ownerOf(env.SHARE_OWNER);
  return true;
}

async function deploy(env, more) {
  const dir = mkdtempSync(join(tmpdir(), 'share-deploy-')), secrets = join(dir, 'secrets.json');
  try {
    writeFileSync(secrets, JSON.stringify({ OWNER: ownerOf(env.SHARE_OWNER) }), { mode: 0o600 });
    const { SHARE_OWNER: _, ...rest } = env;
    const child = spawn(process.execPath, ['share-server/deploy/node_modules/wrangler/bin/wrangler.js', 'deploy', '--config', 'share-server/wrangler.jsonc', '--secrets-file', secrets, ...more], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...rest, CLOUDFLARE_API_TOKEN: env.CLOUDFLARE_API_TOKEN?.trim(), CLOUDFLARE_ACCOUNT_ID: env.CLOUDFLARE_ACCOUNT_ID?.trim(), CI: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', NO_COLOR: '1' },
    });
    let log = '';
    for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', (t) => { log += t; });
    const code = await new Promise((done, no) => { child.once('close', done); child.once('error', no); });
    if (more.includes('--dry-run')) console.log(masked(log)); // (nobody's account is asked then)
    else if (code !== 0) console.log(errorsIn(log));
    if (code !== 0) throw new Error(advice(log) || (errorsIn(log) ? 'Cloudflare did not take it. The lines above say why.' : 'Cloudflare did not take it, and did not say why. Run it again; if it stays so, tell the thread that made this.'));
    if (more.length === 0) say('notice', 'The share server and the page for friends are on your Cloudflare account. Its address is in the Cloudflare dashboard.');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    if (process.argv.includes('--check')) {
      const ready = check(process.env);
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `ready=${ready}\n`);
    } else await deploy(process.env, process.argv.slice(2));
  } catch (e) {
    say('error', masked(e.message));
    process.exit(1);
  }
}
