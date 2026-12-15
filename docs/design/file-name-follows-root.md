# File name follows the central Node

Status: decided 2026-12-15. The owner chose A in §4 (follow while names match); the rest was decided by the design thread after reading the code. Design merged in #106. FN1 and FN2 are built (see progress); both change file saving, sync and the `.forma` format, so both need a merge card. How FN2 reads the names: §8.

> The repo copy is the source of truth. Related: [file-sync.md](file-sync.md) (Syncthing, `MapStore`, merge), [internal-links.md](internal-links.md) (links that name a file), [decisions.md](../decisions.md).

## 1. What the owner asked

"文件名自动跟着中心 Node 的标题走": when the central Node of a Forma space is renamed, the `.forma` file gets the same name, so the file list, the tab title and the search list show the map's real name instead of `Untitled 3`.

## 2. What the code does today (read 2026-12-15, `main` after #101)

- `main.ts` `newMindMap` makes `Untitled.forma` (`Untitled 1.forma`, … when taken) with a root called `Central Node` (`xmind.ts`). Nothing ever renames a file.
- The tab title is the file's base name (`view.ts` `getDisplayText`), so it already follows any rename.
- A root title is written to the document once, when its editor closes (`space/editing.ts`, `host.setTitle` only if the text changed). Typing does not change the document letter by letter.
- A vault rename is followed by the open document: `main.ts` sends `rename` to `MapStores.rename` (`store/registry.ts`), and `FileSaver` writes to whatever path the file has when the write runs.
- **Gap found:** the quick capture map setting (`captureMap` in `prefs.ts`, the master map) is a path that does **not** follow a rename. Renaming the master map by hand today makes quick capture show "(missing)" in settings. Any automatic rename would hit this every time.
- Links: inside one file links have no file name (`[[#^id|text]]`, `stripOwnFile`), so they never break. Links from Markdown notes name the file (`[[Plans/Trip.forma#^id|…]]`). Links from other Forma files also name it; when the file is gone, a click finds the id in every Forma file and mends the link (`space/links.ts` `openWiki`, `vault/linkfiles.ts` `locate`). Until clicked, hover shows no title and "Who links here" misses it.
- Sync merge versions (`obsidian/versions.ts`) are found by save id, so a rename does not lose them; only their pruning is grouped by path.

## 3. What other apps do

