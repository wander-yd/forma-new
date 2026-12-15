// A sample mind map for tests, built in TypeScript (it replaces the old Dart tool/make_sample.dart output).
// Starts from newXmind() and adds what a real map holds: a folded branch, labels, markers, a note, a link,
// a summary, a boundary, a non-Latin title, a floating topic, a relationship and a second sheet.

import { RawTopic, newXmind, readXmind, writeXmind } from './xmind';

const topic = (id: string, title: string, extra: Partial<RawTopic> = {}): RawTopic => ({ id, class: 'topic', title, ...extra });

export function sampleXmind(): Uint8Array {
  const doc = readXmind(newXmind());
  const sheet = doc.sheets[0];
  sheet.title = 'Test sheet';
  const root = sheet.rootTopic;
  root.title = 'Made by Forma';

  const a = topic('topic-a', 'Branch A (folded)', { branch: 'folded', children: { attached: [topic('topic-a1', 'A1'), topic('topic-a2', 'A2')] } });
  const b = topic('topic-b', 'Branch B', {
    labels: ['label'],
    markers: [{ markerId: 'priority-1' }, { markerId: 'flag-red' }],
    notes: { plain: { content: 'A plain-text note' } },
    href: 'https://example.com',
    children: {
      attached: [topic('topic-b1', 'B1'), topic('topic-b2', 'B2'), topic('topic-b3', 'B3')],
      summary: [topic('topic-sum', 'Summary of B1–B2')],
    },
    summaries: [{ id: 'summary-1', range: '(0,1)', topicId: 'topic-sum' }],
    boundaries: [{ id: 'boundary-1', range: 'master' }],
  });
  const c = topic('topic-c', '中文主题 C');
  const floating = topic('topic-float', 'Floating topic', { position: { x: 300, y: 250 } });
  root.children = { attached: [a, b, c], detached: [floating] };
  sheet.relationships = [{ id: 'rel-1', end1Id: 'topic-c', end2Id: 'topic-float', title: 'related' }];

  doc.sheets.push({ id: 'sheet-2', class: 'sheet', title: 'Sheet 2', rootTopic: topic('root-2', 'Central Node') });
  return writeXmind(doc);
}
