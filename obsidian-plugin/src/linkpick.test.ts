// The list after "[[" (src/linkpick.ts) while its search is on the way: what Enter, Tab and Escape do then, and a caret
// that left the word. A stand-in page (the list itself is looked at in smoke/links.mjs). Run with `npm test`.

import assert from 'node:assert/strict';
import { LinkPick } from './linkpick';
import { linksInto, type LinkHit, type LinkSource } from './note/linkindex';

const element = (): Record<string, unknown> => {
  const el = {
    className: '', textContent: '', dataset: {}, style: {}, children: [] as unknown[],
    offsetWidth: 0, offsetHeight: 0, clientWidth: 0, clientHeight: 0,
    classList: { toggle: () => undefined },
    setAttribute: () => undefined, addEventListener: () => undefined, remove: () => undefined,
    appendChild(child: unknown) { el.children.push(child); return child; },
  };
  return el;
};
const doc = { createElement: element } as unknown as Document;
const key = (name: string): KeyboardEvent => ({ key: name, preventDefault: () => undefined }) as unknown as KeyboardEvent;
const hit = (label: string): LinkHit => ({ kind: 'here', label, detail: '', target: `#^${label}`, text: label });

/** A list over one line of text, with searches answered by hand. */
function setup() {
  const line = { text: '', caret: 0 };
  const put: string[] = [];
  const waiting: ((hits: LinkHit[]) => void)[] = [];
  const source: LinkSource = { search: () => new Promise((done) => { waiting.push(done); }), label: () => null };
  const pick = new LinkPick(
    { read: () => ({ ...line }), put: (_s, _e, target) => { put.push(target); } },
    { parent: element() as unknown as HTMLElement, above: false, source: () => source, caret: () => ({ x: 0, y: 0, w: 0, h: 0 }) },
    doc,
  );
  const type = (text: string, typed = true): void => { line.text = text; line.caret = text.length; pick.look(typed); };
  const answer = async (...labels: string[]): Promise<void> => { waiting.shift()!(labels.map(hit)); await Promise.resolve(); await Promise.resolve(); };
  return { line, put, pick, type, answer };
}

async function main(): Promise<void> {
  // Rows that answer older words are not picked by a key: Enter waits for the answer.
  {
    const { put, pick, type, answer } = setup();
    type('[[H'); await answer('House');
    type('[[Hotels');
    assert.equal(pick.key(key('Enter')), true, 'the key is the list\'s');
    assert.deepEqual(put, [], 'no link to what answered "H"');
    await answer('Hotels');
    pick.key(key('Enter'));
    assert.deepEqual(put, ['#^Hotels']);
  }
  // Escape before the first answer closes the search, not the editor; the answer then opens nothing.
  {
    const { pick, type, answer } = setup();
    type('[[Ho');
    assert.equal(pick.busy, true);
    assert.equal(pick.key(key('Escape')), true);
    await answer('House');
    assert.equal(pick.open, false);
    assert.equal(pick.key(key('Escape')), false, 'the next Escape is the editor\'s');
  }
  // A search that found nothing takes no key.
  {
    const { pick, type, answer } = setup();
    type('[[zz'); await answer();
    assert.equal(pick.key(key('Escape')), false);
    assert.equal(pick.key(key('Enter')), false);
  }
  // The caret moved (not typed) into another link's words: the list closes, it is not for that word.
  {
    const { line, pick, type, answer } = setup();
    line.text = '[[a [[Ho';
    line.caret = line.text.length;
    pick.look(true); await answer('House');
    type('[[a', false);
    assert.equal(pick.open, false);
  }
  // Words typed here but written into another file (a card behind a door): a place of this file names it.
  {
    const got = await linksInto({ search: async () => [hit('k'), { ...hit('d'), target: 'Door.forma#^d' }, { ...hit('o'), target: 'Other.forma#^o' }], label: () => null }, 'Map.forma', 'Door.forma').search('x');
    assert.deepEqual(got.map((h) => h.target), ['Map.forma#^k', '#^d', 'Other.forma#^o']);
  }
}

void main().then(() => console.log('ok - the list after [['), (e) => { console.error(e); process.exit(1); });
