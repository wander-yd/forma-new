# Note mark and hover preview on Nodes

Status: decided 2026-12-15 (owner chose A in section 6: the window can be typed in, built as NP4). NP1 (map Nodes) and NP2 (desktop hover window, read only) were built together (PR 125); NP1b (cards) and NP3 (phone) followed; NP4 (typing) built (see docs/decisions.md for its deviations). Small details follow the deviation rule. Replaces the 2026-12-15 choice "no note mark" (made with the note-to-map formatting work).

![A Node with a note mark, the hover window beside it, and a compact card with the same mark](note-preview/desktop.png)

## What and why

A Node can carry a note (text below its title, kept in XMind's note field). This happens when a note box is dropped onto a Node (its first line becomes the Node title, the rest its note), when a note is turned into a map and a table, picture or code block stays with the Node above it, and in files from XMind. Today such a Node looks exactly like a plain Node, so the owner cannot tell that more text is hidden there, and has no way to read it without turning it back into a note.

The owner asked (2026-12-15): a Node that holds a note gets a clear mark, and resting the mouse on it shows the whole note in a small window, like a magnifier.

## How other apps do it

| App | Mark | Preview |
|---|---|---|
| XMind | A small note icon after the topic text, inside the topic | A popup of the note; the note can be opened to edit ([XMind community](https://support.xmind.net/hc/de/community/posts/13262102362649-better-notes-links-attachments-menu), [Notes guide](https://xmind.com/user-guide/note-new)) |
| MindManager | A notes icon on the topic | Hovering the icon shows the note text ([MindManager community](https://community.mindmanager.com/topic/837-better-readable-text-display-when-hovering-over-the-notes-icon-of-a-topic)) |
| Obsidian Page preview | None (it is for links) | Hover over a link shows the page in a popover; in editing view Ctrl/Cmd must be held, and it can be required everywhere ([Obsidian help](https://obsidian.md/help/plugins/page-preview)). Users find it "too snappy" without a delay ([forum](https://forum.obsidian.md/t/preview-popover-too-snappy-often-in-my-way/13499/2)) |
| Notion | None on blocks | Link previews on hover; on a phone, a tap opens the page |

What Forma takes: the icon after the title (XMind, MindManager), a popover with the formatted text (Obsidian), a delay so it does not pop up while the mouse only passes by.

## The mark

- **Which Nodes:** every Node (root, branch, card, Sprint card, picture Node) whose note is not empty. A note box does not get it (its text is already in view). Nothing is written to the file: the mark is read from the note each time.
- **Look:** a small page icon (lines on a sheet, the same as the Obsidian "file-text" icon), 14 px, in the Node's text colour at about 70%, inside the Node after the title, centred on the first line. The Node is about 20 px wider. It is drawn at any zoom (it is part of the Node, not a badge).
- **Not in a corner:** the four corners already hold status, priority, Sprint pin and the 🔗 link count, and the fold button sits on the edge. The mark goes inside the Node so it never covers them.
- **While typing the title:** the mark stays, so the Node does not jump narrower when typing starts or ends.
- **Cards:** an in-place board card already shows its note's first lines when the Note field is on. The mark shows on a card only when its note is not shown (Compact cards, or Note switched off in Display), at the end of the title row. Sprint cards show no note text, so they always show the mark.
- **Tags and pictures:** tag chips and pictures go under the title as before; the mark stays on the title's first line.

## Add note (2026-12-31)

To comment on a Node the owner had to drag it out, turn it into a note, type, and drag it back: a Node with no note had no way to get one.

- **Add note** (right-click a Node, a lane or a card; phone ⋮ or card menu) types in the Node's note where it is: desktop in the same window as above, opened empty beside the Node; phone in the note page. **F4** does the same for the one selected Node (XMind's key); on a Node that has a note it is **Edit note**, the caret at the end.
- Nothing typed leaves nothing behind; typing is one undo step. The words go in XMind's note field, so the file format does not change.
- Not offered where a note would redraw the thing as something else or has no home: note boxes, a floating Node with nothing under it (it would become a note box), a Node drawn as the note it was made from, a Node that shows an `.md`, a page's title, boards and other boxes.

## The preview window (desktop)

- **When it opens:** the mouse rests on a Node with a note for 0.5 s, or on its mark for 0.2 s. On a board or Sprint card only the mark opens it (cards are small and are dragged often). Moving to another Node with a note while a window is open switches at once.
- **When it does not open:** a mouse button is down, a Node is dragged, a box selection is drawn, the Node's title or any note is being typed in, a menu or the backlinks list is open, or the pointer is a finger.
- **Where:** beside the Node on the side away from its parent (the side its children grow to), top edges level; it flips to the other side, or above or below, when the screen has no room. It never moves the map.
- **Size:** at least 240 px and at most 420 px wide, at most 360 px high (screen pixels, the same at every zoom, so a zoomed-out map gets a real magnifier). Longer notes scroll inside the window; the mouse wheel over it scrolls the window, not the map. A wide table scrolls sideways inside it.
- **What it shows:** the Node title as a heading, then the whole note drawn the same way as a note box (headings, lists, to-do boxes, highlights, cell colours, tables with their widths, pictures at their size shrunk to fit, video and file cards, links). It uses the same note drawing as note boxes, so the two never look different.
- **Inside the window:** text can be selected and copied; a link opens as it does from a note box (and the window closes); a to-do box shows but does not tick (read only).
- **When it closes:** the mouse leaves the Node and the window for 0.3 s (there is a gap to cross between them), Esc, a click anywhere else, a pan or zoom of the map, a key that changes the map, or the Node being deleted or moved.
- **Only one** window is open at a time.

## The phone (no hover)

Touch rules (2026-12-10): a tap selects first. So a tap on the mark of a Node that is not selected selects it, as a tap anywhere on it does. A tap on the mark of the selected Node opens the note page (the half sheet of [phone-notes.md](phone-notes.md)) showing that Node's title and note, read first; the ⋮ menu of the selected Node has **Show note** too. The mark gets a 44 px touch area only while its Node is selected, so it never steals taps meant for neighbours. Typing in the page works as for a note box (owner chose A, section 6).

## 6. The owner's choice (decided 2026-12-15: A)

**What does a click on the note mark do (desktop)?**

- **A (chosen): the window stays open and can be typed in.** The note editor of note boxes opens inside the window; Esc or a click outside saves; one undo step per edit, like a note box. Today a Node's note cannot be edited at all without turning it back into a note, so this closes that gap. The phone page can be typed in the same way.
- **B: the window only stays open (read only).** To change a Node's note you drag the Node to empty space (it becomes a note box), edit, and drag it back.

The owner chose A ("go a", 2026-12-15). NP1 to NP3 are read only; NP4 adds typing.

## Blindspot pass

- **Wider Nodes move the map once.** Nodes with notes become about 20 px wider after the update, so their children move right. Layout and the measured size (`space/measure.ts`) must include the mark, or the space drifts (the old drift bugs, [viewport-drift.md](viewport-drift.md)). Nothing is saved for it, so the file does not change. Needs a smoke check, as for tag chips.
- **Hover is everywhere.** A mouse crossing a map passes many Nodes. The 0.5 s rest and the "not while dragging or typing" rule keep the window out of the way; Obsidian users complain of previews that pop too fast.
- **Keys.** The window takes no focus while read only, so Delete, Ctrl+C, arrow keys and typing still act on the selected Node; Esc closes the window first, then does what it did before.
- **Other hovers.** Link words in a title keep their own hover text; the 🔗 count keeps its own list (clicking it closes the window); the fold button and picture handles are unchanged.
- **Speed.** The mark is one check per Node when the map is laid out. The window is built only when it opens, from the note drawing already used by note boxes, kept while the note text is the same, and removed on close; pictures load only then. It lives outside the map drawing, so it cannot change any Node's size.
- **Undo.** Opening and closing the window is no change and makes no undo step. (With choice A, each edit is one step, as in a note box.)
- **Touch laptops and pens.** A pen that hovers counts as a mouse; a finger never opens a hover window.
- **Safari.** The window is plain HTML over the map, not inside the SVG, so the WebKit foreignObject bug that note boxes work around does not apply.
- **Not in this work:** opening the window from search results that matched a note, a mark showing how long the note is, and a setting to turn hover off. Easy to add later if wanted.

## PRs

All are visible changes without any file format change, so they merge by themselves when CI is green and review is clean (owner rule 2026-12-15), and the release thread ships each one.

| PR | What | Model |
|---|---|---|
| NP1 | The note mark on map Nodes (measure and draw), on cards when the note is not shown, and on Sprint cards. Unit tests for which Nodes get it; smoke check that nothing drifts. | Sonnet high |
| NP2 | Desktop hover window, read only: delays, place and flip, size and scroll, close rules, same drawing as note boxes, links. Smoke part with a real mouse. | Sonnet high |
| NP3 | Phone: tap the mark of the selected Node, or ⋮ Show note, opens the note page with the Node's note, read only. Smoke part with CDP touch. | Sonnet high |
| NP4 | Click the mark keeps the window and opens the note editor in it; the phone page can be typed in for a Node's note. One undo step per edit. | Sonnet high |

## Code places (for the builder)

- Which topics count: `noteOf` in `src/note/model.ts`; a note box is `isNoteBox` there (no mark).
- Map: `src/space/measure.ts` (width with the mark), `src/space/render.ts` `box()` (draw it), corners used by `badge.ts` parts.
- Hover: `src/space/gestures.ts` already tracks the hovered note (`hoverId`) for note boxes; the window can follow the same pointer events.
- Note drawing to reuse: `src/mapview/noterender.ts` and `src/note/html.ts`.
- Cards: `src/cards/taskcard.ts` (note preview line, `fieldShown(display, 'note')`), `src/cards/sprintcard.ts`.
- Phone page: `src/mapview/notepage.ts` (opens note boxes today).
