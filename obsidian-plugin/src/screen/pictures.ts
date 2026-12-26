// The pictures of the map and their buttons (design picture-tools.md, P5): a free picture, a picture Node and a picture
// among the words of a Node's title. On a desktop the selected one has the row of buttons over it and is cropped on the
// map (ui/picturerow.ts); on a phone it is opened full screen with Crop, Copy and Reset size under it, and cropped on a
// screen of its own (ui/pictureview.ts, ui/cropscreen.ts). Part of the map screen (src/mapscreen.ts).
import { baseName } from '../attach/embed';
import { isCropped, sameCrop, shownPart, wholeSize } from '../attach/crop';
import { SizeReader } from '../attach/draw';
import { storedSize } from '../attach/imagesize';
import { bottomBarRoom } from '../mapview/notepage';
import { COPY, DELETE, openInObsidianItem, resetSizeItem } from '../menuitems';
import { FILE_KEY } from '../filekey';
import { CropScreen } from '../ui/cropscreen';
import { type MapPicture, PictureRow } from '../ui/picturerow';
import { findTopic } from '../xmind';
import type { ScreenParts } from './parts';

export class ScreenPictures {
  /** The buttons over the selected picture and crop mode on the map (a desktop). */
  readonly row: PictureRow;
  /** The crop screen of a phone. */
  private readonly cropper: CropScreen;

  constructor(private readonly s: Pick<ScreenParts, 'bars' | 'boxes' | 'contentEl' | 'freeFiles' | 'host' | 'links' | 'nodeDrag' | 'noteFiles' | 'notePages' | 'pdfBar' | 'pictures' | 'shell' | 'titlePictures' | 'viewer' | 'viewport' | 'widthDrag'>) {
    this.cropper = new CropScreen(s.contentEl);
    const icon = (el: HTMLElement, name: string): void => s.shell.platform.icon(el, name);
    this.row = new PictureRow({
      get pane() { return s.contentEl; },
      current: () => this.current(),
      find: (key) => this.find(key),
      toPane: (r) => s.viewport.rectToScreen(r),
      inset: () => s.bars.topCover,
      icon,
      focus: () => s.contentEl.focus({ preventScroll: true }),
      dragged: () => s.pdfBar.update(),
    });
  }

  /** The picture the buttons are for: the one free picture or picture Node selected, else the one picture picked in a title. */
  private current(): MapPicture | null {
    const s = this.s, host = s.host;
    if (s.shell.platform.isPhone || !host.doc || host.viewOnly || host.typing || host.multiMode) return null;
    if (s.nodeDrag.active || s.widthDrag.active || s.freeFiles.resizing || s.titlePictures.active) return null;
    if (s.notePages.page.isOpen || s.viewer.isOpen) return null;
    const ids = host.selectedIds;
    if (ids.length === 1 && s.freeFiles.has(ids[0])) return this.find(ids[0]);
    const one = s.titlePictures.one();
    return one ? this.find(one.key) : null;
  }

  /** Picture [key] as it is now: a free picture or picture Node by its id, a title's by "<Node id>:<number>". */
  private find(key: string): MapPicture | null {
    return this.s.freeFiles.has(key) ? this.free(key) : this.inTitle(key);
  }

  private free(id: string): MapPicture | null {
    const s = this.s;
    const info = s.freeFiles.pictureOf(id), b = s.boxes.find((x) => x.id === id);
    const root = s.host.doc?.sheets[0].rootTopic;
    const t = root ? findTopic(root, id) : null;
    if (!info || !b || !t) return null;
    const rect = { x: b.x, y: b.y, w: b.w, h: b.h };
    return {
      key: id,
      line: JSON.stringify([t.title, t[FILE_KEY]]),
      target: info.target,
      url: info.url,
      crop: info.crop,
      rect,
      full: () => s.viewer.open(info.url, baseName(info.target), isCropped(info.crop) ? info.crop : undefined),
      copy: () => this.copy(id, info),
      reset: () => { s.host.send(resetSizeItem(id).cmd!); },
      open: () => { s.host.send(openInObsidianItem(id).cmd!); },
      remove: () => { s.host.selected = id; s.host.send(DELETE.cmd!); },
      setCrop: (crop) => { s.freeFiles.cropTo(id, rect, crop); },
    };
  }

