# Search filters by tag, status and priority: research

Status: option B chosen by the owner on 2026-12-15 ("先跟現在這個方案") and built (T3 and F1 in one PR): chips for tag, priority and status in the search box (`src/search/chips.ts`, `src/mapview/searchbox.ts`), a Node with only tags is found by its tag names. Not built: a click on a tag or priority mark opening search, `!1` in quick capture (still an open question), the Sprint Add cards filter. Original note: owner said "dun do yet". Builds on [search.md](search.md) (built, S1-S4) and [tags.md](tags.md) (owner answered 2026-12-15: colours automatic, several tags = ALL, chips on the map, `@tag` in quick capture).

## What the owner wants

Search or filter by **status**, **tag** and **priority**, and a fast way to type tags. Look at Todoist and other apps first.

## What Forma has now

- **Status**: a Node field `formaTask` (`board/model.ts`): `backlog`, `wip`, `done`; Reference is a mark, not a status.
- **Priority**: XMind marker `priority-1..3` (`board/priority.ts`), 0 = none.
- **Tags** (designed, not built): XMind `labels`, no spaces, case-insensitive. In the search box `#` lists tags and a picked tag becomes a chip; unpicked `#word` stays plain text. Several tags = all (AND). Quick capture: `@tag`, because `#` already picks the branch there.
- **Search box** (`search/match.ts`): every typed word must be found (AND), any order; ranks hits; switch "This space / All Forma files". No filter of any kind yet. The Sprint Add cards bar already filters by priority, area and not done (`sprint/cards.ts`).
- Phone: the search list is the same box, full width, rows 44 px, soft keyboard. Typing symbols is slow on a phone, so every filter also needs a tap way.

## How other apps do it

