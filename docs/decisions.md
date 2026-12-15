# Product decisions

Settled by the owner (Andrew Low). One line each, dated. Add a line when he decides something new; do not reopen these without his ask. Design details are in [design/](design/).

## Product and workflow

- 2026-12-09: One master map with area branches. The week starts Monday; review is Sunday evening. The agenda backlog is the master board.
- 2026-12-09: Build order: smart paste, then board view, then sprint view.
- 2026-12-09: Xmind compatibility is not required. Plan Xmind import and export for later. `.xmind` files still open and are never overwritten by a conversion.
- 2026-12-09: New maps are `.forma` (an Xmind-style zip plus `forma.json`). Convert to `.forma` writes a verified copy and leaves the original untouched.
- 2026-12-11: The product word is "Forma space" (not canvas or board). Keep UI words few; only add terms the UI needs.
- 2026-12-11: The logo is black and white blocks.

## Notes, paste and convert

- 2026-12-14: Table cell colour is stored in the note's Markdown text as a hidden marker at the start of the cell, `<!--bg:yellow-->`, by name (yellow, orange, red, pink, purple, blue, green, gray). Fill only; text colour later. Shading button remembers the last colour per device; right-click in a cell has the colours too. New rows and columns start with no colour. Copy out from the editor carries a solid colour as HTML; whole-note copy and pasting coloured tables come with note editor PR 4.
- 2026-12-14: Table column width and row height are stored in the note's Markdown text as hidden markers, like cell colour. A width is `<!--w:120-->` at the start of each header cell (one per column); a row's minimum height is `<!--h:48-->` at the start of its first cell, and the text can still make the row taller. Desktop drags a column's right border or a row's bottom border; double-click on a column border fits that column to its content, on a row border sets it to automatic; the table menu has Reset widths and heights. The phone shows sizes and does not edit them. A table with widths is not held to the 600 px cap, and the note box (also one with a width set by hand) grows to hold it.
- 2026-12-14: A table can be scaled as a whole, like Word's table resize handle: on desktop a small square appears at the table's bottom-right corner when the mouse is on it. Dragging left or right scales every column in proportion, dragging up or down scales every row in proportion (each row then gets its own minimum height), one undo step. The table menu has Fit to note width, which stretches the columns to the note's width, keeping their proportions.

- 2026-12-13: In a table cell, Tab and Shift+Tab change the current list item’s depth. Otherwise move to the next or previous cell, adding a row after the last cell. Only Node titles containing tables use formatted display. Ordinary Nodes keep their SVG appearance and size.

- 2026-12-14: A note becomes one map with one root, the same whether it is converted in place, pasted as a mind map, or copied as an outline, pasted and converted. A heading, or one short line (under about 60 characters) right before the list, is the root, and its closing ":" is dropped. A long sentence there is no name: it stays a node under "Central Node". Otherwise a note that starts with items at one level gets a root named "Central Node", and those items are its children. Back to note leaves a Central Node out of the text, unless the owner renamed it or gave it a note. Levels written 1. / 1.1 / 1.1.1 nest by their numbers (1.1, then 1.2, 1.3; "1.5 litres" is text).

