// Folder change notices: Chrome on a computer has FileSystemObserver, which tells when a file in a folder appears, changes or goes
// (Android's Chrome does not, docs/design/web-shell.md blind spot 4). Where it is not there the shell looks every few seconds.
// The observer class is passed in so a test can serve a fake one; nothing here knows the page.

import type { DirLike } from './files';

interface ObserverLike {
  observe(handle: unknown, options?: { recursive?: boolean }): Promise<void>;
  disconnect(): void;
}
export type ObserverClass = new (callback: (records: unknown[]) => void) => ObserverLike;

/**
 * Calls [changed] once, [quietMs] after a burst of changes in [dir] ends. Returns the way to stop, or null when the browser has no
 * FileSystemObserver (or [dir] cannot be watched: that is no error, the shell looks instead).
 */
export function watchFolder(dir: DirLike, changed: () => void, Observer: ObserverClass | undefined, quietMs = 300): (() => void) | null {
  if (!Observer) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let on = true;
  const observer = new Observer(() => {
    if (!on) return;
    clearTimeout(timer);
    timer = setTimeout(() => { if (on) changed(); }, quietMs);
  });
  void observer.observe(dir).catch(() => { on = false; });
  return () => { on = false; clearTimeout(timer); observer.disconnect(); };
}
