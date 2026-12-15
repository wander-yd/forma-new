import 'package:flutter_test/flutter_test.dart';
import 'package:mindmap/canvas/drag_drop.dart';
import 'package:mindmap/editor/commands.dart';
import 'package:mindmap/editor/editor_state.dart';
import 'package:mindmap/layout/layout.dart';
import 'package:mindmap/layout/measure.dart';
import 'package:mindmap/model/mind_map.dart';

/// Root ─ right: A(A1, A2), B   left: C(C1), D
Sheet sheet() => Sheet(
  rootTopic: Topic(
    id: 'root',
    title: 'Root',
    attached: [
      Topic(
        id: 'a',
        title: 'A',
        attached: [
          Topic(id: 'a1', title: 'A1'),
          Topic(id: 'a2', title: 'A2'),
        ],
      ),
      Topic(id: 'b', title: 'B'),
      Topic(
        id: 'c',
        title: 'C',
        attached: [Topic(id: 'c1', title: 'C1')],
      ),
      Topic(id: 'd', title: 'D'),
    ],
  ),
);

MapLayout layoutOf(Sheet s) => MapLayouter(TextMeasurer().call).layout(s);

List<String> kids(Sheet s, String id) =>
    s.topicById(id)!.attached.map((t) => t.id).toList();

void main() {
  late Sheet s;
  late MapLayout l;
  setUp(() {
    s = sheet();
    l = layoutOf(s);
  });

  Drop? dropAt(Offset p, List<String> ids) =>
      dropTarget(l, s, p, draggableTopics(s, ids));

  /// Drops [ids] at [p] through an editor; returns it (for undo checks).
  EditorState drop(Offset p, List<String> ids) {
    final ed = EditorState(s);
    final dragged = draggableTopics(s, ids);
    final d = dropTarget(l, s, p, dragged)!;
    ed.execute(dropCommand(s, l, d, dragged, ids.first)!);
    return ed;
  }

  test('layout is as the test expects', () {
    expect(l.sides['a'], 1);
    expect(l.sides['b'], 1);
    expect(l.sides['c'], -1);
    expect(l.sides['d'], -1);
  });

  test('over a topic: becomes its last child', () {
    final d = dropAt(l.rects['a2']!.center, ['b']);
    expect(d, isA<DropInto>());
    expect((d as DropInto).parentId, 'a2');
    final ed = drop(l.rects['a2']!.center, ['b']);
    expect(kids(s, 'a2'), ['b']);
    expect(ed.selection, ['b']);
    ed.undo();
    expect(kids(s, 'root'), ['a', 'b', 'c', 'd']);
  });

  test('just below a topic: goes between it and the next sibling', () {
    final r = l.rects['a1']!;
    drop(Offset(r.center.dx, r.bottom + 4), ['b']);
    expect(kids(s, 'a'), ['a1', 'b', 'a2']);
  });

  test('just above a topic on the left: lands above it on screen', () {
    final r = l.rects['c']!;
    drop(Offset(r.center.dx, r.top - 4), ['b']);
    final l2 = layoutOf(s);
    expect(l2.sides['b'], -1);
    expect(l2.rects['b']!.center.dy, lessThan(l2.rects['c']!.center.dy));
  });

  test('into itself or its own subtree is not allowed', () {
    expect(dropAt(l.rects['a1']!.center, ['a']), isNull);
    expect(dropAt(l.rects['a']!.center, ['a']), isNull);
  });

  test('empty space: becomes a floating topic at that point', () {
    final p = l.bounds.bottomRight + const Offset(100, 100);
    expect(dropAt(p, ['a1']), isA<DropFloating>());
    final ed = drop(p, ['a1']);
    final a1 = s.topicById('a1')!;
    expect(s.rootTopic.detached, [a1]);
    expect(a1.position!.x, p.dx);
    expect(a1.position!.y, p.dy);
    // The layout puts it there.
    expect(layoutOf(s).rects['a1']!.center.dx, closeTo(p.dx, 0.01));
    ed.undo();
    expect(kids(s, 'a'), ['a1', 'a2']);
  });

  test('dropping where it already is changes nothing', () {
    final r = l.rects['a1']!;
    final dragged = draggableTopics(s, ['a2']);
    final d = dropTarget(l, s, Offset(r.center.dx, r.bottom + 4), dragged)!;
    expect(dropCommand(s, l, d, dragged, 'a2'), isNull);
  });

  test('several topics move together, in order, as one undo step', () {
    final ed = drop(l.rects['d']!.center, ['b', 'a1']);
    expect(kids(s, 'd'), ['b', 'a1']);
    expect(ed.selection, ['b', 'a1']);
    ed.undo();
    expect(kids(s, 'root'), ['a', 'b', 'c', 'd']);
    expect(kids(s, 'a'), ['a1', 'a2']);
  });

  test(
    'draggable topics skip the root and topics inside other dragged ones',
    () {
      expect(draggableTopics(s, ['root', 'a', 'a1', 'b']).map((t) => t.id), [
        'a',
        'b',
      ]);
    },
  );

  test('Batch moves pass through MoveTopic validation', () {
    expect(
      () => MoveTopic('a', 'a1', 0).apply(sheet()),
      throwsA(isA<CommandException>()),
    );
  });
}
