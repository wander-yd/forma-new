// Daywheel Settings tab: rules line, category names and colours, the AM/PM vs Sun/Moon split, and the
// templates grouped into week plans (drag to reorder or move between plans).

import { parsePad, type PagePad } from '../space/pagepad';
import { App, Menu, Notice, Platform, Plugin, PluginSettingTab, Scope, Setting, setIcon } from 'obsidian';
import { drawKeySettings, obsidianKeys } from '../obsidian/keysettings';
import type { FormaKeys } from '../obsidian/keys';
import type { ShareDesk } from '../sharing/desk';
import { drawShareSettings } from '../sharing/settings';
import { calendarView, drawCalendarSettings } from '../calendar/settings';
import type { CalendarSource } from '../calendar/source';
import { plainDialogs } from '../ui/dialogs';
import { Brush, palette, paintBox } from './editors';
import { CATEGORY_COLOR, CATEGORY_NAME, CategoryStyle, emptyStroke, GOOGLE_COLOURS, PALETTE, SHORT_PALETTE, colourOf, shown } from './colours';
import { halfIcon } from './icons';
import { hh } from './svg';
import { mapFiles } from '../obsidian/capture';
import { Split } from './clock';
import { PlannerHost } from './app';
import { CATEGORIES, COMMIT_PHRASE, Category, EMPTY_TEMPLATE, NamedTemplate, Weeks, usableIn } from './model';

/** What the Settings tab needs from the plugin. */
export interface SettingsHost extends Pick<PlannerHost, 'plannerSplit' | 'plannerRules' | 'plannerDebug' | 'plannerPhrase' | 'plannerTemplates' | 'plannerFolder' | 'savePlanner'> {
  /** Quick capture's master map (vault path; '' = not picked yet), and saving it. */
  captureMap: string;
  saveCaptureMap(path: string): Promise<void>;
  /** Rename a Forma file after its central Node (FN13), and saving it. */
  fileFollowsRoot: boolean;
  saveFileFollowsRoot(on: boolean): Promise<void>;
  /** Write a search copy of every space for Obsidian's search (src/search/copies.ts), and saving it. */
  searchCopy: boolean;
  saveSearchCopy(on: boolean): Promise<void>;
  /** Pasted web addresses take the page's title. */
  linkTitles: boolean;
  saveLinkTitles(on: boolean): Promise<void>;
  /** A trial: a door to a page selects its first Node. */
  doorsIntoPage: boolean;
  saveDoorsIntoPage(on: boolean): Promise<void>;
  /** Extra space past a page's last item (this device only), and saving it. */
  pagePad: PagePad;
  savePagePad(pad: PagePad): void;
  /** The folder the phone syncs books with (this device only), and saving it. */
  booksFolder: string;
  saveBooksFolder(folder: string): void;
  /** Keys that work only in a Forma space (src/formakeys.ts). */
  keys: FormaKeys;
  /** Everything about shared spaces (src/sharing/desk.ts). */
  sharing: ShareDesk;
  /** The calendars of Google Calendar this device reads (src/calendar/source.ts). */
  calendars: CalendarSource;
  plannerWeeks: Weeks;
  savePlannerTemplates(ts: NamedTemplate[], weeks?: Weeks, folder?: string): Promise<void>;
  savePlannerCategory(c: Category, style: CategoryStyle): Promise<void>;
}

export class PlannerSettings extends PluginSettingTab {
  constructor(app: App, private plugin: Plugin & SettingsHost) { super(app, plugin); }

  /** Redraw if the settings page is showing (e.g. the split changed in the planner). */
  refresh(): void { if (this.containerEl.isShown()) this.display(); }

  /** "Keys in Forma": folded to the rows with a key, or every function. */
  private readonly keyView = { all: false };
  private keyRows: { stop(): void } | null = null;
  private shareRows: { stop(): void } | null = null;
  private calendarRows: { stop(): void } | null = null;
  private calendarView = calendarView();

  /** The settings close: a key being recorded stops being recorded. */
  hide(): void {
    this.keyRows?.stop();
    this.shareRows?.stop();
    this.calendarRows?.stop();
    this.calendarView = calendarView(); // (an address that was pasted and not added is forgotten)
    super.hide();
  }

