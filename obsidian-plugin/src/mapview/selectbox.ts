// The rectangle drawn while a selection box is dragged (Xmind's _X: fill rgba(46,189,255,0.1), border
// rgba(46,189,255,0.5), one screen pixel wide at any zoom). A plain element over the map, so drawing the
// map again (which empties the SVG) does not remove it; pointer events pass through it.

export class SelectBoxView {
  private el: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.setAttribute('aria-label', 'Selection box');
    Object.assign(this.el.style, {
      position: 'absolute', display: 'none', pointerEvents: 'none', zIndex: '4', boxSizing: 'border-box',
      background: 'rgba(46, 189, 255, 0.1)', border: '1px solid rgba(46, 189, 255, 0.5)',
    } as Partial<CSSStyleDeclaration>);
    parent.appendChild(this.el);
  }

  /** Shows the box between two corners, in view pixels. */
  show(a: { x: number; y: number }, b: { x: number; y: number }): void {
    Object.assign(this.el.style, {
      display: 'block', left: `${Math.min(a.x, b.x)}px`, top: `${Math.min(a.y, b.y)}px`,
      width: `${Math.abs(a.x - b.x)}px`, height: `${Math.abs(a.y - b.y)}px`,
    } as Partial<CSSStyleDeclaration>);
  }

  hide(): void {
    this.el.style.display = 'none';
  }
}
