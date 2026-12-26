// The small mark a topic with a task status wears on the map (src/board/model.ts): a hollow dot for WIP, a
// green tick for Done. Backlog has none, so a map nobody tagged looks as before. Drawn on a topic's top
// corner, away from its fold button (middle of the edge) and the line to its parent.

const SVG = 'http://www.w3.org/2000/svg';
export const BADGE_R = 6;
export const WIP_COLOUR = '#e8912d';
export const DONE_COLOUR = '#2e9d5b';

/** The badge for [status] centred at ([cx], [cy]). */
export function statusBadge(status: 'wip' | 'done', cx: number, cy: number): SVGGElement {
  const g = activeDocument.createElementNS(SVG, 'g');
  g.dataset.badge = status;
  g.setAttribute('pointer-events', 'none');
  const dot = activeDocument.createElementNS(SVG, 'circle');
  dot.setAttribute('cx', `${cx}`);
  dot.setAttribute('cy', `${cy}`);
  dot.setAttribute('r', `${BADGE_R}`);
  if (status === 'done') {
    dot.setAttribute('fill', DONE_COLOUR);
    dot.setAttribute('stroke', 'var(--forma-background-primary)');
    dot.setAttribute('stroke-width', '1');
    g.appendChild(dot);
    const tick = activeDocument.createElementNS(SVG, 'path');
    tick.setAttribute('d', `M${cx - 3},${cy} L${cx - 0.8},${cy + 2.4} L${cx + 3.2},${cy - 2.4}`);
    tick.setAttribute('fill', 'none');
    tick.setAttribute('stroke', '#fff');
    tick.setAttribute('stroke-width', '1.6');
    tick.setAttribute('stroke-linecap', 'round');
    tick.setAttribute('stroke-linejoin', 'round');
    g.appendChild(tick);
  } else {
    dot.setAttribute('fill', 'var(--forma-background-primary)');
    dot.setAttribute('stroke', WIP_COLOUR);
    dot.setAttribute('stroke-width', '2');
    g.appendChild(dot);
  }
  return g;
}

/** The grey "Ref" mark on a Reference Node (Kanban PR 4): text, not a status, so it never reads as a task. */
export function refBadge(cx: number, cy: number): SVGGElement {
  const g = activeDocument.createElementNS(SVG, 'g');
  g.dataset.badge = 'ref';
  g.setAttribute('pointer-events', 'none');
  const box = activeDocument.createElementNS(SVG, 'rect');
  box.setAttribute('x', `${cx - 9}`);
  box.setAttribute('y', `${cy - 6}`);
  box.setAttribute('width', '18');
  box.setAttribute('height', '12');
  box.setAttribute('rx', '3');
  box.setAttribute('fill', 'var(--forma-background-modifier-border)');
  box.setAttribute('stroke', 'var(--forma-background-primary)');
  box.setAttribute('stroke-width', '1');
  g.appendChild(box);
  const t = activeDocument.createElementNS(SVG, 'text');
  t.setAttribute('x', `${cx}`);
  t.setAttribute('y', `${cy + 3}`);
  t.setAttribute('text-anchor', 'middle');
  t.setAttribute('font-size', '8');
  t.setAttribute('font-weight', '600');
  t.setAttribute('font-family', 'sans-serif');
  t.setAttribute('fill', 'var(--forma-text-muted)');
  t.textContent = 'Ref';
  g.appendChild(t);
  return g;
}

export const PRIORITY_COLOURS = { 1: '#e5484d', 2: '#e8912d', 3: '#3b82f6' } as const;

/** XMind-style priority marker: a coloured disc with its number, centred at ([cx], [cy]). */
export function priorityBadge(priority: 1 | 2 | 3, cx: number, cy: number): SVGGElement {
  const g = activeDocument.createElementNS(SVG, 'g');
  g.dataset.priority = `${priority}`;
  g.setAttribute('pointer-events', 'none');
  const dot = activeDocument.createElementNS(SVG, 'circle');
  dot.setAttribute('cx', `${cx}`);
  dot.setAttribute('cy', `${cy}`);
  dot.setAttribute('r', `${BADGE_R}`);
  dot.setAttribute('fill', PRIORITY_COLOURS[priority]);
  dot.setAttribute('stroke', 'var(--forma-background-primary)');
  dot.setAttribute('stroke-width', '1');
  g.appendChild(dot);
  const n = activeDocument.createElementNS(SVG, 'text');
  n.setAttribute('x', `${cx}`);
  n.setAttribute('y', `${cy + 3.5}`);
  n.setAttribute('text-anchor', 'middle');
  n.setAttribute('font-size', '10');
  n.setAttribute('font-weight', '700');
  n.setAttribute('font-family', 'sans-serif');
  n.setAttribute('fill', '#fff');
  n.textContent = `${priority}`;
  g.appendChild(n);
  return g;
}

