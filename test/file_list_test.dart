import 'dart:typed_data';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindmap/files/incoming_files.dart';
import 'package:mindmap/files/map_library.dart';
import 'package:mindmap/io/xmind_file.dart';
import 'package:mindmap/model/mind_map.dart';
import 'package:mindmap/main.dart';

void main() {
  late Directory tmp;
  late MapLibrary lib;

  setUp(() {
    tmp = Directory.systemTemp.createTempSync('maps');
    lib = MapLibrary(Directory('${tmp.path}/maps'));
  });
  tearDown(() => tmp.deleteSync(recursive: true));

  group('MapLibrary', () {
    test('create, list, open, save, delete', () async {
      expect(await lib.list(), isEmpty);
      final a = await lib.create('Plan');
      final b = await lib.create('Plan');
      expect(b.path, endsWith('Plan 2.xmind'));
      final names = (await lib.list()).map((m) => m.name).toSet();
      expect(names, {'Plan', 'Plan 2'});

      final doc = await lib.open(a);
      expect(doc.map.sheets.single.rootTopic.title, 'Plan');
      doc.map.sheets.single.rootTopic.title = 'Changed';
      await lib.save(a, doc);
      expect((await lib.open(a)).map.sheets.single.rootTopic.title, 'Changed');
      expect(File('${a.path}.tmp').existsSync(), isFalse);

      await lib.delete(b);
      expect((await lib.list()).map((m) => m.name), ['Plan']);
    });

    test('bad characters in the name become _', () async {
      final f = await lib.create('a/b:c');
      expect(f.uri.pathSegments.last, 'a_b_c.xmind');
    });

    test('importBytes copies a map in, keeping its bytes', () async {
      final bytes = mapBytes('From chat');
      final a = await lib.importBytes('Plan.xmind', bytes);
      final b = await lib.importBytes('Plan.xmind', bytes);
      expect(a.uri.pathSegments.last, 'Plan.xmind');
      expect(b.uri.pathSegments.last, 'Plan 2.xmind');
      expect(a.readAsBytesSync(), bytes);
    });

    test('importBytes rejects a file that is not a map', () async {
      await expectLater(
        lib.importBytes('photo.xmind', [1, 2, 3]),
        throwsA(anything),
      );
      expect(await lib.list(), isEmpty);
    });

    test('ignores files that are not .xmind', () async {
      await lib.create('Real');
      File('${lib.dir.path}/notes.txt').writeAsStringSync('x');
      expect((await lib.list()).map((m) => m.name), ['Real']);
    });
  });

  // Real file IO finishes outside fake time: alternate real waits and
  // frames until [done] holds (pumpAndSettle alone would hang on the
  // loading spinner or return before the IO lands).
  Future<void> io(WidgetTester t, bool Function() done) async {
    for (var i = 0; i < 100 && !done(); i++) {
      await t.runAsync(() => Future.delayed(const Duration(milliseconds: 20)));
      await t.pump(const Duration(milliseconds: 50));
    }
    expect(
      done(),
      isTrue,
      reason:
          'file IO did not finish; editor=${find.byType(EditorPage).evaluate().length} '
          'texts=${find.byType(Text).evaluate().map((e) => (e.widget as Text).data).toList()}',
    );
    await t.pumpAndSettle();
  }

  bool shown(Finder f) => f.evaluate().isNotEmpty;
  bool gone(Finder f) => f.evaluate().isEmpty;

  testWidgets('new map opens in editor; edits are saved on back', (t) async {
    await t.pumpWidget(MindmapApp(library: Future.value(lib)));
    await io(t, () => shown(find.textContaining('No maps')));
    expect(find.text('No maps yet. Tap + to make one.'), findsOneWidget);

    await t.tap(find.byKey(const Key('newMap')));
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const Key('newMapName')), 'Trip');
    await t.tap(find.byKey(const Key('createMap')));
    await io(t, () => shown(find.byType(EditorPage)));
    expect(find.byType(EditorPage), findsOneWidget);
    expect(find.text('Trip'), findsOneWidget); // app bar title

    // Root is selected; add a child, then go back.
    await t.tap(find.byKey(const Key('addChild')));
    await t.pumpAndSettle();
    final saveBtn = t.widget<IconButton>(find.byKey(const Key('save')));
    expect(saveBtn.onPressed, isNotNull);
    await t.pageBack();
    await io(
      t,
      () => shown(find.text('Trip')) && gone(find.byType(EditorPage)),
    );

    expect(find.byType(EditorPage), findsNothing);
    expect(find.text('Trip'), findsOneWidget); // in the list
    late int children;
    await t.runAsync(() async {
      final file = (await lib.list()).single.file;
      children = (await lib.open(file))
          .map
          .sheets
          .single
          .rootTopic
          .attached
          .length;
    });
    expect(children, 1);
  });

  testWidgets('delete asks first, then removes the map', (t) async {
    await t.runAsync(() => lib.create('Old'));
    await t.pumpWidget(MindmapApp(library: Future.value(lib)));
    await io(t, () => shown(find.text('Old')));
    expect(find.text('Old'), findsOneWidget);

    await t.tap(find.byTooltip('Delete'));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('confirmDelete')));
    await io(t, () => shown(find.textContaining('No maps')));
    expect(find.text('Old'), findsNothing);
    expect(find.text('No maps yet. Tap + to make one.'), findsOneWidget);
  });

  testWidgets('a file opened from another app is imported and shown', (
    t,
  ) async {
    final inc = FakeIncoming(
      IncomingFile('Shared.xmind', bytes: mapBytes('S')),
    );
    await t.pumpWidget(MindmapApp(library: Future.value(lib), incoming: inc));
    await io(t, () => shown(find.byType(EditorPage)));
    expect(find.text('Shared'), findsOneWidget); // app bar title

    // Another file arrives while the editor is open: it replaces it.
    inc.cb!(IncomingFile('Second.xmind', bytes: mapBytes('T')));
    await io(
      t,
      () => shown(
        find.descendant(of: find.byType(AppBar), matching: find.text('Second')),
      ),
    );
    expect(find.byType(EditorPage), findsOneWidget);
    late List<String> names;
    await t.runAsync(() async {
      names = (await lib.list()).map((m) => m.name).toList()..sort();
    });
    expect(names, ['Second', 'Shared']);
  });

  testWidgets('a bad incoming file shows a message', (t) async {
    final inc = FakeIncoming(IncomingFile('bad.xmind', bytes: Uint8List(3)));
    await t.pumpWidget(MindmapApp(library: Future.value(lib), incoming: inc));
    await io(t, () => shown(find.textContaining('Cannot open bad.xmind')));
    expect(find.byType(EditorPage), findsNothing);
  });
}

Uint8List mapBytes(String root) => XmindFile.encode(
  XmindDocument(
    map: MindMap(
      sheets: [Sheet(rootTopic: Topic(title: root))],
    ),
  ),
);

class FakeIncoming implements IncomingFiles {
  IncomingFile? pending;
  void Function(IncomingFile f)? cb;
  FakeIncoming(this.pending);

  @override
  Future<IncomingFile?> takePending() async {
    final p = pending;
    pending = null;
    return p;
  }

  @override
  set onOpened(void Function(IncomingFile f)? c) => cb = c;
}
