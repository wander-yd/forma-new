// Mind-map data model, shaped after Xmind's content.json (see the XMind research notes (not published)).
//
// Every class keeps fields it does not model in [extra], so a file opened and
// saved by this app round-trips without losing Xmind data we don't use yet.

import 'dart:math';

final _rand = Random.secure();

/// Random id in the same 8-4-4-4-12 hex form Xmind uses.
String newId() {
  String hex(int n) =>
      List.generate(n, (_) => _rand.nextInt(16).toRadixString(16)).join();
  return '${hex(8)}-${hex(4)}-4${hex(3)}-${hex(4)}-${hex(12)}';
}

Map<String, dynamic> _copyMap(Map<String, dynamic> m) =>
    Map<String, dynamic>.from(m);

/// Removes [keys] from a copy of [json] and returns the rest.
Map<String, dynamic> _rest(Map<String, dynamic> json, Iterable<String> keys) {
  final r = _copyMap(json);
  for (final k in keys) {
    r.remove(k);
  }
  return r;
}

/// Position of a floating (detached) topic, relative to the root topic.
class Point2 {
  double x, y;
  Point2(this.x, this.y);

  factory Point2.fromJson(Map<String, dynamic> j) =>
      Point2((j['x'] as num).toDouble(), (j['y'] as num).toDouble());

  Map<String, dynamic> toJson() => {'x': x, 'y': y};
}

/// A boundary drawn around a range of sibling topics.
/// [range] is "master" (the whole topic) or "(start,end)" child indexes.
class Boundary {
  String id;
  String range;
  Map<String, dynamic> extra;

  Boundary({String? id, required this.range, Map<String, dynamic>? extra})
      : id = id ?? newId(),
        extra = extra ?? {};

  static const _keys = ['id', 'range'];

  factory Boundary.fromJson(Map<String, dynamic> j) => Boundary(
      id: j['id'] as String?,
      range: j['range'] as String? ?? 'master',
      extra: _rest(j, _keys));

  Map<String, dynamic> toJson() => {...extra, 'id': id, 'range': range};
}

/// A summary bracket over children [range]; its label is the topic
/// with id [topicId] in the parent's `children.summary` list.
class Summary {
  String id;
  String range;
  String topicId;
  Map<String, dynamic> extra;

  Summary(
      {String? id,
      required this.range,
      required this.topicId,
      Map<String, dynamic>? extra})
      : id = id ?? newId(),
        extra = extra ?? {};

  static const _keys = ['id', 'range', 'topicId'];

  factory Summary.fromJson(Map<String, dynamic> j) => Summary(
      id: j['id'] as String?,
      range: j['range'] as String,
      topicId: j['topicId'] as String,
      extra: _rest(j, _keys));

  Map<String, dynamic> toJson() =>
      {...extra, 'id': id, 'range': range, 'topicId': topicId};
}

/// A line connecting two topics anywhere in the sheet.
class Relationship {
  String id;
  String end1Id;
  String end2Id;
  String? title;
  Map<String, dynamic> extra;

  Relationship(
      {String? id,
      required this.end1Id,
      required this.end2Id,
      this.title,
      Map<String, dynamic>? extra})
      : id = id ?? newId(),
        extra = extra ?? {};

  static const _keys = ['id', 'end1Id', 'end2Id', 'title'];

  factory Relationship.fromJson(Map<String, dynamic> j) => Relationship(
      id: j['id'] as String?,
      end1Id: j['end1Id'] as String,
      end2Id: j['end2Id'] as String,
      title: j['title'] as String?,
      extra: _rest(j, _keys));

  Map<String, dynamic> toJson() => {
        ...extra,
        'id': id,
        'end1Id': end1Id,
        'end2Id': end2Id,
        if (title != null) 'title': title,
      };
}

class Topic {
  String id;
  String title;

  /// Normal children, laid out by the structure.
  List<Topic> attached;

  /// Floating topics (only meaningful on the root topic).
  List<Topic> detached;

  /// Label topics of summaries (see [summaries]).
  List<Topic> summaryTopics;

  List<Summary> summaries;
  List<Boundary> boundaries;

  bool folded;
  List<String> labels;
  List<String> markers; // markerId values
  String? notes; // plain-text notes
  String? href;
  Point2? position; // for detached topics

