<img src="docs/img/forma-logo.svg" alt="Forma logo" width="96" align="right">

# Forma

Forma is an Obsidian plugin for thinking and planning: mind maps, free-form notes in a Forma space, and the Daywheel day planner. It works on desktop and phone.

## Install (BRAT)

Forma is not in the Obsidian community list yet. Install it with [BRAT](https://github.com/TfTHacker/obsidian42-brat), which follows GitHub releases:

1. In Obsidian, open **Settings → Community plugins**, turn off Restricted mode, and install **BRAT**. Enable it.
2. Open **Settings → BRAT → Add Beta plugin**.
3. Paste `wander-yd/forma-new` and choose **Add Plugin**.
4. Enable **Forma** under **Community plugins**.

BRAT checks for new releases on its own. Each release is published on the [Releases page](https://github.com/wander-yd/forma-new/releases).

## What it does

- **Mind maps.** Nodes, branches, folding, drag and drop, and box select, with the same feel as XMind. New maps are saved as `.forma` files. `.xmind` files still open and are never overwritten.
- **Notes in a Forma space.** Double-click (or double-tap) empty space to make a note. Notes are Markdown, shown formatted. Paste can make one note, separate notes, or a mind map, and a note can be turned into a map and back.
- **Daywheel.** A 24-hour clock to plan your day, with hour rows and quarter goals.
- **Desktop and phone.** Every feature works on desktop and on a phone in portrait with touch. The phone is for capturing and viewing; the desktop is for big reorganising.

### Daywheel

<img src="docs/img/daywheel.png" alt="The Daywheel day planner on a phone" width="320">

### Mind map

![A small mind map and a note in a Forma space](docs/img/map.png)

## How it fits together

Read the picture from the top: you press something, Forma changes the open map, then draws it again and saves it.

```mermaid
flowchart TD
    you(["You: keyboard, mouse, touch"])

    subgraph app["Inside Obsidian"]
        shell["1 · Plugin shell"]
        subgraph mapscreen["Map screen: one file per job"]
            input["2 · Input<br/>gestures, keys, typing"]
            commands["3 · Commands<br/>menus, buttons, what you asked for"]
            draw["6 · Drawing<br/>Nodes, notes, boards, Sprint, bars"]
        end
        rules["4 · Rules<br/>edit, paste, layout, boards"]
        map[("5 · Open map<br/>tree of Nodes + undo")]
        save["7 · Saving"]
        wheel["8 · Daywheel<br/>day planner, its own tab"]
    end

    screen(["What you see"])
    vault[("9 · Your vault<br/>.forma files, attachments, day files")]

    you --> input
    input --> commands
    commands --> rules
    rules -- "changes" --> map
    map --> draw
    draw --> screen
    map <--> save
    save <--> vault
    shell -. "opens" .-> input
    shell -. "opens" .-> wheel
    wheel <--> vault
```

| Block | In plain words | Code (`obsidian-plugin/`) |
|---|---|---|
| **1 · Plugin shell** | The only part that knows it lives in Obsidian. It opens tabs and hands the rest what it needs: files, menus, notices. | `main.ts`, `src/view.ts`, `src/obsidian/` |
| **2 · Input** | Works out what you meant: a tap, a drag, a long press, a key, or typing in a Node or a note. | `src/space/gestures.ts`, `src/screen/keys.ts`, `src/space/editing.ts`, `src/note/pm/` |
| **3 · Commands** | A key, a button or a menu item becomes a request, such as "add a child" or "undo". An item that shows in several menus or bars is written once. It also remembers what is selected. | `src/viewhost.ts`, `src/menuitems.ts`, `src/screen/menus.ts`, `src/screen/commands.ts` |
| **4 · Rules** | Works out the result of a request and where things go. Much of it never touches the screen, so tests can check it quickly. | `src/edit.ts`, `src/paste.ts`, `src/layout.ts`, `src/note/`, `src/board/`, `src/sprint/` |
| **5 · Open map** | The file you have open, held in memory once, even if two tabs show it. Undo lives here. | `src/store/mapstore.ts`, `src/xmind.ts` |
| **6 · Drawing** | Turns the map into what you see in the Forma space, and shows the bars around it. | `src/space/render.ts`, `src/screen/objects.ts`, `src/screen/bars.ts`, `src/cards/`, `src/mapview/` |
| **7 · Saving** | Writes the file after the screen has been drawn. If sync changed the file elsewhere, it merges the two instead of overwriting. | `src/store/` |
| **8 · Daywheel** | The day planner. It has its own screen and its own files, one per day. | `src/planner/` |
| **9 · Your vault** | Your files. Pictures and videos go to your attachment folder, not inside the `.forma` file, so saving a map never rewrites a video. | `.forma`, attachments, `planner/YYYY-MM-DD.json` |

**The map screen** (`src/mapscreen.ts`) joins blocks 2, 3 and 6 for one open map. Each of its jobs is one file in `src/screen/`, such as menus, keys, bars, search, Hide Done, and the other files reached through doors.

Two ideas hold it together. **The data does not depend on the screen:** the map is a plain tree of Nodes, and boards and Sprints are other ways of showing those same Nodes. **Obsidian stays at the edge:** `src/boundaries.test.ts` fails the build when a part reaches where it should not, which is why a [web version](obsidian-plugin/web/) can use the same screen.

<details>
<summary>中文说明</summary>

从上往下看：你按一下，Forma 改动打开的图，重新画出来，然后存档。

1. **插件外壳**：唯一知道自己在 Obsidian 里的部分。开分页，把文件、菜单、提示交给其他部分。
2. **输入**：判断你的动作是点、拖、长按、按键，还是在 Node 或笔记里打字。
3. **指令**：按键、按钮、菜单都变成一个请求（例如「加子节点」「撤销」），也记住现在选了什么。同一个按钮出现在几个菜单里，也只写一次。
4. **规则**：算出改完的结果和东西摆在哪里。很多部分不碰画面，所以测试很快。
5. **打开的图**：内存里只有一份，两个分页看同一个文件也一样。撤销记录在这里。
6. **画面**：把图画成你在 Forma space 看到的样子，加上四周的工具栏。
7. **存档**：画面画完后才写文件。如果同步在别处改过文件，会合并，不会直接盖掉。
8. **Daywheel**：日计划，有自己的画面和每天一个文件。
9. **你的 vault**：图片和影片放在附件文件夹，不塞进 `.forma` 文件。

第 2、3、6 块合起来就是**地图画面**：菜单、按键、工具栏、搜索、Hide Done 等，每件事各有一个文件。

两个原则：资料不依赖画面（看板和 Sprint 只是同一批 Node 的另一种看法）；Obsidian 只在最外层，所以网页版可以用同一个画面。

</details>

## Network use

Forma works without a network. It connects in three cases:

- **Pasted web addresses**: it reads the page at that address for its title (Settings, on by default).
- **Share…** (off until you set it up): it sends an encrypted copy of one Forma space to a small server on **your own** Cloudflare account, only when you press **Create link** or **Update**. Opening the Share window, and Check, Refresh and Stop sharing in the settings, also ask that server. The server cannot read the copy; the key is in the link. How to set it up: [docs/share-setup.md](docs/share-setup.md) (Chinese).
- **Google Calendar** (off until you add a calendar in the settings): it reads the calendars you added from `calendar.google.com`, by the secret address of each, while a Daywheel or the settings are open. It only reads. The addresses are kept in Obsidian's secret storage and the events on the device, not in your vault.

## Contributing, and AI assistants

All live code is in [`obsidian-plugin/`](obsidian-plugin/) (TypeScript). Read [CLAUDE.md](CLAUDE.md) first: it has the rules, commands, code map and design documents. Current status is in [docs/progress.md](docs/progress.md).

The Flutter app in `lib/`, `android/` and `windows/` is an old prototype and is no longer developed.

## Licence

[MIT](LICENSE). Forma is not affiliated with XMind or Microsoft; "XMind" and "OneNote" are used only to describe what Forma is like.

Forma includes [ical.js](https://github.com/kewisch/ical.js) 2.2.1, unchanged, under the [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/); its source is at that address.
