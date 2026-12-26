# Forma glossary

Status: Decided 2026-12-11, checked against the UI and code 2026-12-14. The words the UI uses, one line each. Add a word only when the UI or code needs it. `src/wording.test.ts` keeps "topic" out of UI text.

**Node, not topic.** The UI says **Node**. Code names, `RawTopic` and the `.forma` / `.xmind` format say **topic** (XMind's word). They mean the same thing.

## Space and views

| Word | Meaning |
|---|---|
| Forma space | The whole working area of a file: its Nodes, note boxes, Kanban boards and Sprint boxes. |
| Map | The default view: Nodes drawn as a mind map. Switch views from the right-click menu on blank space or the commands. |
| Board | A Node turned into a Kanban board, shown in place on the map. The older full-screen Board tab is deleted. |
| Gantt | A Node turned into a time chart, shown in place on the map: a row for each Node of the branch, a bar for its time, dragged to change it (desktop). Scales: Weeks, Months, Quarters. |
| Daywheel | The day planner. |
| Tasks | The tab that lists tasks from every Forma file; each row is the Node itself, not a copy. |
| Today | In Tasks: what is overdue, what is for today, and what is for any day this week. |
| Overdue | A task whose time is over and that is not Done. **Move to today** gives it today. |
| No time | In Tasks: what has no time and has a priority or is WIP. Also a Time filter: no time set. |
| Filter | A saved set of the search box's filters (tags, priority, status, time), listed in Tasks. |
| Master map | The main map that Quick capture, Inbox and Sprints use. |
| Inbox | The branch Quick capture adds to when no `#` branch is given. |

## Nodes and notes

| Word | Meaning |
|---|---|
| Node | One point in a mind map (code: topic). The top one is the Central Node. |
| Note box | A note standing on the Forma space, with no parent. Its text is Markdown. The UI calls it "Note". |
| Floating node | A Node with no parent, placed freely (code: floating topic). |
| Back to note | Turns a Node or board made from a note back into that note. |
| Turn into mind map / Turn into Kanban / Turn into Gantt | Turns a note into a Node tree, or into a board; a Node into a board or a Gantt, and back. |
| Split by line | A choice in the right-click menu of a board made from a note: every line under a heading is its own card. Does not change the text. |
| Door | A Node that stands for another Forma file: its mark ↘N after the title opens that file in the same tab, and the path above the space leads back up (code: `formaDoor`). |
| Pitch | Shows a Forma space, or one Node, full screen and part by part, to look at only (on the desktop since 2026-12-26). Not "slides" or "presentation". |
| Share… | Makes a link that opens a copy of this space in any browser, to look at only. **Create link** and **Update** send the copy, **Stop sharing** ends the link. A shared space says **Shared** at the bottom left, with how many changes were not sent. Not "publish". |
| Setup code / Server lock | In Settings, Sharing: the code is the owner's key to everything shared, for his own devices only; the lock is what the server is told so that it knows him. |
| Link | Text that jumps to a note box, a Node, another Forma file or an Obsidian note. Made with Ctrl+K or Copy link. |
| Attachment | A picture, video, audio, PDF or file a note refers to. |

## Hierarchy

| Word | Meaning |
|---|---|
| Parent / Child | The Node directly above or below. Child Node is the default name for a new child. |
| Branch | A Node and everything under it. A branch of the master map is an area of life or work. |
| Fold / Unfold | Hide or show a Node's children. |
| Boundary | A frame with a name around things that belong together: it hugs neighbouring Nodes of a tree, and has its own size around note boxes, pictures, boards and whole trees. Not "Group" (decided 2026-12-23; round Nodes of a tree built, the free one not yet). |
| Connector | A line from one thing in the Forma space to another, with words on it if wanted; made with **Connect to…**. Only for looking: it changes no status, date or Gantt order. XMind and the file say "relationship". Not "line" (a line of a note) and not "link" (text that jumps). On desktop it is also pulled from the dot under the selected thing. |
| Summary | A bracket beside neighbouring Nodes with a Node that holds their conclusion; not a task (decided 2026-12-23, built). |
| Tag | A trait that crosses branches, such as "urgent". Not a category. |

## Kanban

| Word | Meaning |
|---|---|
| Lane | A row of a board: a Node whose children are the cards. Lanes is Auto, All or None; Make lane and Show as card change one Node. |
| Column | One status on a board: Backlog, WIP, Done. |
| Card | A Node shown in a cell of a board. |
| Status | Backlog, WIP or Done. Auto reads it from the child tasks; Manual is set by hand (Back to Auto clears it). |
| Subtask | A child task inside a card, shown as a dot (tick to mark Done). |
| Progress | Done child tasks out of all child tasks. Reference is left out. |
| Reference | A Node kept as material, not a card: no status, not counted. Shown with a grey "Ref" mark on the map. |
| Priority | 1 to 3 (P1 to P3), or No priority. |
| Display | The panel that chooses what a card shows (Subtasks, Note, Priority, Progress) and Normal or Compact. |

## Sprint

| Word | Meaning |
|---|---|
| Sprint | A planned stretch of work with a name, start and end dates (default Monday to Sunday) and cards. Shown as a box on the master map. |
| Add to Sprint | The pin that puts a Node in a Sprint. |
| End Sprint | Closes the current Sprint by hand; each unfinished card goes to the next Sprint, Backlog or stays. |
| Someday | What is not planned for a Sprint soon: the P3 Nodes, a folded group in Add cards (2026-12-24). |

## Select and organise

| Word | Meaning |
|---|---|
| Select | Pick one or more Nodes or note boxes (box select, Select All). It never groups them. |
| Group By | The only use of "group": how board cards are grouped. |

## Rules

- Keep the UI words few. No Category (a branch is the category; use Tag across branches). Epic, Story, Deliverable, WIP Limit, Checkpoint and Subtopic stay out of the UI.
- "Forma space" is the product word, not canvas or board.
- Titles saved in older maps (Central Topic, Main Topic, Subtopic) are never rewritten, and `.xmind` files are never overwritten.
