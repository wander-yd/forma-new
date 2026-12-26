import esbuild from 'esbuild';
import { testEntry } from './test-entry.mjs';

const test = process.argv[2] === 'test';
// docx-preview's unzip library is not taken: src/word/open.ts hands it the files (with Forma's own limits).
export const alias = { jszip: './src/word/jszip.ts' };
await esbuild.build(test
  ? {
      stdin: { contents: testEntry(), resolveDir: 'src', sourcefile: 'all-tests.ts', loader: 'ts' },
      bundle: true,
      platform: 'node',
      alias,
      format: 'cjs',
      // Strict like the plugin itself (main.js is): a write to a frozen object throws here too, as it would in Obsidian.
      banner: { js: '"use strict";' },
      outfile: 'build/test.cjs',
    }
  : {
      entryPoints: ['main.ts'],
      bundle: true,
      external: ['obsidian'],
      alias,
      format: 'cjs',
      target: 'es2020',
      minify: true,
      outfile: 'main.js',
      logLevel: 'info',
    });
