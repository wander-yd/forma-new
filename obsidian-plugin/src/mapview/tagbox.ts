// The tag box (Tags… in a Node's menu, the command of the same name): a search box over the tags already used, ticked for
// the Nodes picked; a click adds the tag to them all, or takes it from them all when they all have it; a word typed that
// is no tag yet is offered first. The box stays open to tick several; Escape or a tap outside closes it. Plain DOM in the
// shared picker (ui/picker.ts), which opens the keyboard on a phone. What the rows are is src/tagpick.ts. Design
// 2026-12-15, docs/design/tags.md.

import { openPicker } from '../ui/picker';
import { type TagRow } from '../tagpick';
import { tagColour } from '../tags';

/** What the box asks of the view. */
export interface TagBoxHost {
  /** The rows for [query] now (asked again after every change, so the ticks follow the document). */
  rows(query: string): Promise<TagRow[]> | TagRow[];
  /** A row was clicked: give the tag to all the picked Nodes ([on]), or take it from them. */
  toggle(name: string, on: boolean): void;
  /** Called once the box is open with the function that lists the rows again: for tags read from the other Forma files, which come later. */
  loaded?(refresh: () => void): void;
  /** The box has closed. */
  onClose?(): void;
}

const MARK = { all: '✓', some: '–', none: '' } as const;

/** Opens the tag box in [doc]. */
export function openTagBox(doc: Document, host: TagBoxHost): void {
  openPicker<TagRow>(doc, {
    placeholder: 'Tags (type to find or add)',
    className: 'forma-tagbox',
    suggest: (q) => host.rows(q),
    extras: (_el, refresh) => host.loaded?.(refresh),
    render(row, el) {
      el.classList.add('forma-tag-row');
      el.dataset.tag = row.name;
      el.dataset.have = row.have;
      const mark = el.appendChild(doc.createElement('span'));
      mark.className = 'forma-tag-mark';
      mark.textContent = MARK[row.have];
      const chip = el.appendChild(doc.createElement('span'));
      chip.className = 'fm-tag';
      chip.dataset.fill = tagColour(row.name);
      chip.textContent = row.name;
      if (row.isNew) {
        const hint = el.appendChild(doc.createElement('span'));
        hint.className = 'forma-tag-new';
        hint.textContent = 'Add as a new tag';
      }
    },
    stays: true,
    onPick: (row) => host.toggle(row.name, row.have !== 'all'),
    empty: 'No tags yet. Type a word to make one.',
    onClose: host.onClose,
  });
}
