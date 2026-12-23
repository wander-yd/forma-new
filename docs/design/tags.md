# Tags on Nodes

Status: decided 2026-12-15 (owner answered the four choices; the rest the design thread decided). Design merged in #61. T1 (core) merged in #83. T2 (show and edit) merged in #100. T3 (filter in search) built: chips for tag, priority and status, see [search-filters-research.md](search-filters-research.md); not in T3: a click on a tag chip to search, the Sprint Add cards filter. T4 (tags in quick capture) built 2026-12-23 with `#`.

## What and why

A **Tag** is a trait that crosses branches, such as "urgent" or "waiting" (glossary: a branch is the category, a Tag crosses branches). The owner wants tags so that the new search (see [search.md](search.md)) can be narrowed to the Nodes with a tag: "show me everything tagged *waiting*", in this space or in all Forma files.

## Blindspot pass (what already exists, what could go wrong)

What Forma already has:

- **No tags yet.** Nothing in `obsidian-plugin/src` reads or writes a tag. XMind's own topic field for this, `labels` (a list of words), is already kept when a file is opened and saved (`RawTopic` keeps every field it does not know; the XMind sample in `xmind.sample.ts` carries `labels: ['label']`), but nothing shows it.
- **Priority, status and Reference are not Tags and stay as they are.** Priority is XMind's marker `priority-1..3` (`board/priority.ts`); status and Reference are `formaTask` (`board/model.ts`). Two older lines in decisions.md use the word loosely: 2026-12-10 "Status is a tag, not branches" (status is a field on the Node, not a branch) and 2026-12-14 "Reference tag beside the title" (a mark that was not built). Neither is this Tag, and the UI shows no "tag" for them, so the UI word Tag keeps one meaning. Tags must not become a second way to set priority or status.
- **`#` already means "branch" in quick capture.** Typing `#Health` in the capture box picks the branch the capture goes to (`capture.ts` `hashQuery`, decided 2026-12-10). A tag cannot also use `#` there.
- **Search** reads titles, notes, note-box text and the trail (`search/entries.ts`); `search/match.ts` matches every typed word (AND) and ranks a hit 0 (title starts with it) to 4 (only in the trail) in `rankOf`; it has a switch "This space / All Forma files" (`search/index.ts`). There is no filter of any kind yet.
- **Card display**: an in-place board has a Display panel with fields Subtasks, Note, Priority, Progress (`board/display.ts`, `cards/displaypanel.ts`); Sprint boxes have the same panel. The Sprint box's Add cards column has a filter bar (priority, area, not done: `sprint/cards.ts` `CandidateFilter`).
- **Back to note** keeps every field of a Node it folds into a note (`note/keep.ts`, `formaKeep`), so tags survive a round trip through a note without new code.
- **Sync merge** (`store/merge.ts`, [file-sync.md](file-sync.md)) compares each field of each Node three ways. A list of tags changed on two devices at once is one field changed twice, so it would be a conflict unless tags merge as a set (add both sides' new tags, drop what either side removed), comparing without case and keeping one spelling (the base's, else the earlier side's). T1 must add that rule and a test ("Waiting" on one device and "waiting" on the other is one tag after the merge).

What could go wrong:

- **Obsidian cannot see Forma tags, and Forma cannot see Obsidian tags.** A `.forma` file is a zip, so Obsidian's Tags view and its `tag:` search never read inside it; Forma's search reads only Forma files. Tags keep the same spelling rules as Obsidian so one set of words works in both, but they are two lists. Suggesting the vault's Obsidian tags while typing is possible later (Obsidian's metadata cache lists them); not in this design.
- **Taller Nodes move the map.** Chips under a title make a Node taller, so the layout and the measured size (`space/measure.ts`) must include them, or the space drifts (the old drift bugs, [viewport-drift.md](viewport-drift.md)). The chip row needs a smoke check.
- **Same tag, two spellings.** "Urgent" and "urgent" must be one tag (Obsidian: case does not matter; the first spelling is the one shown).
- **A `#word` typed inside a note box's text** stays plain text, as it is today (`# ` with a space at the start of a line is a heading). Reading words inside text as tags, as Obsidian and Workflowy do, is a different feature and not in this design.
- **Old Forma versions** keep the `labels` field (they keep fields they do not know), but do not show it. XMind shows the same tags as labels when a file goes to XMind later.