- 2026-12-09: Turn into mind map: headings are parents; each paragraph is a topic (extra lines become its note); a list right after a paragraph nests under it; no leftover note box; Back to note restores exactly. "Turn into one topic" keeps a note whole.
- 2026-12-09: Back to note restores only the selected maps, in canvas order.
- 2026-12-10: Double-click or double-tap on empty space makes a new note. An empty new note is deleted without an undo step.
- 2026-12-10: Paste options: a "(Ctrl)" chip opens a "Paste Options" row (one note, separate notes, mind map, plain text, plus "Keep as copied" for Forma's own copies). "Set as Default Paste" is stored per device.
- 2026-12-11: Note storage is Markdown text, not HTML. Canvas shows it formatted; editing uses a ProseMirror editor.
- 2026-12-11: A table stays whole in the note of the topic above it, also when converting to a map.
- 2026-12-11: Desktop shows a small format bar when text is selected. Old notes with `**` and similar show formatted at once; the text is unchanged.
- 2026-12-15: The highlighter with its colours (and No colour) goes in that small bar beside selected words on desktop, not in a bar above the note (owner chose B). The phone keeps its format bar above the keyboard. See [design/highlight-colours.md](design/highlight-colours.md).
- 2026-12-15: Desktop also gets a format toolbar fixed at the top of the Forma space, like OneNote's Home ribbon, and keeps the small bar beside selected words too (owner chose both); both use the same buttons and highlight palette. See [design/top-toolbar.md](design/top-toolbar.md).
- 2026-12-15: The top format toolbar is always shown in a Forma space on desktop; its format buttons are greyed when nothing is being typed in a note box or card, and it can be folded (remembered per device) (owner chose A).
- 2026-12-15: Font, font size and text colour are not on the top toolbar for now; they get their own design later (owner chose A).
- 2026-12-15: A highlight pasted from OneNote or Word keeps its own colour, white included, stored as the colour itself (not changed to the nearest palette colour). Highlights picked in Forma use the 8 cell colours plus No colour. Text colour, font and size are still dropped on paste. See [design/highlight-colours.md](design/highlight-colours.md).
- 2026-12-11: Copy out to other apps keeps formatting (HTML and Markdown on the clipboard).
- 2026-12-11: Paste drops font, size and colour by default; a "keep source formatting" icon keeps colour and size.
- 2026-12-11: Internal links (jump to another note, topic or file, Obsidian `[[wikilink]]` style) come after the desktop editor.
- 2026-12-14: Internal links store the target's id, not its name: `[[#^id|text]]` in the same file, `[[File.forma#^id|text]]` to another file (Obsidian block-reference style). They point to note boxes and Nodes, here or in other Forma files, and to Obsidian notes. A link to one line inside a note comes later. See [design/internal-links.md](design/internal-links.md).
- 2026-12-14: Links are made like OneNote: Ctrl+K opens a link box (text to display, address, search Forma for a place), and right-click Copy link copies a link to a note box or Node.
- 2026-12-14: Clicking a link centres the target, zooms in to 100% only when zoomed out further, selects it and flashes it. Alt+← and a ← button go back (also on the phone).
- 2026-12-14: A link's text never changes when the target is renamed; hovering shows the current title. When a linked file was renamed or moved, the click finds the id in all Forma files and fixes the link.
- 2026-12-15: A link can point to one line inside a note (right-click Copy link to line; the line gets an Obsidian ` ^id` at its end, never shown). Clicking it centres that line and flashes it. See [design/internal-links.md](design/internal-links.md), second step.
- 2026-12-15: Backlinks: a note box, Node, card or line that other places link to always shows a small count (🔗2), Logseq style. On desktop, clicking it opens a small list beside it; on the phone the list is at the bottom of the note page and in the ⋮ menu.
- 2026-12-15: Search filters (option B in [design/search-filters-research.md](design/search-filters-research.md)): in the search box `#` picks a tag, `!1` `!2` `!3` picks a priority, and typing `wip`, `done` or `backlog` offers a status; a symbol becomes a chip only when picked, otherwise it stays text. Several tags = all; several priorities or statuses = either; `-` before a chip = not; a chip row (Tag, Priority, Status) does the same by tap on a phone. Full-width symbols are accepted. Not built yet.

## Selection and gestures

- 2026-12-10: Box select follows Xmind: long-press 300 ms / 8 px on blank then drag (touch), left-drag on blank (mouse). A topic is hit when it overlaps. Ctrl or Shift adds.
- 2026-12-10: With the multi-select bar open, tapping blank space does nothing; only Done closes it (Xmind behaviour). Tapping the last selected topic unselects it and the bar stays.

## Phone

- 2026-12-10: Phone is mainly for capture and viewing; desktop is for big reorganising. Portrait only.
- 2026-12-10: Quick capture stores topics in the master map (not separate files). Untagged capture goes to an Inbox branch.
- 2026-12-10: Tap selects a note first; a second tap edits. No edge resize on phone: a round handle at the right-middle shows when selected (44 px touch area).
- 2026-12-10: Portrait order: Outline view and Focus branch first, then search and jump.
- 2026-12-11: The new note editor replaces the old full-width phone edit panel plan.
- 2026-12-14: On the phone, the second tap on a note box opens its note page as a half sheet with the map still visible above (tap another note to switch); pull up for full screen; tapping the text to type makes it full screen. Read first, type on tap. See [design/phone-notes.md](design/phone-notes.md).
- 2026-12-14: On the phone, an in-place Kanban board and a Sprint box are drawn as one list grouped by status (WIP, Backlog, Done folded), with a tick box per card (tap: Done or back). Same list for both. Replaces the 2026-12-10 one-column-with-tabs idea, which was for the whole-file Board.
- 2026-12-14: Phone order: notes first (note page, phone editor, touch tools, attachments, capture: P1 to P5), then the board list (P6), then Jump to / Focus (P7) and Outline (P8). Replaces the 2026-12-10 order that put Outline and Focus first.

## Kanban board

- 2026-12-10: The board is a Map / Board switch of the same view and file, not a new file.
- 2026-12-10: Every leaf topic is a card. Floating notes appear only after "Send to board" (Inbox lane). Status is a tag, not branches.
- 2026-12-10: Dragging a card to another lane moves the topic on the map, with Undo.
- 2026-12-10: Phone shows one column at a time with tabs plus an "All columns" switch (a per-device setting).
- 2026-12-10: Enter makes a new line in a card. Priority uses Xmind priority markers 1 to 3. Done cards fold away on Monday.

- 2026-12-14: Reference is a Node marked as reference material (formaTask.kind = reference). It is not a card, not a lane, not counted, and neither is anything under it. Turning it back restores its status. A folded "Reference (n)" line shows it under the board, a lane or a card.
- 2026-12-14: A Node with child tasks has a manual status (formaTask.manual) set from the Status menu or by dragging its card to another column. Auto, the default, reads the status each direct child task shows. Back to Auto removes the manual status.
- 2026-12-14: Progress is the number of direct child tasks showing Done, out of all direct child tasks (Reference left out). No Progress when a Node has no tasks.
- 2026-12-14: On the map a Reference Node shows a small grey "Ref" mark; the Node takes no status badge.
- 2026-12-15 (deviation, small): a Node under a Reference Node can still be marked or unmarked Reference, and one marked on purpose keeps its "Ref" mark there. Unclear: the owner reported the mark and the Reference menu item vanishing after a multi-select that mixed Reference and plain Nodes; the cause was most likely Nodes marked earlier ending up under a Node marked later. Chose the smallest change: only the Ref mark and menu item are kept; status, Progress and boards still ignore anything under reference material.
- 2026-12-14: Kanban display options (answers, detail in [design/kanban-display-options.md](design/kanban-display-options.md)): the Node's board settings are stored on that Node (`formaKanban`); changing one is one undo step and saves at once; a Node that is a board stays a board after reopening the file (the phone cannot draw in-place boards yet). Next Level is removed; Auto and None remain.
- 2026-12-14: A Node can be promoted to a lane or shown as a card by hand (`formaTask.lane`), and only that Node changes. A child card can be dragged to another row, which moves the task in the tree (with Undo). Subtask cards show every level, with the parent name at the foot of the card.
- 2026-12-14: Hide Reference applies only to the in-place board. A Reference Node has no Turn into Kanban. Lane titles show a status dot, a Manual mark (back to Auto), and a right-click menu; the whole-file Board gets the same Reference fixes.
- 2026-12-14: In-place board lane style: Left column (default) or Top bar (a thin bar above each row with the lane name, Progress and a fold arrow; folding never changes the tree). Both styles show an empty cell as one thin row with its +, which opens under a card being carried, and cards are compact. The style is kept for the session only; where to save it is for 5b.
- 2026-12-14: A Node that loses all its child tasks (deleted, moved away or marked Reference) keeps the status it was showing as its own, and its manual status is removed. The card does not change column; undo restores it.
- 2026-12-14: In the in-place board a subtask's dot is a tick box: a click toggles Done and Backlog (one undo step). WIP stays in the Status menu. A subtask that has tasks of its own has no tick: its status comes from them.
- 2026-12-14: Note Box and Kanban convert into each other (text and Node tree), they are not two views of one tree. Back to note keeps what text cannot hold (status, Reference, manual status, order, ids) in an optional `formaKeep` field on the note. See [design/kanban-notebox-roundtrip.md](design/kanban-notebox-roundtrip.md).
- 2026-12-14: A status whose line can no longer be found after the note text was edited is never dropped: it stays with the note, and the board's title bar offers to bring it back as a card.
- 2026-12-14: A note that holds board data shows only a small Progress mark; a line's own status shows on the board. `- [ ]` and `- [x]` on lines that already have a box follow Done both ways. Paragraphs never become Reference by themselves.
- 2026-12-14: Split by line is a tick item in the board title's menu, not a second item in the Note Box menu. A board made from a note gets a Back to note button, stays a board after reopening, and Turn into Kanban is hidden on the phone until the phone board exists.

- 2026-12-14: 5b: folded lanes are saved in the file too (`formaKanban.folded`), so folding is an undo step. Opening a board is an undo step and saved (`formaKanban.open`). A phone ignores `open` and draws the map; the settings stay in the file. Dragging a lane title moves the lane Node among its siblings (one undo step).
- 2026-12-14: In-place board card display (detail in [design/kanban-card-display.md](design/kanban-card-display.md)): a Display panel chooses which fields a card shows (Subtasks, Note, Priority, Progress) and Normal or Compact cards; done subtasks fold into one "N done" line whose open or closed state is kept in the file; a card title is at most two lines with the whole text on hover; the "+" in every cell is always visible. Not built: Reference tag beside the title, lane progress bar, indent guide lines.
- 2026-12-14: The in-place board can be resized by dragging its bottom-right corner (width and height, saved in the file, lane column keeps its share; a double click is automatic size). The arrow and dot sit at the top left level with the first line of the text, and text is left aligned.
- 2026-12-14: Lanes has three values: Auto, All and None. All makes every Node directly under the board a lane (a Node with no tasks is an empty lane, no Direct tasks row). A new board starts as All; a board saved before keeps Auto. Show as card still beats All.

## Sprint

- 2026-12-14: A card enters a Sprint by a pin (Add to Sprint), not by priority. P1 only sorts and filters the cards you can add.
- 2026-12-14: Any Node can be pinned, at any level. The pin stays on that Node when it later gets child tasks; it then shows as one card with Progress.
- 2026-12-14: A Sprint is its own module: start one any time with a name, start and end dates (default Monday to Sunday) and cards added by pin. Filters (priority, area, status) only find cards to add, one at a time or all at once. See [design/sprint-view.md](design/sprint-view.md).
- 2026-12-14: Ending a Sprint is done by hand (End Sprint). Each unfinished card defaults to the next Sprint and can be changed to Backlog or kept in the old Sprint, card by card. Nothing rolls over by itself.
- 2026-12-14: The first Sprint version takes Nodes from the master map only (the Master map setting). Other Forma files come later; the design keeps room for them.
- 2026-12-14: Only one Sprint runs at a time. Add to Sprint adds to the current one; the next one can be made and filled ahead and starts when the current one ends.
- 2026-12-14: Each Sprint has an optional one-line goal, shown at the top and at End Sprint.
- 2026-12-14: No WIP limit, on the Sprint or the boards. This drops the optional WIP limit in the 2026-12-10 board design; the glossary keeps WIP Limit out of the UI.
- 2026-12-14: Sprint is built for desktop first; the phone view (current Sprint's cards, tap to tick done) follows right after. Planning and ending a Sprint stay on desktop.
- 2026-12-14: The Daywheel link (pick a card from the current Sprint into an hour or quarter) comes after the Sprint PRs, as its own step.
- 2026-12-14: Sprint is a box in the Forma space on the master map, not a full-screen tab (the tab goes). One box per Sprint: it can be moved and resized; Delete removes only the box; an ended Sprint's box folds into a record card and the next Sprint gets its own box beside it. See [design/sprint-module.md](design/sprint-module.md).
- 2026-12-14: A Sprint box gets a switch to show its cards in one row per area (main branch), like the in-place board's Left column, right after M1 (M1b).

## Attachments

- 2026-12-11: Files live in Obsidian's attachment folder; the note holds a `![[name]]` line.
- 2026-12-11: A single canvas image is a note holding only the image.
- 2026-12-11: A pasted or dropped file goes to the end of the selected note.
- 2026-12-11: Ask before copying a file above 50 MB.
- 2026-12-11: For `.xmind` maps, ask to Convert to `.forma` before adding attachments.
- 2026-12-11: Web and YouTube cards come later, after the core attachment work.
- 2026-12-14: Pictures side by side: picture lines next to each other flow in one row while the note box is wide enough, with the file unchanged (one `![[name|WxH]]` line per picture). A line of text or a blank line between them keeps them apart. Pictures are resized by dragging a handle (size stored in the line) and moved by cut and paste or drag between lines.
- 2026-12-14: A picture's size stays in its line, and the note box grows to hold a bigger picture (the same rule as a sized table), so pictures on Nodes and cards can follow the same rule. Free placement of pictures (a position per picture, like OneNote) is a later step; see [design/attachments.md](design/attachments.md).
- 2026-12-15: A picture or file dropped or pasted on empty space is a free picture placed straight on the Forma space, with no note box (replaces the 2026-12-11 line "A single canvas image is a note holding only the image"). Dropped on a note box, or pasted while one is selected, it still goes into that note. Existing note boxes holding only a picture stay as they are. See [design/free-attachments.md](design/free-attachments.md).
- 2026-12-15: A free picture dragged onto a Node becomes its child Node, which shows only the picture (the same as a picture line in a note turned into a map). Onto a board card, the same rule. Dragged back to empty space, it is a free picture again.
- 2026-12-15: A free picture's handles work like Canva's: dragging a corner resizes it (shape kept), dragging an edge crops it, without a crop mode. Cropping never changes the file; a double click on an edge restores the whole picture. Crop is desktop only; the phone has one round handle to resize. Pictures inside a note box keep their own handles.
- 2026-12-15: Several selected free pictures (or videos) resize together by one ratio (owner chose "same ratio", not "same width"): a box with four corner handles (one round handle on a phone) shows around them; dragging a corner scales every picture and the gaps between them, the opposite corner stays. See [free-attachments.md](design/free-attachments.md).
- 2026-12-15 (deviation, small): a Node shows a picture only when it is marked as a picture Node (`formaFile`, `attach/free.ts`). Two ways made a plain Node with a raw `![[…]]` title: Turn into one node on a note that is only a picture, and pasting a picture line under a Node. Unclear: should a Node title draw any embed? Chose the conservative option: keep the rule that only marked Nodes draw pictures, and mark the Node at those two places (`paste.ts` markPictures; Turn into one node on a picture-only note does Take out of note box). A note with words and a picture turned into one Node still shows the line as text.

## Dates and planner views

- 2026-12-14: A Node has one date range (start to end; the end is the deadline), no separate deadline. Every future planner view (week, Gantt, month, quarter, year) reads it; Sprint dates stay on the Sprint. See [design/planner-views.md](design/planner-views.md).
- 2026-12-14: The week planner, when built, is a "by day" layout of the Sprint box, not a separate box.

## Year view

- 2026-12-09: Option B (Year, Month, Day linked views), plus Option A as a switch in the first build. See [design/year-view.md](design/year-view.md).
## Words

- 2026-12-11: UI says Node, not topic; code and the .forma / .xmind format keep topic. No Category (branch is the category, Tag crosses branches). Group only as Group By. Epic, Story, Deliverable, WIP Limit and Checkpoint stay out of the UI. See [glossary.md](glossary.md).

## Board and Sprint tabs

- 2026-12-14: The full-screen Board and Sprint tabs are switched off for now (owner: dislikes tabs; may return later). Nothing is deleted. One flag, `TABS.enabled` in `obsidian-plugin/src/tabs.ts`, turns them back on. In-place Kanban boards and Sprint data keep working.

- 2026-12-14: The Sprint tab code is deleted (refactor R9); the Sprint box replaces it.
- 2026-12-15: The whole-file Board tab is deleted (owner): `board/view.ts`, `smoke/board.mjs`, the Board/Map mode switch, its commands and `src/tabs.ts`. In-place Kanban boards and all Kanban data in files are unchanged. To bring a full-screen Board back, it would be new work.

## Code architecture

- 2026-12-14: Refactor in small steps, not a rewrite (owner). Target layout and the PR order R0, R3, R7a, R4, R5, R9, R7b-e, R8, R10, R6 are in [design/code-architecture.md](design/code-architecture.md). One PR per step, behaviour unchanged, `view.ts` frozen to other threads during R7b-e.

## Kanban levels

- 2026-12-14: Kanban levels are told apart by one colour per lane running through lane, cell top edge, card left edge and subtask dots (option D, owner). Not shape (C), not a colour per level (A), not shadows (B).
- 2026-12-15: A Node title is drawn with its inline formatting (bold, italic, strike, underline, highlight, code, links) without the symbols, whichever way the Node was made, the same rules as a note box; a to-do line (`- [ ]` / `- [x]`) shows ☐ / ☑. The file keeps the text as typed. A title being typed shows its symbols. Headings show as branch levels.
- 2026-12-15: A Sprint card lists the tasks under its Node, open by default, as the board's card does: a tick on a task with no tasks of its own (Done, or back to Backlog, one undo step), the done ones folded into one "N done" line per list, an arrow where a task has tasks. On a phone the tasks are rows under the card, each with a tick; a tap on one never opens the card. Which fields show and the folded state follow the board's Display choices once the Sprint box has them (owner: the Sprint box gets what the board has).
- 2026-12-15: A branch (main branch, floating Node, board lane) keeps its colour with it: the palette index is saved on the Node as `formaColour`, written when the order around it first changes. Reordering lanes no longer recolours them. Deviations: a branch dropped where its index is taken shows the same colour as that neighbour (kept, not changed); a board's lanes and the map's branches may pin different indexes on the same Node when direct tasks sit between lanes (the pin made from the board wins). A copy or paste gets no colour of its own and takes the next unused; a cut keeps it. A stale colour on a Node moved deep into the tree is left (harmless, used again only if it becomes a branch).
- 2026-12-15: A Sprint box has the board's Display panel (the same drawing, `cards/displaypanel.ts`) with the choices its cards have: On cards (Subtasks, Priority, Progress), Cards (Normal or Compact) and Done subtasks (Fold or Show). They are kept in the box Node (`formaSprintBox.hidden`, `compact`, `showDone`, `doneOpen`; written only when different from the default, so an old box file reads as before), one undo step each, and apply on a phone's list too (Subtasks and Priority; a phone row is already one line and Progress is not on it); whether the "N done" line of a list is open is in the file as on the board. Not yet in the box: Subtasks as Cards, lane style and folding, note preview on a card, Reference choice (a Sprint leaves Reference out).
- 2026-12-15: Subtasks on a Sprint card work as on a board (desktop): Tab or right-click Add subtask on a card or subtask opens an empty editor over it (the board's card editor, shared); a click selects a subtask; a subtask dragged into a column leaves its card and goes right after it in the map (under the same Node; a main-branch card's subtask becomes a main branch, a floating card's floats just below it), pinned to the Sprint with the column's status (owner chose this over refusing the drop, 2026-12-15); a card or subtask rested on another card or subtask of the same box for about half a second lights it up with "Make subtask of …" and, let go, becomes its last subtask and loses its own pin. One undo step each. Not on a phone; no drag from a Sprint card to the map (its Node is on the map already).

## Saving and sync

- 2026-12-15: When the phone and the desktop both changed the same map before syncing (Syncthing), Forma merges them into one map: changes on different Nodes are both kept; the same thing changed on both sides takes the later file's value, and the other side's version stays in the conflict copy. Detail and rules FS1-FS16 in [design/file-sync.md](design/file-sync.md).
- 2026-12-15: A phone can crop a free picture: select it, ⋮ in the dark menu, Crop. The edge bars show with 44 px touch areas and a Done button until Done is pressed (a tap elsewhere ends it too); long-press still lifts the picture to move it. It uses the same stored crop as the desktop. The table menu gets Distribute columns evenly and Fit to content (a finger cannot drag a border).
- 2026-12-15: An in-place Kanban board and a Sprint box resize by dragging its right edge (width), bottom edge (height) or corner (both), always there, not only when hovering the corner; a double click on an edge is automatic width or height. A board's title bar (not its buttons) moves it like any Node (a Sprint box already moves by any part that is not a control). A floating board floats to where it is let go, a board in a branch leaves its branch on empty space, and the central Node's board stays put. Desktop mouse only: a phone draws boards and Sprint boxes as lists, with no edges.
- 2026-12-15: A subtask can be dragged out of its card on an in-place board: let go in a cell it becomes a card of that row (under the row's Node, status from the column, one undo step). Dragging a card onto another card makes it a subtask only after the pointer rests on the card's middle for about half a second, when the card lights up with "Make subtask of …" (owner chose this over lighting up at once, to avoid nesting by accident). Move to… in the card menu sets any parent exactly.

## Search

- 2026-12-15: Search finds a Node or note box by the words in its title, note, note text (table cells too) and the titles above it, and goes there like a link (centre, select, flash, Alt+← back). It is a list with the matching line shown; the map does not highlight every hit. First version searches the open Forma space only (all Forma files later); on a phone the search button always shows in the toolbar. See [design/search.md](design/search.md).

## Branch onto a card

- 2026-12-15: A map Node (with its whole branch) rested about 0.5 s on a card of an in-place board and let go becomes that card's last subtask; a Node already marked Reference stays Reference and shows in the card's "Reference (n)" (owner chose A). Reference keeps its meaning: the branch moves under the card, it is not a link (owner chose A). Switch afterwards with right-click Reference. Detail in [design/kanban-branch-to-card.md](design/kanban-branch-to-card.md).

## Tags

- 2026-12-15: Nodes and note boxes can have Tags (a trait across branches, such as "waiting"), kept in XMind's `labels` field. Each tag gets a soft colour from its name automatically. Tags show as chips under the title on the map and on board and Sprint cards. Several tags in a search filter mean all of them (AND). Quick capture adds a tag with `@word` (`#` still picks the branch). Detail and PRs T1-T4 in [design/tags.md](design/tags.md).

## Deviations

- 2026-12-15 (T1, tags core): small details the design left open; each took the conservative option. (1) A label written by XMind with spaces ("my label") is read as the tag `my-label`; the file keeps what it has until the tags of that Node change. (2) A label that is only digits ("2024") is not a tag (Obsidian's rule) and stays in `labels` untouched when tags are added or removed, like any value that is not a word. (3) A damaged `labels` (not a list) is left as it is when the tags are cleared or a tag is removed, and replaced only when a tag is added. (4) A Node with no title and no note stays out of the search list even with a tag (a row with no name cannot be shown). (5) In the sync merge `labels` is a set only when every version is a list of words (or absent); otherwise the usual rule and clash apply. (6) A comma, either width, splits typed words into several tags (`parseTags`); inside one name it becomes `-`.
- 2026-12-15 (H1): which pasted backgrounds are highlights. Unclear: Word also puts a background on words for shading, and web pages put white behind text. Chose the conservative option: `mso-highlight` (OneNote and Word) always counts with its colour, white too, and `none` is no highlight; a background alone counts with any colour only in OneNote's HTML (its head names OneNote); elsewhere white, grey and faint backgrounds are still not highlights. A Word or web yellow is now kept as `#ffff00`, not the theme's yellow.
- 2026-12-15: A pasted highlight colour (any colour, white too) is drawn as a see-through band like the palette colours, not solid, so text stays readable in a dark theme; copied out it is the solid original colour. Unclear: how the owner wanted it drawn. Chose the conservative option; white is not added to the ▾ palette.
- 2026-12-15: Ctrl+. in a table cell bullets every selected line (typed `• `, same as typing `- ` there). Unclear: should Ctrl+/ number cell lines too, and should a line with another marker keep it? Chose the conservative option: Ctrl+/ in a cell stays unchanged (no numbering), and a line with another marker is switched to the bullet rather than getting two markers. Logged for the owner; revisit if he wants numbering in cells.
- 2026-12-15: Ctrl+V of files copied in Snipping Tool, Explorer or Finder (a screen recording, a PDF) adds them on the Forma space (a video card, a file card). The map now lets the browser do the paste when the map has the keyboard, because only a paste event shows files on the clipboard (the clipboard read does not). Unclear: what Snipping Tool really puts on the clipboard (not testable in the cloud: only a standard file paste is covered by tests). Chose the conservative option: any non-picture file on the clipboard is added even when its name is also there as text; a picture still loses to text beside it (Word and web pages carry a picture of themselves). The Paste button and menu entry still read text and pictures only (a button press gives no paste event); use Ctrl+V for files.
- 2026-12-15: A note with two headings turned into a mind map showed one map. Unclear: the owner's recording shows only one map and not where the other went. Reproduced with the same text (a heading, a list, a second heading, a list): both maps were made, but the second map's spot overlapped the first, so placing the first moved it past the second, far below the screen. Chose the conservative fix: `placeClear` ignores the parts still waiting for their turn, so the parts stay in the note's order and the first stays at the note's spot. The fixed 160 spacing between parts and the rest of the conversion are unchanged.
- 2026-12-15 (group resize): unclear details of resizing several pictures together. Chose the conservative option each time: (1) positions scale with the sizes (the group grows as one, like Canva and PowerPoint), the opposite corner stays; (2) no group handles when the selection holds anything but free pictures or videos (a PDF card has a fixed size; pictures inside a note box or under a Node are placed by their parent); (3) no double press on a group handle (Reset size stays per picture, from the menu); (4) when one picture reaches its least or greatest width the whole group stops, so the ratio never differs; (5) one undo puts the sizes back and, as for every undo, selects the one Node the step was made on.
- 2026-12-15: A Sprint card with subtasks has a ▸/▾ at its top right (desktop; on a phone a 44 px button at the end of its row) that folds the whole list into one "N subtasks" line, or shows it again (the line opens it too; one undo step). Which cards are folded is kept in the box Node (`formaSprintBox.foldedCards`, a list of card ids; written only when something is folded, so an old file reads as before, and a Forma that does not know it keeps it). Nothing else changes: a task's own arrow is still this session only, and the "N done" line still works inside an open list. Deviations: (1) the thread was told the Kanban card fold is stored in the file; it is not (a board card's arrow is this session only, only "N done" is kept). Unclear: keep the Sprint fold session-only like the board's arrow, or in the file as the owner approved. Chose the file, as approved, and left the board's arrow as it is. (2) The folded line counts the card's direct subtasks, done ones included (conservative: the number you would count by eye when unfolded).
- 2026-12-15: Copying a Node that is only a picture puts the picture on the system clipboard (a PNG, cut to its crop) beside the `![[…]]` line as text. Unclear: what to do for several pictures copied together, for a picture-only note box, and for a Node whose title is only a picture. Chose the conservative option: only a copy of exactly one picture carries the picture (the clipboard takes one); a picture-only note box and a plain Node with only a picture count the same as a free picture; several pictures, or a mix, stay text only as before. A copy of a picture writes no HTML (a note box's formatted copy is left out for a picture-only one), so Forma's own paste, which reads the text, is never mistaken for outside text. The picture is made while the write is already asked for, so a browser that wants the write inside the click or key still allows it.
- 2026-12-15: A picture written among the words of a Node title (`text![[pic.png|300x90]]`) is drawn as a picture under the words when the Node is not being typed in. Unclear: should the picture sit in the same line as the words, and can it be resized there? Chose the conservative option: words and pictures are stacked in order (words, picture, words), a picture is no wider than the Node's wrap width (scaled down, never stored), and it has no handles (resize and crop stay for free pictures). Only image files count; a note or other file embed in a sentence stays text. The title text and note storage are unchanged.
