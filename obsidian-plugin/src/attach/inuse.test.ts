// Which attachments a space uses, and which trash file is the deleted one (src/attach/inuse.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { TrashFile, attachmentsIn, attachmentsOf, isAttachment, linkPath, means, trashCopy } from './inuse';

const root: RawTopic = {
  id: 'r', title: 'Trip ![[cat.png|20x10]] and [[Plan]] and [[Other.forma]]',
  notes: { plain: { content: 'words\n![[Pics/dog.jpg|300]]\n[the file]( no ) [[tickets.pdf|Tickets]] ![[cat.png]] [[#^abc|here]] [[v1.2 notes.md]] [[Dr. Smith]] [[v1.2 release]]' } },
  children: {
    attached: [{ id: 'a', title: '![[clip.mp4]]' }],
    detached: [{ id: 'f', title: '![[free.gif|40x40]]' }],
  },
};
assert.deepEqual(attachmentsIn([root]), ['cat.png', 'Pics/dog.jpg', 'tickets.pdf', 'clip.mp4', 'free.gif'], 'titles, notes, every Node; no notes or spaces; once each');
// One text (a Markdown file's too): a picture in standard Markdown counts, a picture from the web does not.
assert.deepEqual(attachmentsOf('# Oslo\nthe ![harbour](Pics/my%20cat.png) and ![[clip.mp4]]\n![logo](https://x.org/logo.png) ![[Plan.md]]'), ['clip.mp4', 'Pics/my cat.png']);

assert.ok(means('cat.png', '3 Resources/Attachments/cat.png'));
assert.ok(means('Attachments/Cat.png', '3 Resources/Attachments/cat.png'), 'the end of the path, any case');
assert.equal(linkPath('/Pics/cat.png', 'Trips/a.forma'), 'Pics/cat.png');
assert.equal(linkPath('../Pics/cat.png', 'Trips/a.forma'), 'Pics/cat.png');
assert.equal(linkPath('./cat.png', 'Trips/a.forma'), 'Trips/cat.png');
assert.equal(linkPath('cat.png', 'Trips/a.forma'), 'cat.png');
assert.ok(!isAttachment('Dr. Smith') && !isAttachment('Plan') && !isAttachment('a.md') && isAttachment('a.PNG') && isAttachment('a.docx'));
assert.ok(!means('cat.png', 'Pics/bobcat.png'), 'a whole name');
assert.ok(!means('Pics/cat.png', 'Other/cat.png'));

const file = (path: string, size = 10, mtime = 5): TrashFile => ({ path, size, mtime });
// The delete was seen: the copy has the same size and time, whatever number the trash added.
const trash = [file('.trash/cat.png', 99, 1), file('.trash/cat 2.png'), file('.trash/cat 3.png', 10, 8)];
assert.equal(trashCopy(trash, 'Pics/cat.png', { size: 10, mtime: 5 }), '.trash/cat 2.png');
assert.equal(trashCopy(trash, 'Pics/cat.png', { size: 11, mtime: 5 }), null, 'no file is taken for another');
// Not seen: only when one file could be it (with more, none says which was deleted last).
assert.equal(trashCopy(trash, 'Pics/cat.png', null), null);
assert.equal(trashCopy([file('.trash/a/cat.png', 1, 1), file('.trash/cat.png', 1, 2)], 'cat.png', null), null);
assert.equal(trashCopy([file('.trash/cat.png'), file('.trash/dog.png')], 'cat.png', null), '.trash/cat.png');
assert.equal(trashCopy([file('.trash/cat 2.png')], 'cat.png', null), '.trash/cat 2.png');
assert.equal(trashCopy([file('.trash/cat.png')], 'Cat.PNG', null), '.trash/cat.png', 'any case, as Obsidian reads links');
assert.equal(trashCopy([file('.trash/cat food.png')], 'cat.png', null), null);

console.log('attach/inuse ok');
