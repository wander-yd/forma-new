import esbuild from 'esbuild';
import { testEntry } from './test-entry.mjs';

const test = process.argv[2] === 'test';
await esbuild.build(test
  ? {
      stdin: { contents: testEntry(), resolveDir: 'src', sourcefile: 'all-tests.ts', loader: 'ts' },
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: 'build/test.cjs',
    }
  : {
      entryPoints: ['main.ts'],
      bundle: true,
      external: ['obsidian'],
      format: 'cjs',
      target: 'es2020',
      minify: true,
      outfile: 'main.js',
      logLevel: 'info',
    });
