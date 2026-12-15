// Undoable edit commands on a Sheet.
//
// Each command refers to topics by id, so it stays valid across undo/redo.
// apply() returns the ids to select afterwards (null = leave selection alone).
// revert() must restore the sheet exactly, which the tests check by JSON.

import '../model/mind_map.dart';

abstract class Command {
  List<String>? apply(Sheet sheet);
  void revert(Sheet sheet);
}

class CommandException implements Exception {
  final String message;
  CommandException(this.message);
  @override
  String toString() => 'CommandException: $message';
}

Topic _topic(Sheet sheet, String id) =>
    sheet.topicById(id) ?? (throw CommandException('No topic with id $id'));

// ---------------------------------------------------------------------------
// Summary/boundary ranges "(start,end)" index into the parent's attached list,
// so inserting or removing an attached child must shift them.

final _rangeRe = RegExp(r'^\((\d+),(\d+)\)$');

(int, int)? _parseRange(String r) {
  final m = _rangeRe.firstMatch(r.replaceAll(' ', ''));
  return m == null ? null : (int.parse(m[1]!), int.parse(m[2]!));
}

String _range(int a, int b) => '($a,$b)';

/// Saved copy of a parent's summaries, summary labels and boundaries
/// (including each range string), restored exactly on undo.
class _RangeSnapshot {
  final Topic parent;
  final List<Summary> summaries;
  final List<Topic> summaryTopics;
  final List<Boundary> boundaries;
  final List<String> summaryRanges;
  final List<String> boundaryRanges;

  _RangeSnapshot(this.parent)
      : summaries = [...parent.summaries],
        summaryTopics = [...parent.summaryTopics],
        boundaries = [...parent.boundaries],
        summaryRanges = [for (final s in parent.summaries) s.range],
        boundaryRanges = [for (final b in parent.boundaries) b.range];

  void restore() {
    parent.summaries
      ..clear()
      ..addAll(summaries);
    parent.summaryTopics
      ..clear()
      ..addAll(summaryTopics);
    parent.boundaries
      ..clear()
      ..addAll(boundaries);
    for (var i = 0; i < summaries.length; i++) {
      summaries[i].range = summaryRanges[i];
    }
    for (var i = 0; i < boundaries.length; i++) {
      boundaries[i].range = boundaryRanges[i];
    }
  }
}

/// Shift ranges for a child inserted at [index]: ranges after it move right,
/// ranges spanning it grow.
void _rangesOnInsert(Topic parent, int index) {
  String shift(String r) {
    final p = _parseRange(r);
    if (p == null) return r;
    final (a, b) = p;
    if (a >= index) return _range(a + 1, b + 1);
    if (b >= index) return _range(a, b + 1);
    return r;
  }

  for (final s in parent.summaries) {
    s.range = shift(s.range);
  }
  for (final b in parent.boundaries) {
    b.range = shift(b.range);
  }
}

/// Shift ranges for the child removed at [index]. A range that covered only
/// that child is dropped (with its summary label topic).
void _rangesOnRemove(Topic parent, int index) {
  String? shift(String r) {
    final p = _parseRange(r);
    if (p == null) return r;
    final (a, b) = p;
    if (b < index) return r;
    if (a > index) return _range(a - 1, b - 1);
    if (a == b) return null; // only covered the removed child
    return _range(a, b - 1);
  }

  for (final s in [...parent.summaries]) {
    final r = shift(s.range);
    if (r == null) {
      parent.summaries.remove(s);
      parent.summaryTopics.removeWhere((t) => t.id == s.topicId);
    } else {
      s.range = r;
    }
  }
  for (final b in [...parent.boundaries]) {
    final r = shift(b.range);
    if (r == null) {
      parent.boundaries.remove(b);
    } else {
      b.range = r;
    }
  }
}

// ---------------------------------------------------------------------------

/// Adds a new child at the end of [parentId]'s children (Tab in Xmind).
class AddChild implements Command {
  final String parentId;
  final Topic topic;
  bool _unfolded = false;

  AddChild(this.parentId, {String? title, Topic? topic})
      : topic = topic ?? Topic(title: title ?? '');

