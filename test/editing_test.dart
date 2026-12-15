import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindmap/canvas/drag_drop.dart';
import 'package:mindmap/canvas/map_canvas.dart';
import 'package:mindmap/layout/measure.dart';
import 'package:mindmap/main.dart';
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

late MapCanvasState canvas;

Future<Sheet> pump(WidgetTester tester) async {
  tester.view.physicalSize = const Size(1600, 1200);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final s = sheet();
  await tester.pumpWidget(MindmapApp(sheet: s));
  await tester.pumpAndSettle();
  canvas = tester.state<MapCanvasState>(find.byType(MapCanvas));
  return s;
}

Offset screenCentre(WidgetTester tester, String id) {
  final box = tester.renderObject<RenderBox>(find.byType(InteractiveViewer));
  return box.localToGlobal(canvas.screenRectOf(id)!.center);
}

/// Test clock as a pointer-event time stamp (tapAt would stamp zero).
Duration stamp(WidgetTester tester) =>
    Duration(microseconds: tester.binding.clock.now().microsecondsSinceEpoch);

Future<void> tapTopic(WidgetTester tester, String id) async {
  final g = await tester.createGesture();
  await g.down(screenCentre(tester, id), timeStamp: stamp(tester));
  await g.up(timeStamp: stamp(tester));
  await tester.pump(const Duration(milliseconds: 50));
}

Future<void> key(
  WidgetTester tester,
  LogicalKeyboardKey k, {
  bool shift = false,
  bool ctrl = false,
}) async {
  if (shift) await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
  if (ctrl) await tester.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
  await tester.sendKeyEvent(k);
  if (ctrl) await tester.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
  if (shift) await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
  await tester.pumpAndSettle();
}

List<String> sel() => canvas.editor.selection;
final editorBox = find.byKey(const Key('titleEditor'));

