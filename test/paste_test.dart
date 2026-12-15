import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindmap/editor/editor_state.dart';
import 'package:mindmap/editor/map_clipboard.dart';
import 'package:mindmap/editor/paste_rules.dart';
import 'package:mindmap/model/mind_map.dart';

import 'commands_test.dart' show sample, snap;
import 'editing_test.dart'
    show pump, tapTopic, key, screenCentre, canvas, stamp;

List<String> titles(Topic t) => t.attached.map((c) => c.title).toList();

/// A clipboard that never touches the platform.
MapClipboard fakeClipboard() {
  final c = MapClipboard();
  String? text;
  c.writeText = (s) async => text = s;
  c.readText = () async => text;
  return c;
}

void main() {
  group('paste rules', () {
    test('copy skips topics inside another selected topic', () {
      final s = sample();
      final clip = copyTopics(s, ['a1', 'a', 'c']);
      expect(clip.topics.map((t) => t['title']), ['A', 'C']);
    });

    test('copy keeps relationships only between copied topics', () {
      final s = sample();
      expect(copyTopics(s, ['a']).relationships, isEmpty); // a1 → f
      expect(copyTopics(s, ['a', 'f']).relationships, hasLength(1));
    });

    test('materialize gives new ids each time and fixes summary links', () {
      final s = sample();
      final clip = copyTopics(s, ['a', 'f']);
      final p1 = materialize(clip), p2 = materialize(clip);
      final old = s.allTopics.map((t) => t.id).toSet();
      final ids1 = p1.topics.expand((t) => t.walk()).map((t) => t.id);
      final ids2 = p2.topics.expand((t) => t.walk()).map((t) => t.id);
      expect(ids1.toSet().intersection(old), isEmpty);
      expect(ids1.toSet().intersection(ids2.toSet()), isEmpty);
      final a = p1.topics.first;
      expect(a.summaries.single.topicId, a.summaryTopics.single.id);
      final r = p1.relationships.single;
      expect(r.end1Id, a.attached.first.id);
      expect(r.end2Id, p1.topics.last.id);
    });

    test('plain text: one topic per line, side by side, bullets dropped', () {
      final clip = textToClip('Milk\n  - Eggs\n\n\t1. Bread\n');
      expect(clip.topics.map((t) => t['title']), ['Milk', 'Eggs', 'Bread']);
    });

    test('clipToText indents children with tabs', () {
      final s = sample();
      expect(clipToText(copyTopics(s, ['b'])), 'B\n\tB1');
    });

    test('encode / decode round trip; other text is not a clip', () {
      final clip = copyTopics(sample(), ['b']);
      final back = decodeClip(encodeClip(clip))!;
      expect(back.topics.single['title'], 'B');
      expect(decodeClip('hello'), isNull);
      expect(decodeClip('{"x":1}'), isNull);
    });
  });

  group('editor paste / duplicate', () {
    test('paste goes under each selected topic; one undo', () {
      final s = sample();
      final ed = EditorState(s)..select(['b1']);
      final clip = ed.copySelection()!;
      final before = snap(s);
      ed.select(['b', 'c']);
      ed.paste(clip);
      expect(titles(s.topicById('b')!), ['B1', 'B1']);
      expect(titles(s.topicById('c')!), ['B1']);
      expect(ed.selection, hasLength(2));
      expect(ed.selection, isNot(contains('b1')));
      ed.undo();
      expect(snap(s), before);
    });

    test('paste unfolds the target; undo folds it again', () {
      final s = sample();
      s.topicById('b')!.folded = true;
      final ed = EditorState(s)..select(['c']);
      final clip = ed.copySelection()!;
      ed.select(['b']);
      ed.paste(clip);
      expect(s.topicById('b')!.folded, isFalse);
      ed.undo();
      expect(s.topicById('b')!.folded, isTrue);
    });

    test('paste on a summary label goes to the summarised topic', () {
      final s = sample();
      final ed = EditorState(s)..select(['c']);
      final clip = ed.copySelection()!;
      ed.select(['sum']);
      ed.paste(clip);
      expect(titles(s.topicById('a')!), ['A1', 'A2', 'A3', 'C']);
    });

    test('paste with nothing selected makes floating topics', () {
      final s = sample();
      final ed = EditorState(s)..select(['c']);
      final clip = ed.copySelection()!;
      ed.select([]);
      ed.paste(clip);
      expect(s.rootTopic.detached.map((t) => t.title), ['F', 'C']);
    });

    test('cut removes the branch; paste brings it back with new ids', () {
      final s = sample();
      final ed = EditorState(s)..select(['b']);
      final clip = ed.cutSelection()!;
      expect(s.topicById('b'), isNull);
      ed.select(['c']);
      ed.paste(clip);
      expect(titles(s.topicById('c')!), ['B']);
      expect(s.topicById('c')!.attached.single.attached.single.title, 'B1');
    });

    test('cut of the root copies it but deletes nothing', () {
      final s = sample();
      final ed = EditorState(s)..select(['root']);
      expect(ed.cutSelection(), isNotNull);
      expect(s.topicById('a'), isNotNull);
    });

    test('duplicate puts a copy right after each topic; one undo', () {
      final s = sample();
      final before = snap(s);
      final ed = EditorState(s)..select(['b', 'a2', 'f']);
      ed.duplicate();
      expect(titles(s.rootTopic), ['A', 'B', 'B', 'C']);
      expect(titles(s.topicById('a')!), ['A1', 'A2', 'A2', 'A3']);
      final floats = s.rootTopic.detached;
      expect(floats.map((t) => t.title), ['F', 'F']);
      expect(floats.last.position!.y, floats.first.position!.y + 80);
      expect(ed.selection, hasLength(3));
      ed.undo();
      expect(snap(s), before);
    });

    test('duplicate copies relationships between the duplicated topics', () {
      final s = sample();
      final ed = EditorState(s)..select(['a', 'f']);
      ed.duplicate();
      expect(s.relationships, hasLength(2));
    });

    test('select all selects every topic', () {
      final s = sample();
      final ed = EditorState(s)..selectAll();
      expect(ed.selection.toSet(), s.allTopics.map((t) => t.id).toSet());
    });
  });

  group('MapClipboard', () {
    test(
      'our own copy keeps everything; foreign text becomes topics',
      () async {
        final s = sample();
        s.topicById('b')!.notes = 'secret note';
        final cb = fakeClipboard();
        final ed = EditorState(s)..select(['b']);
        await cb.copy(ed);
        ed.select(['c']);
        await cb.paste(ed);
        expect(s.topicById('c')!.attached.single.notes, 'secret note');

        await cb.writeText('X\nY');
        ed.select(['c']);
        await cb.paste(ed);
        expect(titles(s.topicById('c')!), ['B', 'X', 'Y']);
      },
    );
  });

  group('on the canvas', () {
    setUp(() {
      final cb = fakeClipboard();
      MapClipboard.instance
        ..readText = cb.readText
        ..writeText = cb.writeText;
    });

    testWidgets('Ctrl+C / Ctrl+V / Ctrl+D / Ctrl+A', (tester) async {
      final s = await pump(tester);
      await tapTopic(tester, 'a1');
      await key(tester, LogicalKeyboardKey.keyC, ctrl: true);
      await tapTopic(tester, 'b');
      await key(tester, LogicalKeyboardKey.keyV, ctrl: true);
      expect(titles(s.topicById('b')!), ['A1']);
      await tapTopic(tester, 'd');
      await key(tester, LogicalKeyboardKey.keyD, ctrl: true);
      expect(titles(s.rootTopic), ['A', 'B', 'C', 'D', 'D']);
      await key(tester, LogicalKeyboardKey.keyA, ctrl: true);
      expect(canvas.editor.selection, hasLength(s.allTopics.length));
    });

    testWidgets('long press opens the menu; Duplicate works from it', (
      tester,
    ) async {
      final s = await pump(tester);
      final g = await tester.createGesture();
      await g.down(screenCentre(tester, 'b'), timeStamp: stamp(tester));
      await tester.pump(const Duration(milliseconds: 400));
      await g.up(timeStamp: stamp(tester));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('topicMenu')), findsOneWidget);

      await tester.tap(find.byKey(const Key('menuDuplicate')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('topicMenu')), findsNothing);
      expect(titles(s.rootTopic), ['A', 'B', 'B', 'C', 'D']);
    });

    testWidgets('moving after the long press drags and closes the menu', (
      tester,
    ) async {
      final s = await pump(tester);
      final from = screenCentre(tester, 'b');
      final g = await tester.createGesture();
      await g.down(from, timeStamp: stamp(tester));
      await tester.pump(const Duration(milliseconds: 400));
      expect(find.byKey(const Key('topicMenu')), findsOneWidget);
      await g.moveTo(screenCentre(tester, 'a'), timeStamp: stamp(tester));
      await tester.pump();
      expect(find.byKey(const Key('topicMenu')), findsNothing);
      await g.up(timeStamp: stamp(tester));
      await tester.pumpAndSettle();
      expect(titles(s.topicById('a')!), ['A1', 'A2', 'B']);
    });

    testWidgets('a tap elsewhere only closes the menu', (tester) async {
      await pump(tester);
      final g = await tester.createGesture();
      await g.down(screenCentre(tester, 'b'), timeStamp: stamp(tester));
      await tester.pump(const Duration(milliseconds: 400));
      await g.up(timeStamp: stamp(tester));
      await tester.pumpAndSettle();
      // An empty corner: a normal tap there would clear the selection.
      final g2 = await tester.createGesture();
      await g2.down(const Offset(1550, 250), timeStamp: stamp(tester));
      await g2.up(timeStamp: stamp(tester));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('topicMenu')), findsNothing);
      expect(canvas.editor.selection, ['b']);
    });
  });
}