  @override
  List<String> apply(Sheet sheet) {
    final parent = _topic(sheet, parentId);
    if (topic.title.isEmpty) {
      topic.title = parent.isRoot ? 'Main Topic' : 'Subtopic';
    }
    parent.attached.add(topic);
    _unfolded = parent.folded;
    parent.folded = false;
    sheet.reindex();
    return [topic.id];
  }

  @override
  void revert(Sheet sheet) {
    final parent = _topic(sheet, parentId);
    parent.attached.remove(topic);
    if (_unfolded) parent.folded = true;
    sheet.reindex();
  }
}

/// Inserts [topic] next to [siblingId] (Enter / Shift+Enter in Xmind).
class AddSibling implements Command {
  final String siblingId;
  final bool before;
  final Topic topic;
  late _RangeSnapshot _snap;

  AddSibling(this.siblingId, {this.before = false, String? title, Topic? topic})
      : topic = topic ?? Topic(title: title ?? '');

  @override
  List<String> apply(Sheet sheet) {
    final sibling = _topic(sheet, siblingId);
    final parent = sibling.parent;
    final i = parent?.attached.indexOf(sibling) ?? -1;
    if (parent == null || i < 0) {
      throw CommandException('Only attached topics can have siblings added');
    }
    if (topic.title.isEmpty) {
      topic.title = parent.isRoot ? 'Main Topic' : 'Subtopic';
    }
    final at = before ? i : i + 1;
    _snap = _RangeSnapshot(parent);
    parent.attached.insert(at, topic);
    _rangesOnInsert(parent, at);
    sheet.reindex();
    return [topic.id];
  }

  @override
  void revert(Sheet sheet) {
    _snap.parent.attached.remove(topic);
    _snap.restore();
    sheet.reindex();
  }
}

/// Changes a topic's title.
class EditTitle implements Command {
  final String topicId;
  final String newTitle;
  late String _oldTitle;

  EditTitle(this.topicId, this.newTitle);

  @override
  List<String>? apply(Sheet sheet) {
    final t = _topic(sheet, topicId);
    _oldTitle = t.title;
    t.title = newTitle;
    return null;
  }

  @override
  void revert(Sheet sheet) => _topic(sheet, topicId).title = _oldTitle;
}

/// Folds or unfolds a topic's children.
class ToggleFold implements Command {
  final String topicId;
  ToggleFold(this.topicId);

  @override
  List<String>? apply(Sheet sheet) {
    final t = _topic(sheet, topicId);
    t.folded = !t.folded;
    return null;
  }

  @override
  void revert(Sheet sheet) {
    final t = _topic(sheet, topicId);
    t.folded = !t.folded;
  }
}

class _Removed {
  final Topic topic;
  final Topic parent;
  final List<Topic> list; // the parent's list it came from
  final int index;
  final _RangeSnapshot? snap; // only for attached children
  _Removed(this.topic, this.parent, this.list, this.index, this.snap);
}

/// Deletes topics with their subtrees. The root can't be deleted.
/// Relationships touching removed topics are removed too, and restored on undo.
class DeleteTopics implements Command {
  final List<String> topicIds;
  final List<_Removed> _removed = [];
  final List<(int, Relationship)> _removedRels = [];

  DeleteTopics(this.topicIds);

