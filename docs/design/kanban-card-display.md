# Kanban card display (in-place board)

Status: built, PR open (2026-12-14). Desktop only, like the in-place board. Research: the owner's Kanban UI research (Jira, Linear, Trello, ClickUp, GitHub, Notion), now in the repo as [../research/kanban-ui-research.md](../research/kanban-ui-research.md). Follows [kanban-display-options.md](kanban-display-options.md) (5a, 5b); 5c (subtasks as cards) is still to do.

All new choices live in the board Node's `formaKanban` field next to `open`, `grouping`, `style`, `hideReference` and `folded`. Only non-default values are written, damaged values read as the default, a field this build does not know is kept, and every change is one undo step that saves at once.

## What was built

| Part | Behaviour | Stored |
|---|---|---|
| Display panel | A **Display** button in the board title opens three rows under it: *On cards* (Subtasks, Note, Priority, Progress: each a toggle, on by default), *Cards* (Normal / Compact), *Done subtasks* (Fold / Show). The panel being open is session only. | `hidden` (names switched off), `compact`, `showDone` |
| Compact | A one-line title, tighter padding, no subtask list, no note preview and no card-level Reference line. Progress and priority stay (they are the point of a compact card). | `compact` |
| Done subtasks fold | Done subtasks of a card (at every level) fold into one line **▸ N done**, under the ones still open. Click it to list them; click again to fold. With *Show* nothing folds. The line is kept per parent in the file, not in the browser: the research found Trello's hide-checked-items forgets its state, and its users complain. The line never hides how many are done. Ticking the last open subtask moves it into the line; undo brings it back. | `doneOpen` (ids of the parents whose line is open), `showDone` |
| Titles | A card title shows at most two lines (one when compact); the whole title is the hover text. | none |
| "+" | Every cell shows its "+" all the time (the research found one product's hover-only "+" being asked to be always visible). A smoke check pins it down. | none |
| Alignment | The arrow, the status dot and the title are one group at the top left: the arrow and dot sit level with the **first** line of a long title, a long title wraps beside them (never below), and only the badges (Progress, Manual, priority) move to the next line. Text is left aligned. Applies to cards, subtasks and lane titles. | none |
| Resize | A small square in the bottom-right corner of the board (shown when the mouse is on the board). Drag it to set the width and the height. The lane column keeps its share of the width; extra height goes to the rows, whose cells grow. Width is at least 420 px. A height at or below what the cards need is automatic again. Escape cancels, a double click on the square is automatic size. One undo step. The mouse keeps the drag when it leaves the window. | `width`, `height` (px at the map's own scale) |
| Lanes: Auto / All / None | **All** makes every Node under the board a lane (a Node with no tasks is an empty lane, and there is no Direct tasks row). Auto is as before. A **new** board starts as All; a board saved before this keeps Auto (the field is absent). Show as card still wins over All. | `grouping: 'all'` (Auto is the unwritten default) |

## Left out on purpose

Reference tag beside the title, a lane progress bar, indent guide lines on subtasks: the research found no precedent for them. Phone layout of the in-place board: not built (the phone draws the plain map).

## Decisions made while building (implementation, not asked)

- Fold state is per parent and stored in `formaKanban.doneOpen`; ids that no longer exist are ignored.
- Lane titles keep their own Progress whatever *Progress* on cards says: it is the lane's, not a card's.
- Compact also hides card-level Reference lines; the board and lane Reference lines follow *Hide Reference* as before.
- Closing a board whose Lanes is Auto writes `grouping: 'auto'` explicitly, so it does not reopen as a new board (All). Heights under 120 px in a file read as automatic.
- Make lane / Show as card follow the board's rule: under All, Make lane is the rule (nothing is written); only Show as card writes `formaTask.lane = false`.
