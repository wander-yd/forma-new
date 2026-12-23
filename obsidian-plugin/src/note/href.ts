// Which links of a note's text may be opened. Plain strings only.

/** Links opened by the system (the browser, the mail app, Obsidian itself); anything else is a note of the vault. */
export const OPEN_SCHEMES = ['http', 'https', 'mailto', 'obsidian', 'tel'];
/** Schemes that could run code or load something in Obsidian: never a link. */
const BAD_SCHEMES = ['javascript', 'vbscript', 'data', 'file', 'blob', 'about'];

/**
 * A link's target if it is safe to open: web, mail, Obsidian and vault links. Script and data links are not
 * (they could run code in Obsidian); their text shows without a link. The scheme is read the way a browser reads it
 * (control characters and spaces before it, and tabs and line breaks inside it, do not count), so it can't be
 * disguised. The target is never a real href anyway (data-href, opened by the view), so the browser never follows it.
 */
export function safeHref(href: string): string | null {
  const bare = href.replace(/^[\u0000-\u0020]+/, '').replace(/[\t\n\r]/g, '');
  if (bare === '') return null;
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(bare)?.[1]?.toLowerCase();
  if (scheme !== undefined && BAD_SCHEMES.includes(scheme)) return null;
  if (scheme !== undefined && OPEN_SCHEMES.includes(scheme)) return href.trim();
  return /[\u0000-\u001f]/.test(href) ? null : href; // a vault link ("Note", "Standup:Monday"): Obsidian opens it
}
