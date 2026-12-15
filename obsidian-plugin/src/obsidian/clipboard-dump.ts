// "Forma: Save clipboard formats to a note": writes everything the system
// clipboard holds (each format, as text) to "Forma clipboard.md", so we can
// see what an app like OneNote really puts on the clipboard before
// teaching paste to read its formatted version.

import { Notice, normalizePath, Vault } from 'obsidian';
import { Format, formatsToMarkdown } from '../clipboard-format';

const FILE = 'Forma clipboard.md';

export async function readFormats(): Promise<Format[]> {
  const out: Format[] = [];
  try {
    for (const item of await navigator.clipboard.read()) {
      for (const type of item.types) {
        const blob = await item.getType(type);
        out.push({ type, text: /^text\/|json|xml/.test(type) ? await blob.text() : `(binary, ${blob.size} bytes)` });
      }
    }
  } catch {
    // No rich clipboard access here (some phones): plain text only.
    out.push({ type: 'text/plain', text: await navigator.clipboard.readText() });
  }
  return out;
}

export async function dumpClipboard(vault: Vault): Promise<void> {
  const formats = await readFormats();
  const path = normalizePath(FILE);
  const md = formatsToMarkdown(formats);
  const existing = vault.getFileByPath(path);
  if (existing) await vault.modify(existing, md);
  else await vault.create(path, md);
  new Notice(`Forma: saved ${formats.length} clipboard format(s) to ${FILE}`);
}
