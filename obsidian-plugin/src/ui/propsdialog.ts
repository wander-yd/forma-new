// The window of the properties of a shown .md (docs/design/embedded-markdown.md, EM6): each property with what edits it,
// a new one at the foot, and the way to the file. Every change is written as it is made (an ordinary undo step of the
// map); only the field that was changed is written, so the rest of the file's properties stay as they were. Typing "[["
// offers the notes of the vault. Plain DOM in a window of the app's own, so a desktop and a phone share it.

import type { Dialogs } from '../core/platform';
import { ensureNoteStyles } from '../note/css';
import type { Prop, PropChange } from '../note/props';
import { type Link, linksIn, wholeLink, writeLink } from '../note/syntax/link';
import { closeAfter, findLinkTrigger } from '../note/syntax/linktrigger';
import { InlineList } from './inlinelist';

export interface PropsSource {
  /** The file and its properties as they are now; null when the box shows no file's words any more. [canChange]: false for a block that cannot be read. */
  read(): { file: string; props: Prop[]; canChange: boolean } | null;
  change(c: PropChange): void;
  /** The notes to offer after "[[": the words of the link for each, and its path. */
  notes(): { name: string; path: string }[];
  /** The words that link to the note [path] from the file. */
  linkTo(path: string): string;
  /** Opens what the link [target] names, as written in the file. */
  follow(target: string): void;
  openFile(): void;
}

/** A row of one property: [show] puts in what it is now, but for a field that holds words not written yet. */
interface Row { el: HTMLElement; kind: Prop['kind']; show(p: Prop): void }

const INPUT: Partial<Record<Prop['kind'], string>> = { date: 'date', datetime: 'datetime-local', checkbox: 'checkbox' };
const linkWords = (l: Link): string => l.text || l.target;