## How other apps do it (study first)

| App | How a tag is added | Colour | Several tags in a filter | Click a tag |
|---|---|---|---|---|
| [XMind](https://xmind.com/user-guide/label-new) | Insert ▸ Label, several separated by commas, used labels offered below the box | not explained in the guide | "Highlight related topics" dims topics without that label | edit it |
| [Obsidian](https://obsidian.md/help/tags) | `#word` in text or `tags` in properties; no spaces, at least one non-digit, `/` nests | none | search `tag:#a tag:#b` needs both (search words are AND) | searches for it |
| [Todoist](https://www.todoist.com/help/articles/introduction-to-labels-dSo2eE) | `%word` in Quick Add (`@` still works), Labels chip; `#` is the project | each label has a colour | filter language: [`&` and `\|`](https://todoist.com/Help/Filtering) | opens the label's list |
| [Workflowy](https://community.workflowy.com/t/tags-and-mentions/1674) | `#word` or `@word` anywhere, used tags suggested | none | several tags at once | filters by it; click again to stop |
| [Trello](https://support.atlassian.com/trello/docs/filtering-for-cards-on-a-board/) | Labels on the card | every label has a colour | a choice: any match or exact match | — |
| [Notion](https://developers.notion.com/reference/filter-data-source-entries.md) | Multi-select field, new options typed in | each option gets a colour | "contains", joined by And / Or groups | — |

What this says for Forma: everyone offers the tags already used while typing; click-a-tag-to-filter (Obsidian, Workflowy) is the quickest way into a filter; apps for cards (Trello, Notion, Todoist) colour tags, outliners and XMind mostly do not; AND is what a search box does by default (Obsidian, and Forma's own search), OR needs an extra control or syntax.

## Proposal

### Storage (decided by the thread)

- A Node's tags are XMind's own topic field `labels`: a list of strings, in the order added. Written only when not empty. Damaged values (not a list, not strings, empty strings) read as no tags and a file always opens, like priority.
- Same rules as Obsidian for a tag's words: no spaces (a typed space becomes `-`), not only digits, any language (Chinese works), `/` allowed but not shown as a tree yet. Leading `#` is dropped. Case does not matter when comparing; the spelling kept is the one first used in that file.
- Tag colours (owner: automatic) are not stored per Node: a tag's colour comes from its name in lower case (one of the 8 soft colours table cells already use, `note/fill.ts`), so "Urgent" and "urgent" get the same colour, so every file and device shows the same colour with nothing to sync. Changing a tag's colour by hand would need a stored list, which is left for later.
- No list of all tags is stored: the list is read from the Nodes (this file, and the other files the search index already reads), one row per lower-case name, shown in this file's spelling (else the first one found).

### Which things take tags

Any Node, a Kanban card or subtask, a Sprint card (it is a Node), and a note box. Not the Sprint box itself, and not a free picture or file (they are no task and no Node with words). The Central Node can take tags (it is a Node).

### Add and remove

- **Desktop:** right-click a Node or a note box (or several selected, Nodes and note boxes mixed) ▸ **Tags…** opens the shared picker box (`ui/picker.ts`, like Move to… and the search box). It lists the tags already used, this file first, then other Forma files, ticked when every selected Node has it. Type to narrow the list; Enter on a new word makes that tag. Click a row to add or remove it on all selected Nodes. One undo step per change. A command "Tags…" exists for a hotkey; no default key.
- **Phone:** long press a Node ▸ **Tags** opens the same picker full width, rows 44 px (like the phone search list). The phone note page (half sheet) shows the note box's tags under its title and has the same Tags entry in its ⋮.
- **Remove:** untick in the picker; on desktop also right-click a chip ▸ Remove tag.
- **Quick capture:** `#word` adds a tag, used tags are offered as you type; `@` picks the branch (swapped 2026-12-23; built with the swap, this was T4).

### Show

- On board cards and Sprint cards: small rounded chips under the title, at most one row; more than fit shows "+N".
- On the map (owner: yes): the same chips under a Node's title, inside the Node, and on note boxes under the first line.
- Kanban and Sprint Display panels get a field **Tags** (on by default), next to Priority. Compact cards keep tags (like priority).

### Filter in search

- Typing `#` at the start of a word in the search box lists the tags that begin with what follows (from this file, or all Forma files when the switch says so); picking one (Enter, click, tap) puts it as a chip at the start of the box. If no tag is picked (Esc closes the list, or a space is typed), `#word` stays text and is searched as words, as today, so `#Health` or `C#` written in a title can still be found. With a tag chip and no words, the list shows every Node with that tag. Words and tags together: the words must match and the tags must match.
- Clicking a tag chip on a Node or card (desktop) opens search with that tag already chosen. On a phone the touch rules stay (decisions 2026-12-10: a tap selects first): a tap on a chip of a Node that is not selected selects the Node as before; a tap on a chip of the selected Node opens search with that tag; a long press still opens the Node's menu.
- Several tags: a Node must have all of them (owner: AND).
- A tag's words also count as words of the Node for plain search (typing `urgent` without `#` finds Nodes tagged urgent): `SearchEntry` gets the tags, and `rankOf` in `search/match.ts` ranks a tag hit like a hit in the text (3), after the title ranks.
- The Sprint box's Add cards filter bar gets a Tag choice (same rule as the search).

## Owner's answers (2026-12-15)

1. **Colours: automatic.** Every tag gets a soft colour from its name; nothing to set (not grey).
2. **Several tags in a filter: all of them.** A Node shows only if it has every chosen tag (AND), the same rule as search words.
3. **Tags on the map: yes.** Chips under the title on map Nodes and note boxes, as well as on cards.
4. **Quick capture: `@word` adds a tag** (`#` still picks the branch); used tags are offered while typing.

## PRs (after go, one concern each)

| PR | What | Merge | Model |
|---|---|---|---|
| T1 | Tag core: read and write `labels`, name rules, colour from name, sync merge as a set, search entries carry tags and the tag filter (calculation only, tests). No visible change. | Merge card (touches the .forma data and merge) | Sonnet 5.5 high |
| T2 | Show and edit: Tags… on desktop and phone, chips on map Nodes, note boxes, board and Sprint cards, Display field, smoke on desktop and phone (layout must not drift) | Merge card (writes the new field) | Sonnet 5.5 high |
| T3 | Filter in search: `#` in the box, tag chips, click a tag to search, all Forma files, Sprint Add cards filter | Auto merge | Sonnet 5.5 high |
| T4 | Quick capture `@tag` (owner: yes), with used tags offered while typing | Auto merge | Sonnet 5.5 medium |

Later, not planned: a Tags list to rename, recolour or delete a tag in every file; nested tags shown as a tree; Group By tag on a board; suggesting the vault's Obsidian tags; tags on single lines inside a note (OneNote's way).

## Decided by the design thread (small or internal)

- Field `labels` (XMind's) instead of a new `forma…` field: XMind and old Forma versions both keep it, and XMind shows it.
- Spaces become `-` while typing, like Obsidian's spelling rules, so a tag can be typed after `#` in search and `@` in capture without quotes.
- No hand-picked colours and no Tags list in the first version (conservative: less to build and nothing extra to store or sync).
- A `#word` in a title or note text stays text; it is not read as a tag.
- Phone: a tap on a chip of a Node that is not selected selects it (keeps the 2026-12-10 tap rule); only a tap on the selected Node's chip searches. Desktop: one click on a chip searches, like Obsidian.
- `#` in the search box turns into a tag only when a tag is picked from its list; otherwise it stays searchable text.