  @override
  List<String> apply(Sheet sheet) {
    _removed.clear();
    _removedRels.clear();

    // Drop the root and anything inside another selected subtree.
    final selected = topicIds
        .map((id) => _topic(sheet, id))
        .where((t) => !t.isRoot)
        .toSet();
    final targets = selected.where((t) {
      for (var p = t.parent; p != null; p = p.parent) {
        if (selected.contains(p)) return false;
      }
      return true;
    }).toList();
    if (targets.isEmpty) return [];

    final nextSelection = _selectionAfterDelete(targets);

    // Remove from the back so earlier indexes stay valid.
    final located = targets.map((t) {
      final parent = t.parent!;
      for (final list in [parent.attached, parent.detached, parent.summaryTopics]) {
        final i = list.indexOf(t);
        if (i >= 0) return (t, parent, list, i);
      }
      throw CommandException('Topic ${t.id} is not in its parent');
    }).toList()
      ..sort((a, b) => b.$4.compareTo(a.$4));

    final removedIds = <String>{};
    for (final (t, parent, list, _) in located) {
      // Re-check: an earlier removal may already have dropped this topic
      // (e.g. a summary label whose range disappeared).
      final i = list.indexOf(t);
      if (i < 0) continue;
      final isAttached = identical(list, parent.attached);
      final isSummaryLabel = identical(list, parent.summaryTopics);
      final snap =
          (isAttached || isSummaryLabel) ? _RangeSnapshot(parent) : null;
      list.removeAt(i);
      if (isAttached) _rangesOnRemove(parent, i);
      if (isSummaryLabel) parent.summaries.removeWhere((s) => s.topicId == t.id);
      _removed.add(_Removed(t, parent, list, i, snap));
      removedIds.addAll(t.walk().map((x) => x.id));
    }

    for (var i = sheet.relationships.length - 1; i >= 0; i--) {
      final r = sheet.relationships[i];
      if (removedIds.contains(r.end1Id) || removedIds.contains(r.end2Id)) {
        _removedRels.add((i, r));
        sheet.relationships.removeAt(i);
      }
    }

    sheet.reindex();
    return nextSelection;
  }

  /// Like Xmind: next sibling, else previous sibling, else parent.
  List<String> _selectionAfterDelete(List<Topic> targets) {
    final first = targets.first;
    final parent = first.parent!;
    final list = parent.attached.contains(first) ? parent.attached : null;
    if (list != null) {
      final i = list.indexOf(first);
      for (var j = i + 1; j < list.length; j++) {
        if (!targets.contains(list[j])) return [list[j].id];
      }
      for (var j = i - 1; j >= 0; j--) {
        if (!targets.contains(list[j])) return [list[j].id];
      }
    }
    var p = parent;
    while (targets.any((t) => identical(t, p))) {
      p = p.parent!;
    }
    return [p.id];
  }

  @override
  void revert(Sheet sheet) {
    // Re-insert in reverse order of removal (lowest index first).
    for (final r in _removed.reversed) {
      r.list.insert(r.index, r.topic);
      r.snap?.restore();
    }
    for (final (i, rel) in _removedRels.reversed) {
      sheet.relationships.insert(i, rel);
    }
    sheet.reindex();
  }
}

/// Where a topic sat before a move: its parent, the list it was in (attached
/// or detached), its index there and its floating position.
class _Origin {
  final Topic parent;
  final bool attached;
  final int index;
  final Point2? position;
  final _RangeSnapshot? snap; // only for attached children
  _Origin(this.parent, this.attached, this.index, this.position, this.snap);

  /// Takes [t] out of its parent's attached or detached list.
  static _Origin takeOut(Topic t) {
    final parent = t.parent;
    if (parent == null) throw CommandException('Cannot move the root topic');
    var i = parent.attached.indexOf(t);
    if (i >= 0) {
      final snap = _RangeSnapshot(parent);
      parent.attached.removeAt(i);
      _rangesOnRemove(parent, i);
      return _Origin(parent, true, i, t.position, snap);
    }
    i = parent.detached.indexOf(t);
    if (i < 0) {
      throw CommandException('Only attached or floating topics can be moved');
    }
    parent.detached.removeAt(i);
    return _Origin(parent, false, i, t.position, null);
  }

  /// Puts [t] back where it was.
  void restore(Topic t) {
    (attached ? parent.attached : parent.detached).insert(index, t);
    snap?.restore();
    t.position = position;
  }
}

void _checkNotInside(Topic t, Topic newParent) {
  for (Topic? p = newParent; p != null; p = p.parent) {
    if (identical(p, t)) {
      throw CommandException('Cannot move a topic into its own subtree');
    }
  }
}

/// Moves an attached or floating topic to [newParentId]'s children at
/// [newIndex] (drag and drop). [newIndex] is the position in the new
/// parent's list after the topic has been taken out of its old place.
class MoveTopic implements Command {
  final String topicId;
  final String newParentId;
  final int newIndex;
  late _Origin _origin;
  late _RangeSnapshot _newSnap;
  bool _unfolded = false;

  MoveTopic(this.topicId, this.newParentId, this.newIndex);