export function openProps(dialogs: Dialogs, source: PropsSource): Promise<void> {
  const first = source.read();
  if (!first) return Promise.resolve();
  const name = first.file.slice(first.file.lastIndexOf('/') + 1).replace(/\.md$/i, '');
  return dialogs.open({
    title: `Properties of ${name}`,
    build(root, close) {
      const doc = root.ownerDocument;
      ensureNoteStyles(doc);
      const make = <K extends keyof HTMLElementTagNameMap>(to: HTMLElement, tag: K, cls = '', words = ''): HTMLElementTagNameMap[K] => {
        const el = to.appendChild(doc.createElement(tag));
        if (cls) el.className = cls;
        if (words) el.textContent = words;
        return el;
      };
      const button = (to: HTMLElement, cls: string, words: string, says: string, click: () => void): HTMLButtonElement => {
        const b = make(to, 'button', cls, words);
        b.type = 'button';
        b.title = says;
        b.setAttribute('aria-label', says);
        b.addEventListener('click', click);
        return b;
      };
      const box = make(root, 'div', 'fn-props');
      /** Writes what a field holds and was not written; all are run when the window closes. */
      const pending = new Set<() => void>();
      const list = new InlineList<{ name: string; path: string }>(doc, box, {
        render: (note, el) => {
          el.dataset.row = note.name;
          make(el, 'span', 'forma-inline-label', note.name);
          make(el, 'span', 'forma-inline-note', note.path);
        },
        pick: (note) => picked(note.path),
      });
      let typing: HTMLInputElement | null = null;
      const picked = (path: string): void => {
        const input = typing, caret = input?.selectionStart ?? 0;
        const at = input && findLinkTrigger(input.value, caret);
        list.hide();
        if (!input || !at) return;
        const link = writeLink(source.linkTo(path), '');
        const rest = input.value.slice(caret + closeAfter(input.value, caret));
        input.value = input.value.slice(0, at.start) + link + rest;
        input.focus();
        input.setSelectionRange(at.start + link.length, at.start + link.length);
      };
      /** [[ offers the notes in [input]; while the list is open its keys are the list's. */
      const offerLinks = (input: HTMLInputElement): void => {
        let notes: { name: string; path: string }[] | null = null;
        const offer = (): void => {
          const at = findLinkTrigger(input.value, input.selectionStart ?? 0);
          if (!at) { list.hide(); return; }
          typing = input;
          const q = at.query.toLowerCase();
          const hits = (notes ??= source.notes()).filter((n) => n.path.toLowerCase().includes(q));
          // (Names that begin with the words first.)
          hits.sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)));
          const to = input.getBoundingClientRect(), from = box.getBoundingClientRect();
          list.show(hits.slice(0, 8), { x: to.left - from.left, y: to.top - from.top, h: to.height, above: false });
        };
        input.addEventListener('input', offer);
        input.addEventListener('blur', () => list.hide());
        input.addEventListener('keydown', (e) => {
          if (!list.open || e.isComposing) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') list.move(e.key === 'ArrowDown' ? 1 : -1);
          else if (e.key === 'Enter' || e.key === 'Tab') picked(list.current!.path);
          else return;
          e.preventDefault();
          e.stopImmediatePropagation();
        });
      };
      const follow = (target: string): void => { close(); source.follow(target); };
      // (Escape with the list open puts the list away only. The window hears Escape on the document, before a field does:
      // so it is taken one step earlier.)
      const page = doc.defaultView!;
      const onEscape = (e: KeyboardEvent): void => {
        if (e.key !== 'Escape' || e.isComposing || !list.open) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        list.hide();
      };
      page.addEventListener('keydown', onEscape, true);
      /** A press on a button leaves the field with the keyboard: writing its words first would draw the button anew, and the click would be lost. */
      const keepFocus = (el: HTMLElement): void => { el.addEventListener('mousedown', (e) => { if ((e.target as Element).closest('button')) e.preventDefault(); }); };

      const rows = new Map<string, Row>();
      const table = make(box, 'div', 'fn-proprows');
      const none = make(box, 'p', 'fn-propnone');

      const rowFor = (p: Prop): Row => {
        const el = make(table, 'div', 'fn-proprow');
        el.dataset.prop = p.key;
        keepFocus(el);
        make(el, 'div', 'fn-propkey', p.key);
        const value = make(el, 'div', 'fn-propval');
        const key = p.key;
        const remove = (): void => { button(el, 'fn-propx fn-propremove', '×', `Remove ${key}`, () => write({ key, remove: true })); };
        if (p.kind === 'other') {
          const words = make(value, 'div', 'fn-propother');
          make(value, 'div', 'fn-prophint', 'Change this one in Obsidian.');
          remove();
          return { el, kind: p.kind, show: (now) => { words.textContent = now.value; } };
        }
        if (p.kind === 'list') {
          const chips = make(value, 'div', 'fn-propchips');
          const add = make(value, 'input', 'fn-propadd');
          add.type = 'text';
          add.placeholder = 'Add…';
          add.setAttribute('aria-label', `Add to ${key}`);
          offerLinks(add);
          const commit = (): void => {
            const v = add.value.trim();
            if (v === '') return;
            add.value = '';
            write({ key, addItem: v });
          };
          add.addEventListener('change', commit);
          pending.add(commit);
          remove();
          let shown = '';
          return {
            el, kind: p.kind, show: (now) => {
              const all = JSON.stringify(now.items);
              if (all === shown) return;
              shown = all;
              chips.textContent = '';
              now.items.forEach((item, at) => {
                const chip = make(chips, 'span', 'fn-propchip');
                const link = wholeLink(item);
                if (link) button(chip, 'fn-proplink', linkWords(link), `Open ${link.target}`, () => follow(link.target));
                else make(chip, 'span', '', item);
                button(chip, 'fn-propx', '×', `Take out ${item}`, () => write({ key, dropItem: item, at }));
              });
            },
          };
        }
        const check = p.kind === 'checkbox';
        const input = make(check ? make(value, 'label', 'fn-propcheck') : value, 'input', 'fn-propinput');
        input.type = INPUT[p.kind] ?? 'text';
        if (p.kind === 'number') input.inputMode = 'decimal';
        input.setAttribute('aria-label', key);
        const links = make(value, 'div', 'fn-proplinks');
        const now = (): string => (check ? String(input.checked) : input.value);
        /** What the field held when it was last filled: only what differs from it is written. */
        let filled: string | null = null;
        const commit = (): void => {
          // (A date with a part taken out to be typed again holds no date: what the file has stays.)
          if (filled === null || now() === filled || input.validity.badInput) return;
          filled = now();
          write({ key, set: filled });
        };
        if (!check && p.kind !== 'date' && p.kind !== 'datetime') offerLinks(input);
        input.addEventListener('change', () => {
          // (A year being typed into a date is not written at its first digit.)
          if (!input.value.startsWith('0') || (p.kind !== 'date' && p.kind !== 'datetime')) commit();
        });
        pending.add(commit);
        remove();
        let linked = '';
        return {
          el, kind: p.kind, show: (v) => {
            if (filled === null || now() === filled) {
              if (check) input.checked = v.value === 'true';
              else input.value = input.type === 'datetime-local' ? v.value.replace(' ', 'T') : v.value;
              filled = now();
            }
            const all = p.kind === 'text' ? linksIn(v.value) : [];
            const says = JSON.stringify(all);
            if (says === linked) return;
            linked = says;
            links.textContent = '';
            for (const l of all) button(links, 'fn-proplink', `↗ ${linkWords(l)}`, `Open ${l.target}`, () => follow(l.target));
          },
        };
      };

      // A new property.
      const foot = make(box, 'div', 'fn-propnew');
      const field = (words: string): HTMLInputElement => {
        const i = make(foot, 'input');
        i.type = 'text';
        i.placeholder = words;
        i.setAttribute('aria-label', words);
        return i;
      };
      const key = field('New property'), val = field('Value');
      offerLinks(val);
      const says = make(box, 'div', 'fn-prophint');
      const add = (): void => {
        const k = key.value.trim();
        if (k === '') { key.focus(); return; }
        if (source.read()?.props.some((p) => p.key.toLowerCase() === k.toLowerCase())) { says.textContent = `“${k}” is there already.`; return; }
        const v = val.value;
        key.value = val.value = says.textContent = '';
        write({ key: k, add: v });
      };
      button(foot, 'fn-propaddbtn', 'Add', 'Add the property', add).dataset.action = 'add';
      for (const i of [key, val]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } });
      // (Typed and the window closed: it is meant.)
      pending.add(() => { if (key.value.trim() !== '') add(); });

      const open = button(make(box, 'div', 'fn-propfoot'), '', 'Open in Obsidian', 'Open the file in Obsidian', () => { close(); source.openFile(); });
      open.dataset.action = 'open';

      const show = (): void => {
        const data = source.read();
        if (!data) return;
        const there = new Set(data.props.map((p) => p.key));
        // (A date or number emptied has no kind of its own any more: its field stays what it was, to be filled again.)
        const emptied = (p: Prop, row: Row): boolean => p.kind === 'text' && p.value === '' && (row.kind === 'date' || row.kind === 'datetime' || row.kind === 'number');
        for (const [k, row] of rows) {
          const p = there.has(k) ? data.props.find((x) => x.key === k) : undefined;
          if (!p || (p.kind !== row.kind && !emptied(p, row))) { row.el.remove(); rows.delete(k); }
        }
        data.props.forEach((p, at) => {
          let row = rows.get(p.key);
          if (!row) {
            rows.set(p.key, (row = rowFor(p)));
            table.insertBefore(row.el, table.children[at] ?? null);
          }
          row.show(p);
        });
        foot.style.display = data.canChange ? '' : 'none';
        none.textContent = !data.canChange ? 'These properties can only be changed in Obsidian.' : data.props.length === 0 ? 'No properties yet.' : '';
        none.style.display = none.textContent ? '' : 'none';
      };
      const write = (c: PropChange): void => { source.change(c); show(); };
      show();

      return () => {
        page.removeEventListener('keydown', onEscape, true);
        list.hide();
        for (const commit of pending) commit();
        pending.clear();
      };
    },
  });
}
