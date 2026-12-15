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

## Contributing, and AI assistants

All live code is in [`obsidian-plugin/`](obsidian-plugin/) (TypeScript). Read [CLAUDE.md](CLAUDE.md) first: it has the rules, commands, code map and design documents. Current status is in [docs/progress.md](docs/progress.md).

The Flutter app in `lib/`, `android/` and `windows/` is an old prototype and is no longer developed.

## Licence

[MIT](LICENSE). Forma is not affiliated with XMind or Microsoft; "XMind" and "OneNote" are used only to describe what Forma is like.
