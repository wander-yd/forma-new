// Files out of Forma, the Obsidian way (core/platform.ts FileOut): the real file on the system clipboard, shown in the
// file manager, opened in its default app, or handed to a phone's share sheet. What each one is (the PowerShell call,
// the share rules) is in attach/fileout.ts. Desktop Obsidian runs inside Electron and gives a plugin `window.require`;
// a phone has none, so Node's parts are looked up when something is asked, never at load, and never on a phone.
// No run time import of Obsidian (types only), so a test serves it with a stand-in app.

import type { App } from 'obsidian';
import type { FileOut } from '../core/platform';
import type { Files } from '../core/files';
import { MAX_SHARE_BYTES, copyFileCommand, fileOutCaps, mimeOf, shareFile } from '../attach/fileout';

/** What of Node and Electron this file uses; [req] is the page's `require` (null on a phone or a page with none). */
export interface NodeSide {
  req: ((name: string) => unknown) | null;
  /** `process.platform`, null without Node. */
  os: string | null;
}

/** The app's own functions for a file, which the app has on a desktop (not in every version). */
type DesktopApp = App & {
  vault: { adapter: { getFullPath?(path: string): string } };
  showInFolder?(path: string): void;
  openWithDefaultApp?(path: string): Promise<void> | void;
};

/** The page's own Node side: `window.require` and `process.platform`, when both are there. */
export function pageNodeSide(win: { require?: (name: string) => unknown } = window): NodeSide {
  const req = typeof win.require === 'function' ? win.require.bind(win) : null;
  let os: string | null = null;
  try { os = req ? (req('os') as { platform(): string }).platform() : null; } catch { os = null; }
  return { req, os };
}

interface Electron { shell?: { showItemInFolder(path: string): void; openPath(path: string): Promise<string> } }
interface ChildProcess { execFile(file: string, args: string[], options: object, done: (error: Error | null) => void): unknown }

/** [phone]: a phone or tablet; [share]: the page's navigator.share; [node]: where Node is (a test passes its own). */
export function obsidianFileOut(app: App, files: Files, phone: boolean, node: NodeSide = pageNodeSide(), share: () => Parameters<typeof shareFile>[0] = () => navigator as never): FileOut {
  const caps = fileOutCaps({ phone, os: phone ? null : node.os });
  const full = (path: string): string | null => {
    const p = (app as DesktopApp).vault.adapter.getFullPath?.(path);
    return typeof p === 'string' && p !== '' ? p : null;
  };
  const electron = (): Electron | null => {
    try { return (node.req?.('electron') as Electron | undefined) ?? null; } catch { return null; }
  };
  return {
    caps,
    copyFile(path) {
      const abs = full(path);
      const cmd = abs && node.os ? copyFileCommand(abs, node.os) : null;
      if (!caps.copy || !cmd) return Promise.resolve(false);
      let exec: ChildProcess['execFile'] | undefined;
      try { exec = (node.req?.('child_process') as ChildProcess | undefined)?.execFile; } catch { exec = undefined; }
      if (!exec) return Promise.resolve(false);
      const run = exec;
      return new Promise((done) => {
        try {
          run(cmd.file, cmd.args, { env: { ...(typeof process === 'undefined' ? {} : process.env), ...cmd.env }, windowsHide: true, timeout: 15000 }, (error) => done(!error));
        } catch { done(false); }
      });
    },
    reveal(path) {
      const abs = full(path);
      if (!caps.reveal || !abs) return Promise.resolve(false);
      const shell = electron()?.shell;
      try {
        if (shell) shell.showItemInFolder(abs);
        else if ((app as DesktopApp).showInFolder) (app as DesktopApp).showInFolder!(path);
        else return Promise.resolve(false);
        return Promise.resolve(true);
      } catch { return Promise.resolve(false); }
    },
    async openDefault(path) {
      const abs = full(path);
      if (!caps.open || !abs) return false;
      try {
        const shell = electron()?.shell;
        if (shell) return (await shell.openPath(abs)) === ''; // openPath says why it failed, or nothing
        const open = (app as DesktopApp).openWithDefaultApp;
        if (!open) return false;
        await open.call(app, path);
        return true;
      } catch { return false; }
    },
    async share(path) {
      const f = files;
      try {
        const bytes = await f.readBytes(path);
        if (bytes.byteLength > MAX_SHARE_BYTES) return 'toobig';
        const name = path.slice(path.lastIndexOf('/') + 1);
        return await shareFile(share(), new File([bytes as BlobPart], name, { type: mimeOf(name) }));
      } catch { return 'failed'; }
    },
  };
}