  /** Which template has its Quarter editor open, if any. */
  private open: number | null = null;
  /** The Quarter editor's brush, like the clock's: a colour or the eraser; it stays picked. */
  private brush: Brush = CATEGORIES[0];
  /** Which category has its colours open, if any. */
  private openCat: Category | null = null;
  private openFolders = new Set<string>();
  private seenPlans = false; // the plan in use starts open
  /** True just after a drag, so the tap that ends it does nothing else. */
  private dragged = false;

  /**
   * Pressing the ⠿ handle lifts a template row; dragging shows where it lands:
   * before another row, or at the end of a plan card (closed ones too). Drop calls `drop(folder, beforeId)`.
   */
  private dragRow(row: HTMLElement, grip: HTMLElement, t: NamedTemplate, drop: (folder: string, before: string | null) => void): void {
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const doc = grip.ownerDocument; // the window the drag began in, for adding and removing the listeners
      let ghost: HTMLElement | null = null, target: { folder: string; before: string | null } | null = null;
      const marks = () => doc.querySelectorAll('.pl-drop-before, .pl-drop-into').forEach((m) => m.removeClass('pl-drop-before', 'pl-drop-into'));
      const noScroll = (ev: TouchEvent) => { if (ghost) ev.preventDefault(); };
      const timer = window.setTimeout(() => {
        ghost = row.cloneNode(true) as HTMLElement;
        ghost.addClass('pl-drag-ghost');
        ghost.style.width = `${row.offsetWidth}px`;
        doc.body.appendChild(ghost);
        row.addClass('is-lifted');
        move(e);
        navigator.vibrate?.(15);
      }, 0); // the handle lifts at once
      const move = (ev: PointerEvent) => {
        if (!ghost) return;
        ghost.style.left = `${ev.clientX - 20}px`;
        ghost.style.top = `${ev.clientY - 20}px`;
        marks();
        const under = doc.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
        const card = under?.closest<HTMLElement>('.pl-plan');
        if (!card) { target = null; return; }
        const r = under?.closest<HTMLElement>('.pl-trowt');
        const lower = r && ev.clientY > r.getBoundingClientRect().top + r.offsetHeight / 2;
        const next = lower ? r?.nextElementSibling?.closest<HTMLElement>('.pl-trowt') ?? null : r;
        target = { folder: card.dataset.plan ?? '', before: next && next !== row ? next.dataset.id ?? null : null };
        if (next && next !== row) next.addClass('pl-drop-before'); else card.addClass('pl-drop-into');
      };
      const end = () => {
        window.clearTimeout(timer);
        doc.removeEventListener('pointermove', move);
        doc.removeEventListener('pointerup', up);
        doc.removeEventListener('pointercancel', end);
        doc.removeEventListener('touchmove', noScroll);
        marks();
        row.removeClass('is-lifted');
        ghost?.remove();
        const was = ghost; ghost = null;
        return was;
      };
      const up = () => {
        const lifted = end();
        if (!lifted) return;
        this.dragged = true; window.setTimeout(() => (this.dragged = false), 50);
        if (target) drop(target.folder, target.before);
      };
      doc.addEventListener('pointermove', move);
      doc.addEventListener('pointerup', up);
      doc.addEventListener('pointercancel', end);
      doc.addEventListener('touchmove', noScroll, { passive: false });
    });
  }
  private moreCols = false; // Categories: all 11 Google colours, not just the short list

  display(): void {
    const el = this.containerEl;
    const scrollers = [el, el.parentElement].filter((x): x is HTMLElement => !!x).map((x) => [x, x.scrollTop] as const);
    window.requestAnimationFrame(() => { for (const [x, t] of scrollers) x.scrollTop = t; }); // redraw keeps the place
    el.empty();
    const p = this.plugin;
    const save = async (ts: NamedTemplate[], weeks = p.plannerWeeks, f = p.plannerFolder) => { await p.savePlannerTemplates(ts, weeks, f); this.display(); };

    // Quick capture: the master map it puts things in (src/obsidian/capture.ts).
    new Setting(el).setName('Quick capture').setHeading();
    const maps = mapFiles(this.app).map((f) => f.path);
    new Setting(el).setName('Master map').setDesc('Quick capture adds to this map: under the branch you pick with #, or in Inbox. Sprints live here too.')
      .addDropdown((d) => {
        d.addOption('', '(pick a map)');
        for (const m of maps) d.addOption(m, m);
        if (p.captureMap && !maps.includes(p.captureMap)) d.addOption(p.captureMap, `${p.captureMap} (missing)`);
        d.setValue(p.captureMap).onChange(async (v) => { await p.saveCaptureMap(v); });
      });
    new Setting(el).setName('Files').setHeading();
    new Setting(el).setName('File name follows the central Node')
      .setDesc('A Forma file that is untitled, or named like its central Node, is renamed when you change that Node. A name you chose yourself stays. The command "Name file after central Node" starts it for one file. A page always has its title as its file name, both ways, whatever this says.')
      .addToggle((t) => t.setValue(p.fileFollowsRoot).onChange(async (v) => { await p.saveFileFollowsRoot(v); }));
    new Setting(el).setName('Search copies')
      .setDesc('Every time a Forma file is saved, also write a read-only Markdown outline of it into the folder "Forma search copies", so Obsidian\'s search and tag pane find the words and tags inside it. A line there links back to the Node. Words changed in a copy are lost. Turning this off keeps the folder: delete it to remove the copies. The command "Rebuild all search copies" writes them all again.')
      .addToggle((t) => t.setValue(p.searchCopy).onChange(async (v) => { await p.saveSearchCopy(v); }));
    new Setting(el).setName('Links').setHeading();
    new Setting(el).setName('Show page titles for pasted links')
      .setDesc('A web address you paste becomes a link with the page\'s title. For this, Forma connects to that website. An address that names your own computer or local network is not asked. Ctrl+Z brings the address back.')
      .addToggle((t) => t.setValue(p.linkTitles).onChange(async (v) => { await p.saveLinkTitles(v); }));
    new Setting(el).setName('Pages').setHeading();
    new Setting(el).setName('Extra space past the last item')
      .setDesc('How much empty space a page keeps to its right and bottom. Small is about 1/8 of the view, Medium about 1/4, Large a whole view. Kept on this device, not in the file. A mind map is not affected.')
      .addDropdown((d) => d.addOption('small', 'Small').addOption('medium', 'Medium').addOption('large', 'Large')
        .setValue(p.pagePad).onChange((v) => { p.savePagePad(parsePad(v)); }));
    if (!Platform.isMobile) {
      new Setting(el).setName('Books').setHeading();
      new Setting(el).setName('Books folder')
        .setDesc('The folder your phone syncs your books with (it has the hidden folder .reading in it), for going on where the phone stopped. Forma writes how far you read here and your highlights into .reading too, in files of its own. Set it to that very folder, or highlights made here do not reach the phone; else it is needed only when a book you open is not in or under that folder. A full path on this computer, or a folder of the vault. Kept on this device.')
        .addText((t) => t.setValue(p.booksFolder).onChange((v) => { p.saveBooksFolder(v); }));
    }
    this.keyRows?.stop();
    this.keyRows = drawKeySettings(el, { Setting, Scope, keymap: this.app.keymap }, p.keys, () => obsidianKeys(this.app, this.plugin.manifest.id), this.keyView);
    this.shareRows?.stop();
    this.shareRows = drawShareSettings(el, { Setting, dialogs: plainDialogs(el.ownerDocument), notice: (message, ms) => { new Notice(message, ms); } }, p.sharing);
    this.calendarRows?.stop();
    this.calendarRows = drawCalendarSettings(el, { Setting, dialogs: plainDialogs(el.ownerDocument) }, p.calendars, this.calendarView);
    new Setting(el).setName('Trials').setHeading();
    new Setting(el).setName('Doors open inside the page')
      .setDesc('Following a door to a page selects the first mind map on it (else its first Node or note box) and brings it into view, instead of the page title. A mind map opens at its central Node as before. Off: as before.')
      .addToggle((t) => t.setValue(p.doorsIntoPage).onChange(async (v) => { await p.saveDoorsIntoPage(v); }));
    new Setting(el).setName('Daywheel').setHeading();

    new Setting(el).setName('Rules').setClass('pl-rules')
      .addTextArea((t) => t.setPlaceholder('e.g. max 1 big, 1 medium, 1 small task a day').setValue(p.plannerRules)
        .onChange(async (v) => { await p.savePlanner({ plannerRules: v }); }));

    new Setting(el).setName('Commitment phrase')
      .setDesc('Used in the hints of the Today, Next Day and Quarter lines, such as "Tomorrow I am committed to deliver…". Empty = the default.')
      .addText((t) => t.setPlaceholder(COMMIT_PHRASE).setValue(p.plannerPhrase ?? '')
        .onChange(async (v) => { await p.savePlanner({ plannerPhrase: v }); }));

    new Setting(el).setName('Debug readout').setDesc('Shows the activity panel and keyboard numbers on the Daywheel, for a screenshot.')
      .addToggle((t) => t.setValue(p.plannerDebug === true).onChange(async (v) => { await p.savePlanner({ plannerDebug: v }); }));

    new Setting(el).setName('Categories').setHeading();
    for (const c of CATEGORIES) {
      const row = el.createDiv({ cls: 'pl-crow' });
      const dot = row.createDiv({ cls: 'pl-tdot', attr: { 'aria-label': 'Colour' } });
      dot.style.background = colourOf(c);
      dot.toggleClass('is-open', this.openCat === c);
      dot.onclick = () => { this.openCat = this.openCat === c ? null : c; this.display(); };
      const name = row.createEl('input', { type: 'text', cls: 'pl-cname', value: CATEGORY_NAME[c], attr: { 'aria-label': 'Category name' } });
      name.onchange = () => {
        const v = name.value.trim();
        if (!v) { name.value = CATEGORY_NAME[c]; return; }
        void p.savePlannerCategory(c, { name: v, colour: CATEGORY_COLOR[c] });
      };
      if (this.openCat === c) {
        const pal = el.createDiv({ cls: 'pl-cpal' });
        const cols = this.moreCols ? PALETTE : PALETTE.filter((x) => SHORT_PALETTE.includes(x) || x === CATEGORY_COLOR[c]); // the current pick always shows
        for (const col of cols) {
          const sw = pal.createDiv({ attr: { 'aria-label': GOOGLE_COLOURS.find((g) => g.hex === col)?.name ?? col } });
          sw.style.background = shown(col);
          sw.toggleClass('is-active', col === CATEGORY_COLOR[c]);
          sw.onclick = async () => { this.openCat = null; await p.savePlannerCategory(c, { name: CATEGORY_NAME[c], colour: col }); this.display(); };
        }
        const more = pal.createEl('button', { cls: 'pl-cmore', text: this.moreCols ? 'Fewer colours' : 'More colours' });
        more.onclick = () => { this.moreCols = !this.moreCols; this.display(); };
      }
    }

    // heading with the split switch (same setting as the planner's View panel)
    const head = new Setting(el).setHeading(); // just the split switch
    const seg = head.controlEl.createDiv({ cls: 'pl-seg' });
    for (const [v, label] of [['ampm', 'AM / PM'], ['sunnight', 'Sun / Moon']] as [Split, string][]) {
      const b = seg.createDiv({ cls: 'pl-tday', attr: { 'aria-label': label } });
      if (v === 'sunnight') b.innerHTML = `${halfIcon('sun', 14)} / ${halfIcon('moon', 14)}`; else b.setText(label);
      b.toggleClass('is-active', p.plannerSplit === v);
      b.onclick = () => { if (p.plannerSplit !== v) void p.savePlanner({ plannerSplit: v }); };
    }

    if (!this.seenPlans) { this.seenPlans = true; this.openFolders.add(p.plannerFolder); }
    const ts = p.plannerTemplates;
    const plans = Object.keys(p.plannerWeeks);
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const sun = p.plannerSplit === 'sunnight';
    // quarters per ring of the mini clock and the Quarter editor: AM/PM, or Sun 06–18 / Moon 18–06
    const rings: [string, number[]][] = sun ? [['Sun', [2, 3, 4, 5]], ['Moon', [6, 7, 0, 1]]] : [['AM', [0, 1, 2, 3]], ['PM', [4, 5, 6, 7]]];
    const setT = (t: NamedTemplate, patch: Partial<NamedTemplate> | null, weeks = p.plannerWeeks) => {
      const out = patch === null ? ts.filter((x) => x !== t) : ts.map((x) => (x === t ? { ...x, ...patch } : x));
      return save(out.map((x) => (x.folder === undefined ? (({ folder: _, ...r }) => r)(x) : x)), weeks);
    };

    /** One template: ⠿ · name (edit in place) · mini clock (tap = edit Quarters) · 🗑; drag ⠿ to move it to another plan or place. */
    const row = (box: HTMLElement, t: NamedTemplate) => {
      const k = ts.indexOf(t);
      const r = box.createDiv({ cls: 'pl-trowt' });
      r.dataset.id = t.id;
      const grip = r.createDiv({ cls: 'pl-tgrip', attr: { 'aria-label': 'Drag to move' } });
      setIcon(grip, 'grip-vertical');
      const name = r.createEl('input', { type: 'text', cls: 'pl-tname', value: t.name, attr: { 'aria-label': 'Template name' } });
      name.onchange = () => { const v = name.value.trim(); if (!v) { name.value = t.name; return; } void setT(t, { name: v }); };
      const mini = r.createDiv({ cls: 'pl-tmini', attr: { 'aria-label': 'Edit Quarters' } });
      mini.innerHTML = miniClock(t, rings);
      mini.onclick = () => { if (this.dragged) return; this.open = this.open === k ? null : k; this.display(); };
      if (ts.length > 1) {
        const del = r.createDiv({ cls: 'clickable-icon', attr: { 'aria-label': 'Delete template' } });
        setIcon(del, 'trash-2');
        del.onclick = () => { this.open = null; void setT(t, null); };
      }
      this.dragRow(r, grip, t, (folder, before) => {
        const rest = ts.filter((x) => x !== t);
        const moved: NamedTemplate = (({ folder: _, ...x }) => (folder ? { ...x, folder } : x))(t);
        let at = before ? rest.findIndex((x) => x.id === before) : -1;
        if (at < 0) { const last = rest.map((x) => x.folder ?? '').lastIndexOf(folder); at = last < 0 ? rest.length : last + 1; }
        rest.splice(at, 0, moved);
        void save(rest);
      });
      if (this.open !== k) return;
      // Quarter editor: Q1–Q4 per ring, then the palette; tap a colour (or the eraser) = brush, tap a Q = paint it
      const ed = box.createDiv({ cls: 'pl-tedit' });
      for (const [label, idx] of rings) {
        const line = ed.createDiv({ cls: 'pl-trow' });
        const lab = line.createSpan({ cls: 'pl-tlabel', attr: { 'aria-label': label } });
        if (sun) lab.innerHTML = halfIcon(label === 'Sun' ? 'sun' : 'moon', 18); else lab.setText(label);
        for (const [n, i] of idx.entries()) {
          const dot = line.createDiv({ cls: 'pl-tdot', attr: { 'aria-label': `${label} Q${n + 1}, ${hh(i * 3)}–${hh(i * 3 + 3)}` } });
          dot.createSpan({ text: `Q${n + 1}` });
          paintBox(dot, colourOf(t.quarters[i]));
          dot.onclick = () => {
            const c = this.brush === 'clear' ? null : this.brush;
            if ((t.quarters[i] ?? null) === c) return;
            const qs = [...t.quarters]; qs[i] = c;
            void setT(t, { quarters: qs });
          };
        }
      }
      const pal = ed.createDiv({ cls: 'pl-tpal' });
      const drawPal = () => { pal.empty(); palette(pal, this.brush, (c) => { this.brush = c; drawPal(); }, setIcon); };
      drawPal();
    };

    /** A group of templates: a week plan (tap = use it) or Ungrouped. */
    const group = (plan: string | null) => {
      const mine = ts.filter((t) => (t.folder ?? null) === plan);
      const key = plan ?? '';
      const isOpen = this.openFolders.has(key);
      const card = el.createDiv({ cls: 'pl-plan' });
      card.dataset.plan = key;
      card.toggleClass('is-active', plan !== null && p.plannerFolder === plan);
      const top = card.createDiv({ cls: 'pl-plan-head' });
      if (plan !== null) top.createSpan({ cls: 'pl-plan-dot' }).toggleClass('is-on', p.plannerFolder === plan); // ◉ in use, ○ not
      if (plan !== null && isOpen) {
        const nm = top.createEl('input', { type: 'text', cls: 'pl-tname', value: plan, attr: { 'aria-label': 'Plan name' } });
        nm.onclick = (e) => e.stopPropagation();
        nm.onchange = () => {
          const v = nm.value.trim();
          if (!v || v === plan || plans.includes(v)) { nm.value = plan; return; }
          const weeks = Object.fromEntries(Object.entries(p.plannerWeeks).map(([f, w]) => [f === plan ? v : f, w]));
          this.openFolders.delete(plan); this.openFolders.add(v);
          void p.savePlannerTemplates(ts.map((t) => (t.folder === plan ? { ...t, folder: v } : t)), weeks, p.plannerFolder === plan ? v : p.plannerFolder).then(() => this.display());
        };
      } else top.createSpan({ cls: 'pl-plan-name', text: plan ?? 'Ungrouped' });
      if (!isOpen) top.createSpan({ cls: 'pl-plan-count', text: String(mine.length), attr: { 'aria-label': `${mine.length} templates` } });
      if (plan !== null && isOpen && plans.length > 1) {
        const more = top.createDiv({ cls: 'clickable-icon', attr: { 'aria-label': 'Plan options' } });
        setIcon(more, 'more-horizontal');
        more.onclick = (e) => {
          e.stopPropagation();
          const m = new Menu();
          m.addItem((i) => i.setTitle('Delete plan (templates go to Ungrouped)').setIcon('trash-2').onClick(() => {
            const { [plan]: _, ...weeks } = p.plannerWeeks;
            void save(ts.map((t) => (t.folder === plan ? (({ folder: _f, ...r }) => r)(t) : t)), weeks);
          }));
          m.showAtMouseEvent(e);
        };
      }
      const tw = top.createDiv({ cls: 'clickable-icon', attr: { 'aria-label': isOpen ? 'Close' : 'Open' } });
      setIcon(tw, isOpen ? 'chevron-down' : 'chevron-right');
      tw.onclick = (e) => { e.stopPropagation(); if (isOpen) this.openFolders.delete(key); else this.openFolders.add(key); this.display(); };
      top.onclick = () => { if (plan !== null && p.plannerFolder !== plan) void save(ts, p.plannerWeeks, plan); else tw.click(); };
      if (!isOpen) return;
      if (plan !== null) {
        const wd = p.plannerWeeks[plan];
        const ok = usableIn(ts, plan);
        const week = card.createDiv({ cls: 'pl-trow pl-tdays' });
        for (const d of [1, 2, 3, 4, 5, 6, 0]) {
          const chip = week.createDiv({ cls: 'pl-tday pl-twd' });
          chip.createDiv({ text: days[d] });
          chip.createDiv({ cls: 'pl-twd-name', text: ts.find((t) => t.id === wd[d])?.name ?? '' });
          chip.onclick = (e) => {
            const m = new Menu();
            for (const t of ok) m.addItem((i) => i.setTitle(t.name).setChecked(t.id === wd[d]).onClick(() => {
              const nw = [...wd]; nw[d] = t.id; void save(ts, { ...p.plannerWeeks, [plan]: nw });
            }));
            m.showAtMouseEvent(e);
          };
        }
      }
      for (const t of mine) row(card, t);
      const add = card.createDiv({ cls: 'pl-plan-add', text: '+ Add template' });
      add.onclick = () => {
        const id = `t${Date.now().toString(36)}`;
        void save([...ts, { id, name: `Template ${ts.length + 1}`, quarters: [...EMPTY_TEMPLATE], ...(plan ? { folder: plan } : {}) }]);
      };
    };

    new Setting(el).setName('Week plans').setHeading();
    for (const f of plans) group(f);
    group(null);
    const np = el.createDiv({ cls: 'pl-plan-add', text: '+ New week plan' });
    np.onclick = () => {
      let n = plans.length + 1; while (plans.includes(`Plan ${n}`)) n++;
      const name = `Plan ${n}`;
      this.openFolders.add(name);
      void save(ts, { ...p.plannerWeeks, [name]: [] });
    };
  }
}

/** Mini clock of a template: inner ring = first half, outer = second, one piece per Quarter. */
function miniClock(t: NamedTemplate, rings: [string, number[]][]): string {
  const c = 20, gap = 0.12;
  const pt = (r: number, a: number) => `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`;
  let s = '<svg width="40" height="40" viewBox="0 0 40 40">';
  for (const [ri, [, idx]] of rings.entries()) {
    const [r0, r1] = ri === 0 ? [3, 11] : [11.6, 19.5];
    for (const i of idx) {
      const a0 = ((i * 3) % 12) / 12 * 2 * Math.PI + gap, a1 = (((i * 3) % 12) + 3) / 12 * 2 * Math.PI - gap;
      s += `<path d="M${pt(r1, a0)}A${r1} ${r1} 0 0 1 ${pt(r1, a1)}L${pt(r0, a1)}A${r0} ${r0} 0 0 0 ${pt(r0, a0)}Z" ${t.quarters[i] ? `fill="${colourOf(t.quarters[i])}"` : `fill="none" ${emptyStroke(1, '2 1.5')}`}/>`;
    }
  }
  return s + '</svg>';
}
