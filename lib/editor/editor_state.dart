// Editing session for one sheet: selection plus undo/redo history.

import 'package:flutter/foundation.dart';

import '../model/mind_map.dart';
import 'commands.dart';
import 'paste_rules.dart';

export 'paste_rules.dart' show Clip;

class _Entry {
  final Command command;
  final List<String> selectionBefore;
  final List<String> selectionAfter;
  _Entry(this.command, this.selectionBefore, this.selectionAfter);
}

class EditorState extends ChangeNotifier {
  final Sheet sheet;
  List<String> _selection;
  final List<_Entry> _undo = [];
  final List<_Entry> _redo = [];

  /// Oldest history entries are dropped past this many steps.
  final int maxHistory;

  EditorState(this.sheet, {this.maxHistory = 500})
    : _selection = [sheet.rootTopic.id];

  List<String> get selection => List.unmodifiable(_selection);
  Topic? get selectedTopic =>
      _selection.isEmpty ? null : sheet.topicById(_selection.first);

  /// Goes up on every execute, undo and redo; compare it with the value at
  /// the last save to know whether there are unsaved changes.
  int get revision => _revision;
  int _revision = 0;

  bool get canUndo => _undo.isNotEmpty;
  bool get canRedo => _redo.isNotEmpty;

  void select(List<String> ids) {
    _selection = ids.where((id) => sheet.topicById(id) != null).toList();
    notifyListeners();
  }

  /// Multi-select mode (like Xmind's, switched on from a menu/button):
  /// while on, tapping a topic adds it to or removes it from the selection.
  bool get multiSelect => _multiSelect;
  bool _multiSelect = false;

  /// Turning it off keeps only the first selected topic.
  void toggleMultiSelect() {
    _multiSelect = !_multiSelect;
    if (!_multiSelect && _selection.length > 1) {
      _selection = [_selection.first];
    }
    notifyListeners();
  }

  void toggleInSelection(String id) {
    if (sheet.topicById(id) == null) return;
    _selection = _selection.contains(id)
        ? (_selection.toList()..remove(id))
        : [..._selection, id];
    notifyListeners();
  }

  /// Runs [cmd] and records it for undo. If it throws, nothing is recorded.
  /// With [editAfter], asks the view to edit the newly selected topic.
  void execute(Command cmd, {bool editAfter = false}) {
    final before = [..._selection];
    final after = cmd.apply(sheet) ?? before;
    _undo.add(_Entry(cmd, before, after));
    if (_undo.length > maxHistory) _undo.removeAt(0);
    _redo.clear();
    if (editAfter && after.isNotEmpty) _pendingEdit = after.first;
    _revision++;
    _setSelection(after);
  }

  void undo() {
    if (_undo.isEmpty) return;
    final e = _undo.removeLast();
    e.command.revert(sheet);
    _redo.add(e);
    _revision++;
    _setSelection(e.selectionBefore);
  }

  void redo() {
    if (_redo.isEmpty) return;
    final e = _redo.removeLast();
    e.command.apply(sheet);
    _undo.add(e);
    _revision++;
    _setSelection(e.selectionAfter);
  }

  void _setSelection(List<String> ids) {
    _selection = ids.where((id) => sheet.topicById(id) != null).toList();
    notifyListeners();
  }

  // Convenience actions on the current selection, matching Xmind's keys.

  /// Tab: add a child to the selected topic.
  void addChild() {
    final t = selectedTopic;
    if (t != null) _executeThenEdit(AddChild(t.id));
  }

  /// Enter / Shift+Enter: add a sibling; on the root (or a floating topic)
  /// this adds a child instead.
  void addSibling({bool before = false}) {
    final t = selectedTopic;
    if (t == null) return;
    final inAttached = t.parent?.attached.contains(t) ?? false;
    _executeThenEdit(
      inAttached ? AddSibling(t.id, before: before) : AddChild(t.id),
    );
  }

