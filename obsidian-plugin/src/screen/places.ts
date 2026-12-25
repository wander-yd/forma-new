// Finding and going to places of the map: Search (docs/design/search.md), Quick switch, and the places visited lately. Part of
// the map screen (src/mapscreen.ts).
import { findTopic } from '../xmind';
import { foldedOver } from '../frame';
import { isNoteAt } from '../note';
import { wikiHref } from '../note/wikilink';
import { plainTitle } from '../note/words';
import { openSearch } from '../mapview/searchbox';
import { openFilterBox } from '../mapview/filterbox';
import type { Chip } from '../search/chips';
import { newFilterId } from '../tasks/filters';
import { dayOf } from '../core/days';
import { EntriesCache } from '../search/cache';
import type { SearchEntry } from '../search/entries';
import { linkTitle } from '../note/linkcopy';
import { tagsOf } from '../tags';
import type { ScreenParts } from './parts';

/** Finding a Node or note box and going to it: the search box, Quick switch, the capture notice's Open. */
export class ScreenPlaces {
  constructor(private readonly s: Pick<ScreenParts, 'contentEl' | 'display' | 'freeFrames' | 'host' | 'linkFiles' | 'links' | 'notePages' | 'objects' | 'render' | 'revealSoon' | 'shell' | 'where'>) {}

  /** What the search box made of this space, kept until the document changes (Q7). */
  private readonly entries = new EntriesCache();

  /** Search (Ctrl+F, the Search command): a box to find a note or Node by its words; choosing one goes there like a link (docs/design/search.md). */
  search(): void {
    if (!this.s.host.doc) return;
    this.s.host.finishEditing?.(true);
    const entries = this.entries.get(this.s.host.revision, this.s.host.doc.sheets[0]);
    // A look-only screen searches this space only: the other files and the vault's tags are not in it.
    const look = this.s.host.viewOnly;
    openSearch(this.s.contentEl.ownerDocument, entries, () => this.s.linkFiles.searchEntries(), () => (look ? [] : this.s.linkFiles.vaultTags()), (to) => {
      // A note of another Forma file opens that file at the note, as a link to it does. (A link is not looked for among a
      // file's connectors, so for one the file is opened at it.)
      if (to.file !== undefined && to.line) this.s.links.openAt(to.file, to.id);
      else if (to.file !== undefined) this.s.links.open(wikiHref(`${to.file}#^${to.id}`));
      else {
        if (!this.s.links.goTo(to.id)) this.s.shell.platform.notice('Forma: cannot find that');
        this.s.contentEl.focus(); // Alt+← goes back from here
      }
    }, {
      today: this.s.shell.hours?.moment().today ?? dayOf(),
      ...(this.s.shell.filters ? { save: (chips: Chip[]) => this.saveFilter(chips) } : {}),
      ...(look ? { thisSpace: true } : {}),
    });
  }

  /** Save as filter in the search box: the chips get a name and stand in the Tasks tab (the search box stays). */
  private saveFilter(chips: Chip[]): void {
    const { filters, platform } = this.s.shell;
    openFilterBox(this.s.contentEl.ownerDocument, {
      title: 'Save as filter',
      name: '',
      chips,
      tags: () => this.s.linkFiles.searchEntries().then((files) => [...files.flatMap((f) => f.entries.flatMap((e) => e.tags)), ...this.s.linkFiles.vaultTags()]),
      save: (name, kept) => {
        void filters!.change({ do: 'put', id: newFilterId(), name, chips: kept }).then(
          () => platform.notice(`Forma: "${name}" is in Tasks, under Filters.`),
          (e: unknown) => platform.notice(`Forma: could not save: ${(e as Error).message}`),
        );
      },
    });
  }

  /** The Node or note box [id] was gone to: the app keeps it among the places visited lately. */
  visited(id: string): void {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    const t = root ? findTopic(root, id) : null;
    if (!root || !t || !this.s.shell.visited) return;
    // (a Node with tags and no words is named by them, as in the list)
    const title = (isNoteAt(root, id) ? linkTitle(t) : plainTitle(t.title ?? '')) || tagsOf(t).map((x) => `#${x}`).join(' ');
    if (title !== '') this.s.shell.visited(id, title);
  }

  /** What Quick switch reads of the open space: its Nodes as they are now (text still being typed is finished first) and the selected one. Null with nothing open. */
  quickHere(): { selected: string | null; entries: SearchEntry[] } | null {
    if (!this.s.host.doc) return null;
    this.s.host.finishEditing?.(true);
    return { selected: this.s.host.selected, entries: this.entries.get(this.s.host.revision, this.s.host.doc.sheets[0]) };
  }

  /** Goes to the Node or note box [id] of the open space, as a link does (Quick switch; Alt+← goes back). */
  goTo(id: string): void {
    this.s.notePages.page.close(); // (a phone's note page lies over the map)
    if (!this.s.links.goTo(id)) this.s.shell.platform.notice('Forma: cannot find that');
    this.s.contentEl.focus({ preventScroll: true });
  }

  /** Selects topic [id] and brings it on screen (the capture notice's Open). */
  show(id: string): boolean {
    if (!this.s.host.doc || !findTopic(this.s.host.doc.sheets[0].rootTopic, id)) return false;
    const left = this.s.where.leaveFor(id), shown = this.s.display.reveal(id);
    if (this.s.objects.reveal(this.s.host.doc.sheets[0].rootTopic, id) || left || shown) this.s.render();
    this.s.freeFrames.open(foldedOver(this.s.host.doc.sheets[0].rootTopic, id));
    this.s.host.selected = id;
    this.s.render();
    this.s.revealSoon('navigate');
    return true;
  }
}
