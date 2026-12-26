// The small pictures of the table tools (the bar at the top and the table lists). The shapes are from Lucide
// (https://lucide.dev, ISC licence, Copyright (c) Lucide Icons and Contributors), kept here so they look the same in
// Obsidian and in the web version, whichever Lucide version Obsidian carries.

export const TABLE_ICONS: Readonly<Record<string, string>> = {
  'row-above': '<path d="M12 2v6" /><path d="M18.464 3H19a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h.535" /><path d="M21 12H3" /><path d="M9 5h6" />',
  'row-below': '<path d="M12 22v-6" /><path d="M18.464 21H19a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h.535" /><path d="M21 12H3" /><path d="M9 19h6" />',
  'column-left': '<path d="M12 3v18" /><path d="M3 5.536V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-.535" /><path d="M5 15V9" /><path d="M8 12H2" />',
  'column-right': '<path d="M12 3v18" /><path d="M16 12h6" /><path d="M19 15V9" /><path d="M21 5.536V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-.535" />',
  'trash': '<path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />',
  'fill': '<path d="M11 7 6 2" /><path d="M18.992 12H2.041" /><path d="M21.145 18.38A3.34 3.34 0 0 1 20 16.5a3.3 3.3 0 0 1-1.145 1.88c-.575.46-.855 1.02-.855 1.595A2 2 0 0 0 20 22a2 2 0 0 0 2-2.025c0-.58-.285-1.13-.855-1.595" /><path d="m8.5 4.5 2.148-2.148a1.205 1.205 0 0 1 1.704 0l7.296 7.296a1.205 1.205 0 0 1 0 1.704l-7.592 7.592a3.615 3.615 0 0 1-5.112 0l-3.888-3.888a3.615 3.615 0 0 1 0-5.112L5.67 7.33" />',
  'sum': '<path d="M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2" />',
  'sort': '<path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" />',
  'sort-az': '<path d="m3 16 4 4 4-4" /><path d="M7 20V4" /><path d="M20 8h-5" /><path d="M15 10V6.5a2.5 2.5 0 0 1 5 0V10" /><path d="M15 14h5l-5 6h5" />',
  'sort-za': '<path d="m3 16 4 4 4-4" /><path d="M7 4v16" /><path d="M15 4h5l-5 6h5" /><path d="M15 20v-3.5a2.5 2.5 0 0 1 5 0V20" /><path d="M20 18h-5" />',
  'widen': '<path d="M12 10V8" /><path d="M12 16v-2" /><path d="M12 22v-2" /><path d="M12 4V2" /><path d="m19 15 3-3-3-3" /><path d="M22 12h-6" /><path d="m5 15-3-3 3-3" /><path d="M8 12H2" />',
  'fit': '<path d="M12 10V8" /><path d="M12 16v-2" /><path d="M12 22v-2" /><path d="M12 4V2" /><path d="M16 12h6" /><path d="m19 15-3-3 3-3" /><path d="M2 12h6" /><path d="m5 15 3-3-3-3" />',
  'even': '<rect width="18" height="18" x="3" y="3" rx="2" /><path d="M9 3v18" /><path d="M15 3v18" />',
  'reset': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" />',
  'width': '<path d="M3 5v14" /><path d="M21 5v14" /><path d="M7 12h10" /><path d="m10 9-3 3 3 3" /><path d="m14 9 3 3-3 3" />',
  'table': '<path d="M12 3v18" /><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M3 9h18" /><path d="M3 15h18" />',
};

/** An icon of the table tools, drawn into a new `<svg>` that is 16 px (or [size]), the colour of the text. */
export function tableIcon(doc: Document, name: string, size = 16): SVGElement {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('fn-ti');
  // The shapes are fixed text from this file (never from a note), so setting them as markup is safe.
  const holder = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
  holder.innerHTML = TABLE_ICONS[name] ?? '';
  svg.append(...Array.from(holder.childNodes));
  return svg;
}
