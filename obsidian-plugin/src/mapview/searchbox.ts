// The search box of a Forma space (Ctrl+F): type words, a list of the notes and Nodes that have them, Enter or a tap
// goes there. Plain DOM in the shared picker (ui/picker.ts), which opens the keyboard on a phone. What is found and in
// which order is src/search/. Design 2026-12-15, docs/design/search.md. Filters (tag, priority, status) are chips: typed
// as # (or @) ! or a status word and picked from the list, or from the Tag / Priority / Status buttons (docs/design/search-filters-research.md).

import { openPicker } from '../ui/picker';
import { SearchEntry } from '../search/entries';
import { SearchHit, Span, search, searchAll, termsOf } from '../search/match';
import { Chip, ChipKind, addChip, chipId, chipText, dropToken, filterOf, removeChip, suggestFor, tagCounts, tokenOf, valuesOf } from '../search/chips';
import { type TagUse, withVaultTags } from '../tags';

/** Puts [text] in [parent], the stretches [spans] in <mark>. */
export function appendMarked(doc: Document, parent: HTMLElement, text: string, spans: Span[]): void {
  let at = 0;
  for (const [from, to] of spans) {
    if (from > at) parent.appendChild(doc.createTextNode(text.slice(at, from)));
    parent.appendChild(doc.createElement('mark')).textContent = text.slice(from, to);
    at = to;
  }
  if (at < text.length) parent.appendChild(doc.createTextNode(text.slice(at)));
}

/** Fills a result row: the title, the line that matched (when the title does not show it) and where the note or Node is. */
export function renderHit(doc: Document, hit: SearchHit, el: HTMLElement): void {
  el.classList.add('forma-search-row');
  el.dataset.id = hit.id;
  const title = el.appendChild(doc.createElement('div'));
  title.className = 'forma-search-title';
  if (hit.title === '') title.textContent = 'Untitled';
  else appendMarked(doc, title, hit.title, hit.titleMarks);
  if (hit.snippet !== '') {
    const line = el.appendChild(doc.createElement('div'));
    line.className = 'forma-search-line';
    appendMarked(doc, line, hit.snippet, hit.snippetMarks);
  }
  const where = [hit.file === undefined ? '' : baseName(hit.file), hit.trail].filter((x) => x !== '').join(' › ');
  if (where !== '') {
    const trail = el.appendChild(doc.createElement('div'));
    trail.className = 'forma-search-trail';
    trail.textContent = where;
  }
}

/** What the list holds: a note or Node found, or a chip to pick (a tag, a priority, a status). */
type Row = { kind: 'hit'; hit: SearchHit } | { kind: 'chip'; chip: Chip; count?: number };

const KIND_TITLES: Record<ChipKind, string> = { tag: 'Tag', priority: 'Priority', status: 'Status' };

/** Fills the row of a chip the list offers: what it is called and which field it is of. */
function renderChipRow(doc: Document, chip: Chip, count: number | undefined, el: HTMLElement): void {
  el.classList.add('forma-search-row', 'forma-search-offer');
  el.dataset.chip = chipId(chip);
  el.appendChild(doc.createElement('div')).className = 'forma-search-title';
  el.lastElementChild!.textContent = chipText(chip);
  const line = el.appendChild(doc.createElement('div'));
  line.className = 'forma-search-line';
  line.textContent = [chip.not ? `Not ${KIND_TITLES[chip.kind]}` : KIND_TITLES[chip.kind], count === undefined ? '' : String(count)].filter((x) => x !== '').join(' · ');
}

/** The last choice of the switch, kept while Obsidian runs (every start begins with this space only). */
let wholeVault = false;

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** What the box goes to: the note or Node [id], in the open file or in the Forma file [file]. */
export interface SearchTarget { id: string; file?: string }

/**
 * Stops a button from taking the focus from the search box (a click on a desktop; on a phone the click comes with a mouse
 * press too). Only the mouse press is stopped: a cancelled touch or pointer press gives no click on some phones. A button
 * gives the focus back to the box itself.
 */
const keepBox = (b: HTMLElement): void => b.addEventListener('mousedown', (e) => e.preventDefault());

/**
 * Opens the search box in [doc] over [entries] (the open file). [others] gives the entries of the other Forma files, read
 * once per version of a file: the switch "All Forma files" lists those too after this file's. [onGo] runs (after the box
 * has closed) with where the chosen note or Node is. Chips (kept while the box is open) narrow what is found: the box finds
 * with no words at all when a chip is chosen.
 */
