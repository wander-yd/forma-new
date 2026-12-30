// Files out of Forma to the computer's other programs (src/core/platform.ts FileOut), for a file card's menu on the map: what
// the shell's files can do of it. A browser can do none of it, and then the menu has none of these items.

import type { FileOut } from '../src/core/platform';
import type { ShellFiles } from './places';

export function shellFileOut(files: ShellFiles): FileOut | undefined {
  if (!files.toClipboard && !files.showInFolder && !files.openOutside) return undefined;
  const tried = (work: Promise<void> | undefined): Promise<boolean> => (work ? work.then(() => true, () => false) : Promise.resolve(false));
  return {
    caps: { copy: !!files.toClipboard, reveal: !!files.showInFolder, open: !!files.openOutside, share: false },
    copyFile: (path) => tried(files.toClipboard?.([path])),
    reveal: (path) => tried(files.showInFolder?.(path)),
    openDefault: (path) => tried(files.openOutside?.(path)),
    share: () => Promise.resolve('unsupported'),
  };
}