/** The pin on a Node that is in a Sprint (src/sprint/model.ts): a small teardrop with a white dot, centred at ([cx], [cy]). */
export function pinBadge(cx: number, cy: number): SVGGElement {
  const g = activeDocument.createElementNS(SVG, 'g');
  g.dataset.pin = 'sprint';
  g.setAttribute('pointer-events', 'none');
  const drop = activeDocument.createElementNS(SVG, 'path');
  drop.setAttribute('d', `M${cx},${cy + 7} C${cx - 7},${cy} ${cx - 6},${cy - 7} ${cx},${cy - 7} C${cx + 6},${cy - 7} ${cx + 7},${cy} ${cx},${cy + 7} Z`);
  drop.setAttribute('fill', 'var(--forma-interactive-accent)');
  drop.setAttribute('stroke', 'var(--forma-background-primary)');
  drop.setAttribute('stroke-width', '1');
  g.appendChild(drop);
  const dot = activeDocument.createElementNS(SVG, 'circle');
  dot.setAttribute('cx', `${cx}`);
  dot.setAttribute('cy', `${cy - 1.5}`);
  dot.setAttribute('r', '2');
  dot.setAttribute('fill', '#fff');
  g.appendChild(dot);
  const tip = activeDocument.createElementNS(SVG, 'title');
  tip.textContent = 'In a Sprint';
  g.appendChild(tip);
  return g;
}

/** The small count of who links to a Node, note box or card: "🔗2" in a pill centred at ([cx], [cy]). [tap]: a mouse click on it opens the list. */
export function linkBadge(count: number, id: string, cx: number, cy: number, tap: boolean): SVGGElement {
  const g = activeDocument.createElementNS(SVG, 'g');
  g.dataset.forma = 'backlinks';
  g.dataset.id = id;
  g.setAttribute('pointer-events', tap ? 'all' : 'none');
  if (tap) g.style.cursor = 'pointer';
  const label = `🔗${count}`;
  const w = 12 + 7 * `${count}`.length + 6;
  const pill = activeDocument.createElementNS(SVG, 'rect');
  pill.setAttribute('x', `${cx - w / 2}`);
  pill.setAttribute('y', `${cy - 7}`);
  pill.setAttribute('width', `${w}`);
  pill.setAttribute('height', '14');
  pill.setAttribute('rx', '7');
  pill.setAttribute('fill', 'var(--forma-background-primary)');
  pill.setAttribute('stroke', 'var(--forma-background-modifier-border)');
  pill.setAttribute('stroke-width', '1');
  g.appendChild(pill);
  const t = activeDocument.createElementNS(SVG, 'text');
  t.setAttribute('x', `${cx}`);
  t.setAttribute('y', `${cy}`);
  t.setAttribute('text-anchor', 'middle');
  t.setAttribute('dominant-baseline', 'central');
  t.setAttribute('font-size', '9');
  t.setAttribute('font-family', 'sans-serif');
  t.setAttribute('fill', 'var(--forma-text-muted)');
  t.textContent = label;
  g.appendChild(t);
  const tip = activeDocument.createElementNS(SVG, 'title');
  tip.textContent = count === 1 ? 'Linked from 1 place' : `Linked from ${count} places`;
  g.appendChild(tip);
  return g;
}

/** The count of who links that [target] is in (a mouse click on it opens the list), or null. */
export function backlinkBadgeUnder(target: EventTarget | null): HTMLElement | SVGElement | null {
  return target instanceof Element ? target.closest<SVGElement>('[data-forma="backlinks"]') : null;
}
