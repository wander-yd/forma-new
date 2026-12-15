import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:mindmap/editor/commands.dart';
import 'package:mindmap/editor/editor_state.dart';
import 'package:mindmap/io/xmind_file.dart';
import 'package:mindmap/model/mind_map.dart';

String snap(Sheet s) => jsonEncode(s.toJson());

/// Root
///  ├ A ─ A1, A2, A3   (summary over A1..A2, boundary over A2..A3)
///  ├ B ─ B1
///  └ C
///  floating F;  relationship A1 → F
Sheet sample() {
  final a1 = Topic(id: 'a1', title: 'A1');
  final sumLabel = Topic(id: 'sum', title: 'Sum');
  final a = Topic(id: 'a', title: 'A', attached: [
    a1,
    Topic(id: 'a2', title: 'A2'),
    Topic(id: 'a3', title: 'A3'),
  ], summaryTopics: [
    sumLabel
  ], summaries: [
    Summary(id: 's1', range: '(0,1)', topicId: 'sum')
  ], boundaries: [
    Boundary(id: 'bd', range: '(1,2)')
  ]);
  final root = Topic(id: 'root', title: 'Root', attached: [
    a,
    Topic(id: 'b', title: 'B', attached: [Topic(id: 'b1', title: 'B1')]),
    Topic(id: 'c', title: 'C'),
  ], detached: [
    Topic(id: 'f', title: 'F', position: Point2(1, 2))
  ]);
  return Sheet(
      id: 'sheet',
      rootTopic: root,
      relationships: [Relationship(id: 'r', end1Id: 'a1', end2Id: 'f')]);
}

/// Applies [cmd] via an editor, checks undo restores and redo re-applies.
EditorState roundTrip(Command cmd, {Sheet? sheet}) {
  final ed = EditorState(sheet ?? sample());
  final before = snap(ed.sheet);
  ed.execute(cmd);
  final after = snap(ed.sheet);
  ed.undo();
  expect(snap(ed.sheet), before, reason: 'undo should restore');
  ed.redo();
  expect(snap(ed.sheet), after, reason: 'redo should re-apply');
  return ed;
}

List<String> titles(Topic t) => t.attached.map((x) => x.title).toList();