  private inTitle(key: string): MapPicture | null {
    const s = this.s;
    const p = s.titlePictures.pictureOf(key);
    if (!p) return null;
    const url = this.picturesOf(p.id).url(p.target);
    if (!url) return null;
    return {
      key,
      line: p.line,
      target: p.target,
      url,
      crop: p.crop,
      rect: p.rect,
      full: () => s.viewer.open(url, baseName(p.target), isCropped(p.crop) ? p.crop : undefined),
      copy: () => this.copy(p.id, p),
      reset: () => { void this.resetInTitle(key); },
      open: () => s.links.open(p.target, true, p.id),
      remove: () => s.titlePictures.remove(key),
      setCrop: (crop) => s.titlePictures.setCrop(key, crop),
    };
  }

  /** The pictures as seen from the file that has the words of Node [id] (the map, or an .md). */
  private picturesOf(id: string): ScreenParts['pictures'] {
    const from = this.s.noteFiles.drawnFile(id);
    return from === null ? this.s.pictures : this.s.pictures.of(from);
  }

  private copy(id: string, p: { target: string; crop: MapPicture['crop'] }): void {
    const from = this.s.noteFiles.drawnFile(id);
    this.s.host.send({ do: 'copy-picture', target: p.target, ...(isCropped(p.crop) ? { crop: p.crop } : {}), ...(from === null ? {} : { from }) });
  }

  /** A title's picture back at its own size (as much as a new picture gets); its crop stays. */
  private async resetInTitle(key: string): Promise<void> {
    const before = this.s.titlePictures.pictureOf(key);
    if (!before) return;
    const natural = await new SizeReader(this.picturesOf(before.id), () => {}).ask(before.target);
    const now = this.s.titlePictures.pictureOf(key); // the file may have changed while the picture was read
    const size = storedSize(natural);
    if (now && now.line === before.line && size) this.s.titlePictures.setSize(key, shownPart(size, now.crop));
  }

  // ------------------------------------------------------------------ a phone

  /** Shows picture [key] full screen with Crop, Copy and Reset size under it. False when it is not one they work on. */
  openOnPhone(key: string): boolean {
    const p = this.find(key);
    if (!p) return false;
    const s = this.s;
    s.viewer.open(p.url, baseName(p.target), isCropped(p.crop) ? p.crop : undefined, {
      icon: (el, name) => s.shell.platform.icon(el, name),
      room: bottomBarRoom(s.contentEl),
      items: [
        ...(s.host.viewOnly ? [] : [{ id: 'crop', label: 'Crop', icon: 'crop', run: () => this.crop(p) }]),
        { id: 'copy', label: COPY.title, icon: COPY.icon ?? '', run: () => p.copy() },
        ...(s.host.viewOnly ? [] : [{ id: 'reset', label: resetSizeItem('').title, icon: resetSizeItem('').icon ?? '', run: () => { s.viewer.close(); p.reset(); } }]),
      ],
    });
    return true;
  }

  /** A tap on the picture that was picked already in the title of the selected Node [id]: it opens full screen. */
  tappedAgain(id: string): boolean {
    const p = this.s.titlePictures.tappedAgain(id);
    return !!p && this.openOnPhone(p.key);
  }

  /** The crop screen over picture [p]; Done writes it (one undo step) and shows what is left, Cancel shows it as it was. */
  private crop(p: MapPicture): void {
    const s = this.s;
    s.viewer.close();
    this.cropper.open({
      src: p.url, alt: baseName(p.target), whole: wholeSize(p.rect, p.crop), from: p.crop,
      icon: (el, name) => s.shell.platform.icon(el, name),
      room: bottomBarRoom(s.contentEl),
      end: (crop) => {
        if (crop && !sameCrop(crop, p.crop)) {
          const now = this.find(p.key);
          if (now && now.line === p.line) now.setCrop(crop);
          else s.shell.platform.notice('The picture changed meanwhile, so it was left as it is.');
        }
        this.openOnPhone(p.key);
      },
    });
  }

  /** Another file, or the map goes. */
  reset(): void {
    this.row.reset();
    this.cropper.close();
  }
}
