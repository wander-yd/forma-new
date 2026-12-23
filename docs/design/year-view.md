# Year view (Daywheel at year scale)

**Status (2026-12-11): decided, not started.**

**2026-12-23:** the levels are now five (Year, Quarter, Month, Week, Day), see [planner-levels.md](planner-levels.md). The wheel stays, next to columns, with a switch (section 4.1 there).

> The repo file is the official version. Mockup pictures and their editable source are in this folder (see Mockups below); the Claude artifact ([Forma year view: two options](https://claude.ai/artifact/1iNnN2nXodX2U8rTdrgaEu)) is only a reading copy.

- Modelled on the Daywheel. Planner code: `obsidian-plugin/src/planner` (`circle.ts`, `clock.ts`).
- Two options were mocked up: **A** one nested wheel (Days grid), **B** linked views Year, Month, Day (Months wheel).
- 2026-12-09, the owner chose B, then also wanted A in the first build to test both on the phone. So the Year view gets a **Months (B wheel) / Days (A grid) switch**, like the Daywheel's 12h/24h. Taps in either go to the Month strip, then to the Daywheel.
- Week rule: a Monday to Sunday week belongs to the month holding its Thursday (ISO), so months have 4 or 5 weeks. Shown in the mockup, not objected to.
- Week starts Monday; review is Sunday evening (project-wide decision).

## Mockups

Phone-size (390 x 844) mockups, drawn in the Daywheel style.

| Picture | What it shows |
|---|---|
| [year-view/a-nested.png](year-view/a-nested.png) | Option A: one nested wheel (Days grid) |
| [year-view/b1-year.png](year-view/b1-year.png) | Option B1: Year (quarters and months) |
| [year-view/b2-month.png](year-view/b2-month.png) | Option B2: Month (weeks and days) |
| [year-view/b3-day.png](year-view/b3-day.png) | Option B3: Day (the Daywheel as built) |

Editable source: [year-view/source/](year-view/source/) holds one `*.dc.html` file per board plus `canvas.json` (board positions). They are Claude design-canvas components and need that tool's `support.js` runtime to render in a browser, which is not copied here (it is large). Read them as HTML and inline styles, or re-create the boards from the pictures.