void main() {
  test('AddChild appends, unfolds, selects new topic', () {
    final s = sample();
    s.topicById('b')!.folded = true;
    final ed = roundTrip(AddChild('b'), sheet: s);
    final b = ed.sheet.topicById('b')!;
    expect(titles(b), ['B1', 'Subtopic']);
    expect(b.folded, isFalse);
    expect(ed.selection, [b.attached.last.id]);
    expect(ed.sheet.topicById(b.attached.last.id)!.parent, same(b));
  });

  test('child of root is called Main Topic', () {
    final ed = roundTrip(AddChild('root'));
    expect(ed.sheet.rootTopic.attached.last.title, 'Main Topic');
  });

  test('AddSibling after/before shifts summary and boundary ranges', () {
    var ed = roundTrip(AddSibling('a1'));
    var a = ed.sheet.topicById('a')!;
    expect(titles(a), ['A1', 'Subtopic', 'A2', 'A3']);
    expect(a.summaries.single.range, '(0,2)'); // grew around the insert
    expect(a.boundaries.single.range, '(2,3)'); // shifted right

    ed = roundTrip(AddSibling('a1', before: true));
    a = ed.sheet.topicById('a')!;
    expect(titles(a), ['Subtopic', 'A1', 'A2', 'A3']);
    expect(a.summaries.single.range, '(1,2)');
  });

  test('AddSibling on root is rejected; editor falls back to child', () {
    expect(() => AddSibling('root').apply(sample()),
        throwsA(isA<CommandException>()));
    final ed = EditorState(sample())..select(['root']);
    ed.addSibling();
    expect(ed.sheet.rootTopic.attached.length, 4);
  });

  test('EditTitle and ToggleFold undo', () {
    final ed = roundTrip(EditTitle('c', 'New C'));
    expect(ed.sheet.topicById('c')!.title, 'New C');
    roundTrip(ToggleFold('a'));
  });

  test('Delete removes subtree, relationships, ranges; selects next sibling',
      () {
    final ed = EditorState(sample())..select(['a']);
    final before = snap(ed.sheet);
    ed.deleteSelected();
    expect(titles(ed.sheet.rootTopic), ['B', 'C']);
    expect(ed.sheet.topicById('a1'), isNull);
    expect(ed.sheet.relationships, isEmpty);
    expect(ed.selection, ['b']);
    ed.undo();
    expect(snap(ed.sheet), before);
    expect(ed.selection, ['a']);
  });

  test('Delete last child selects previous, only child selects parent', () {
    var ed = EditorState(sample())..select(['c']);
    ed.deleteSelected();
    expect(ed.selection, ['b']);
    ed = EditorState(sample())..select(['b1']);
    ed.deleteSelected();
    expect(ed.selection, ['b']);
  });

  test('Delete adjusts ranges and drops a range that becomes empty', () {
    var ed = roundTrip(DeleteTopics(['a1']));
    var a = ed.sheet.topicById('a')!;
    expect(a.summaries.single.range, '(0,0)');
    expect(a.boundaries.single.range, '(0,1)');

    ed = roundTrip(DeleteTopics(['a1', 'a2']));
    a = ed.sheet.topicById('a')!;
    expect(a.summaries, isEmpty);
    expect(a.summaryTopics, isEmpty);
    expect(a.boundaries.single.range, '(0,0)');
  });

  test('Delete ignores root and topics inside other selected subtrees', () {
    final ed = roundTrip(DeleteTopics(['root', 'a', 'a2', 'f', 'sum']));
    expect(titles(ed.sheet.rootTopic), ['B', 'C']);
    expect(ed.sheet.rootTopic.detached, isEmpty);
  });

  test('Delete a summary label removes its summary', () {
    final ed = roundTrip(DeleteTopics(['sum']));
    expect(ed.sheet.topicById('a')!.summaries, isEmpty);
  });

  test('Move to another parent, within same parent, and invalid moves', () {
    var ed = roundTrip(MoveTopic('a2', 'b', 0));
    expect(titles(ed.sheet.topicById('b')!), ['A2', 'B1']);
    expect(titles(ed.sheet.topicById('a')!), ['A1', 'A3']);
    expect(ed.sheet.topicById('a2')!.parent!.id, 'b');

    ed = roundTrip(MoveTopic('a3', 'a', 0));
    expect(titles(ed.sheet.topicById('a')!), ['A3', 'A1', 'A2']);

    expect(() => MoveTopic('a', 'a1', 0).apply(sample()),
        throwsA(isA<CommandException>()));
    expect(() => MoveTopic('root', 'a', 0).apply(sample()),
        throwsA(isA<CommandException>()));
    expect(() => MoveTopic('sum', 'a', 0).apply(sample()),
        throwsA(isA<CommandException>())); // summary labels can't be moved
  });

  test('Move a floating topic under a parent drops its position', () {
    final ed = roundTrip(MoveTopic('f', 'c', 0));
    final f = ed.sheet.topicById('f')!;
    expect(f.parent!.id, 'c');
    expect(f.position, isNull);
    expect(ed.sheet.rootTopic.detached, isEmpty);
    expect(ed.selection, ['f']);
  });

  test('Detach turns a topic into a floating topic, keeping ranges right', () {
    var ed = roundTrip(DetachTopic('a1', Point2(300, -40)));
    final a1 = ed.sheet.topicById('a1')!;
    expect(a1.parent!.isRoot, isTrue);
    expect(ed.sheet.rootTopic.detached.map((t) => t.id), ['f', 'a1']);
    expect(a1.position!.x, 300);
    expect(a1.position!.y, -40);
    final a = ed.sheet.topicById('a')!;
    expect(titles(a), ['A2', 'A3']);
    expect(a.summaries.single.range, '(0,0)');
    expect(a.boundaries.single.range, '(0,1)');
    expect(ed.sheet.relationships.single.end1Id, 'a1'); // kept

    // Moving an existing floating topic just changes its place.
    ed = roundTrip(DetachTopic('f', Point2(5, 6)));
    expect(ed.sheet.rootTopic.detached.single.position!.x, 5);

    expect(() => DetachTopic('root', Point2(0, 0)).apply(sample()),
        throwsA(isA<CommandException>()));
  });

  test('Batch of moves is one undo step and selects all moved topics', () {
    final ed = roundTrip(Batch(
      [MoveTopic('a2', 'b', 1), MoveTopic('c', 'b', 2)],
      select: ['a2', 'c'],
    ));
    expect(titles(ed.sheet.topicById('b')!), ['B1', 'A2', 'C']);
    expect(ed.selection, ['a2', 'c']);
  });

  test('a failed command leaves history and sheet untouched', () {
    final ed = EditorState(sample());
    final before = snap(ed.sheet);
    expect(() => ed.execute(MoveTopic('a', 'a1', 0)),
        throwsA(isA<CommandException>()));
    expect(snap(ed.sheet), before);
    expect(ed.canUndo, isFalse);
  });

  test('Batch undoes as one step; new command clears redo', () {
    final ed = EditorState(sample());
    final before = snap(ed.sheet);
    ed.execute(Batch([EditTitle('a', 'X'), DeleteTopics(['c'])]));
    ed.undo();
    expect(snap(ed.sheet), before);
    expect(ed.canUndo, isFalse);
    ed.redo();
    ed.undo();
    ed.execute(EditTitle('b', 'Y'));
    expect(ed.canRedo, isFalse);
  });

  test('200 random edits all undo back to the start and redo to the end', () {
    final rnd = Random(42);
    final ed = EditorState(sample());
    final start = snap(ed.sheet);
    var done = 0;
    while (done < 200) {
      final all = ed.sheet.allTopics.toList();
      final t = all[rnd.nextInt(all.length)];
      final Command cmd = switch (rnd.nextInt(6)) {
        0 => AddChild(t.id),
        1 => AddSibling(t.id, before: rnd.nextBool()),
        2 => DeleteTopics([t.id, all[rnd.nextInt(all.length)].id]),
        3 => EditTitle(t.id, 'T$done'),
        4 => ToggleFold(t.id),
        _ => MoveTopic(t.id, all[rnd.nextInt(all.length)].id, rnd.nextInt(4)),
      };
      try {
        ed.execute(cmd);
        done++;
      } on CommandException {
        // invalid random pick (e.g. sibling of root); try another
      }
    }
    final end = snap(ed.sheet);
    while (ed.canUndo) {
      ed.undo();
    }
    expect(snap(ed.sheet), start);
    while (ed.canRedo) {
      ed.redo();
    }
    expect(snap(ed.sheet), end);
    // Parent links and the index still agree with the tree.
    for (final t in ed.sheet.allTopics) {
      expect(ed.sheet.topicById(t.id), same(t));
      for (final c in t.allChildren) {
        expect(c.parent, same(t));
      }
    }
  });

  // Same random test on real Xmind templates (local fixtures only).
  final dir = Directory('test/fixtures/xmind');
  final files = dir.existsSync()
      ? dir.listSync().whereType<File>().take(5).toList()
      : <File>[];
  for (final f in files) {
    test('random edits undo cleanly on ${f.uri.pathSegments.last}', () {
      final sheet = XmindFile.decode(f.readAsBytesSync()).map.sheets.first;
      final rnd = Random(7);
      final ed = EditorState(sheet);
      final start = snap(ed.sheet);
      for (var n = 0; n < 100; n++) {
        final all = ed.sheet.allTopics.toList();
        final t = all[rnd.nextInt(all.length)];
        try {
          ed.execute(switch (rnd.nextInt(4)) {
            0 => AddSibling(t.id),
            1 => DeleteTopics([t.id]),
            2 => MoveTopic(t.id, all[rnd.nextInt(all.length)].id, 0),
            _ => AddChild(t.id),
          });
        } on CommandException {
          // skip invalid pick
        }
      }
      while (ed.canUndo) {
        ed.undo();
      }
      expect(snap(ed.sheet), start);
    });
  }
}
