// The editor screen for one sheet: map canvas, top bar and bottom bar.

import 'package:material_ui/material_ui.dart';

import 'canvas/map_canvas.dart';
import 'editor/editor_state.dart';
import 'model/mind_map.dart';

class EditorPage extends StatefulWidget {
  final Sheet sheet;
  final String title;

  /// Writes the map to its file. Null for a map that has no file (demo).
  /// Called by the save button, when leaving the page and when the app
  /// goes to the background, but only if something changed.
  final Future<void> Function()? onSave;

  const EditorPage({
    super.key,
    required this.sheet,
    this.title = 'Mindmap',
    this.onSave,
  });

  @override
  State<EditorPage> createState() => _EditorPageState();
}

class _EditorPageState extends State<EditorPage> {
  late final EditorState editor = EditorState(widget.sheet);
  late final AppLifecycleListener _life = AppLifecycleListener(
    onPause: save,
    onDetach: save,
  );
  int _savedRevision = 0;
  bool _saving = false;

  bool get dirty => editor.revision != _savedRevision;

  @override
  void initState() {
    super.initState();
    _life; // start listening
  }

  Future<void> save() async {
    final onSave = widget.onSave;
    if (onSave == null || !dirty || _saving) return;
    _saving = true;
    final rev = editor.revision;
    try {
      await onSave();
      _savedRevision = rev;
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('Save failed: $e')));
      }
    } finally {
      _saving = false;
      if (mounted) setState(() {});
    }
  }

  @override
  void dispose() {
    _life.dispose();
    editor.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      onPopInvokedWithResult: (_, _) => save(),
      child: _scaffold(context),
    );
  }

  Widget _scaffold(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title),
        actions: [
          ListenableBuilder(
            listenable: editor,
            builder: (_, _) => Row(
              children: [
                if (widget.onSave != null)
                  IconButton(
                    key: const Key('save'),
                    tooltip: 'Save',
                    icon: const Icon(Icons.save_outlined),
                    onPressed: dirty ? save : null,
                  ),
                IconButton(
                  key: const Key('undo'),
                  tooltip: 'Undo',
                  icon: const Icon(Icons.undo),
                  onPressed: editor.canUndo ? editor.undo : null,
                ),
                IconButton(
                  key: const Key('redo'),
                  tooltip: 'Redo',
                  icon: const Icon(Icons.redo),
                  onPressed: editor.canRedo ? editor.redo : null,
                ),
              ],
            ),
          ),
        ],
      ),
      body: MapCanvas(editor: editor),
      bottomNavigationBar: ListenableBuilder(
        listenable: editor,
        builder: (_, _) {
          final t = editor.selectedTopic;
          final has = t != null;
          return BottomAppBar(
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                IconButton(
                  key: const Key('edit'),
                  tooltip: 'Edit title (F2)',
                  icon: const Icon(Icons.edit_outlined),
                  onPressed: has ? editor.requestEdit : null,
                ),
                IconButton(
                  key: const Key('addChild'),
                  tooltip: 'Add subtopic (Tab)',
                  icon: const Icon(Icons.subdirectory_arrow_right),
                  onPressed: has ? editor.addChild : null,
                ),
                IconButton(
                  key: const Key('addSibling'),
                  tooltip: 'Add topic (Enter)',
                  icon: const Icon(Icons.add_box_outlined),
                  onPressed: has ? editor.addSibling : null,
                ),
                IconButton(
                  key: const Key('delete'),
                  tooltip: 'Delete',
                  icon: const Icon(Icons.delete_outline),
                  onPressed:
                      editor.selection.any(
                        (id) => id != editor.sheet.rootTopic.id,
                      )
                      ? editor.deleteSelected
                      : null,
                ),
                IconButton(
                  key: const Key('fold'),
                  tooltip: 'Fold / unfold',
                  icon: Icon(
                    t?.folded ?? false ? Icons.unfold_more : Icons.unfold_less,
                  ),
                  onPressed: has && t.attached.isNotEmpty
                      ? editor.toggleFold
                      : null,
                ),
                IconButton(
                  key: const Key('multiSelect'),
                  tooltip: 'Multi-select',
                  isSelected: editor.multiSelect,
                  icon: const Icon(Icons.checklist),
                  onPressed: editor.toggleMultiSelect,
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
