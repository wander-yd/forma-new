// A dialog made of plain page elements, with no Obsidian in it: a dim backdrop, a box, and what the caller puts in it.
// It uses the class names Obsidian's own windows use (modal-container, modal, modal-content), so inside Obsidian it
// looks and behaves like one of them (also on a phone, where Obsidian's phone rules apply to the same names), and a
// shell without Obsidian only has to style them (the layout in styles.css is a fallback that Obsidian's rules beat).
// The page it opens in is the one the caller names (a pop-out window has its own document), never the global one.

export interface Dialog {
  /** Where the caller puts its content. */
  el: HTMLElement;
  /** Closes the dialog; the same thing as Escape or a tap on the backdrop. Safe to call twice. */
  close(): void;
  readonly isOpen: boolean;
}

export interface DialogOptions {
  /** Extra class names for the box's content element. */
  className?: string;
  /** Runs once, whichever way the dialog was closed. */
  onClose?: () => void;
}

/** The dialogs open on each page, oldest first. */
const stacks = new WeakMap<Document, Dialog[]>();
const stack = (doc: Document): Dialog[] => { let s = stacks.get(doc); if (!s) stacks.set(doc, s = []); return s; };

/** Closes every dialog open on [doc], newest first: for a page that takes away what they are about. */
export function closeDialogs(doc: Document): void { for (const d of [...stack(doc)].reverse()) d.close(); }

/** Opens a dialog in [doc] (the document of the element it belongs to) and returns it. */
export function openDialog(doc: Document, opts: DialogOptions = {}): Dialog {
  const container = doc.createElement('div');
  container.className = 'modal-container mod-dim forma-dialog';
  const bg = container.appendChild(doc.createElement('div'));
  bg.className = 'modal-bg';
  const box = container.appendChild(doc.createElement('div'));
  box.className = 'modal';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const closeButton = box.appendChild(doc.createElement('div'));
  closeButton.className = 'modal-close-button';
  closeButton.setAttribute('aria-label', 'Close');
  const el = box.appendChild(doc.createElement('div'));
  el.className = ['modal-content', opts.className].filter(Boolean).join(' ');

  box.tabIndex = -1;
  const before = doc.activeElement as HTMLElement | null;
  let open = true;
  const dialog: Dialog = {
    el,
    get isOpen() { return open; },
    close(): void {
      if (!open) return;
      open = false;
      doc.removeEventListener('keydown', onKey, true);
      stack(doc).splice(stack(doc).indexOf(dialog), 1);
      container.remove();
      // Back to where the keyboard was (the map), as a closing Obsidian window does.
      if (before?.isConnected) before.focus?.();
      opts.onClose?.();
    },
  };
  const onKey = (e: KeyboardEvent): void => {
    // Escape that ends an IME composition is not a close.
    // Only the newest dialog on the page answers; the ones under it stay.
    if (e.key === 'Escape' && !e.isComposing && stack(doc)[stack(doc).length - 1] === dialog) { e.preventDefault(); dialog.close(); }
  };
  // A click on the backdrop closes; a text selection that ends outside the box is no click on it. Nor is the click a
  // phone sends after the tap that opened this dialog, which lands here though the press began on what was under it
  // (a click made by code has no press at all: detail 0).
  let pressed = false;
  bg.addEventListener('pointerdown', () => { pressed = true; });
  bg.addEventListener('click', (e) => { if (pressed || e.detail === 0) dialog.close(); });
  closeButton.addEventListener('click', () => dialog.close());
  // Escape is heard on the page, not only inside the box: the big-file question has nothing to focus but the box.
  doc.addEventListener('keydown', onKey, true);
  stack(doc).push(dialog);
  // Other keys stay in the dialog: the map's shortcuts and Obsidian's hotkeys must not act behind it.
  container.addEventListener('keydown', (e) => e.stopPropagation());
  doc.body.appendChild(container);
  box.focus();
  return dialog;
}