  /// Layout, e.g. "org.xmind.ui.map.unbalanced", "org.xmind.ui.logic.right".
  String? structureClass;

  /// Topic-level style overrides, kept as raw Xmind JSON for now.
  Map<String, dynamic>? style;

  /// Everything else from content.json (image, attributedTitle, extensions...).
  Map<String, dynamic> extra;

  /// Not serialized; set by [Sheet.reindex].
  Topic? parent;

  /// Whether the source JSON had a `title` key (Xmind omits it for some
  /// untitled topics); an empty title is then written back only if it had one.
  bool _hadTitleKey = true;

  Topic({
    String? id,
    this.title = '',
    List<Topic>? attached,
    List<Topic>? detached,
    List<Topic>? summaryTopics,
    List<Summary>? summaries,
    List<Boundary>? boundaries,
    this.folded = false,
    List<String>? labels,
    List<String>? markers,
    this.notes,
    this.href,
    this.position,
    this.structureClass,
    this.style,
    Map<String, dynamic>? extra,
  })  : id = id ?? newId(),
        attached = attached ?? [],
        detached = detached ?? [],
        summaryTopics = summaryTopics ?? [],
        summaries = summaries ?? [],
        boundaries = boundaries ?? [],
        labels = labels ?? [],
        markers = markers ?? [],
        extra = extra ?? {};

  static const _keys = [
    'id', 'title', 'children', 'summaries', 'boundaries', 'branch', 'labels',
    'markers', 'notes', 'href', 'position', 'structureClass', 'style',
  ];

  bool get isRoot => parent == null;

  /// Depth in the tree: root = 0.
  int get depth {
    var d = 0;
    for (var p = parent; p != null; p = p.parent) {
      d++;
    }
    return d;
  }

  /// All topics below this one (attached, detached and summary labels).
  Iterable<Topic> get allChildren =>
      [...attached, ...detached, ...summaryTopics];

  /// Depth-first walk including this topic.
  Iterable<Topic> walk() sync* {
    yield this;
    for (final c in allChildren) {
      yield* c.walk();
    }
  }

  static List<Topic> _topics(dynamic list) => list == null
      ? []
      : (list as List)
          .map((e) => Topic.fromJson(e as Map<String, dynamic>))
          .toList();

  factory Topic.fromJson(Map<String, dynamic> j) {
    final children = (j['children'] as Map<String, dynamic>?) ?? {};
    final notes = j['notes'] as Map<String, dynamic>?;
    final plain = notes?['plain'] as Map<String, dynamic>?;
    final extra = _rest(j, _keys);
    // Keep the rich (HTML) notes and any other children kinds untouched.
    if (notes != null) extra['notes'] = notes;
    final otherChildren = _rest(children, ['attached', 'detached', 'summary']);
    if (otherChildren.isNotEmpty) extra['children'] = otherChildren;

    return Topic(
      id: j['id'] as String?,
      title: j['title'] as String? ?? '',
      attached: _topics(children['attached']),
      detached: _topics(children['detached']),
      summaryTopics: _topics(children['summary']),
      summaries: ((j['summaries'] as List?) ?? [])
          .map((e) => Summary.fromJson(e as Map<String, dynamic>))
          .toList(),
      boundaries: ((j['boundaries'] as List?) ?? [])
          .map((e) => Boundary.fromJson(e as Map<String, dynamic>))
          .toList(),
      folded: j['branch'] == 'folded',
      labels: ((j['labels'] as List?) ?? []).cast<String>().toList(),
      markers: ((j['markers'] as List?) ?? [])
          .map((m) => (m as Map<String, dynamic>)['markerId'] as String)
          .toList(),
      notes: plain?['content'] as String?,
      href: j['href'] as String?,
      position: j['position'] == null
          ? null
          : Point2.fromJson(j['position'] as Map<String, dynamic>),
      structureClass: j['structureClass'] as String?,
      style: j['style'] as Map<String, dynamic>?,
      extra: extra,
    ).._hadTitleKey = j.containsKey('title');
  }

