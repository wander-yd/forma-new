import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mindmap/model/mind_map.dart';

/// Deep equality that ignores map key order.
bool deepEq(dynamic a, dynamic b) {
  if (a is Map && b is Map) {
    if (a.length != b.length) return false;
    return a.keys.every((k) => b.containsKey(k) && deepEq(a[k], b[k]));
  }
  if (a is List && b is List) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (!deepEq(a[i], b[i])) return false;
    }
    return true;
  }
  if (a is num && b is num) return a == b;
  return a == b;
}

/// Path of the first difference between [a] and [b], or null if equal.
String? firstDiff(dynamic a, dynamic b, String path) {
  if (a is Map && b is Map) {
    for (final k in {...a.keys, ...b.keys}) {
      if (!a.containsKey(k) || !b.containsKey(k)) {
        return '$path.$k: ${a[k]} vs ${b[k]}';
      }
      final d = firstDiff(a[k], b[k], '$path.$k');
      if (d != null) return d;
    }
    return null;
  }
  if (a is List && b is List) {
    if (a.length != b.length) return '$path: length ${a.length} vs ${b.length}';
    for (var i = 0; i < a.length; i++) {
      final d = firstDiff(a[i], b[i], '$path[$i]');
      if (d != null) return d;
    }
    return null;
  }
  return deepEq(a, b) ? null : '$path: $a vs $b';
}

void main() {
  test('new map has a central topic', () {
    final m = MindMap();
    expect(m.sheets, hasLength(1));
    expect(m.sheets.first.rootTopic.title, 'Central Topic');
    expect(m.sheets.first.rootTopic.isRoot, isTrue);
  });

  test('parent links, depth and lookup', () {
    final child = Topic(title: 'A', attached: [Topic(title: 'A1')]);
    final sheet = Sheet(rootTopic: Topic(title: 'Root', attached: [child]));
    final a1 = child.attached.first;
    expect(a1.parent, same(child));
    expect(a1.depth, 2);
    expect(sheet.topicById(a1.id), same(a1));
    expect(sheet.allTopics.map((t) => t.title), ['Root', 'A', 'A1']);
  });

  test('ids look like Xmind ids and are unique', () {
    final ids = List.generate(1000, (_) => newId()).toSet();
    expect(ids, hasLength(1000));
    expect(ids.first, matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$')));
  });

  test('parses folded, labels, markers, notes, detached, summaries', () {
    final json = [
      {
        'id': 's',
        'class': 'sheet',
        'title': 'S',
        'rootTopic': {
          'id': 'r',
          'class': 'topic',
          'title': 'Root',
          'children': {
            'attached': [
              {
                'id': 'a',
                'title': 'A',
                'branch': 'folded',
                'labels': ['L1'],
                'markers': [
                  {'markerId': 'flag-red'}
                ],
                'notes': {
                  'plain': {'content': 'hello'}
                },
              },
              {'id': 'b', 'title': 'B'},
            ],
            'detached': [
              {
                'id': 'f',
                'title': 'Float',
                'position': {'x': 10, 'y': -5}
              }
            ],
            'summary': [
              {'id': 'st', 'title': 'Sum'}
            ],
          },
          'summaries': [
            {'id': 'su', 'range': '(0,1)', 'topicId': 'st'}
          ],
        },
        'relationships': [
          {'id': 'rel', 'end1Id': 'a', 'end2Id': 'f'}
        ],
      }
    ];
    final sheet = MindMap.fromJson(json).sheets.first;
    final a = sheet.topicById('a')!;
    expect(a.folded, isTrue);
    expect(a.labels, ['L1']);
    expect(a.markers, ['flag-red']);
    expect(a.notes, 'hello');
    expect(sheet.topicById('f')!.position!.x, 10);
    expect(sheet.rootTopic.summaries.single.topicId, 'st');
    expect(sheet.relationships.single.end2Id, 'f');
    expect(deepEq(MindMap.fromJson(json).toJson(), json), isTrue);
  });

  test('editing notes drops stale rich notes', () {
    final t = Topic.fromJson({
      'id': 'x',
      'title': 'X',
      'notes': {
        'plain': {'content': 'old'},
        'realHTML': {'content': '<b>old</b>'}
      }
    });
    t.notes = 'new';
    final notes = t.toJson()['notes'] as Map;
    expect(notes['plain'], {'content': 'new'});
    expect(notes.containsKey('realHTML'), isFalse);
  });

  // Round-trips every real Xmind content.json in test/fixtures (local only,
  // not committed: they are Xmind's own templates).
  final dir = Directory('test/fixtures');
  final files = dir.existsSync()
      ? (dir.listSync().whereType<File>().where((f) => f.path.endsWith('.json')).toList()
        ..sort((a, b) => a.path.compareTo(b.path)))
      : <File>[];
  for (final f in files) {
    test('round-trips ${f.uri.pathSegments.last}', () {
      final original = jsonDecode(f.readAsStringSync()) as List;
      final again = MindMap.fromJson(original).toJson();
      expect(firstDiff(again, original, r'$'), isNull);
    });
  }
}
