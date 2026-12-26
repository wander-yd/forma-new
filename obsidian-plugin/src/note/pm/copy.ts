// What the editor puts on the clipboard as HTML (text/html), next to the Markdown text (text/plain, editor.ts).
// The editor's own DOM, with one change: a filled cell gets its colour as a solid pastel (fill.ts), not the
// canvas's see-through tint, because an app with its own page colour (Word, OneNote) has no theme to tint over.

import { DOMOutputSpec, DOMSerializer, Fragment, Mark as PMMark, Node } from 'prosemirror-model';
import { Fill, fillSolid } from '../fill';
import { hlCopyAttrs } from '../syntax/highlight';
import { numberItems } from '../markdown';
import { shownMarker } from '../html';
import { answered, blocksOf } from './convert';
import { schema } from './schema';

function build(): DOMSerializer {
  const nodes = DOMSerializer.nodesFromSchema(schema);
  for (const type of ['table_cell', 'table_header']) {
    const plain = nodes[type];
    nodes[type] = (node: Node): DOMOutputSpec => {
      const spec = plain(node) as [string, Record<string, string>, 0];
      const fill = node.attrs.fill as Fill | null;
      if (!fill) return spec;
      const [tag, attrs] = spec;
      return [tag, { ...attrs, style: `${attrs.style ?? ''}background-color:${fillSolid(fill)};` }, 0];
    };
  }
  // A coloured highlight is a solid colour for the same reason as a cell.
  const marks = DOMSerializer.marksFromSchema(schema);
  marks.highlight = (mark: PMMark): DOMOutputSpec => (mark.attrs.hl ? ['mark', hlCopyAttrs(mark.attrs.hl as string), 0] : ['mark', 0]);
  return new MarkedSerializer(nodes, marks);
}

/**
 * The editor draws a list item's marker itself, so a plain serialisation has empty marker spans. This writes each
 * item's marker as it shows (1. a. i. by depth, to-do boxes none) into them, so a paste into Word or OneNote
 * keeps the numbering.
 */
class MarkedSerializer extends DOMSerializer {
  serializeFragment(fragment: Fragment, options?: { document?: Document }, target?: HTMLElement | DocumentFragment): HTMLElement | DocumentFragment {
    // A formula's cell goes out as the answer it shows, not as the formula it holds while typed.
    const out = super.serializeFragment(answered(fragment), options, target);
    // Also called for each node's content (text, cells); only a run of blocks with list items in it has markers.
    let hasItem = false;
    fragment.forEach((n) => { if (n.type.name === 'item') hasItem = true; });
    if (!hasItem) return out;
    const blocks = blocksOf(fragment);
    const nums = numberItems(blocks);
    const kids = (out as ParentNode).children; // one element per block, in order (a cell's own items are inside the table)
    fragment.forEach((n, _o, i) => {
      if (n.type.name !== 'item') return;
      const span = kids[i]?.querySelector(':scope > .fn-mark');
      if (span) span.textContent = n.attrs.checked !== null && nums[i] === null ? '' : shownMarker(blocks, i, nums);
    });
    return out;
  }
}

export const copySerializer = build();