  Map<String, dynamic> toJson() {
    final extraNotes = extra['notes'] as Map<String, dynamic>?;
    final extraChildren = extra['children'] as Map<String, dynamic>?;
    final rest = _rest(extra, ['notes', 'children']);

    final children = <String, dynamic>{
      ...?extraChildren,
      if (attached.isNotEmpty)
        'attached': attached.map((t) => t.toJson()).toList(),
      if (detached.isNotEmpty)
        'detached': detached.map((t) => t.toJson()).toList(),
      if (summaryTopics.isNotEmpty)
        'summary': summaryTopics.map((t) => t.toJson()).toList(),
    };

    Map<String, dynamic>? notesJson;
    if (notes != null) {
      notesJson = {
        ...?extraNotes,
        'plain': {'content': notes},
      };
      // Rich notes would be stale after a plain-text edit; drop them if changed.
      final oldPlain =
          (extraNotes?['plain'] as Map<String, dynamic>?)?['content'];
      if (oldPlain != notes) notesJson.remove('realHTML');
    }

    return {
      ...rest,
      'id': id,
      if (title.isNotEmpty || _hadTitleKey) 'title': title,
      if (structureClass != null) 'structureClass': structureClass,
      if (style != null) 'style': style,
      if (position != null) 'position': position!.toJson(),
      if (folded) 'branch': 'folded',
      if (labels.isNotEmpty) 'labels': labels,
      if (markers.isNotEmpty)
        'markers': markers.map((m) => {'markerId': m}).toList(),
      'notes': ?notesJson,
      if (href != null) 'href': href,
      if (children.isNotEmpty) 'children': children,
      if (summaries.isNotEmpty)
        'summaries': summaries.map((s) => s.toJson()).toList(),
      if (boundaries.isNotEmpty)
        'boundaries': boundaries.map((b) => b.toJson()).toList(),
    };
  }
}

class Sheet {
  String id;
  String title;
  Topic rootTopic;
  List<Relationship> relationships;

  /// Theme, extensions, topicPositioning... kept raw.
  Map<String, dynamic> extra;

  final Map<String, Topic> _byId = {};

  Sheet({
    String? id,
    this.title = 'Sheet 1',
    Topic? rootTopic,
    List<Relationship>? relationships,
    Map<String, dynamic>? extra,
  })  : id = id ?? newId(),
        rootTopic = rootTopic ??
            Topic(
                title: 'Central Topic',
                structureClass: 'org.xmind.ui.map.unbalanced'),
        relationships = relationships ?? [],
        extra = extra ?? {} {
    reindex();
  }

  static const _keys = ['id', 'class', 'title', 'rootTopic', 'relationships'];

  /// Rebuilds parent links and the id index. Call after structural edits.
  void reindex() {
    _byId.clear();
    void visit(Topic t, Topic? parent) {
      t.parent = parent;
      _byId[t.id] = t;
      for (final c in t.allChildren) {
        visit(c, t);
      }
    }

    visit(rootTopic, null);
  }

  Topic? topicById(String id) => _byId[id];

  Iterable<Topic> get allTopics => rootTopic.walk();

  factory Sheet.fromJson(Map<String, dynamic> j) => Sheet(
        id: j['id'] as String?,
        title: j['title'] as String? ?? '',
        rootTopic: Topic.fromJson(j['rootTopic'] as Map<String, dynamic>),
        relationships: ((j['relationships'] as List?) ?? [])
            .map((e) => Relationship.fromJson(e as Map<String, dynamic>))
            .toList(),
        extra: _rest(j, _keys),
      );

  Map<String, dynamic> toJson() => {
        ...extra,
        'id': id,
        'class': 'sheet',
        'title': title,
        'rootTopic': rootTopic.toJson(),
        if (relationships.isNotEmpty)
          'relationships': relationships.map((r) => r.toJson()).toList(),
      };
}

/// A whole document: the list of sheets in content.json.
class MindMap {
  List<Sheet> sheets;

  MindMap({List<Sheet>? sheets}) : sheets = sheets ?? [Sheet()];

  factory MindMap.fromJson(List<dynamic> j) => MindMap(
      sheets: j.map((e) => Sheet.fromJson(e as Map<String, dynamic>)).toList());

  List<Map<String, dynamic>> toJson() => sheets.map((s) => s.toJson()).toList();
}
