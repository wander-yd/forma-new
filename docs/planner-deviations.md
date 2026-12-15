# Day Planner — deviation log (steps 4–6)

Decisions made on my own while building the Circle view, where the plan
(docs/architecture.md §10 and the agreed 6 steps) did not say or I changed it.

| # | What | Plan said | What I did / why |
|---|---|---|---|
| 1 | Drag across midnight | "drag-select several slots" | Range is always lo..hi of start and end hour; it never wraps past 00:00 (dragging 23→01 selects 01–23). Keeps "one day = one file". |
| 2 | Undo | Shares Core's Undo | Not in steps 1–6 (moved to the Grid/Undo step as agreed). Each edit saves at once; Clear asks nothing. |
| 3 | Deliverable check | "deliverable 检查" | One "Deliverable done" toggle per Checkpoint, plus a read-only list of the Quarter's 3 hours. No separate deliverable text: the Quarter's direction is the deliverable. |
| 4 | Energy | `energy`, scale not given | 1–5 or unset; tapping the chosen number again unsets it. |
| 5 | Storage folder | — | `planner/` at the vault root, not configurable yet. |
| 6 | JSON format | — | `{version: 1, hours, quarters, checkpoints}`, fixed field order; date only in the filename. Empty days create no file. |
| 7 | Unreadable day file | — | Shown empty with ⚠ and a notice; edits are not saved, so the file is never overwritten. |
| 8 | Now hand | Not specified | Drawn only across the ring (not from the centre) so it doesn't cover the date; updates every minute; only on today. |
| 9 | Category colours | Not specified | sleep blue, personal orange, routine grey, work green, relax pink. |
| 10 | Opening | Command + ribbon | Also reuses an existing planner tab instead of opening a second one. |
| 11 | Plugin | — | Planner ships inside the existing `xmind-trial` plugin (no new plugin id), so one install covers both. |
| 12 | Synced Vault | Push updates to both vaults | Pushed after the phone test passed. Old plugin files backed up to `backups/synced-plugin-2026-12-04/` (git-ignored). Tested only in Test 1; my test day file there was deleted afterwards. |

## Bugs found on the phone (fixed)

- **Checkpoint editor closed itself.** The editor opened on finger-up, then the
  same tap's click hit the modal backdrop and closed it. Quarter taps only
  worked because their popup happened to cover the finger. Fix: swallow the one
  click that follows (≤500 ms).
- JSON field order followed object creation order; now fixed.

## Tested on POCO M5 (Test 1 vault)

Open from the ribbon menu; drag 09→11 opens "09:00 – 12:00"; save Work/Planner;
Quarter direction shows on the arc (bottom half reads upright); Checkpoint with
energy 4 + done turns green; single-hour tap prefills and marks Done (✓);
Clear removes an hour; previous / next / Today keep the data; browsing empty
days writes no files; Chinese (pinyin) keyboard: Enter first commits the text,
second Enter saves.

Not tested: tablet, desktop mouse, a really unreadable file on the device,
two devices editing the same day (last write wins).

## Redesign to the 12-hour clock face (2026-12-04, after the concept image)

The first Circle was a 24h ring with a separate Quarter ring and 8 dots. It was
rebuilt to match the user's concept image.

