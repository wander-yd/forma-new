// The browser's own right-click menu inside the app: outside text it offers Back, Refresh and Print, and Refresh would load the
// page anew in the middle of a word (as F5 would: app/shell/src/main.rs). Where text is typed or selected it has Cut, Copy and Paste.

/** Is the browser's menu shown for a right-click on [target], with [selected] the text selected on the page? */
export const keepsBrowserMenu = (target: Pick<Element, 'closest'> | null, selected: string): boolean =>
  selected !== '' || !!target?.closest('input, textarea, [contenteditable]:not([contenteditable="false"])');