  /// Topic the view should open the title editor on (set after adding a
  /// topic, like Xmind). The view reads it with [takePendingEdit].
  String? _pendingEdit;

  String? takePendingEdit() {
    final id = _pendingEdit;
    _pendingEdit = null;
    return id;
  }

  void _executeThenEdit(Command cmd) => execute(cmd, editAfter: true);

  /// Edit button: asks the view to edit the first selected topic.
  void requestEdit() {
    final t = selectedTopic;
    if (t == null) return;
    _pendingEdit = t.id;
    notifyListeners();
  }

  /// Delete: remove all selected topics.
  void deleteSelected() {
    if (_selection.isEmpty) return;
    final ids = _selection.where((id) => id != sheet.rootTopic.id).toList();
    if (ids.isNotEmpty) execute(DeleteTopics(ids));
  }

  void editTitle(String topicId, String title) {
    final t = sheet.topicById(topicId);
    if (t != null && t.title != title) execute(EditTitle(topicId, title));
  }

  void toggleFold() {
    final t = selectedTopic;
    if (t != null && t.attached.isNotEmpty) execute(ToggleFold(t.id));
  }

  void move(String topicId, String newParentId, int newIndex) =>
      execute(MoveTopic(topicId, newParentId, newIndex));

  // Copy / paste. The rules are in paste_rules.dart; the system clipboard
  // is handled by MapClipboard.

  /// Ctrl+A: every topic, including floating ones and summary labels.
  void selectAll() => _setSelection([for (final t in sheet.allTopics) t.id]);

  /// The selected branches as a clip, or null if nothing is selected.
  Clip? copySelection() {
    final clip = copyTopics(sheet, _selection);
    return clip.isEmpty ? null : clip;
  }

  /// Copy, then delete the selection (the root is copied but not deleted).
  Clip? cutSelection() {
    final clip = copySelection();
    if (clip != null) deleteSelected();
    return clip;
  }

  /// Pastes [clip] under each selected topic, or as floating topics when
  /// nothing is selected. One undo step.
  void paste(Clip clip) {
    if (clip.isEmpty) return;
    final targets = topLevelSelection(sheet, _selection);
    final cmds = <Command>[];
    final pastedIds = <String>[];
    if (targets.isEmpty) {
      final p = materialize(clip);
      for (var i = 0; i < p.topics.length; i++) {
        p.topics[i].position = floatingPastePosition(i);
      }
      cmds.add(PasteTopics(null, p.topics, p.relationships));
      pastedIds.addAll(p.topics.map((t) => t.id));
    } else {
      for (final t in targets) {
        final p = materialize(clip);
        cmds.add(PasteTopics(pasteParent(t).id, p.topics, p.relationships));
        pastedIds.addAll(p.topics.map((t) => t.id));
      }
    }
    execute(Batch(cmds, select: pastedIds));
  }

  /// Ctrl+D: a copy of each selected branch right after it.
  void duplicate() {
    final top = topLevelSelection(
      sheet,
      _selection,
    ).where((t) => !t.isRoot).toList();
    if (top.isEmpty) return;
    final p = materialize(copyTopics(sheet, [for (final t in top) t.id]));
    final cmds = <Command>[];
    for (var i = 0; i < top.length; i++) {
      final orig = top[i], copy = p.topics[i];
      final parent = orig.parent!;
      if (parent.attached.contains(orig)) {
        cmds.add(AddSibling(orig.id, topic: copy));
      } else if (parent.detached.contains(orig)) {
        final pos = orig.position ?? Point2(0, 0);
        copy.position = Point2(pos.x, pos.y + duplicateFloatingOffset);
        cmds.add(PasteTopics(null, [copy]));
      } else {
        // A summary label: Xmind does not duplicate these.
        continue;
      }
    }
    if (cmds.isEmpty) return;
    if (p.relationships.isNotEmpty) cmds.add(AddRelationships(p.relationships));
    execute(Batch(cmds, select: [for (final c in p.topics) c.id]));
  }
}
