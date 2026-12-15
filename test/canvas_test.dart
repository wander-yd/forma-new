import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindmap/canvas/map_canvas.dart';
import 'package:mindmap/main.dart';
import 'package:mindmap/model/mind_map.dart';

Future<MapCanvasState> pumpApp(WidgetTester tester, Sheet sheet) async {
  tester.view.physicalSize = const Size(1080, 1920);
  tester.view.devicePixelRatio = 2.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MindmapApp(sheet: sheet));
  await tester.pumpAndSettle();
  return tester.state<MapCanvasState>(find.byType(MapCanvas));
}

/// Taps the centre of a topic, converting map → screen coordinates.
Future<void> tapTopic(WidgetTester tester, MapCanvasState c, String id) async {
  final childPoint = c.layout.rects[id]!.center - c.origin;
  final local = MatrixUtils.transformPoint(c.transform.value, childPoint);
  final box = tester.renderObject<RenderBox>(find.byType(InteractiveViewer));
  await tester.tapAt(box.localToGlobal(local));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('opens with the whole map fitted and centred', (tester) async {
    final c = await pumpApp(tester, sampleSheet());
    final box = tester.renderObject<RenderBox>(find.byType(InteractiveViewer));
    final b = c.layout.bounds;
    Offset screen(Offset map) =>
        MatrixUtils.transformPoint(c.transform.value, map - c.origin);
    final screenRect = Rect.fromPoints(screen(b.topLeft), screen(b.bottomRight));
    expect((Offset.zero & box.size).inflate(1).contains(screenRect.topLeft), isTrue);
    expect((Offset.zero & box.size).inflate(1).contains(screenRect.bottomRight), isTrue);
    expect((screenRect.center - box.size.center(Offset.zero)).distance, lessThan(1));
    expect(c.transform.value.getMaxScaleOnAxis(), lessThanOrEqualTo(1));
  });

  testWidgets('re-fits when the screen size changes after start',
      (tester) async {
    final c = await pumpApp(tester, sampleSheet());
    tester.view.physicalSize = const Size(1080, 2400);
    await tester.pumpAndSettle();
    final box = tester.renderObject<RenderBox>(find.byType(InteractiveViewer));
    final b = c.layout.bounds;
    final centre = MatrixUtils.transformPoint(c.transform.value, b.center - c.origin);
    expect((centre - box.size.center(Offset.zero)).distance, lessThan(1));
  });

  testWidgets('tap selects a topic, tap on empty space clears', (tester) async {
    final sheet = sampleSheet();
    final c = await pumpApp(tester, sheet);
    final a = sheet.rootTopic.attached.first;
    await tapTopic(tester, c, a.id);
    expect(sheet.topicById(c.widget.editor.selection.single)!.title, a.title);

    final box = tester.renderObject<RenderBox>(find.byType(InteractiveViewer));
    await tester.tapAt(box.localToGlobal(const Offset(5, 5)));
    await tester.pumpAndSettle();
    expect(c.widget.editor.selection, isEmpty);
    // Delete is disabled with nothing selected.
    final del = tester.widget<IconButton>(find.byKey(const Key('delete')));
    expect(del.onPressed, isNull);
  });

  testWidgets('toolbar adds, deletes, undoes and redoes', (tester) async {
    final sheet = sampleSheet();
    final c = await pumpApp(tester, sheet);
    final a = sheet.rootTopic.attached.first;
    final count = sheet.allTopics.length;

    await tapTopic(tester, c, a.id);
    await tester.tap(find.byKey(const Key('addChild')));
    await tester.pumpAndSettle();
    expect(sheet.allTopics.length, count + 1);
    expect(c.layout.rects.containsKey(c.widget.editor.selection.single), isTrue);

    await tester.tap(find.byKey(const Key('delete')));
    await tester.pumpAndSettle();
    expect(sheet.allTopics.length, count);

    await tester.tap(find.byKey(const Key('undo')));
    await tester.pumpAndSettle();
    expect(sheet.allTopics.length, count + 1);
    await tester.tap(find.byKey(const Key('redo')));
    await tester.pumpAndSettle();
    expect(sheet.allTopics.length, count);
  });

  testWidgets('screen position stays put when the map grows', (tester) async {
    final sheet = sampleSheet();
    final c = await pumpApp(tester, sheet);
    final root = sheet.rootTopic;
    Offset screenOf(String id) => MatrixUtils.transformPoint(
        c.transform.value, c.layout.rects[id]!.center - c.origin);
    final before = screenOf(root.id);
    final boundsBefore = c.layout.bounds;
    // A long title on a left-side branch grows the map to the left, without
    // changing the selection (which would scroll to it).
    final leftBranch = root.attached.last;
    c.widget.editor.editTitle(leftBranch.id, 'A much longer title ' * 6);
    await tester.pumpAndSettle();
    expect(c.layout.bounds.left, lessThan(boundsBefore.left));
    expect((screenOf(root.id) - before).distance, lessThan(1));
  });

  testWidgets('sample map matches golden image', (tester) async {
    await pumpApp(tester, sampleSheet());
    await expectLater(
        find.byType(MapCanvas), matchesGoldenFile('goldens/sample_map.png'));
  });
}