| App | Tag | Priority | Status | Combine | Notes |
|---|---|---|---|---|---|
| [Todoist filters](https://todoist.com/help/articles/introduction-to-filters-V98wIH) | `%work` (`@work` still works) | `p1` `p2` `p3`, `p4` = none | by section or completed view, not a word in the filter | `&` and, `\|` or, `!` not, `( )`; `no labels`; `search: words` | Full query language, saved as a named filter. Power users love it, newcomers rarely use it. |
| [Todoist Quick Add](https://todoist.com/help/articles/introduction-to-filters-V98wIH) | `@` before, now `%`; `#` is the project | `p1`..`p3` typed in the sentence | – | – | A symbol per field. `p1` is a plain word that can also be real text. |
| [TickTick Quick Add](https://curtismchale.ca/2020/08/10/ticktick-quick-add-syntax) | `#tag` | `!` then level | – | – | `^list`, `*date`, `@user`: one symbol each. `#` is a tag there, the opposite of Forma capture. |
| [Things 3](https://culturedcode.com/things/support/articles/2803581/) | typed in a tag box, no symbol | – | lists (Today, Anytime) not a filter | clicking more tags = all (AND), no OR | Smallest model: chips in a filter bar, no syntax. |
| [Linear](https://linear.app/docs/filters) | Labels field | Priority field | Status field | each filter narrows; operators `is`, `is not`, `includes any/all/none`; Advanced = AND/OR groups | Typing a field or value name in the filter menu adds it. The filter is in the URL. "No label" is awkward (select all, then "does not include"). |
| [GitHub Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/filtering-projects) | `label:bug` | `priority:high` (any field) | `status:todo` | space = and; comma = or inside one field (`label:bug,docs`); `-` not; `no:label`; quotes for spaces | Small, learnable, same shape for every field. |
| [Obsidian search](https://obsidian.md/help/plugins/search) | `tag:#work` | – | `task-todo:` `task-done:` | space = and, `OR`, `-`, `( )`, regex | Does not read inside `.forma`. Forma users already know it. |
| [Obsidian Tasks](https://publish.obsidian.md/tasks/Quick+Reference) | `tags include #work`, `no tags` | `priority is above medium` | `done`, `not done` | AND, OR, NOT, XOR, nested `( )` | Readable English lines, long to type. |
| [Notion](https://developers.notion.com/reference/filter-data-source-entries) | multi-select "contains" | select | status property | And/Or groups of rows (menus, no syntax) | Menu-first; touch friendly but slow. |

Also checked: GitHub's own write-up of [nested queries and boolean operators](https://blog.github.com/developer-skills/application-development/github-issues-search-now-supports-nested-queries-and-boolean-operators-heres-how-we-rebuilt-it/) (the search moved to a parser with `AND`, `OR` and `( )` only after years of "space = and"). I found no useful Reddit or Stack Overflow thread that changes the picture; the search tool returned only the vendors' pages for those queries, so the "what users like" side below is the vendors' own guidance, not user polls. Treat it as unverified.

### What this says

1. Three families: **typed query language** (Todoist, Obsidian, Tasks), **field:value tokens** (GitHub, Linear's menu), **chips only** (Things, Notion, Trello).
2. Everyone makes **space = and** the default. OR is the extra: `|` (Todoist), `OR` (Obsidian), a comma inside one field (GitHub), a group menu (Linear, Notion).
3. A **symbol per field in quick entry** is common (TickTick `#` `!` `^`, Todoist `@`/`%` `p1`). The symbol that means a tag differs by app (`#` TickTick/Obsidian/Workflowy, `@`/`%` Todoist), so only Forma's own rules matter, and tags.md already settled them (`#` in search, `@` in capture).
4. Plain-word priority (`p1`) clashes with real text; symbol plus digit (`!1`) or a picked chip does not.
5. Nobody makes a phone type a query: phones get chips and menus.
6. "Not" and "none" (no tag, no priority) are asked for often, and are awkward in menu-only designs (Linear).

## Forma's constraints

- One search box on desktop and phone; the phone must reach every filter by tap.
- `#word` unpicked stays text (decided in tags.md); the same rule should hold for every symbol so a title like `C#` or `p1 review` is still found.
- Several tags = ALL (owner).
- Chinese users: a Chinese keyboard types `＃` `＠` `！` (full width). Accept both widths or the symbols silently fail.
- Words the UI does not need stay out (CLAUDE.md rule 9): no "query", "operator", "regex". Keep the UI words Node, Tag, Priority, Status.
- Status values shown are Backlog, WIP, Done (`STATUS_TITLES`); Reference is not a status.

## Options

### A. Chips only (Things, Notion)

A small filter row under the search box: **Tag ▾**, **Priority ▾**, **Status ▾**. Tap a row to add a chip; tap a chip to remove it. `#` in the box still lists tags (decided). No other typed symbols.

- Example: type `report`, tap Priority ▸ 1 ▸ Status ▸ WIP: shows "report" Nodes with priority 1 and status WIP.
- Good: simplest to build and to learn; perfect on a phone; no symbol clash.
- Bad: slow on desktop for people who live in the keyboard; no OR, no NOT; the row costs height on a phone.

### B. Typed tokens that become chips, plus the same chip row (recommended)

One shape for every field, like GitHub, but picked from a list like the decided `#` rule:

| Type | Lists | Chip | Meaning |
|---|---|---|---|
| `#` | tags starting with what follows | `#waiting` | has this tag |
| `!` | `1` `2` `3` (and `none`) | `!1` | priority is 1 (none = no priority) |
| (no symbol) `wip` `done` `backlog` | the three statuses | `WIP` | status is this |

Status symbol: to avoid a new symbol, write the status as a word with its picked chip: type `wip` (or `in progress`) and the list offers "Status: WIP" above the text hits; no symbol needed because the three words are rare in titles and the list is a choice, not a rule. Priority and tags use a symbol because `1` or a tag name would match too many titles.

Rules (same as `#` in tags.md): a token becomes a chip **only when picked**; otherwise it stays text. A chip and words together: all must match. Different fields = AND (priority 1 AND tag waiting). Several tags = ALL (owner). **Several values of one non-tag field = OR** (`!1` and `!2` chips = priority 1 or 2; `WIP` and `Done` chips = either), as GitHub's comma does, because one Node has one priority and one status, so "AND" would always find nothing. A **`-` before a chip** (or a tap on the chip ▸ "Not") means not: `-#waiting`, `-Done`. The chip row of option A is also there, so a phone never types a symbol. Click a tag chip on the map opens search with it (decided in tags.md); the same for the priority and status marks on a card (optional T-step).

- Examples:
  - `#waiting !1` → tag waiting and priority 1.
  - `#waiting #home` → both tags.
  - `!1 !2 report` → priority 1 or 2, with "report".
  - `-Done #waiting` → waiting, not done.
- Good: learnable in a minute, same shape for every field, nothing to learn on a phone, no new words, reuses the decided `#` rule and the picker; OR and NOT exist but stay out of the way.
- Bad: three small token rules to build and test (still far less than a parser); full-width symbols must be accepted; "or between tags" is still not possible (owner chose ALL).

### C. A real query language (Todoist, Obsidian Tasks)

Words: `#waiting & !1 | #home`, with `( )`, `&`, `|`, `!`.

- Good: the most power; saved searches could come later.
- Bad: the most to build (parser, errors, Chinese full-width symbols), the user must learn it, phones cannot use it well, `!` and `|` clash with plain text, and it breaks the rule that an unpicked symbol stays text. Todoist's own help page shows most users never leave the chip and project views. Not worth it for a mind map.

## Quick entry of tags

Already decided: `@tag` in quick capture (`#` is the branch). Add:

- `@` list shows the tags already used (the same list as the `#` list in search); a picked tag becomes a chip in the capture row, like the branch chip; unpicked `@word` stays text, like `#` today.
- Accept `＠` (full width).
- Optional later, same rule: `!1` `!2` `!3` sets priority in capture. Todoist and TickTick both have it; skip until the owner asks, since capture is for getting a thought in.
- Status is not typed in capture: a new capture is Backlog.
- Phone: the capture row gets a Tags button (44 px) with the same picker; typing `@` on a phone keyboard is awkward in some Chinese keyboards, so the button matters.

## Recommendation

**B.** It keeps the decided tag rules, adds priority and status with the smallest extra, works the same by tap on a phone (chip row) and by keyboard on a desktop, and leaves room for a full language later if wanted (C would only add `|` and `( )` on top).

Suggested steps, after the owner's go (each one concern; T3 in tags.md is the first):

1. T3 (already planned): `#` tag chips in search.
2. F1: chip row with Priority and Status, token `!`, the "wip / done / backlog" suggestion, OR inside a field, `-` not, full-width symbols. Calculation in `search/match.ts` with tests first; box in `mapview/searchbox.ts`; smoke on desktop and phone.
3. T4 (already planned): `@tag` in quick capture, then the Tags button on the phone.
4. Later, only if asked: click a priority or status mark to search for it; saved searches; the Sprint Add cards bar reuses the same filter code.

## Questions that change how he uses Forma (for the owner)

1. Option B (recommended), A, or C?
2. Is "priority 1 or 2" (OR inside one field) right, with tags still ALL?
3. Should `!1` also set priority in quick capture, or is capture only for words and tags?

## Deviations

- Reddit and Stack Overflow searches returned no usable user thread, only vendor pages; the design leans on the vendors' documentation. Conservative choice: no claim about what users "prefer" beyond what the docs show.
