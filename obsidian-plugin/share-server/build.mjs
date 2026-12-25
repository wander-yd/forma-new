// Builds the share server into build/share-server/worker.js, and the friend's page into build/share-server/public/ (both not
// committed). Run from obsidian-plugin/: `npm run build:share-server`.
// Nothing here puts it on the internet: share-server/deploy.mjs does, from GitHub, with the owner's keys.
import esbuild from 'esbuild';
import { readFileSync } from 'node:fs';
import { buildPage } from '../web/share/build.mjs';

const version = JSON.parse(readFileSync('manifest.json', 'utf8')).version;
await esbuild.build({
  entryPoints: ['share-server/entry.ts'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outfile: 'build/share-server/worker.js',
  define: { FORMA_VERSION: JSON.stringify(version) },
  logLevel: 'info',
});
await buildPage('build/share-server/public');
