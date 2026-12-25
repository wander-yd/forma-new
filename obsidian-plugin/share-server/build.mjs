// Builds the share server into build/share-server/worker.js (not committed). Run from obsidian-plugin/: `npm run build:share-server`.
// Nothing here puts it on the internet: that is step S5 of docs/design/share-link.md.
import esbuild from 'esbuild';
import { readFileSync } from 'node:fs';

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