void main() {
  testWidgets('double tap opens editor; Enter saves; undo restores', (
    tester,
  ) async {
    final s = await pump(tester);
    await tapTopic(tester, 'b');
    await tapTopic(tester, 'b');
    await tester.pumpAndSettle();
    expect(editorBox, findsOneWidget);
    // Old title is fully selected, so typing replaces it.
    final field = tester.widget<TextField>(find.byType(TextField));
    expect(
      field.controller!.selection,
      const TextSelection(baseOffset: 0, extentOffset: 1),
    );

    await tester.enterText(find.byType(TextField), 'New B');
    await key(tester, LogicalKeyboardKey.enter);
    expect(editorBox, findsNothing);
    expect(s.topicById('b')!.title, 'New B');

    await key(tester, LogicalKeyboardKey.keyZ, ctrl: true);
    expect(s.topicById('b')!.title, 'B');
  });

  testWidgets('two single taps far apart in time do not edit', (tester) async {
    await pump(tester);
    await tapTopic(tester, 'b');
    await tester.pump(const Duration(milliseconds: 600));
    await tapTopic(tester, 'b');
    await tester.pumpAndSettle();
    expect(editorBox, findsNothing);
  });

  // The app draws no frames while idle, so timing must not use frame times.
  testWidgets('slow second tap with no frames in between does not edit', (
    tester,
  ) async {
    await pump(tester);
    await tapTopic(tester, 'b');
    await tester.binding.delayed(const Duration(seconds: 10)); // no frames
    await tapTopic(tester, 'b');
    await tester.pumpAndSettle();
    expect(editorBox, findsNothing);
  });

  testWidgets('quick double tap after a long idle still edits', (tester) async {
    await pump(tester);
    await tester.binding.delayed(const Duration(seconds: 10)); // no frames
    await tapTopic(tester, 'b');
    await tapTopic(tester, 'b');
    await tester.pumpAndSettle();
    expect(editorBox, findsOneWidget);
  });

  testWidgets('Escape cancels; unchanged title adds no history', (
    tester,
  ) async {
    final s = await pump(tester);
    await tapTopic(tester, 'b');
    await key(tester, LogicalKeyboardKey.f2);
    await tester.enterText(find.byType(TextField), 'zzz');
    await key(tester, LogicalKeyboardKey.escape);
    expect(s.topicById('b')!.title, 'B');
    expect(editorBox, findsNothing);

    await key(tester, LogicalKeyboardKey.space);
    await key(tester, LogicalKeyboardKey.enter);
    expect(canvas.editor.canUndo, isFalse);
  });

  testWidgets('Shift+Enter inserts a line break in the title', (tester) async {
    final s = await pump(tester);
    await tapTopic(tester, 'b');
    await key(tester, LogicalKeyboardKey.f2);
    await tester.enterText(find.byType(TextField), 'one');
    await key(tester, LogicalKeyboardKey.enter, shift: true);
    expect(editorBox, findsOneWidget);
    final soFar = tester
        .widget<TextField>(find.byType(TextField))
        .controller!
        .text;
    await tester.enterText(find.byType(TextField), '${soFar}two');
    await key(tester, LogicalKeyboardKey.enter);
    expect(s.topicById('b')!.title, 'one\ntwo');
  });

  testWidgets('Ctrl+Enter also inserts a line break', (tester) async {
    final s = await pump(tester);
    await tapTopic(tester, 'b');
    await key(tester, LogicalKeyboardKey.f2);
    await tester.enterText(find.byType(TextField), 'one');
    await key(tester, LogicalKeyboardKey.enter, ctrl: true);
    expect(editorBox, findsOneWidget);
    await key(tester, LogicalKeyboardKey.enter);
    expect(s.topicById('b')!.title, 'one\n');
  });

  testWidgets('Escape on the map clears the selection', (tester) async {
    await pump(tester);
    await tapTopic(tester, 'b');
    expect(canvas.editor.selection, ['b']);
    await key(tester, LogicalKeyboardKey.escape);
    expect(canvas.editor.selection, isEmpty);
    // Arrow keys then start again from the root.
    await key(tester, LogicalKeyboardKey.arrowRight);
    expect(canvas.editor.selection, [canvas.editor.sheet.rootTopic.id]);
  });

  testWidgets('Tab adds a child and opens its editor; typing names it', (
    tester,
  ) async {
    final s = await pump(tester);
    await tapTopic(tester, 'b');
    await key(tester, LogicalKeyboardKey.tab);
    final b = s.topicById('b')!;
    expect(b.attached, hasLength(1));
    expect(editorBox, findsOneWidget);
    await tester.enterText(find.byType(TextField), 'Typed');
    await key(tester, LogicalKeyboardKey.enter);
    expect(b.attached.single.title, 'Typed');
    // One undo removes the title, the next removes the topic.
    await key(tester, LogicalKeyboardKey.keyZ, ctrl: true);
    expect(b.attached.single.title, 'Subtopic');
    await key(tester, LogicalKeyboardKey.keyZ, ctrl: true);
    expect(b.attached, isEmpty);
    await key(tester, LogicalKeyboardKey.keyY, ctrl: true);
    expect(b.attached, hasLength(1));
  });

  testWidgets('Enter / Shift+Enter add siblings after / before', (
    tester,
  ) async {
    final s = await pump(tester);
    await tapTopic(tester, 'a1');
    await key(tester, LogicalKeyboardKey.enter);
    await key(tester, LogicalKeyboardKey.escape);
    await tapTopic(tester, 'a1');
    await key(tester, LogicalKeyboardKey.enter, shift: true);
    await key(tester, LogicalKeyboardKey.escape);
    expect(s.topicById('a')!.attached.map((t) => t.title), [
      'Subtopic',
      'A1',
      'Subtopic',
      'A2',
    ]);
  });

  testWidgets('Delete removes topic; while editing it only edits text', (
    tester,
  ) async {
    final s = await pump(tester);
    await tapTopic(tester, 'b');
    await key(tester, LogicalKeyboardKey.f2);
    await key(tester, LogicalKeyboardKey.delete);
    expect(s.topicById('b'), isNotNull);
    await key(tester, LogicalKeyboardKey.escape);
    await key(tester, LogicalKeyboardKey.delete);
    expect(s.topicById('b'), isNull);
  });

  testWidgets('slash folds and unfolds', (tester) async {
    final s = await pump(tester);
    await tapTopic(tester, 'a');
    await key(tester, LogicalKeyboardKey.slash);
    expect(s.topicById('a')!.folded, isTrue);
    expect(canvas.layout.rects.containsKey('a1'), isFalse);
    await key(tester, LogicalKeyboardKey.slash);
    expect(s.topicById('a')!.folded, isFalse);
    // Xmind Android's own binding is Ctrl+/.
    await key(tester, LogicalKeyboardKey.slash, ctrl: true);
    expect(s.topicById('a')!.folded, isTrue);
  });

  testWidgets('arrow keys follow the screen on both sides', (tester) async {
    await pump(tester);
    expect(canvas.layout.sides['a'], 1);
    expect(canvas.layout.sides['c'], -1);
    await tapTopic(tester, 'root');

    await key(tester, LogicalKeyboardKey.arrowRight);
    expect(sel(), ['a']);
    await key(tester, LogicalKeyboardKey.arrowRight);
    expect(sel().single, anyOf('a1', 'a2'));
    await key(tester, LogicalKeyboardKey.arrowLeft);
    expect(sel(), ['a']);
    await key(tester, LogicalKeyboardKey.arrowDown);
    expect(sel(), ['b']);
    await key(tester, LogicalKeyboardKey.arrowDown);
    expect(sel(), ['b'], reason: 'no sibling below');
    await key(tester, LogicalKeyboardKey.arrowLeft);
    expect(sel(), ['root']);

    // Left side mirrors: left goes outward, right goes back to the root.
    await key(tester, LogicalKeyboardKey.arrowLeft);
    final leftTop = sel().single;
    expect(canvas.layout.sides[leftTop], -1);
    await tapTopic(tester, 'c');
    await key(tester, LogicalKeyboardKey.arrowLeft);
    expect(sel(), ['c1']);
    await key(tester, LogicalKeyboardKey.arrowRight);
    expect(sel(), ['c']);
    await key(tester, LogicalKeyboardKey.arrowRight);
    expect(sel(), ['root']);
  });

  testWidgets('selecting an off-screen topic scrolls it into view', (
    tester,
  ) async {
    await pump(tester);
    final box = tester.renderObject<RenderBox>(find.byType(InteractiveViewer));
    // Push the map far away, then navigate.
    canvas.transform.value = Matrix4.identity()
      ..translateByDouble(-3000, 0, 0, 1);
    canvas.editor.select(['b']);
    await tester.pumpAndSettle();
    final r = canvas.screenRectOf('b')!;
    expect((Offset.zero & box.size).contains(r.center), isTrue);
  });

  testWidgets('Edit button opens the editor on the selected topic', (
    tester,
  ) async {
    await pump(tester);
    await tapTopic(tester, 'b');
    await tester.tap(find.byKey(const Key('edit')));
    await tester.pumpAndSettle();
    expect(editorBox, findsOneWidget);
    expect(canvas.editingId, 'b');
  });

  testWidgets('tapping elsewhere saves the edit', (tester) async {
    final s = await pump(tester);
    await tapTopic(tester, 'b');
    await key(tester, LogicalKeyboardKey.f2);
    await tester.enterText(find.byType(TextField), 'Saved');
    await tapTopic(tester, 'd');
    await tester.pumpAndSettle();
    expect(s.topicById('b')!.title, 'Saved');
    expect(editorBox, findsNothing);
  });

  testWidgets('multi-select: taps toggle topics; delete is one undo step', (
    tester,
  ) async {
    final s = await pump(tester);
    await tester.tap(find.byKey(const Key('multiSelect')));
    await tester.pumpAndSettle();
    expect(canvas.editor.multiSelect, isTrue);
    await tapTopic(tester, 'a1');
    await tapTopic(tester, 'b');
    // Root first in the selection: Delete still works on the others.
    final del = tester.widget<IconButton>(find.byKey(const Key('delete')));
    expect(del.onPressed, isNotNull);
    await tapTopic(tester, 'root'); // was selected: taps remove it
    expect(sel(), ['a1', 'b']);
    // Adding a visible topic never scrolls, even if the first selected
    // topic is off screen.
    final view = tester
        .renderObject<RenderBox>(find.byType(InteractiveViewer))
        .size;
    final push = Matrix4.identity()
      ..translateByDouble(
        view.width - canvas.screenRectOf('a1')!.left + 50,
        0,
        0,
        1,
      );
    canvas.transform.value = push..multiply(canvas.transform.value);
    await tester.pumpAndSettle();
    expect(canvas.screenRectOf('a1')!.left, greaterThan(view.width));
    final c = canvas.screenRectOf('c')!;
    expect((Offset.zero & view).deflate(16).contains(c.center), isTrue);
    final moved = canvas.transform.value.clone();
    await tapTopic(tester, 'c');
    expect(sel(), ['a1', 'b', 'c']);
    expect(canvas.transform.value, moved);
    await tapTopic(tester, 'c');
    expect(sel(), ['a1', 'b']);
    // A quick second tap toggles again; it never opens the editor here.
    await tapTopic(tester, 'b');
    await tester.pumpAndSettle();
    expect(editorBox, findsNothing);
    expect(sel(), ['a1']);
    await tapTopic(tester, 'b');

    await tester.tap(find.byKey(const Key('delete')));
    await tester.pumpAndSettle();
    expect(s.topicById('a1'), isNull);
    expect(s.topicById('b'), isNull);
    await key(tester, LogicalKeyboardKey.keyZ, ctrl: true);
    expect(s.topicById('a1'), isNotNull);
    expect(s.topicById('b'), isNotNull);

    // Turning it off keeps one topic selected.
    await tester.tap(find.byKey(const Key('multiSelect')));
    await tester.pumpAndSettle();
    expect(canvas.editor.multiSelect, isFalse);
    expect(sel(), hasLength(1));
  });

  group('drag and drop', () {
    /// A map point on screen.
    Offset screenOf(WidgetTester tester, Offset mapPoint) {
      final box = tester.renderObject<RenderBox>(
        find.byType(InteractiveViewer),
      );
      return box.localToGlobal(
        MatrixUtils.transformPoint(
          canvas.transform.value,
          mapPoint - canvas.origin,
        ),
      );
    }

    /// Holds on [id] for [hold], then moves to map point [to] and lets go.
    Future<void> dragTo(
      WidgetTester tester,
      String id,
      Offset to, {
      Duration hold = const Duration(milliseconds: 400),
      void Function()? midway,
    }) async {
      final from = screenCentre(tester, id);
      final g = await tester.startGesture(from);
      await tester.pump(hold);
      final dest = screenOf(tester, to);
      for (var i = 1; i <= 5; i++) {
        await g.moveTo(Offset.lerp(from, dest, i / 5)!);
        await tester.pump(const Duration(milliseconds: 16));
      }
      midway?.call();
      await g.up();
      await tester.pumpAndSettle();
    }

    Offset centre(String id) => canvas.layout.rects[id]!.center;

    testWidgets('hold and drag onto a topic makes it a child; undo', (
      tester,
    ) async {
      final s = await pump(tester);
      await dragTo(
        tester,
        'b',
        centre('a2'),
        midway: () {
          expect(canvas.drag, isNotNull);
          expect(canvas.drag!.drop, isA<DropInto>());
        },
      );
      expect(canvas.drag, isNull);
      expect(s.topicById('b')!.parent!.id, 'a2');
      expect(sel(), ['b']);
      await key(tester, LogicalKeyboardKey.keyZ, ctrl: true);
      expect(s.topicById('b')!.parent!.isRoot, isTrue);
    });

    testWidgets('drag onto empty space makes a floating topic', (tester) async {
      final s = await pump(tester);
      final p = canvas.layout.rects['a2']!.bottomRight + const Offset(80, 120);
      await dragTo(tester, 'a1', p);
      final a1 = s.topicById('a1')!;
      expect(s.rootTopic.detached, [a1]);
      expect(canvas.layout.rects['a1']!.center.dx, closeTo(p.dx, 2));
    });

    testWidgets('drag into its own subtree changes nothing', (tester) async {
      final s = await pump(tester);
      await dragTo(tester, 'a', centre('a1'));
      expect(s.topicById('a')!.parent!.isRoot, isTrue);
      expect(canvas.editor.canUndo, isFalse);
    });

    testWidgets('moving before the hold time pans instead of dragging', (
      tester,
    ) async {
      final s = await pump(tester);
      final before = canvas.transform.value.clone();
      await dragTo(
        tester,
        'b',
        centre('a2'),
        hold: const Duration(milliseconds: 50),
        midway: () => expect(canvas.drag, isNull),
      );
      expect(s.topicById('b')!.parent!.isRoot, isTrue);
      expect(canvas.transform.value, isNot(before));
    });

    testWidgets('multi-select: all selected topics move together', (
      tester,
    ) async {
      final s = await pump(tester);
      await tester.tap(find.byKey(const Key('multiSelect')));
      await tester.pumpAndSettle();
      await tapTopic(tester, 'a1');
      await tapTopic(tester, 'b'); // selection: root, a1, b
      await dragTo(tester, 'b', centre('d'));
      expect(
        s.topicById('d')!.attached.map((t) => t.id),
        ['b', 'a1'], // the held topic first; the root never moves
      );
      await key(tester, LogicalKeyboardKey.keyZ, ctrl: true);
      expect(s.topicById('a1')!.parent!.id, 'a');
      expect(s.topicById('b')!.parent!.isRoot, isTrue);
    });
  });

  testWidgets('Tab while editing saves the title and adds a child', (
    tester,
  ) async {
    final s = await pump(tester);
    await tapTopic(tester, 'b');
    await key(tester, LogicalKeyboardKey.f2);
    await tester.enterText(find.byType(TextField), 'Named');
    await key(tester, LogicalKeyboardKey.tab);
    final b = s.topicById('b')!;
    expect(b.title, 'Named');
    expect(b.attached, hasLength(1));
    expect(canvas.editingId, b.attached.single.id);
    expect(editorBox, findsOneWidget);
  });

  testWidgets('title editor text matches the map zoom on a small screen', (
    tester,
  ) async {
    await pump(tester);
    tester.view.physicalSize = const Size(400, 800); // map fits zoomed out
    await tester.pumpAndSettle();
    final zoom =
        canvas.screenRectOf('b')!.width / canvas.layout.rects['b']!.width;
    expect(zoom, lessThan(0.9));
    expect(canvas.scale, closeTo(zoom, 1e-6));
    await tapTopic(tester, 'b');
    await key(tester, LogicalKeyboardKey.f2);
    final field = tester.widget<TextField>(find.byType(TextField));
    final topic = canvas.editor.sheet.topicById('b')!;
    expect(
      field.style!.fontSize,
      closeTo(TopicStyle.forDepth(topic.depth).fontSize * zoom, 1e-6),
    );
  });

  // On a phone the soft keyboard shrinks the canvas while editing. The map
  // must not re-fit (zoom/jump); it only scrolls if the topic would be hidden.
  testWidgets('soft keyboard showing / hiding does not re-fit the map', (
    tester,
  ) async {
    await pump(tester);
    await tapTopic(tester, 'b');
    await tapTopic(tester, 'b');
    await tester.pumpAndSettle();
    expect(editorBox, findsOneWidget);
    final box = tester.renderObject<RenderBox>(find.byType(InteractiveViewer));
    final scale = canvas.scale;
    final before = canvas.screenRectOf('b')!;

    tester.view.viewInsets = const FakeViewPadding(bottom: 500);
    await tester.pumpAndSettle();
    final shrunk = Offset.zero & box.size;
    expect(shrunk.height, lessThan(700)); // the keyboard did shrink it
    expect(canvas.scale, scale);
    final during = canvas.screenRectOf('b')!;
    expect(shrunk.deflate(16).contains(during.topLeft), isTrue);
    expect(shrunk.deflate(16).contains(during.bottomRight), isTrue);
    if (shrunk.deflate(16).contains(before.bottomRight)) {
      expect(during, before); // already visible: nothing moves
    }
    expect(editorBox, findsOneWidget);

    tester.view.resetViewInsets();
    await tester.pumpAndSettle();
    expect(canvas.scale, scale);
    expect(canvas.screenRectOf('b'), during); // hiding moves nothing
    expect(editorBox, findsOneWidget);
  });
}