  @override
  List<String> apply(Sheet sheet) {
    final t = _topic(sheet, topicId);
    final newParent = _topic(sheet, newParentId);
    if (t.isRoot) throw CommandException('Cannot move the root topic');
    _checkNotInside(t, newParent);

    // Snapshot the new parent before anything changes, so undo restores it
    // exactly even when it is also the old parent.
    _newSnap = _RangeSnapshot(newParent);
    _origin = _Origin.takeOut(t);
    final at = newIndex.clamp(0, newParent.attached.length);
    newParent.attached.insert(at, t);
    _rangesOnInsert(newParent, at);
    t.position = null; // attached topics are placed by the layout
    _unfolded = newParent.folded;
    newParent.folded = false;
    sheet.reindex();
    return [t.id];
  }

  @override
  void revert(Sheet sheet) {
    final t = _topic(sheet, topicId);
    _newSnap.parent.attached.remove(t);
    if (_unfolded) _newSnap.parent.folded = true;
    _newSnap.restore();
    _origin.restore(t);
    sheet.reindex();
  }
}

/// Turns a topic into a floating topic of the root at [position] (its
/// centre, relative to the root's centre), e.g. when dropped on empty space.
class DetachTopic implements Command {
  final String topicId;
  final Point2 position;
  late _Origin _origin;

  DetachTopic(this.topicId, this.position);

  @override
  List<String> apply(Sheet sheet) {
    final t = _topic(sheet, topicId);
    if (t.isRoot) throw CommandException('Cannot move the root topic');
    _origin = _Origin.takeOut(t);
    sheet.rootTopic.detached.add(t);
    t.position = position;
    sheet.reindex();
    return [t.id];
  }

  @override
  void revert(Sheet sheet) {
    final t = _topic(sheet, topicId);
    sheet.rootTopic.detached.remove(t);
    _origin.restore(t);
    sheet.reindex();
  }
}

/// Several commands undone and redone as one step.
class Batch implements Command {
  final List<Command> commands;

  /// Selection afterwards; by default whatever the last command chose.
  final List<String>? select;
  Batch(this.commands, {this.select});

  @override
  List<String>? apply(Sheet sheet) {
    List<String>? sel;
    for (final c in commands) {
      sel = c.apply(sheet) ?? sel;
    }
    return select ?? sel;
  }

  @override
  void revert(Sheet sheet) {
    for (final c in commands.reversed) {
      c.revert(sheet);
    }
  }
}

/// Adds [topics] as the last children of [parentId] (unfolding it), or as
/// floating topics of the root when [parentId] is null. Also adds
/// [relationships]. Used by paste and duplicate (see paste_rules.dart).
class PasteTopics implements Command {
  final String? parentId;
  final List<Topic> topics;
  final List<Relationship> relationships;
  bool _unfolded = false;

  PasteTopics(this.parentId, this.topics, [this.relationships = const []]);

  @override
  List<String> apply(Sheet sheet) {
    if (parentId == null) {
      sheet.rootTopic.detached.addAll(topics);
    } else {
      final parent = _topic(sheet, parentId!);
      parent.attached.addAll(topics);
      _unfolded = parent.folded;
      parent.folded = false;
    }
    sheet.relationships.addAll(relationships);
    sheet.reindex();
    return [for (final t in topics) t.id];
  }

  @override
  void revert(Sheet sheet) {
    for (final r in relationships) {
      sheet.relationships.remove(r);
    }
    if (parentId == null) {
      sheet.rootTopic.detached.removeWhere(topics.contains);
    } else {
      final parent = _topic(sheet, parentId!);
      parent.attached.removeWhere(topics.contains);
      if (_unfolded) parent.folded = true;
    }
    sheet.reindex();
  }
}

/// Adds relationships (e.g. between duplicated topics).
class AddRelationships implements Command {
  final List<Relationship> relationships;
  AddRelationships(this.relationships);

  @override
  List<String>? apply(Sheet sheet) {
    sheet.relationships.addAll(relationships);
    return null;
  }

  @override
  void revert(Sheet sheet) {
    for (final r in relationships) {
      sheet.relationships.remove(r);
    }
  }
}
