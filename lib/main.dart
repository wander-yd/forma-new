import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import 'editor_page.dart';
import 'files/file_list_page.dart';
import 'files/incoming_files.dart';
import 'files/map_library.dart';
import 'model/mind_map.dart';

export 'editor_page.dart';

void main() => runApp(const MindmapApp());

/// Maps are kept in the app's own folder (Android: `app_flutter/maps`),
/// asked from MainActivity.kt. (path_provider used to do this, but its
/// release build failed with MissingPluginException.)
Future<MapLibrary> defaultLibrary() async {
  const channel = MethodChannel('mindmap/open');
  final docs = await channel.invokeMethod<String>('documentsDir');
  if (docs == null) throw StateError('No documents folder');
  return MapLibrary(Directory('$docs/maps'));
}

class MindmapApp extends StatelessWidget {
  /// Opens this sheet straight in the editor (tests and demos).
  final Sheet? sheet;

  /// Where the file list looks for maps; defaults to [defaultLibrary].
  final Future<MapLibrary>? library;

  /// Files opened from other apps; defaults to the Android channel.
  final IncomingFiles? incoming;

  const MindmapApp({super.key, this.sheet, this.library, this.incoming});

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Mindmap',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      colorSchemeSeed: const Color(0xFF2F80ED),
      useMaterial3: true,
    ),
    home: sheet != null
        ? EditorPage(sheet: sheet!)
        : FileListPage(
            library: library ?? defaultLibrary(),
            incoming:
                incoming ?? (library == null ? PlatformIncomingFiles() : null),
          ),
  );
}

/// Demo map used by tests and tool scripts.
Sheet sampleSheet() {
  final label = Topic(title: 'Summary');
  final b = Topic(
    title: 'Branch B',
    attached: [
      Topic(title: 'Child B1'),
      Topic(
        title: 'Child B2 with a longer title that wraps onto a second line',
      ),
      Topic(title: 'Child B3'),
    ],
    summaryTopics: [label],
  );
  b.summaries.add(Summary(range: '(0,1)', topicId: label.id));
  final c = Topic(title: 'Branch C', markers: ['priority-1'], labels: ['idea']);
  final floating = Topic(title: 'Floating topic', position: Point2(0, 260));
  final root = Topic(
    title: 'Central Topic',
    attached: [
      Topic(
        title: 'Branch A',
        attached: [
          Topic(title: 'A1'),
          Topic(title: 'A2'),
        ],
      ),
      b,
      c,
      Topic(
        title: 'Branch D',
        folded: true,
        attached: [
          Topic(title: 'D1'),
          Topic(title: 'D2'),
        ],
        boundaries: [Boundary(range: 'master')],
      ),
      Topic(
        title: 'Branch E',
        notes: 'note',
        attached: [Topic(title: 'E1')],
      ),
    ],
    detached: [floating],
  );
  return Sheet(
    rootTopic: root,
    relationships: [
      Relationship(end1Id: c.id, end2Id: floating.id, title: 'related'),
    ],
  );
}