| App | Name and title | When the name changes |
|---|---|---|
| Obsidian (Markdown notes) | The file name **is** the note title (inline title) | When the title is confirmed (Enter, or clicking away), not per letter. Uses its own rename, which updates links in other notes when "Automatically update internal links" is on ([Obsidian help: links](https://obsidian.md/help/links)) |
| XMind | File name and central topic are separate | The name is asked for once, on the first save ([XMind: save a new file](https://xmind.com/user-guide/save-file-new)); renaming the central topic never renames the file |
| Notion, OneNote, Apple Notes | No files: the page title is the name everywhere | Immediately; there is no file to rename |
| Syncthing (what we must live with) | — | Has no "rename" message that the other device's Obsidian sees as a rename: the old name goes, the new name comes. A file deleted on one device and changed on the other is kept (as itself or as a conflict copy), never lost ([Syncthing: Understanding Synchronization](https://docs.syncthing.net/users/syncing)). Case-only renames clash on Windows and Android |

Forma takes Obsidian's behaviour: one name, changed when the title is confirmed, using Obsidian's own rename so Markdown links follow.

## 4. Which files follow (owner chose A, 2026-12-15)

Some maps already have a name he chose that differs from the central Node (for example a file `Master.forma` whose central Node is `Life`).

- **A (recommended): follow while they match.** A file follows when its name is `Untitled…` or equals the central Node's name. Renaming the file by hand to something else stops it following (that file keeps his name); renaming it back to the Node's name, or the command *Name file after central Node*, starts it again. Nothing he named by hand is ever changed.
- **B: always follow.** Every `.forma` file takes the central Node's name the next time that Node is edited, including files he named by hand.
- **C: both ways.** Like A, and renaming the file also renames the central Node. Not recommended: a rename that arrives from the other device through Syncthing would change the map there too and start an edit war between devices.

**Decided: A.** A file follows only while its name is `Untitled…` or matches the central Node; a name he typed is never changed.

## 5. Rules

Each rule has a number; tests name it (`FN3: ...`).

**When**

- **FN1** The file is renamed after a change of the central Node's title **made on this device** (typed, pasted, undone or redone here), once the save that carries the new title has been written. Never per letter (the title is written once when its editor closes, §2).
- **FN2** A title that arrives from outside (another device through Syncthing, a reload, a sync merge) never renames the file here. The device that changed the title renames; the rename reaches the other device as a file event. If both devices renamed, two names race (FN11).
- **FN3** The rename is a step in the map's save queue (`FileSaver`), after the write. A check, a save and a rename never run at the same time, so a write never goes to a path that is changing. Several title changes in a row (undo pressed five times) give one rename to the last name: the step reads the title when it runs.
- **FN4** No rename for: `.xmind` files (XMind's file; renaming it is not ours to do), conflict copies and read-only files (FS16), a file that cannot be read or whose saves are paused (FS10), and when the setting is off (FN13).

**The name**

- **FN5** The name comes from the central Node of the first sheet (`sheets[0].rootTopic`), as plain text (`plainTitle`: formatting marks, link brackets and line ids dropped, a link counts as its words), first line only. Pictures in the title are dropped. A title that is a table gives no name (no rename).
- **FN6** Characters that any of Windows, macOS, Android, Obsidian or a link cannot take are replaced by a space: `\ / : * ? " < > |`, `#`, `^`, `[`, `]`, and control characters. Then spaces are collapsed, and spaces and dots are trimmed from both ends (a leading dot hides the file from Obsidian; Windows drops trailing dots). Chinese, other scripts and emoji stay as they are. The name is put in NFC form (macOS and Syncthing then agree on it).
- **FN7** At most 60 characters (the same limit as link text), cut at the last space before 60 when there is one, with no "…". 60 Chinese characters are 180 bytes, well under the 255-byte limit of a file name on every system. The folder path is not shortened; a Windows path that is still too long makes the rename fail (FN12).
- **FN8** No rename when the cleaned name is empty, is `Central Node` (the default, untouched), or is a name Windows reserves (`CON`, `PRN`, `AUX`, `NUL`, `COM1`-`COM9`, `LPT1`-`LPT9`, any case).
- **FN9** Taken: when another file in the same folder already has the name, compared **ignoring case** (Windows and Android see `Trip` and `trip` as one file), the name gets ` 1`, ` 2`, … like `Untitled 1` today. A later title change looks again, so `Trip 1` becomes `Trip` once that name is free and the title is changed. The file stays in its folder.
- **FN10** A change only in letter case (`trip` → `Trip`) does not rename. Syncthing and case-insensitive systems clash on it (§3); the file keeps its old case until the words change.

**Sync and the old name coming back**

- **FN11** Each `.forma` file keeps its last 10 file names in `forma.json` (`names`, newest first; written on the next save after any rename, by Forma or by hand, so it is merged like the rest of `forma.json`). When a Forma file appears or is opened whose central Node has the **same id** as a file in the same folder, and whose name is in that file's `names`, it is the same map under its old name (Syncthing kept it because the other device changed it before the rename arrived, §3). It is handled exactly like a Syncthing conflict copy (FS12, FS13): merged into the renamed file, moved to the trash when the merge is clean, kept as a read-only conflict copy when it clashes. A `.sync-conflict-` copy of an old name counts the same. Both devices renamed to different names (each name lists the old one, neither lists the other): the file saved later wins the name, the other is merged into it the same way. A copy made on purpose (Obsidian's Make a copy) has the same root id but its name is in no `names` list, so it is left alone.
- **FN12** If the vault refuses the rename (path too long, the name was taken a moment ago, the file is gone), the map keeps its old name and saves as before; one notice says the file could not be renamed. No retry loop: the next title change tries again.

**Everything that names the file**

- **FN13** A setting "File name follows the central Node", on by default. Off: no automatic rename (`names` is still kept, so sync stays safe). The command *Name file after central Node* renames the current map once (and with choice A starts it following again).
- **FN14** The rename uses Obsidian's `fileManager.renameFile`, not `vault.rename`, so links in Markdown notes, canvas files and bookmarks follow when the person's "Automatically update internal links" is on. Open tabs follow on their own.
- **FN15** The quick capture map setting follows **every** rename of that file (by Forma or by hand); this also fixes the gap in §2.
- **FN16** A link in another Forma file that names a file that no longer exists is resolved through `names` before the id search: the Forma file that lists the old name is the target. Hover titles and "Who links here" then work without rewriting the other files (rewriting them would touch many files on every rename and make more sync traffic). A click still mends the link as today.
- **FN17** Undo: the rename itself is not an undo step. Undoing the title change is a title change on this device, so the file follows it back (FN1).

## 6. Blindspots checked

| Risk | What happens | Covered by |
|---|---|---|
| Phone has the map open while the desktop renames it | The phone's Obsidian sees the old file go and the new one come. Its open document stops saving on delete (today's `MapStores.deleted`), the tab may close. Edits the phone already saved make Syncthing keep the old file (§3) | FN11 merges it back; nothing lost |
| Both devices rename at once | Two files with the same map | FN11: later save wins the name, the other is merged |
| Master map renamed | Quick capture would lose its target | FN15 |
| Many daily notes link to the master map | Obsidian rewrites every linking note on a rename: many files sync, and a note being edited on the phone at that moment can give a Syncthing conflict copy of that note | Renames are rare (only on a confirmed title change, never per letter, never on files named by hand under A). Noted, not solved |
| "Automatically update internal links" is off | Markdown links keep the old name and break | Same as any rename in Obsidian; Forma's own links still work (FN16); the notice does not nag |
| Rename while a save is pending | A write could go to the old path | FN3 (same queue) and `FileSaver` reading the path when it writes |
| Name with `:` `?` `#` etc., Chinese, emoji, very long, empty | Invalid or broken file names | FN5-FN8 |
| Two maps with the same central Node in one folder | Name clash | FN9 (` 1`) |
| Case-only change | Syncthing case clash | FN10 |
| A title change from the other device | Double rename and a race | FN2 |
| Search across files, link index, versions | Keyed by path | They already follow vault rename events; versions are found by save id. FN2 implementation re-keys version pruning to the new path |
| `obsidian://` links or phone home-screen shortcuts that name the file | Break after a rename | Not covered (outside the vault); rare |

## 7. PR plan

| Step | What | Visible | Model |
|---|---|---|---|
| FN1 | `fileNameFor(title, taken)` (pure, in the calculate-only list, one test per rule FN5-FN10); rename step in `FileSaver` after the save (FN1-FN4, FN12); `names` in `forma.json` (FN11, recording only); setting and command (FN13); `fileManager.renameFile` (FN14); capture map follows renames (FN15). Failing tests first, smoke part "central Node renames the file (desktop)" | Yes. Merge card (file saving and `.forma` format) | Sonnet 5.5 high |
| FN2 | Old name coming back is merged (FN11, reusing N5b's `takeIn`); links through `names` (FN16). Tests in `store/conflicts.test.ts` and `vault/linkfiles` tests | Yes (sync). Merge card | Opus 5.5 high (sync and merge) |

Release FN1 and FN2 together: FN1 alone could leave two copies of a map after a rename race (nothing lost, but confusing).

## 8. How FN2 tells the map under an old name (built 2026-12-15)

- **Names written at the rename.** After any rename seen here (Forma's, or one by hand while the map is open) the file is written once more at once, so its `names` start with its own name. A folder move changes no name and writes nothing. The versions this device keeps follow the file to its new path.
- **Settled.** A file whose `names` start with its own file name is *settled*; only a settled file's other names count. A copy made on purpose (Obsidian's Make a copy, or a copy made by hand beside the original) carries the original's names, so on opening Forma looks for a file of the first name beside it with the same central Node: if there is one, the copy starts its own list on its next save (it never looks like the original renamed).
- **Old name (`store/filename.ts` `olderName`).** Two `.forma` files in one folder with the same central Node id: when the settled one lists the other's name among its old names and the other does not list it, the other is the map under an old name. It is merged in like a Syncthing conflict copy (FS12, FS13): clean → trash. Clash where this side was changed later → it stays (it holds the side that lost). Clash where the old-name file was changed later → its side is kept in the map, this map's own side goes into Forma's conflict copy, and the old-name file goes to the trash (everything in it is in the map now, so no third file is left). A Syncthing conflict copy of the old name counts by the name it is a copy of.
- **Both renamed (race).** Both settled, they share an old name and neither lists the other (or each lists the other): the file saved later keeps its name (`raceWinner`, a tie goes to the path first in order so both devices choose the same). The other is merged into it. The two central Node titles always differ, so this merge always clashes: the loser stays as it is (nothing lost).
- **When it is looked at.** When a renamed map is opened (the files of its old names beside it), and when a `.forma` file not open here appears or changes in the folder of an open map that was ever renamed. A file that is open here is never merged or trashed under the person looking at it.
- **Links (FN16).** A link that names a `.forma` file that is not there means the settled Forma file that lists that name; a folder in the link must match, else the linking file's folder is preferred; if two or more are left, none (a click still finds the place by its id, and prefers a file that had the linked name).

