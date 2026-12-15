// The Ctrl+K box (OneNote's Link dialog): the words to show, the address, and a search for a place in Forma. Design
// 2026-12-14, docs/design/internal-links.md. The DOM only; the editor (editor.ts) puts the link in the note.

import type { LineClaim, LinkHit } from './linkindex';
import { boxText, fromBox, wikiHref, wikiOf } from './wikilink';

export interface LinkDialogOptions {
  doc: Document;
  /** Where the box goes (its coordinates are relative to this element). */
  parent: HTMLElement;
  at: { left: number; top: number };
  /** The phone: the box fills [parent] and is a list of places to tap (P3 "Find a place"), not a small box at [at]. */
  full?: boolean;
  /** The words the link shows now (the selection, or the link's own words); '' for none. */
  text: string;
  /** The link's address now, as the note holds it ('' for none). */
  href: string;
  /** What the address of a link to a place is called ("Trip.forma › Day 1"); null when it is not known. */
  label: string | null;
  search(query: string): Promise<LinkHit[]>;
  /** OK: the address ('' takes the link off) and the words ('' keeps the words as they are). Cancel: null. */
  done(result: { href: string; text: string; claim?: LineClaim } | null): void;
  /** The focus went to [to] (outside the box; null: nowhere, a click on the page's empty space). */
  left(to: EventTarget | null): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export interface LinkDialog { box: HTMLElement; focus(): void; setLabel(label: string): void }

/** Builds the box and puts it in [o.parent]; call focus() once the editor knows the box. */
export function openLinkDialog(o: LinkDialogOptions): LinkDialog {
  const { doc } = o;
  const box = el(doc, 'div', 'fn-linkbox');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Link');
  if (o.full) box.classList.add('fn-lb-full');
  else Object.assign(box.style, { left: `${o.at.left}px`, top: `${o.at.top}px` });

  if (o.full) box.appendChild(el(doc, 'div', 'fn-lb-title', 'Find a place'));
  const field = (name: string, input: HTMLInputElement): void => {
    const row = el(doc, 'label', 'fn-lb-row');
    row.append(el(doc, 'span', 'fn-lb-name', name), input);
    box.appendChild(row);
  };
  const input = (cls: string, value: string, placeholder = ''): HTMLInputElement => {
    const i = el(doc, 'input', cls);
    i.type = 'text';
    i.value = value;
    i.placeholder = placeholder;
    return i;
  };

  const text = input('fn-lb-text', o.text);
  const addr = input('fn-lb-addr', o.label ?? boxText(o.href), 'Web address, [[note]] or a place below');
  const find = input('fn-lb-find', '', 'Search Forma and notes');
  field('Text to display', text);
  field('Address', addr);
  field('Find a place', find);
  const list = el(doc, 'div', 'fn-lb-list');
  list.setAttribute('role', 'listbox');
  box.appendChild(list);
  const buttons = el(doc, 'div', 'fn-lb-buttons');
  const ok = el(doc, 'button', 'fn-lb-ok', 'OK');
  const cancel = el(doc, 'button', 'fn-lb-cancel', 'Cancel');
  ok.type = cancel.type = 'button';
  buttons.append(ok, cancel);
  box.appendChild(buttons);

  // The place picked from the list: its address, shown by its name. Typing in the address takes it away.
  let picked: { href: string; label: string; claim?: LineClaim } | null = o.label !== null && wikiOf(o.href) !== null ? { href: o.href, label: o.label } : null;
  let suggested = o.text === ''; // the words may still follow the picked place (nothing was written there yet)
  let hits: LinkHit[] = [];
  let at = 0;

  const draw = (): void => {
    list.replaceChildren();
    hits.forEach((h, i) => {
      const row = el(doc, 'div', i === at ? 'fn-lb-hit fn-on' : 'fn-lb-hit');
      row.setAttribute('role', 'option');
      row.append(el(doc, 'span', 'fn-lb-label', h.label), el(doc, 'span', 'fn-lb-detail', h.detail));
      row.dataset.kind = h.kind;
      row.addEventListener('click', () => { pick(h); if (o.full) confirm(); }); // on a phone a tap on a place is the whole job
      list.appendChild(row);
    });
    list.hidden = hits.length === 0;
    list.querySelector('.fn-on')?.scrollIntoView?.({ block: 'nearest' });
  };
  let seq = 0;
  const search = (): void => {
    const mine = ++seq;
    void o.search(find.value).then((r) => { if (mine === seq) { hits = r; at = 0; draw(); } }, () => { hits = []; draw(); });
  };
  const pick = (h: LinkHit): void => {
    // A place of another file shows with the file's name ("Trip.forma › Day 1"), never its id.
    const file = h.kind === 'forma' ? h.target.slice(0, h.target.indexOf('#^')).split('/').pop() : '';
    picked = { href: wikiHref(h.target), label: file ? `${file} › ${h.label}` : h.label, claim: h.claim };
    addr.value = picked.label;
    if (suggested || text.value.trim() === '') { text.value = h.text; suggested = true; }
    addr.focus();
    addr.select();
  };
  const confirm = (): void => {
    const made = picked ? { href: picked.href, text: null as string | null } : fromBox(addr.value);
    const words = text.value.trim() !== '' ? text.value.trim() : (made.text ?? '');
    o.done({ href: made.href, text: words, ...(picked?.claim ? { claim: picked.claim } : {}) });
  };

  text.addEventListener('input', () => { suggested = false; });
  addr.addEventListener('input', () => { picked = null; });
  find.addEventListener('input', search);
  ok.addEventListener('click', confirm);
  cancel.addEventListener('click', () => o.done(null));
  // A press on anything that is not a text field (a row, a button, the gaps, the list's scroll bar) must not take the
  // focus away from the box: it would close it and lose what was typed.
  box.addEventListener('mousedown', (e) => { if (!(e.target instanceof doc.defaultView!.HTMLInputElement)) e.preventDefault(); });

  box.addEventListener('keydown', (e) => {
    e.stopPropagation(); // the map and the editor have no use for what is typed here
    if (e.key === 'Escape') { e.preventDefault(); o.done(null); return; }
    const inFind = e.target === find;
    if (inFind && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length > 0) {
      e.preventDefault();
      at = (at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
      draw();
    } else if (e.key === 'Enter' && !e.isComposing && !(e.target instanceof doc.defaultView!.HTMLButtonElement)) { // a button's own Enter clicks it
      e.preventDefault();
      if (!inFind) confirm();
      else if (hits[at]) pick(hits[at]); // nothing found: nothing happens
    }
  });
  box.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as globalThis.Node | null;
    if (to && box.contains(to)) return;
    o.left(to);
  });

  o.parent.appendChild(box);
  search();
  return {
    box,
    /** Puts the caret in the address (after the editor knows the box, so the focus moving here does not end the edit). */
    focus: () => { const f = o.full ? find : addr; f.focus(); f.select(); },
    /** The address's name, when it was not known at first (the other file was read since) and nothing was typed there. */
    setLabel: (label: string) => {
      if (picked !== null || wikiOf(o.href) === null || addr.value !== boxText(o.href)) return;
      picked = { href: o.href, label };
      addr.value = label;
    },
  };
}
