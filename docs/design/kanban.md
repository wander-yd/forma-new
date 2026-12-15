# Forma Kanban board design

Dec 10, 2026 · @Andrew Low

**进度（12-13）**　PR 1 已在 0.3.39 发布。PR 2（#62）拆出[共用 ViewHost](view-host.md)。PR 3（#63，0.4.5）加入桌面 Board，沿用同一文件和撤销历史。手机、粘贴进列、Inbox、多选栏、WIP 上限与 Sprint 留待后续。

> **以仓库里这份文件为准。** Claude artifact 只是给 Andrew 看的副本，其他 AI 工具打不开，也可能比这里旧。

## Summary

The board is a second way of looking at the master map, not a new file. Every card is a topic in the same .forma file, so a change on the board shows in the map and the other way round, with one shared undo.

- **Columns** are status: Backlog, WIP, Done. A topic with no status sits in Backlog.
- **Lanes** are the area branches (the root's children, such as Health and Work), with an optional second level.
- **Cards** are the leaf topics under each area. A card's text is a note's text: the first line is the title, the rest is the description, kept exactly as typed or pasted.
- **Reuse.** Cards are edited with the note editor and drawn from the same note text. Menus are the same data lists and commands as the map's. Paste uses the same four paste modes and the paste chip. Turn into mind map and Back to note work on a card.
- **One view, two modes.** A Map | Board switch sits in the map view's header. Both modes share the open document, the selection, undo and saving.

This is design only. Building starts after the note work (paste options UI) is done, as 6 PRs listed at the end.

## Goals and non-goals

Goals for the first board:

- See every task of the master map on one screen, by area and status. This is the agenda backlog (the master board).
- Move a task to WIP or Done with one drag, on a mouse and on a phone.
- Capture straight onto the board: type a card, or paste text and get cards.
- Never lose a note's text. A card turned into a mind map and back gives the same text.
- Keep the file readable by older Forma builds: new fields are added, nothing is renamed.

Not in the first board:

- The sprint view (commit to a week, sprint goal, Sunday review). The data model leaves room for it, and it is the next design.
- Milestones, timeline and Daywheel links.
- Codes such as E1 and S3, and the Epic mark. Cards show their path by title until the fields work adds codes.
- Custom columns, more than three statuses, due dates, and boards shared with other people.
- Xmind compatibility. A .forma file only needs to open in Forma (decided 9 Dec).

## Data model

The board is computed from the tree each time it is drawn. Nothing is copied, so the map and the board cannot drift apart.

&#91;embedded content: map and board of one master map · 2 areas, 5 leaf topics\]

Book trial class is WIP in both places: dragging its card wrote the status onto the topic, and the map shows it as a hollow dot.

**The map has no Backlog, WIP or Done branches.** The map stays organised by area and project. Status is a tag on each topic, like a priority, so a task can sit under Gym plan and be WIP at the same time. Branches named Backlog, WIP and Done would pull every task out of its project.

What a drag on the board does to the map:

- **Drag a card to another column** (Buy shoes from Backlog to WIP): only the tag changes. On the map, Buy shoes stays under Gym plan and gets the WIP dot.
- **Drag a card to another lane** (Meal prep from Health to Work): the topic moves on the map, from under Health to under Work. This is the only drag that moves anything on the map.
- **Moving topics on the map** (drag Meal prep under Gym plan): the card stays in its column and its path chip changes to Gym plan.

| On the map | On the board | Rule |
| --- | --- | --- |
| Root topic | The board itself | One board per sheet. The master map is one sheet. |
| Root's children (area branches) | Lanes | In map order. A lane can show its own children as sub-lanes, two levels at most. |
| Leaf topic under an area | Card | A leaf is a topic with no children. Its column is its status. |
| Topic with children | Not a card | Its status rolls up: all children Done means Done, any child in WIP means WIP. Shown as the path chip on its cards. |
| Topic with no status | Card in Backlog | No field is written until the card is moved. |
| Floating topic or note box | Not on the board | Until you send it to the board, then it shows in the Inbox lane (open question 2). |
| Topic marked Hide from board | Not on the board | For reference topics, such as a list of gym exercises. |
| Title + note text | Card title + description | The first line is the title, the rest the note, exactly as the note box keeps it (src/note/model.ts). |

What a card shows, top to bottom:

1. A coloured stripe in the area's colour.
2. The title, in bold, wrapped.
3. Up to 3 lines of the description, with indents and list markers kept, then "…".
4. A footer: the path chip ("Gym plan", or "Workout › Gym plan" when deeper), a priority dot (P1 red, P2 orange, P3 blue), and later a pin for this week.

Card order inside a column is your order, kept as a rank on each card. A card that was never moved keeps its map order. Dragging between two cards gives it a rank between theirs, so only the moved card changes.

## Storage in .forma

Two new fields, formaTask on topics and formaBoard on the sheet, go into content.json, next to the formaNote and formaSrc fields Forma already writes. The forma.json version stays 1: the fields are only added, and every Forma build already keeps fields it does not know when it saves.

| Where | Field | Example | Notes |
| --- | --- | --- | --- |
| Topic | formaTask.status | "wip" | backlog, wip or done. Missing means backlog. |
| Topic | formaTask.rank | "a0V" | Order inside a column. A short text that sorts between two others, so a move rewrites one card only. |
| Topic | formaTask.done | "2026-12-10" | Set when a card enters Done, cleared when it leaves. Lets the board hide old Done cards. |
| Topic | formaTask.hidden | true | Hide from board. |
| Topic | formaTask.week | "2026-W50" | Reserved for the sprint view. ISO weeks start on Monday, which matches your week. |
| Topic | markers: priority-1 to priority-3 | P1 | The marker Xmind already uses, so priorities in imported .xmind files show up for free. |
| Sheet | formaBoard | lanes, sub-lanes on or off, WIP limit, folded lanes, last mode (map or board) | One per sheet, so reopening the file brings back the board as you left it. |

A plain .xmind file gets the same fields when edited on the board. Convert to .forma carries them over unchanged.

Saving goes through the same path as the map: one write of the whole file after each change, so the board needs no file code of its own.

## Reuse: note boxes, menus, paste and convert

Most of the board is code that already exists. What is new is the layout of lanes and columns, the card drag, and the few board commands.

| Already built | Where | How the board uses it |
| --- | --- | --- |
| Note text model | src/note/model.ts (noteText, setNoteText) | A card's text is a note's text. The card editor reads and writes it the same way, so nothing typed or pasted is tidied away. |
| Note editor | the note box's textarea in view.ts | Tap a card to edit it in place. Same keys as a note box: Enter makes a new line, Escape or a tap outside saves. |
| Note line wrapping | src/wrap.ts, mapview/notebox.ts | The card's 3-line description preview keeps indents the way a note box does. |
| Menus as data | viewmenu.ts, mapview/menus.ts, drawMenu | A new cardMenu() list, drawn by the same drawMenu for right-click and the phone's ⋮. |
| Commands and bus | viewhost.ts, core/bus.ts | New commands: status, priority, move to lane, hide from board, open in map. Old ones (cut, copy, paste, duplicate, delete, undo) work unchanged. |
| Note actions | src/note/actions.ts, convert.ts | Turn into mind map, Turn each paragraph into a topic and Back to note appear on cards (rules below). |
| Paste modes and chip | src/paste.ts, viewclipboard.ts, mapview/clipboard.ts | Paste into a column with the same four modes and the same "(Ctrl) ▾" chip. |
| Multi-select bar | mapview/toolbar.ts | Cut, Copy, Paste, Delete, ⋮, Done, exactly as on the map (XMind's behaviour, decided 10 Dec). |
| Undo | src/core/history.ts | Every board change is one step in the map's history. Undo on the board can undo a map edit and the other way round. |
| Save and file format | src/forma.ts | Unchanged. |

### Paste into a column

Paste goes to the column you last tapped, in the lane you tapped, below the selected card or at the bottom.

- **One note:** one card. First line is the title, the rest the description.
- **Separate notes:** one card per paragraph, in order.
- **Mind map:** the text becomes a branch under the lane, by the 9 Dec convert rule (headings are parents, paragraphs are topics, lists nest). Its leaves become cards in that column; the headings show as their path chip.
- **Plain text:** one card whose title is the whole text.

The chip and "Set as default paste" work as on the map, and the default is shared with the map.

### Turn into mind map on a card

A card with a description can split into cards.

- **Turn into mind map:** the card's text becomes a branch, by the same rule as a note. The card becomes a parent (no longer a card) and its leaves become cards in the same column, right where it was.
- **Turn each paragraph into a topic:** each paragraph becomes a card next to it.
- **Back to note** (from a card's path chip menu, or on the parent in the map): the parent and its cards fold back into one card with the exact original text, when nothing changed. Its status is the rolled-up status.

This needs no change to convert.ts: canTurnIntoMap already allows attached topics, and canTurnIntoNote already allows any topic with children. The board only places the result.

## Interactions

The board follows the same press rules as the map, so a hand that knows the map knows the board.

| Action | Mouse | Touch |
| --- | --- | --- |
| Select a card | Click | Tap |
| Edit a card | Double-click, or Enter | Tap a selected card |
| Move a card | Drag it | Hold 300 ms without moving more than 8 px, then drag (the map's long-press values) |
| Scroll the board | Wheel, or right-drag on blank space (as the map pans) | Swipe |
| Scroll while dragging | Near an edge, the board scrolls by itself | The same |
| Add to the selection | Ctrl or Shift + click | ⋮ › Multi-select, then tap cards |
| Card menu | Right-click | ⋮ on the bar for the selected card |
| Add a card | "+ Add card" under a column, or N | "+ Add card" |
| Paste | Ctrl+V, or right-click a column | Paste in the column's menu |
| Change status without dragging | Alt+← / Alt+→ | Card menu › Move to |

While you drag, a gap opens where the card will land, and the target column and lane are tinted. Dropping on a column header puts the card at the top of that column. Escape cancels a drag.

**Move to is always in the menu.** Trello users fall back to its "Move card" menu when touch drag fails on some phones (a Samsung update once broke dragging there, [Atlassian community](https://community.atlassian.com/t5/Trello-questions/Drag-and-drop-card-to-other-list-on-Android-app/qaq-p/1899147)). Move to lists the three columns and every lane.

**Moving to another lane moves the topic in the tree**, to the end of that lane's branch (or of the sub-lane it was dropped in). A short notice says "Moved to Work" with Undo. Moving within a lane never changes the tree.

### Card menu

In order, drawn from one list for right-click and ⋮:

1. Status ▸ Backlog, WIP, Done (current one ticked)
2. Priority ▸ P1, P2, P3, None
3. Move to ▸ the columns, then the lanes
4. Open in map (switches to Map with this topic selected and in view)
5. Cut, Copy, Paste, Duplicate, Delete
6. Turn into mind map, Turn each paragraph into a topic (when they apply), Copy as outline
7. Hide from board

### Phone layout

On a screen under 600 px wide, the board shows one column at a time, with tabs "Backlog 12 | WIP 3 | Done 5" at the top and the lanes as folding sections down the page. Drag a card onto a tab to change its status. On wider screens all three columns show side by side, with lanes as rows. An All columns button in the board's header switches the phone to the side-by-side layout (scroll sideways), and back. The choice is kept per device in the plugin's settings, not in the file, so the phone and the laptop each keep their own. (Open question 3.) The phone experience design, running in parallel, may change this; PR 4 follows whatever it decides.

### Map and board together

- The Map | Board switch sits in the view's header, and a command "Toggle board view" works from the command palette.
- The selection carries over: select a topic on the map, switch, and its card is selected and scrolled into view.
- On the map, a topic with a status gets a small badge: a hollow dot for WIP, a tick for Done. Its menu gets Status ▸ and Priority ▸ too, so you can triage while you braindump.

## Agenda backlog, week and review

This board is the master board you called the agenda backlog: every task in every area, in one place. The sprint view comes next and is the same board narrowed to one week, so it needs no new data.

- **Backlog column vs master board.** Backlog is only the not-started column. The whole board is the master board. The week's subset is the sprint.
- **Week starts Monday.** formaTask.week uses ISO weeks (2026-W50 is Mon 7 Dec to Sun 13 Dec), which start on Monday.
- **Done cards fade out.** Done shows cards finished this week. Older ones fold under "Show 14 older" at the column's foot, so Done never becomes a wall. Nothing is deleted.
- **Sunday evening review.** The sprint view's review will list this week's Done cards and offer Carry to next week, Back to backlog, or Drop for each unfinished committed card. The board itself only needs the done date, which it already writes.
- **WIP limit.** Optional, off by default. Set to 3 and the WIP header turns red at 4, the main rule of Personal Kanban.

What the sprint view adds later, on top of this board: a This week filter, a pin to commit a card (writes formaTask.week), the sprint goal line, and the review screen. None of it changes the board's code beyond a filter.

## How other boards do it

Forma's board is closest to Obsidian Bases Kanban: columns come from a field, and a drag writes that field. The difference is that Forma's cards are topics in one tree, not one file each.

| Board | Columns from | What a drag does | Taken for Forma |
| --- | --- | --- | --- |
| [Obsidian Bases Kanban](https://obsidian.md/help/bases/views/kanban) (Obsidian 1.14+) | Any property, via Group by | Writes the property in that note. Notes with no value sit in a None column. | Status as a field, and no status means the first column. |
| [Obsidian Kanban plugin](https://community.obsidian.md/plugins/kanban) | Headings in one Markdown file | Moves the line under another heading. Sub-swimlanes from H3 headings under an H2 lane. Right-click sets a priority badge. | Lanes with one sub-level, priority from the card menu. |
| Trello | Lists | Hold and drag on a phone; "Move card" in the card menu when dragging fails ([Atlassian community](https://community.atlassian.com/t5/Trello-questions/Drag-and-drop-card-to-other-list-on-Android-app/qaq-p/1899147)). | Move to always in the menu. |
| Tana, Workflowy (from the 9 Dec design doc) | A field on outline nodes | Changes the field; the outline stays the same. | The board as a view of the outline, never a copy. |

One thing none of them do, and Forma does: the same text box moves between note, mind map and card without losing a character.

## Confirmed choices

The owner confirmed all eight choices. The build plan below separates the desktop board from later work.

| # | Question | Recommended | Other option | Your answer |
| --- | --- | --- | --- | --- |
| 1 | Which topics are cards? | Every leaf under an area, with Hide from board for reference topics | Only topics you mark as tasks (not chosen: you chose every leaf, 10 Dec) | Confirmed |
| 2 | Do floating notes show on the board? | No, until you pick Send to board (chosen 10 Dec); then they wait in an Inbox lane, and dragging one into an area attaches it there | Every floating note shows in Inbox by itself | Confirmed |
| 3 | Phone layout | One column at a time with tabs, lanes as folding sections, plus an All columns switch (chosen 10 Dec) | Three narrow columns (about 130 px each on your phone) | Confirmed |
| 4 | Map and board | One view with a Map / Board switch (chosen 10 Dec) | Two tabs side by side, map and board of the same file | Confirmed |
| 5 | Dragging a card into another lane | Moves the topic to that area, with an Undo notice (chosen 10 Dec) | Not allowed by drag; only via Move to | Confirmed |
| 6 | Enter in the card editor | New line, the same as a note box (chosen 10 Dec) | Saves the card and starts the next one | Confirmed |
| 7 | Where priority is kept | The priority marker Xmind uses, so imported .xmind files keep theirs (chosen 10 Dec) | A Forma field | Confirmed |
| 8 | Old Done cards | Fold away after the week ends (Monday) (chosen 10 Dec) | Show the last 14 days | Confirmed |

## Build plan

Six PRs, one thread, after the paste options UI ships. Each starts with a plan and your go, writes failing tests first, needs green CI and a code review pass before the merge card, and ends in a BRAT release so you can test it on your phone. Version numbers are picked at release time.

| PR | What ships | You can test | Model, effort |
| --- | --- | --- | --- |
| 1. Task fields | src/board/model.ts: formaTask read and write, priority markers, rolled-up status, cards by lane and column, rank between two cards, ISO week. Status ▸ and Priority ▸ in the map menus, badges on topics. | Set a status on the map and see the badge | Sonnet 5.5, high |
| 2. Shared view host | Split MapHost into a ViewHost (document, selection, change, undo, bus) that both modes share, plus the map's own parts. No visible change; existing tests and smoke checks must stay green. | Nothing new, the map works as before | Opus 5.5, high (refactor) |
| 3. Board, mouse first | The Map / Board switch, lanes and columns, cards with stripe, title, preview and chips, select, edit with the note editor, + Add card, card menu, mouse drag, Undo. Smoke test in Chromium. | The board on desktop | Sonnet 5.5, high |
| 4. Board on the phone | Hold-to-drag (300 ms, 8 px), scroll at edges, column tabs under 600 px, Move to. Smoke test with CDP touch, as smoke/map.mjs already does. | The board on your phone | Sonnet 5.5, high |
| 5. Paste and convert | Paste into a column (4 modes and the chip), Turn into mind map and per paragraph on a card, Back to note, Send to board and the Inbox lane. Round-trip tests: card to map and back gives the same text. | Paste a list into WIP | Sonnet 5.5, high |
| 6. Finishing | Multi-select bar on the board, Alt+arrow keys, WIP limit, folding old Done cards, board settings saved per sheet. | The whole board | Sonnet 5.5, medium |

After PR 6, the sprint view gets its own short design doc (week filter, commit pin, sprint goal, Sunday review).
