import 'dart:io';
import 'dart:math';
import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:mindmap/io/xmind_file.dart';
import 'package:mindmap/layout/layout.dart';
import 'package:mindmap/layout/measure.dart';
import 'package:mindmap/model/mind_map.dart';

Size fake(Topic t, int depth) =>
    Size(20.0 + 8 * t.title.length, depth == 0 ? 50 : 30);

MapLayout lay(Sheet s, [MeasureTopic m = fake]) => MapLayouter(m).layout(s);

/// Ids of attached-tree topics (not floating ones, which the user places).
Set<String> treeIds(Sheet s) {
  final out = <String>{};
  void walk(Topic t) {
    out.add(t.id);
    if (t.folded) return;
    for (final c in [...t.attached, ...t.summaryTopics]) {
      walk(c);
    }
  }

  walk(s.rootTopic);
  return out;
}

/// First pair of overlapping rects among [ids], or null.
(String, String)? overlap(MapLayout l, Iterable<String> ids) {
  final items = [
    for (final id in ids)
      if (l.rects[id] != null) (id, l.rects[id]!.deflate(0.5))
  ]..sort((a, b) => a.$2.top.compareTo(b.$2.top));
  for (var i = 0; i < items.length; i++) {
    for (var j = i + 1; j < items.length; j++) {
      if (items[j].$2.top >= items[i].$2.bottom) break;
      if (items[i].$2.overlaps(items[j].$2)) return (items[i].$1, items[j].$1);
    }
  }
  return null;
}

Sheet randomSheet(int n, int seed) {
  final rnd = Random(seed);
  final root = Topic(title: 'Root');
  final all = [root];
  for (var i = 1; i < n; i++) {
    final p = all[rnd.nextInt(all.length)];
    final t = Topic(title: 'T$i' * (1 + rnd.nextInt(3)));
    p.attached.add(t);
    all.add(t);
  }
  return Sheet(rootTopic: root);
}

