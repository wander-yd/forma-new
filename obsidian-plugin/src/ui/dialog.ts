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

  let open = true;
  const dialog: Dialog = {
    el,
    get isOpen() { return open; },
    close(): void {
      if (!open) return;
      open = false;
      container.removeEventListener('keydown', onKey, true);
      container.remove();
      opts.onClose?.();
    },
  };
  const onKey = (e: KeyboardEvent): void => {
    // Escape that ends an IME composition is not a close.
    if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); dialog.close(); }
  };
  // A press that starts on the backdrop closes; one that starts inside and ends outside (a text selection) does not.
  bg.addEventListener('click', () => dialog.close());
  closeButton.addEventListener('click', () => dialog.close());
  container.addEventListener('keydown', onKey, true);
  doc.body.appendChild(container);
  return dialog;
}
