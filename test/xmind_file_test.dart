import 'dart:convert';
import 'dart:io';

import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mindmap/io/xmind_file.dart';
import 'package:mindmap/model/mind_map.dart';

Map<String, List<int>> unzip(List<int> bytes) => {
      for (final f in ZipDecoder().decodeBytes(bytes).files)
        if (f.isFile && !f.name.startsWith('__MACOSX/')) f.name: f.content,
    };

void main() {
  test('new document saves and loads back', () {
    final doc = XmindDocument();
    final root = doc.map.sheets.first.rootTopic;
    root.attached.add(Topic(title: '你好 child', labels: ['x']));
    doc.map.sheets.first.reindex();

    final bytes = XmindFile.encode(doc);
    final again = XmindFile.decode(bytes);
    expect(jsonEncode(again.map.toJson()), jsonEncode(doc.map.toJson()));

    final entries = unzip(bytes);
    final meta = jsonDecode(utf8.decode(entries['metadata.json']!)) as Map;
    expect(meta['creator'], {'name': appName, 'version': appVersion});
    expect(meta['dataStructureVersion'], '2');
    final manifest = jsonDecode(utf8.decode(entries['manifest.json']!)) as Map;
    expect((manifest['file-entries'] as Map).keys.toSet(),
        {'content.json', 'metadata.json'});
  });

  test('resources are stored and found by xap: reference', () {
    final doc = XmindDocument();
    final ref = doc.addResource('a.png', utf8.encode('png-bytes'));
    expect(ref, 'xap:resources/a.png');
    final again = XmindFile.decode(XmindFile.encode(doc));
    expect(utf8.decode(again.resource(ref)!), 'png-bytes');
  });

  test('not a zip gives a clear error', () {
    expect(() => XmindFile.decode(utf8.encode('hello')),
        throwsA(isA<XmindFormatException>()));
  });

  test('zip without content.json gives a clear error', () {
    final zip = Archive()..addFile(ArchiveFile.bytes('x.txt', [1]));
    expect(
        () => XmindFile.decode(ZipEncoder().encodeBytes(zip)),
        throwsA(isA<XmindFormatException>()
            .having((e) => e.message, 'message', contains('missing'))));
  });

  test('Xmind 8 file (content.xml only) is reported as unsupported', () {
    final zip = Archive()
      ..addFile(ArchiveFile.bytes('content.xml', utf8.encode('<xmap/>')));
    expect(
        () => XmindFile.decode(ZipEncoder().encodeBytes(zip)),
        throwsA(isA<XmindFormatException>()
            .having((e) => e.message, 'message', contains('Xmind 8'))));
  });

  // Real Xmind files (local only, not committed).
  final dir = Directory('test/fixtures/xmind');
  final files = dir.existsSync()
      ? (dir.listSync().whereType<File>().toList()
        ..sort((a, b) => a.path.compareTo(b.path)))
      : <File>[];
  for (final f in files) {
    test('re-saves ${f.uri.pathSegments.last} without loss', () {
      final originalBytes = f.readAsBytesSync();
      final original = unzip(originalBytes);
      final saved = XmindFile.encode(XmindFile.decode(originalBytes));
      final out = unzip(saved);

      // Same set of entries.
      expect(out.keys.toSet(), original.keys.toSet());

      // Content identical as JSON; every other non-metadata file byte-identical.
      expect(jsonDecode(utf8.decode(out['content.json']!)),
          jsonDecode(utf8.decode(original['content.json']!)));
      for (final p in original.keys) {
        if (p == 'content.json' || p == 'metadata.json' || p == 'manifest.json') {
          continue;
        }
        expect(out[p], original[p], reason: p);
      }

      // Metadata keeps its other fields; manifest matches Xmind's convention.
      final oldMeta = jsonDecode(utf8.decode(original['metadata.json']!)) as Map;
      final newMeta = jsonDecode(utf8.decode(out['metadata.json']!)) as Map;
      expect({...newMeta}..remove('creator'), {...oldMeta}..remove('creator'));
      final oldMan = (jsonDecode(utf8.decode(original['manifest.json']!))
          as Map)['file-entries'] as Map;
      final newMan = (jsonDecode(utf8.decode(out['manifest.json']!))
          as Map)['file-entries'] as Map;
      expect(newMan.keys.toSet(), oldMan.keys.toSet());
    });
  }
}
