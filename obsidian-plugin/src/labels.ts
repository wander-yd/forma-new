// User-visible names for creating a new Forma file. A file can hold notes, mind maps and later a board,
// so it is a "space", not a "mind map". The command id (new-mind-map) stays as it is so hotkeys keep working.
// Since the page-style space (docs/design/page-space.md, decided 2026-12-18) a new space is a page, and a mind map
// with a central Node has its own command: "New mind map" (id new-centre-map).

export const NEW_SPACE_LABEL = 'New Forma space';
export const NEW_MIND_MAP_LABEL = 'New mind map';

/** The two commands (and right-click entries on empty space) that turn a mind map into a page and a page made from one back (src/centre.ts). */
export const TURN_INTO_PAGE_LABEL = 'Turn into page';
export const TURN_BACK_LABEL = 'Turn back into mind map';
