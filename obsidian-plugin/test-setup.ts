// Imported before every unit test (test-entry.mjs). The fuse of the map snapshots (src/store/livesnap.ts) checks every
// snapshot against the map's text here, whatever the size of the map, and a snapshot found different anywhere fails the run.
import { fuse } from './src/store/livesnap';

fuse.mode = 'always';
process.on('exit', () => {
  if (fuse.trips === 0) return;
  console.error(`not ok - a snapshot of a map differed from the map ${fuse.trips} time(s) (src/store/livesnap.ts, the fuse)`);
  process.exitCode = 1;
});
