// newXmind: a new mind map has one sheet, one central topic and the files the Xmind app needs. Run with `npm test`.

import assert from 'node:assert/strict';
import { strFromU8 } from 'fflate';
import { newXmind, readXmind, writeXmind } from './xmind';

const doc = readXmind(newXmind());
assert.equal(doc.sheets.length, 1);
const root = doc.sheets[0].rootTopic;
assert.equal(root.title, 'Central Node');
assert.equal(root.children, undefined);
assert.deepEqual(Object.keys(doc.entries).sort(), ['content.json', 'manifest.json', 'metadata.json']);
const manifest = JSON.parse(strFromU8(doc.entries['manifest.json']));
assert.ok('content.json' in manifest['file-entries'] && 'metadata.json' in manifest['file-entries']);
assert.equal(JSON.parse(strFromU8(doc.entries['metadata.json'])).dataStructureVersion, '2');
assert.notEqual(readXmind(newXmind()).sheets[0].rootTopic.id, root.id, 'ids are new each time');
// A save keeps it readable.
root.title = 'Plan';
assert.equal(readXmind(writeXmind(doc)).sheets[0].rootTopic.title, 'Plan');
console.log('new mind map ok');
