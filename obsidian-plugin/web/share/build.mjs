// Builds the friend's page (web/share/, docs/design/share-link.md §9.4) as static files, with the headers Cloudflare is to
// send with them. share-server/build.mjs puts it beside the server (`npm run build:share-server`); smoke/friend.mjs tries
// the very same files. Run from obsidian-plugin/.
import esbuild from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// The page may load nothing but its own files, and ask nobody but its own server: the key of the link is in its address.
// Pictures are blob addresses made from the opened bytes; inline styles are how the map places things.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src blob:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'";

/** The headers of every file of the page, by name. */
export const PAGE_HEADERS = {
  'Content-Security-Policy': `${CSP}; frame-ancestors 'none'`,
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

export async function buildPage(out) {
  mkdirSync(out, { recursive: true });
  await esbuild.build({ entryPoints: ['web/share/main.ts'], bundle: true, format: 'iife', target: 'es2020', minify: true, outfile: `${out}/share.js`, logLevel: 'warning' });
  // (The diagram drawer, fetched when a diagram is first seen: web/diagrams.ts.)
  for (const [from, to] of [['node_modules/pele/dist/pele.global.js', 'diagrams.js'], ['styles.css', 'styles.css'], ['web/web.css', 'web.css'], ['web/share/share.css', 'share.css']]) copyFileSync(from, `${out}/${to}`);
  writeFileSync(`${out}/index.html`, readFileSync('web/share/index.html', 'utf8').replace('__CSP__', CSP));
  writeFileSync(`${out}/_headers`, `/*\n${Object.entries(PAGE_HEADERS).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n`);
}
