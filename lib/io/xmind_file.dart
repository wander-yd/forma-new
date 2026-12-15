// Reading and writing .xmind files.
//
// A .xmind file is a zip containing:
//   content.json   the sheets (see lib/model/mind_map.dart)
//   metadata.json  {"dataStructureVersion":"2","creator":{...},"layoutEngineVersion":"3"}
//   manifest.json  {"file-entries": {"<path>": {}, ...}}
//   resources/...  images and attachments, referenced as "xap:resources/<name>"
//   Thumbnails/thumbnail.png, content.xml (stub for Xmind 8), ...
//
// Everything except content/metadata/manifest is carried through unchanged.

import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';

import '../model/mind_map.dart';

const appName = 'Mindmap';
const appVersion = '0.1.0';

class XmindFormatException implements Exception {
  final String message;
  XmindFormatException(this.message);
  @override
  String toString() => 'XmindFormatException: $message';
}

/// A decoded .xmind file: the document plus every other zip entry.
class XmindDocument {
  MindMap map;

  /// metadata.json, kept so unknown fields survive a save.
  Map<String, dynamic> metadata;

  /// Every zip entry other than content.json, metadata.json and
  /// manifest.json, keyed by its path (e.g. "resources/ab12.png").
  final Map<String, Uint8List> files;

  XmindDocument({
    MindMap? map,
    Map<String, dynamic>? metadata,
    Map<String, Uint8List>? files,
  })  : map = map ?? MindMap(),
        metadata = metadata ??
            {'dataStructureVersion': '2', 'layoutEngineVersion': '3'},
        files = files ?? {};

  /// Bytes of a resource referenced from a topic as "xap:resources/x.png".
  Uint8List? resource(String src) =>
      files[src.startsWith('xap:') ? src.substring(4) : src];

  /// Adds a resource and returns the "xap:" reference to put in the topic.
  String addResource(String name, Uint8List bytes) {
    final path = 'resources/$name';
    files[path] = bytes;
    return 'xap:$path';
  }
}

class XmindFile {
  static const _content = 'content.json';
  static const _metadata = 'metadata.json';
  static const _manifest = 'manifest.json';

  static XmindDocument decode(List<int> bytes) {
    final Archive zip;
    try {
      zip = ZipDecoder().decodeBytes(bytes);
    } catch (e) {
      throw XmindFormatException('Not a valid .xmind (zip) file: $e');
    }

    final entries = <String, Uint8List>{};
    for (final f in zip.files) {
      // Skip macOS Finder metadata that appears when a file is re-zipped on a Mac.
      if (f.isFile && !f.name.startsWith('__MACOSX/')) {
        entries[f.name] = f.content;
      }
    }

    final content = entries.remove(_content);
    if (content == null) {
      if (entries.containsKey('content.xml')) {
        throw XmindFormatException(
            'This file uses the old Xmind 8 format, which is not supported yet.');
      }
      throw XmindFormatException('content.json is missing.');
    }

    final MindMap map;
    try {
      map = MindMap.fromJson(jsonDecode(utf8.decode(content)) as List);
    } catch (e) {
      throw XmindFormatException('content.json could not be read: $e');
    }

    Map<String, dynamic>? metadata;
    final metaBytes = entries.remove(_metadata);
    if (metaBytes != null) {
      try {
        metadata = jsonDecode(utf8.decode(metaBytes)) as Map<String, dynamic>;
      } catch (_) {
        metadata = null; // a broken metadata.json is not worth failing over
      }
    }
    entries.remove(_manifest); // rebuilt on save

    return XmindDocument(map: map, metadata: metadata, files: entries);
  }

  static Uint8List encode(XmindDocument doc) {
    final metadata = {
      ...doc.metadata,
      'creator': {'name': appName, 'version': appVersion},
    };

    final out = <String, List<int>>{
      _content: utf8.encode(jsonEncode(doc.map.toJson())),
      _metadata: utf8.encode(jsonEncode(metadata)),
      ...doc.files,
    };
    // Like Xmind: list every entry except the manifest itself and the
    // legacy content.xml stub.
    out[_manifest] = utf8.encode(jsonEncode({
      'file-entries': {
        for (final p in out.keys)
          if (p != 'content.xml') p: <String, dynamic>{},
      }
    }));

    final zip = Archive();
    for (final e in out.entries) {
      zip.addFile(ArchiveFile.bytes(e.key, e.value));
    }
    return ZipEncoder().encodeBytes(zip);
  }
}
