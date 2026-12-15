// Writes sample .xmind files to build/samples/ for checking in the real Xmind app.
//   dart run tool/make_sample.dart [path/to/existing.xmind]
// With an argument, that file is also loaded and re-saved as resaved.xmind.

import 'dart:io';

import 'package:mindmap/io/xmind_file.dart';
import 'package:mindmap/model/mind_map.dart';

void main(List<String> args) {
  final out = Directory('build/samples')..createSync(recursive: true);

  final a = Topic(title: 'Branch A (folded)', folded: true, attached: [
    Topic(title: 'A1'),
    Topic(title: 'A2'),
  ]);
  final b = Topic(
    title: 'Branch B',
    labels: ['label'],
    markers: ['priority-1', 'flag-red'],
    notes: 'A plain-text note',
    href: 'https://example.com',
    attached: [Topic(title: 'B1'), Topic(title: 'B2'), Topic(title: 'B3')],
  );
  final sumLabel = Topic(title: 'Summary of B1–B2');
  b.summaryTopics.add(sumLabel);
  b.summaries.add(Summary(range: '(0,1)', topicId: sumLabel.id));
  b.boundaries.add(Boundary(range: 'master'));
  final c = Topic(title: '中文主题 C');
  final floating = Topic(title: 'Floating topic', position: Point2(300, 250));

  final root = Topic(
    title: 'Made by Mindmap',
    structureClass: 'org.xmind.ui.map.unbalanced',
    attached: [a, b, c],
    detached: [floating],
  );
  final sheet = Sheet(title: 'Test sheet', rootTopic: root);
  sheet.relationships
      .add(Relationship(end1Id: c.id, end2Id: floating.id, title: 'related'));

  final doc = XmindDocument(map: MindMap(sheets: [sheet, Sheet(title: 'Sheet 2')]));
  File('${out.path}/new_sample.xmind').writeAsBytesSync(XmindFile.encode(doc));
  stdout.writeln('wrote ${out.path}/new_sample.xmind');

  if (args.isNotEmpty) {
    final loaded = XmindFile.decode(File(args.first).readAsBytesSync());
    File('${out.path}/resaved.xmind').writeAsBytesSync(XmindFile.encode(loaded));
    stdout.writeln('wrote ${out.path}/resaved.xmind');
  }
}