export function openSearch(doc: Document, entries: SearchEntry[], others: () => Promise<{ path: string; entries: SearchEntry[] }[]>, vaultTags: () => string[], onGo: (to: SearchTarget) => void): void {
  let chips: Chip[] = [];
  /** The vault's tags, read once when the box opens (the app's index is walked for them). */
  const vault = vaultTags();
  /** A field's whole list is shown (the Tag / Priority / Status button was pressed); typing ends it. */
  let menu: ChipKind | null = null;
  /** The next chip picked from [menu] is a "not". */
  let not = false;
  /** Whether the last chip picked came from the words typed (then the typed symbol leaves the box). */
  let typed = false;
  let paintBar = (): void => undefined;

  const rowsFor = (q: string, files: { path: string; entries: SearchEntry[] }[] | null): Row[] => {
    const token = menu === null ? tokenOf(q) : null;
    // The tags of every Node are counted only when a chip is offered (not on every letter typed).
    const tags: TagUse[] = menu === null && !token ? [] : withVaultTags(tagCounts(files ? [...entries, ...files.flatMap((f) => f.entries)] : entries), vault);
    const offers = menu !== null ? valuesOf(menu, tags, chips, not) : token ? suggestFor(token, tags, chips) : [];
    const chipRows: Row[] = offers.map((chip) => ({ kind: 'chip', chip, count: chip.kind === 'tag' ? tags.find((t) => t.key === chip.name.toLowerCase())?.count || undefined : undefined }));
    if (menu !== null) return chipRows;
    const filter = filterOf(chips);
    const hits = files ? searchAll(entries, files, q, 50, 30, filter) : search(entries, q, 50, filter);
    const found = hits.map((hit): Row => ({ kind: 'hit', hit }));
    // A status word is also an ordinary word: when it finds something, Enter keeps going to that (the offer is one arrow down).
    return token?.kind === 'status' && found.length > 0 ? [...found, ...chipRows] : [...chipRows, ...found];
  };

  openPicker<Row>(doc, {
    placeholder: 'Search',
    className: 'forma-search',
    // (nothing typed and no chip lists nothing, so the other files are not read for it)
    suggest: (q) => {
      const token = menu === null ? tokenOf(q) : null;
      const more = wholeVault && (termsOf(q).length > 0 || chips.length > 0 || menu === 'tag' || token?.kind === 'tag');
      return more ? others().then((files) => rowsFor(q, files)) : rowsFor(q, null);
    },
    active: () => chips.length > 0 || menu !== null,
    extras(el, refresh, input) {
      // The chips chosen, then the buttons that offer a field's values, then the switch.
      const bar = el.appendChild(doc.createElement('div'));
      bar.className = 'forma-search-filters';
      bar.setAttribute('role', 'group');
      const buttons = (['tag', 'priority', 'status'] as ChipKind[]).map((kind) => {
        const b = doc.createElement('button');
        b.type = 'button';
        b.textContent = KIND_TITLES[kind];
        b.dataset.field = kind;
        keepBox(b);
        b.addEventListener('click', () => { menu = menu === kind ? null : kind; paintBar(); refresh(); input.focus(); });
        return b;
      });
      const notButton = doc.createElement('button');
      notButton.type = 'button';
      notButton.textContent = 'Not';
      notButton.dataset.field = 'not';
      keepBox(notButton);
      notButton.addEventListener('click', () => { not = !not; paintBar(); if (menu !== null) refresh(); input.focus(); });
      paintBar = (): void => {
        bar.textContent = '';
        for (const chip of chips) {
          const b = bar.appendChild(doc.createElement('button'));
          b.type = 'button';
          b.className = 'forma-search-chip';
          b.dataset.chip = chipId(chip);
          b.textContent = chipText(chip);
          b.title = 'Remove';
          keepBox(b);
          b.addEventListener('click', () => { chips = removeChip(chips, chipId(chip)); paintBar(); refresh(); input.focus(); });
        }
        for (const b of buttons) {
          bar.appendChild(b);
          b.classList.toggle('is-on', menu === b.dataset.field);
          b.setAttribute('aria-pressed', String(menu === b.dataset.field));
        }
        bar.appendChild(notButton);
        notButton.classList.toggle('is-on', not);
        notButton.setAttribute('aria-pressed', String(not));
      };
      paintBar();
      input.addEventListener('input', () => { if (menu !== null) { menu = null; paintBar(); } });
      input.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Backspace' && input.value === '' && chips.length > 0) { e.preventDefault(); chips = chips.slice(0, -1); menu = null; not = false; paintBar(); refresh(); }
      });

      const row = el.appendChild(doc.createElement('div'));
      row.className = 'forma-search-scope';
      row.setAttribute('role', 'group');
      const scopes = [['This space', false], ['All Forma files', true]] as const;
      const paint = (): void => scopes.forEach(([, whole], i) => {
        row.children[i].classList.toggle('is-on', whole === wholeVault);
        row.children[i].setAttribute('aria-pressed', String(whole === wholeVault));
      });
      for (const [label, whole] of scopes) {
        const b = row.appendChild(doc.createElement('button'));
        b.type = 'button';
        b.textContent = label;
        keepBox(b);
        b.addEventListener('click', () => { wholeVault = whole; paint(); refresh(); input.focus(); });
      }
      paint();
    },
    render: (row, el) => (row.kind === 'hit' ? renderHit(doc, row.hit, el) : renderChipRow(doc, row.chip, row.count, el)),
    // A chip picked from the list joins the others and the box stays open; a found note or Node is gone to.
    stays: (row) => row.kind === 'chip',
    onPick: (row) => {
      if (row.kind === 'hit') { onGo(row.hit.file === undefined ? { id: row.hit.id } : { id: row.hit.id, file: row.hit.file }); return; }
      typed = menu === null;
      chips = addChip(chips, row.chip);
      menu = null;
      not = false;
      paintBar();
    },
    afterPick: (_row, text) => {
      const token = typed ? tokenOf(text) : null;
      return token ? dropToken(text, token) : text;
    },
    empty: 'Nothing found',
  });
}