void main() {
  test('overlap checker itself detects overlaps', () {
    final l = MapLayout({
      'a': const Rect.fromLTWH(0, 0, 10, 10),
      'b': const Rect.fromLTWH(5, 5, 10, 10),
      'c': const Rect.fromLTWH(100, 0, 10, 10),
    }, {}, [], [], []);
    expect(overlap(l, ['a', 'c']), isNull);
    expect(overlap(l, ['a', 'b', 'c']), isNotNull);
  });

  test('root at origin, children split right then left', () {
    final root = Topic(
        title: 'Root',
        attached: [for (var i = 0; i < 4; i++) Topic(title: 'M$i')]);
    final s = Sheet(rootTopic: root);
    final l = lay(s);
    expect(l.rects[root.id]!.center, Offset.zero);
    final sides = root.attached.map((t) => l.sides[t.id]).toList();
    expect(sides, [1, 1, -1, -1]);
    for (final t in root.attached) {
      final r = l.rects[t.id]!;
      expect(l.sides[t.id]! > 0 ? r.left > 0 : r.right < 0, isTrue);
    }
    // Clockwise: on the left the later child is higher up.
    expect(l.rects[root.attached[3].id]!.top,
        lessThan(l.rects[root.attached[2].id]!.top));
  });

  test('right-number from Xmind extension decides the split', () {
    final root = Topic(
        title: 'Root',
        attached: [for (var i = 0; i < 4; i++) Topic(title: 'M$i')],
        extra: {
          'extensions': [
            {
              'provider': 'org.xmind.ui.map.unbalanced',
              'content': [
                {'name': 'right-number', 'content': '3'}
              ]
            }
          ]
        });
    final l = lay(Sheet(rootTopic: root));
    expect(root.attached.map((t) => l.sides[t.id]), [1, 1, 1, -1]);
  });

  test('logic.right puts every branch on the right', () {
    final root = Topic(
        title: 'Root',
        structureClass: 'org.xmind.ui.logic.right',
        attached: [for (var i = 0; i < 5; i++) Topic(title: 'M$i')]);
    final l = lay(Sheet(rootTopic: root));
    expect(root.attached.every((t) => l.sides[t.id] == 1), isTrue);
  });

  test('parent is vertically centred on its children', () {
    final p = Topic(
        title: 'P', attached: [for (var i = 0; i < 3; i++) Topic(title: 'c$i')]);
    final l = lay(Sheet(rootTopic: Topic(title: 'R', attached: [p])));
    final first = l.rects[p.attached.first.id]!;
    final last = l.rects[p.attached.last.id]!;
    expect(l.rects[p.id]!.center.dy, closeTo((first.top + last.bottom) / 2, 0.01));
    expect(first.left, greaterThan(l.rects[p.id]!.right));
  });

  test('folded topic hides its children', () {
    final p = Topic(title: 'P', folded: true, attached: [Topic(title: 'c')]);
    final l = lay(Sheet(rootTopic: Topic(title: 'R', attached: [p])));
    expect(l.rects.containsKey(p.attached.first.id), isFalse);
    expect(l.connections.where((c) => c.parentId == p.id), isEmpty);
  });

  test('connections run from parent edge to child edge', () {
    final c = Topic(title: 'c');
    final root = Topic(title: 'R', attached: [c]);
    final l = lay(Sheet(rootTopic: root));
    final con = l.connections.single;
    expect(con.from, l.rects[root.id]!.centerRight);
    expect(con.to, l.rects[c.id]!.centerLeft);
  });

  test('summary bracket and label sit beyond the summarised children', () {
    final label = Topic(title: 'A long summary label here');
    final p = Topic(
        title: 'P',
        attached: [Topic(title: 'a'), Topic(title: 'b'), Topic(title: 'c')],
        summaryTopics: [label]);
    p.summaries.add(Summary(range: '(0,1)', topicId: label.id));
    p.boundaries.add(Boundary(range: '(1,2)'));
    final s = Sheet(rootTopic: Topic(title: 'R', attached: [p]));
    final l = lay(s);
    final sum = l.summaries.single;
    expect(sum.bracket.left, greaterThan(l.rects[p.attached[0].id]!.right));
    expect(sum.bracket.top, l.rects[p.attached[0].id]!.top);
    expect(l.rects[label.id]!.left, greaterThan(sum.bracket.right));
    final bd = l.boundaries.single.rect;
    expect(bd.contains(l.rects[p.attached[2].id]!.center), isTrue);
    expect(bd.contains(l.rects[p.attached[0].id]!.center), isFalse);
    expect(overlap(l, treeIds(s)), isNull);
  });

  test('boundary is drawn around a folded topic and a leaf topic', () {
    final folded = Topic(
        title: 'F',
        folded: true,
        attached: [Topic(title: 'x')],
        boundaries: [Boundary(range: 'master')]);
    final leaf = Topic(title: 'L', boundaries: [Boundary(range: 'master')]);
    final l = lay(Sheet(rootTopic: Topic(title: 'R', attached: [folded, leaf])));
    expect(l.boundaries, hasLength(2));
    expect(l.boundaries[0].rect.contains(l.rects[folded.id]!.center), isTrue);
  });

  test('tall summary label pushes later siblings down (no overlap)', () {
    final label = Topic(title: 'Big');
    final p = Topic(
        title: 'P',
        attached: [Topic(title: 'a'), Topic(title: 'b')],
        summaryTopics: [label]);
    p.summaries.add(Summary(range: '(0,0)', topicId: label.id));
    final s = Sheet(rootTopic: Topic(title: 'R', attached: [p]));
    final l = MapLayouter((t, d) => t.id == label.id ? const Size(60, 120) : fake(t, d))
        .layout(s);
    expect(overlap(l, treeIds(s)), isNull);
  });

  test('floating topic is placed around its position', () {
    final f = Topic(title: 'F', position: Point2(400, -300));
    final l = lay(Sheet(rootTopic: Topic(title: 'R', detached: [f])));
    expect(l.rects[f.id]!.center.dx, closeTo(400, 0.01));
    expect(l.rects[f.id]!.center.dy, closeTo(-300, 0.01));
  });

  test('random maps never overlap', () {
    for (var seed = 0; seed < 20; seed++) {
      final s = randomSheet(150, seed);
      final l = lay(s);
      expect(l.rects.length, 150);
      expect(overlap(l, treeIds(s)), isNull, reason: 'seed $seed');
    }
  });

  test('2000 topics lay out quickly', () {
    final s = randomSheet(2000, 1);
    final layouter = MapLayouter(fake);
    layouter.layout(s); // warm up
    final sw = Stopwatch()..start();
    layouter.layout(s);
    sw.stop();
    expect(sw.elapsedMilliseconds, lessThan(50));
  });

  test('real text measurement gives sensible sizes', () {
    final m = TextMeasurer();
    final root = m(Topic(title: 'Central Topic'), 0);
    final sub = m(Topic(title: 'Central Topic'), 2);
    expect(root.width, greaterThan(sub.width));
    final long = m(Topic(title: 'word ' * 100), 2);
    expect(long.width, lessThanOrEqualTo(240 + 20));
    expect(long.height, greaterThan(sub.height * 3));
  });

  // Real Xmind templates (local only): no overlaps in any sheet.
  final dir = Directory('test/fixtures/xmind');
  final files = dir.existsSync()
      ? (dir.listSync().whereType<File>().toList()
        ..sort((a, b) => a.path.compareTo(b.path)))
      : <File>[];
  for (final f in files) {
    test('no overlaps in ${f.uri.pathSegments.last}', () {
      final doc = XmindFile.decode(f.readAsBytesSync());
      final m = TextMeasurer();
      for (final s in doc.map.sheets) {
        final l = MapLayouter(m.call).layout(s);
        expect(overlap(l, treeIds(s)), isNull, reason: s.title);
      }
    });
  }
}
