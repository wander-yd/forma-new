// The maps saved on this device: .xmind files in one folder.

import 'dart:io';

import '../io/xmind_file.dart';
import '../model/mind_map.dart';

/// One saved map in the list.
class SavedMap {
  final File file;
  final DateTime modified;
  SavedMap(this.file, this.modified);

  /// File name without the folder and the .xmind extension.
  String get name {
    final base = file.uri.pathSegments.last;
    return base.endsWith('.xmind') ? base.substring(0, base.length - 6) : base;
  }
}

class MapLibrary {
  final Directory dir;
  MapLibrary(this.dir);

  /// All .xmind files, most recently changed first.
  Future<List<SavedMap>> list() async {
    if (!await dir.exists()) return [];
    final out = <SavedMap>[];
    await for (final f in dir.list()) {
      if (f is File && f.path.toLowerCase().endsWith('.xmind')) {
        out.add(SavedMap(f, await f.lastModified()));
      }
    }
    out.sort((a, b) => b.modified.compareTo(a.modified));
    return out;
  }

  /// A free file name: "Untitled", then "Untitled 2", "Untitled 3", ...
  Future<File> freeFile(String name) async {
    final clean = name.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_').trim();
    final base = clean.isEmpty ? 'Untitled' : clean;
    for (var i = 1; ; i++) {
      final f = File('${dir.path}/${i == 1 ? base : '$base $i'}.xmind');
      if (!await f.exists()) return f;
    }
  }

  /// Creates and saves a new map with one central topic named [name].
  Future<File> create([String name = 'Untitled']) async {
    await dir.create(recursive: true);
    final file = await freeFile(name);
    final doc = XmindDocument(
      map: MindMap(sheets: [Sheet(rootTopic: _newRoot(name))]),
    );
    await save(file, doc);
    return file;
  }

  /// Copies a file opened from another app into the library and returns the
  /// new file. The bytes are kept as they are; the source is never written
  /// back. Throws [XmindFormatException] if it is not a valid .xmind map.
  Future<File> importBytes(String name, List<int> bytes) async {
    XmindFile.decode(bytes); // validate before keeping anything
    await dir.create(recursive: true);
    var base = name.trim();
    if (base.toLowerCase().endsWith('.xmind')) {
      base = base.substring(0, base.length - 6);
    }
    final file = await freeFile(base);
    await file.writeAsBytes(bytes, flush: true);
    return file;
  }

  Future<XmindDocument> open(File file) async =>
      XmindFile.decode(await file.readAsBytes());

  /// Writes to a temporary file first, so a crash mid-write cannot leave a
  /// half-written map behind.
  Future<void> save(File file, XmindDocument doc) async {
    await dir.create(recursive: true);
    final tmp = File('${file.path}.tmp');
    await tmp.writeAsBytes(XmindFile.encode(doc), flush: true);
    await tmp.rename(file.path);
  }

  Future<void> delete(File file) async {
    if (await file.exists()) await file.delete();
  }
}

Topic _newRoot(String name) => Topic(
  title: name.trim().isEmpty ? 'Central Topic' : name.trim(),
  structureClass: 'org.xmind.ui.map.unbalanced',
);
