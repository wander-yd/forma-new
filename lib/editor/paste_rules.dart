// Copy / paste rules. Everything that decides WHAT is copied and WHERE a
// paste goes lives here, as plain functions, so it is easy to change.
//
// The defaults follow Xmind (see the XMind research notes (not published), "Copy and paste"):
// - Copy takes each selected topic with all its children. A topic whose
//   ancestor is also selected is skipped (it is already inside that copy).
//   Relationships between copied topics come along.
// - Paste puts a fresh copy (new ids) under EACH selected topic, as its last
//   children, and unfolds it. With nothing selected, the copies become
//   floating topics. The pasted topics end up selected.
// - Plain text from other apps: one topic per non-empty line, all side by
//   side (Xmind ignores indentation here).
// - Duplicate puts a copy right after each selected topic, as its sibling;
//   a floating topic's copy goes a little below it.

import 'dart:convert';

import '../model/mind_map.dart';

/// What is on the clipboard: deep copies of topics (as Xmind JSON) and the
/// relationships between them.
class Clip {
  final List<Map<String, dynamic>> topics;
  final List<Map<String, dynamic>> relationships;
  Clip(this.topics, [this.relationships = const []]);

  bool get isEmpty => topics.isEmpty;
}

/// The selected topics that should be copied, in document order: topics
/// inside another selected topic are left out.
List<Topic> topLevelSelection(Sheet sheet, List<String> ids) {
  final set = ids.toSet();
  bool hasSelectedAncestor(Topic t) {
    for (var p = t.parent; p != null; p = p.parent) {
      if (set.contains(p.id)) return true;
    }
    return false;
  }

  return [
    for (final t in sheet.allTopics)
      if (set.contains(t.id) && !hasSelectedAncestor(t)) t,
  ];
}

/// Copy: the selected branches plus relationships that stay inside them.
Clip copyTopics(Sheet sheet, List<String> ids) {
  final top = topLevelSelection(sheet, ids);
  final inside = {
    for (final t in top)
      for (final d in t.walk()) d.id,
  };
  return Clip(
    [for (final t in top) t.toJson()],
    [
      for (final r in sheet.relationships)
        if (inside.contains(r.end1Id) && inside.contains(r.end2Id)) r.toJson(),
    ],
  );
}

/// Fresh topics and relationships to insert, with new ids everywhere, so the
/// same clip can be pasted many times.
class Pasted {
  final List<Topic> topics;
  final List<Relationship> relationships;
  Pasted(this.topics, this.relationships);
}

Pasted materialize(Clip clip) {
  final ids = <String, String>{};
  final topics = <Topic>[];
  for (final j in clip.topics) {
    final t = Topic.fromJson(j);
    // Like Xmind: a pasted branch takes the layout of where it lands.
    t.structureClass = null;
    for (final d in t.walk()) {
      final fresh = newId();
      ids[d.id] = fresh;
      d.id = fresh;
    }
    topics.add(t);
  }
  for (final t in topics) {
    for (final d in t.walk()) {
      for (final s in d.summaries) {
        s.id = newId();
        s.topicId = ids[s.topicId] ?? s.topicId;
      }
      for (final b in d.boundaries) {
        b.id = newId();
      }
    }
  }
  final rels = <Relationship>[];
  for (final j in clip.relationships) {
    final r = Relationship.fromJson(j);
    final a = ids[r.end1Id], b = ids[r.end2Id];
    if (a == null || b == null) continue;
    r
      ..id = newId()
      ..end1Id = a
      ..end2Id = b;
    rels.add(r);
  }
  return Pasted(topics, rels);
}

/// Where a paste goes for one selected topic: the topic that receives the
/// copies as children. A summary label passes them on to the topic it
/// summarises (its parent), like Xmind.
Topic pasteParent(Topic selected) {
  final p = selected.parent;
  if (p != null && p.summaryTopics.contains(selected)) return p;
  return selected;
}

/// Where floating copies go when nothing is selected, relative to the root:
/// stacked below the map, one under another.
Point2 floatingPastePosition(int index) => Point2(0, 200.0 + 60.0 * index);

/// Offset of a duplicated floating topic from the original.
const duplicateFloatingOffset = 80.0;

// ------------------------------------------------------------ plain text

/// Clipboard text for other apps: one line per topic, children indented
/// with a tab.
String clipToText(Clip clip) {
  final out = StringBuffer();
  void write(Map<String, dynamic> t, int depth) {
    out.writeln(
      '${'\t' * depth}${(t['title'] as String? ?? '').replaceAll('\n', ' ')}',
    );
    final children = t['children'] as Map<String, dynamic>?;
    for (final c in (children?['attached'] as List? ?? const [])) {
      write(c as Map<String, dynamic>, depth + 1);
    }
  }

  for (final t in clip.topics) {
    write(t, 0);
  }
  return out.toString().trimRight();
}

/// Plain text pasted from another app: one topic per non-empty line, side
/// by side. Leading list markers ("- ", "* ", "• ", "1. ") are dropped.
Clip textToClip(String text) {
  final bullet = RegExp(r'^([-*+•]|\d+[.)])\s+');
  return Clip([
    for (final raw in const LineSplitter().convert(text))
      if (raw.trim().isNotEmpty)
        Topic(title: raw.trim().replaceFirst(bullet, '')).toJson(),
  ]);
}

// ------------------------------------------------------- clipboard format

/// Clips copied inside the app are kept as JSON next to the plain text, so
/// a paste in the app keeps everything (notes, markers, relationships...).
String encodeClip(Clip clip) => jsonEncode({
  'mindmapClip': 1,
  'topics': clip.topics,
  'relationships': clip.relationships,
});

Clip? decodeClip(String s) {
  try {
    final j = jsonDecode(s);
    if (j is! Map || j['mindmapClip'] != 1) return null;
    return Clip(
      (j['topics'] as List).cast<Map<String, dynamic>>(),
      (j['relationships'] as List? ?? const []).cast<Map<String, dynamic>>(),
    );
  } catch (_) {
    return null;
  }
}
