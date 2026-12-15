# Forma progress: now

One line per open piece of work. Finished work moves to [progress-history.md](progress-history.md) with its full notes. Before resuming anything, check recent commits, open PRs and [releases](https://github.com/wander-yd/forma-new/releases); a line here can be out of date. The owner tests releases through BRAT.

Whoever merges a PR edits only their own line here, in the same PR. When a piece of work is finished, cut its line and paste it (with any detail) into the history page.

**Old links:** the first 0.4.x history was made in an earlier private repository (`wander-yd/forma`). PR numbers up to #166 and links to that address, in the history and in some design documents, point there and do not open for anyone else. This repository starts at 0.4.32.

## Open work

| Area | State | Next |
|---|---|---|
| Free pictures and files | [Design](design/free-attachments.md) (PRs F1-F5); F1 free picture built (0.4.33); F5 crop on desktop built (PR open) | F2 drag into and out of note boxes, after go |
| Phone notes | [Design](design/phone-notes.md); P1-P6 built (note page, typing, touch tools, add files, quick capture editor, boards as a list) | P7-P8, see the design |
| Sprint box | [Design](design/sprint-module.md); S1-S3 and phone list done | S4 and the Daywheel link, after go |
| Kanban | In-place board shipped; [Note Box round trip](design/kanban-notebox-roundtrip.md) 6a, 6b and 6c (Split by line, checkboxes as Done) done | Check the design for what is left |
| Board jump and tick size (2026-12-15) | PR open, no release: a floating board keeps its top-left corner when a card is added, edited or ticked (before, only drags and display choices did); a subtask's tick has a 44 px touch area on touch screens | Merge, then the batch release |
| Internal links | [Design](design/internal-links.md); 8a and 8b built; second step (link to a line, backlinks) decided 2026-12-15 in the same doc | Code L1-L3, each after plan and go; also not done: link to another file shown as typed |
| Review follow-up (2026-12-15) | Findings N1-N9 from the review of mature apps; each needs plan and go | N1 lint in CI done (`npm run lint`, rules in `obsidian-plugin/lint/`; `no-dupe-else-if` on too), bug batch N2 (indent, lookbehind, view casts) done in 0.4.34; N6 done (the calculation list in `boundaries.test.ts` is computed, kept in `obsidian-plugin/calc-files.json`) |
| Note editor | [Design](design/note-editor.md); formatted editor, tables, links, paste HTML shipped | Remaining steps are in the design; phone typing is in Phone notes |
| Attachments | [Design](design/attachments.md); A0-A2 shipped (pictures, video, audio, PDF and file cards); A3-A5 not all shipped | Check the design before using them |
| Open check | A9: Forma-to-Forma copy on the owner's phone | Owner tries it |
| Safe saving and sync (Syncthing) | [Design](design/file-sync.md) (N3, rules FS1-FS16): one document per file for tabs and pop-outs, check disk before save, reload on outside change; owner chose merge when both devices changed a map | N4 (shared document), then N5, N5b, each after go |
| Year view | [Design](design/year-view.md) decided | Not started |
| Dates and planner views | [Design](design/planner-views.md): one date range per Node | Not started |

Later: map layout with the root in the centre, Todoist-style syntax, XMind import and export.
