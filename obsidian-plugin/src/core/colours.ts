// The one set of branch colours: the map draws each main branch in one, a board's lanes use the same ones in the same order.
export const BRANCH_COLOURS = ['#e05a47', '#f0a030', '#3c9a5f', '#3d7fd6', '#8a5cd0', '#d0508a'];
/** Direct tasks (cards under no lane) stay grey. */
export const DIRECT_COLOUR = '#8a8f98';
/** The colour of the [index]th branch (or lane), starting at 0. */
export const branchColour = (index: number): string => BRANCH_COLOURS[Math.max(0, index) % BRANCH_COLOURS.length];