| # | What | Decided / why |
|---|---|---|
| 13 | Layout | 12h face, 0 at top. **1 ring** = AM or PM half → 4 Checkpoints; **2 rings** = inner 00–11, outer 12–23 (swapped at the user's request) → 8 Checkpoints. User's rule. |
| 14 | Quarters | No Quarter ring: the 4 lines at 0/3/6/9 cut the face into Quarters. User's rule. |
| 15 | Quarter direction | Moved into the Checkpoint editor (top field). The Quarter's area is all hour slots, so it has no tap target of its own. Saving with only a direction writes no Checkpoint record. |
| 16 | Which Checkpoint a line opens | Tap the line where it crosses a ring → that ring's Checkpoint (2 rings: inner = AM, outer = PM). The end dot counts as the outer ring, so in 2 rings it opens the PM Checkpoint. |
| 17 | AM/PM default | Follows the clock; a hand-picked half lasts until the clock crosses noon/midnight, then it follows the clock again. Not saved. |
| 18 | Ring mode | Saved in the plugin's data (`data.json`), not in the day files. Default: 1 ring. |
| 19 | Drag | Stays inside one ring; moving into the other ring keeps the last hour. |
| 20 | Line colours | Grey = nothing set, tan = direction or checkpoint written, **blue** = deliverable done. Blue because green is the Work colour and a done line vanished between Work slots. |
| 21 | Slot text | Hour number in every slot (concept image); ✓ after done hours; on 1 ring the activity label is shown under the number. |
| 22 | Centre | "Daily Plan" + "AM · 00–12" / "PM · 12–24" / "24 hours"; the date stays in the top bar. |

Tested on the POCO M5 (Test 1): 1 ring picks PM at 18:00; AM/PM toggle;
drag 13→15 across the 3/15 line; Checkpoint with direction + done; 2 rings
look like the concept image; outer/inner line taps open 03:00 / 15:00, 9 → 09:00,
0 inner → 00:00 (Quarter 21–24); ring mode survives a plugin reload; X and
Escape close the editor. Test data deleted; pushed to Synced Vault.

## Colour-only redesign with Quarter buttons (2026-12-04)

The "direction" text and the faint default-colour tint were replaced after the
user found light + dark colours confusing.

| # | What | Decided / why |
|---|---|---|
| 23 | Hour data | An hour is only `{hour, category}`. Activity text and planned/done/skipped status removed for now (user). Day files are version 3; old `label`/`status` are ignored on read. |
| 24 | Colour order | Hour's own colour → the day's Quarter colour → the template → grey. Only solid colours, no tints (user). |
| 25 | Quarter buttons | A round button outside each Quarter at 1:30 / 4:30 / 7:30 / 10:30, labelled Q1–Q4, filled with the Quarter's colour (user). On 2 rings it is split: the half facing the centre = AM, the outer half = PM, matching the rings. |
| 26 | Quarter panel | 1 ring: one row of colours; picking one applies and closes. 2 rings: AM and PM rows; each pick applies at once and the panel stays open. Each row has None (grey that day) and, when changed, "Use template". Picking the template's own colour just removes the day's override. |
| 27 | Quarter overwrites hours | Picking a Quarter colour clears its hours' own colours so all 3 blocks take it (user: "直接改变里面block的颜色"). |
| 28 | Hour panel | Colours only; a pick applies and closes. "Same as Quarter (X)" appears when the hour has its own colour. An hour cannot be set to grey on its own while its Quarter has a colour. |
| 29 | Routine colour | Changed from grey to brown (#a07a52): grey now only means "nothing set". |
| 30 | Removed | The direction field, faint tint, "fill empty hours" button, inside Q labels, and the category choice in the Checkpoint panel. The Checkpoint now shows the Quarter's 3 hour colours (read-only) + done, energy, note. |

Tested on the POCO M5 (Test 1): template colours fill the rings solidly; the 4
split buttons show AM inside / PM outside correctly; Q2 panel set AM Relax and
PM None ("Today only"); hour 13 set to Work then "Same as Quarter" back to
orange; 1 ring Q4 panel has one row and closes after picking; Checkpoint shows
the three colours. Test data deleted; pushed to Synced Vault.

## Quarter Checkpoint on the line ends (2026-12-04)

| # | What | Decided / why |
|---|---|---|
| 31 | Button place | The Quarter button and the Checkpoint are one: the dot at the end of each 0/3/6/9 line became a round "Quarter Checkpoint" button for the Quarter that **ends** there (3 → Q1, 6 → Q2, 9 → Q3, 0 → Q4), like a sprint review (user). The corner buttons are gone and the lines are no longer tappable. The panel title names the Quarter and its hours so the offset is clear. |
| 32 | Panel | One section per half shown (1 ring: one, 2 rings: AM and PM). Each: colour for the day (+ None / Use template), Deliverable (one line), Done, and the 3 hours read-only (colour, category, activity). Everything saves as it changes; a deliverable typed and not yet left is saved when the panel closes. |
| 33 | Done mark | A blue rim on the button (on 2 rings, on that half only). |
| 34 | Removed | Energy and note (user). Day files are version 4; old note/energy are ignored. An empty, not-done checkpoint is not stored. |
| 35 | Activity back | Hours keep an optional activity text (user: activity ≠ category). Picking a colour saves it with the text; Enter saves when the hours already share a colour. The text is not drawn on the ring (only in the tooltip and the Quarter Checkpoint). |
| 36 | Canvas size | View box grew from 480 to 540 so the buttons and the 0/12… labels fit. |

Bugs found on the phone (fixed):
- Enter in the activity box saved and closed the panel, then the same Enter
  pressed the focused "next day" button, so the planner jumped a day. Enter is
  now used up by the input, and the date buttons drop focus after a click.
- Not a code bug, but worth knowing: deleting a day file while the planner is
  open does not clear the open view; its next save writes the old in-memory day
  back. (Happened with my test data on 12-04 in Test 1; that file now also has
  the user's own changes, so it was left alone.)

Tested on the POCO M5 (Test 1, on 12-05 so the user's 12-04 data stayed as is):
buttons at 3/6/9/0 labelled Q1–Q4 with AM inside / PM outside; Q1 panel with
both sections; deliverable "Ship" + Done saved and shown as a blue rim on the
AM half; 13:00 "Lunch" and 14:00 "Walk" saved with Enter and listed in the
panel; 1 ring shows one section ("PM Q2"). Test file deleted; pushed to Synced
Vault.

## Fewer words: colour bar (2026-12-04)

| # | What | Decided / why |
|---|---|---|
| 37 | Colour picker | Both panels use one continuous bar of the 5 category colours with no text; the current one has a white frame and ✓ (user). Tap applies (hour panel then closes). |
| 38 | Names | Long-press (450 ms) on touch shows the name above the segment and does not apply it; mouse hover shows it as a tooltip. Android's long-press menu is blocked on these. |
| 39 | Icons instead of text buttons | ↺ = "Same as Quarter" (hour) / "Use template" (Quarter); ⊘ = "None today" (Quarter). Names on long-press / hover. ↺ only shows when there is something to undo. |
| 40 | Hour panel | Activity input on top, no autofocus (the keyboard opens only when tapped), then the bar. |
| 41 | Quarter Checkpoint panel | Per half: title, the 3 hours as blocks (time + activity; long-press for the category), the bar, then deliverable + Done on one line. Template name is no longer written out; it is in the ↺ name. Both halves fit on the phone without scrolling. |

Tested on the POCO M5 (Test 1, day 12-05, then deleted): long-press "Work"
shows the name and applies nothing; tap Work saves and closes; ↺ appears and
clears it; Q1 checkpoint: AM Relax (↺ shown), PM ⊘ (grey, highlighted),
long-press on a grey block shows "None". Pushed to Synced Vault.

## Panels stay open; keyboard-style magnifier (2026-12-04)

42. Picking a colour no longer closes the hour panel: it saves at once and the ✓ moves. Close with ×, back or tapping outside.
43. Activity text and colour are now independent (`setLabel` / `setRange`): changing the colour, ↺ Same as Quarter, or setting the Quarter's colour keeps the activity. An hour record may have no own colour (`category: null`) but an activity.
44. Long-press on a colour (or icon, or a Quarter block) shows a large bubble above it in that colour with the name, like a phone keyboard. Sliding while held moves the bubble; letting go picks the colour under the finger (user's choice A). Blocks only show their name.
45. A fast drag that starts and leaves a colour before the long-press does nothing.

Tested on the POCO M5 (Test 1, day 12-05, then deleted): tap Work keeps the panel open with ✓; hold Personal → slide → release on Relax saves Relax, bubble showed "Relax"; activity "Gym" kept after changing to Work. Pushed to Synced Vault.

## No panels: dock under the ring (2026-12-04)

46. The hour and Quarter Checkpoint modals are gone. Tapping or dragging hours, or tapping a Q button, only selects (highlighted on the ring); the dock under the ring edits the selection. Tap the selection again, tap beside the ring, or × to deselect. The ring is never covered.
47. With nothing selected the dock shows the colour bar as a brush: pick a colour (framed), then tap or drag on the ring to paint — the paint previews while dragging and saves on release. Tap the colour again to stop.
48. Quarter dock: the three hour blocks are no longer repeated (they are visible on the ring). On 2 rings, AM and PM sections stack; the ring shrinks to fit.
49. Long-press on a ring block does nothing for now: kept free for drag-rearrange later.
50. On mobile the view leaves 104 px at the bottom for Obsidian's navigation bar.

Tested on the POCO M5 (Test 1, day 12-05, then deleted): tap 16 → dock "16:00", Relax saved, ring visible; brush Work + drag 12→14 saved three hours; PM Q1 dock; 2 rings Q1 dock shows AM + PM. Pushed to Synced Vault.

## Toolbar tools instead of panels (2026-12-04, after two clickable prototypes)

51. The dock and the floating-menu idea are gone. A toolbar next to the ring-mode toggle has three tools:
    colour (button shows the current colour; tap it again for the 5-colour palette, long-press = magnifier),
    ✎ text, and eraser. Default: colour, Work.
52. Colour tool: tap or drag hours to paint (preview while dragging, saved on release); tap a Quarter button to
    colour that Quarter (picking the template's colour = back to the template). Eraser: hours back to their
    Quarter colour; a Quarter back to the template. "None today" (grey Quarter) has no tool now.
53. ✎ tool: tap/drag hours → a text box at the bottom for the activity; tap a Quarter button → deliverable + ✓ done.
    × or tapping beside the ring closes it.
54. Quarter buttons on 2 rings are concentric like the rings: inner disc = AM, outer band = PM (was split left/right).
    Done = blue rim on that part.
55. Activities show on the ring: one ring = short text (6 chars) inside the slot, number moved outward;
    two rings = a small white dot.

Tested on the POCO M5 (Test 1, day 12-05, then deleted): drag 12→14 painted Work; inner disc of Q1 set AM Q1 to Work;
palette → Relax, tap 16; ✎ on 16 "Gym" (second Enter, after the pinyin keyboard commits) shows "Gym" in the slot;
✎ on Q2 PM "Ship v1" + ✓ → blue rim. Pushed to Synced Vault.

## Clock modes, toggles and the square (2026-12-05)

56. Three choices instead of one ring/half toggle: **○/□** (ring or square), **12h/24h**, **AM/PM ⇄ Sun/Night** split.
    Sun = 06–18 (6am at the bottom, noon at the top), Night = 18–06. 24h with Sun/Night: inner Sun, outer Night.
57. Tap the middle (ring centre, or the round button in the square) to flip the half: AM ⇄ PM or Sun ⇄ Night.
    On 12h it opens on the half holding now; a half picked by hand lasts until the clock reaches the next half.
58. Night is tonight: 18–23 from the day's file, 00–05 from the next day's file (numbered 24–29 while shown).
    A drag can cross midnight; each hour is saved to its own day's file. With Sun/Night the day starts at 06:00,
    so before 6am Today opens the previous day's night.
59. **#** shows the hour numbers (hidden by default). **Aa** shows activities (shown by default). Both are remembered.
    The small labels outside the ring (12, 3, 6, 9) always show.
60. 24h ring: each line has two Quarter dots, a small one between the rings (inner ring's Quarter) and one at the line
    end (outer ring's Quarter), replacing the concentric button.
61. Square: quarters in clock order (first three hours top-right, then clockwise), 3 rows top to bottom each.
    24h adds a column per quarter: the outer ring's hours away from the middle. Quarter buttons above the top quarters
    and below the bottom ones, one per column. Paint, write, erase and drag work as on the ring.
62. Toolbar buttons made narrower so all fit one row in portrait.

63. Phone on its side: the face fills the left, date bar + toolbar + text box on the right (about 3× bigger). Pushed to Synced Vault.

Tested on the POCO M5 (Test 1): split/centre flip; 24h Sun/Night drag 23→01 saved 23 to 12-05 and 00–01 to 12-06;
# and Aa on/off; 24h dots; square 12h and 24h with numbers. Test files deleted. Pushed to Synced Vault.

## Fewer buttons, undo / redo (2026-12-05)

64. Toolbar is now colour, ✎ text and ⚙ View. The View panel holds ○/□, 12h/24h, AM/PM–Sun/Night, # and Aa.
65. The eraser button is gone: the palette has a grey **Clear** swatch. Clearing an hour sends it back to the
    **template** colour: if its Quarter was painted for the day, that paint moves onto the Quarter's other hours
    first. Clearing a Quarter piece (Quarters view) sends the whole Quarter, its hours too, back to the template.
    Quarter dots on the Hours face are not painted any more: with the colour tool a dot just picks (outline + its
    three hours in the list), like a plain tap (user).
66. ↶ ↷ undo / redo in the date row, plus Ctrl+Z and Ctrl+Shift+Z / Ctrl+Y. Each paint, clear, Quarter colour or
    text edit is one step; a Night drag across midnight is one step over both days. History is per day and lasts
    while Obsidian is open (max 100 steps). Undoing a step puts back only the day(s) that step changed.

Tested on the POCO M5 (Test 1): paint 07 → saved; undo → file identical to before; redo → back; undo again.
View panel and Clear swatch shown. Pushed to Synced Vault.

## Tool off (2026-12-05)

67. Tapping the active tool again turns it off. Colour: 2nd tap opens the palette, 3rd closes it and turns off.
    With no tool, taps and drags on the face change nothing (centre still flips halves). Pushed to Synced Vault.

## Templates per weekday (2026-12-05)

68. Several named Quarter templates (Settings: add / rename / delete, 8 Quarters each). The old single template
    becomes "Default". Each weekday picks a template in Settings.
69. A day can pick another template from the menu next to the tools ("Default (Sat)" = its weekday's). Saved in
    the day file as `template` (the template's id). Painted hours and Quarters stay when a day switches; a
    deleted template falls back to the weekday's. Undoable. Night hours past midnight use the next day's template.

## Sun/Moon, dd/mm/yy, day list (2026-12-05)

70. Night is called Moon on screen; Sun/Moon Quarters are numbered by time (Sun Q1 = 06, Moon Q1 = 18).
71. Clock centre shows ☀️ / 🌙 on Sun / Moon (AM/PM keep text). Date row shows dd/mm/yy; files stay YYYY-MM-DD.
72. List under the clock: Rules (one fixed text in Settings), the day's note (saved as `note` in the day file),
    the 8 Quarters of the planner day labelled by their end hour with a done tick and the deliverable (tap = edit
    in the box below), and the next day's note.

## Quarter view (2026-12-05)

73. View panel: Hours / Quarters (saved). Quarter view: ring = 4 pieces per ring, square = 4 blocks per column,
    each in the Quarter's colour with Q1–Q4 and the deliverable (Aa); done = blue rim. Hours painted with their
    own colour show as thin stripes on the outer edge. No Q buttons; tapping a piece = the Quarter (colour /
    Clear back to template / pencil writes the deliverable). No hour drags in this view.
74. The list follows the view: Hours view = every hour on the face (colour box + activity, tap = write it, no
    tick); Quarter view = the Quarters with deliverable and done tick.

## Hour ticks (2026-12-05)

75. Each hour has its own done tick (`done: true` in the day file, written only when ticked; old files load as
    not done). Hours-view list rows have a checkbox; a ticked hour is hatched on the clock (Hours view) and on
    its list box. Separate from the Quarter tick: ticking all 3 hours does not tick the Quarter.
76. Done = dark diagonal hatching everywhere (was a blue rim).
77. Long-press to rearrange (both views). List: long-press a row and drag = insert and shift (everything between
    the old and new place moves one step; nothing is lost). Clock: long-press a piece/slot and drag onto another
    = swap. What moves: text, tick and the slot's own painted colour; the template colour stays with the time.
    In the Quarter view the hours inside a Quarter don't move. One undo step per drag.
78. List colour is on the row, not the number: the field is tinted (25%) with a solid left strip; the time is plain
    text that stays put while dragging. A done hour/Quarter hatches the field. The old coloured time box is kept
    behind `LIST_BOX` (off). Dragging keeps the lifted text under the finger while the list scrolls.
79. List rows are now the clock's solid colour (white text, white tick outline); the tint is kept behind
    `LIST_SOLID = false`. Settings → Categories: the five category slots can be renamed and recoloured from a
    10-colour palette (no free picker, no grey). Day files keep the slot ids, so renaming updates every day.
80. Rearranging moves the colour a slot shows (own, Quarter's or template's), saved as the new slot's own colour;
    replaces note 77's "template colour stays". Clock long-press lifts a copy of the piece (colour + text, slightly
    bigger, shadow) that follows the finger; its spot fades, the target is outlined; letting go off the clock cancels.
81. Category colours are Google Calendar's 11 event colours (kept with Google's colorId) so a future Calendar sync
    keeps each block's colour. They are drawn toned down (70% colour over the empty-slot grey) so the face is calm.
    Settings → Categories shows the softer one of each hue (Lavender, Flamingo, Banana, Sage, Graphite, plus the
    current pick); "More colours" shows all 11. Defaults: Sleep Lavender, Personal Flamingo, Routine Banana,
    Work Sage, Relax Graphite. Saved colours from the old 10-colour palette move to the nearest Google colour.
    "Nothing set" grey is darker (#38383c) (user).
82. The Quarters view shows each Quarter as its three hours' colours (the same colours the Hours view paints) instead
    of the Quarter's own colour with thin stripes; the Quarter dots on the Hours face and the Quarters list rows are
    split the same way. A Quarter whose hours match is drawn solid (user).
