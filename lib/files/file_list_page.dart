// Home page: the maps saved on this device. New, open, delete.

import 'package:material_ui/material_ui.dart';

import '../editor_page.dart';
import 'incoming_files.dart';
import 'map_library.dart';

class FileListPage extends StatefulWidget {
  final Future<MapLibrary> library;

  /// Files opened from other apps; null means none (tests).
  final IncomingFiles? incoming;

  const FileListPage({super.key, required this.library, this.incoming});

  @override
  State<FileListPage> createState() => FileListPageState();
}

class FileListPageState extends State<FileListPage> {
  MapLibrary? _lib;
  List<SavedMap>? _maps;
  String? _error;

  @override
  void initState() {
    super.initState();
    widget.library.then((lib) async {
      _lib = lib;
      await refresh();
      final inc = widget.incoming;
      if (inc == null) return;
      inc.onOpened = _import;
      final first = await inc.takePending();
      if (first != null) await _import(first);
    }, onError: (Object e) => setState(() => _error = '$e'));
  }

  @override
  void dispose() {
    widget.incoming?.onOpened = null;
    super.dispose();
  }

  /// "Open with": copy the file into the library, then open the copy.
  /// An editor already open is closed first (which saves it).
  Future<void> _import(IncomingFile f) async {
    final lib = _lib;
    if (lib == null || !mounted) return;
    final bytes = f.bytes;
    try {
      if (bytes == null) throw Exception(f.error ?? 'could not read the file');
      final file = await lib.importBytes(f.name, bytes);
      if (!mounted) return;
      Navigator.of(context).popUntil((r) => r.isFirst);
      await refresh();
      await _open(SavedMap(file, DateTime.now()));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('Cannot open ${f.name}: $e')));
      }
    }
  }

  Future<void> refresh() async {
    final maps = await _lib!.list();
    if (mounted) setState(() => _maps = maps);
  }

  Future<void> _newMap() async {
    final name = await _askName(context);
    if (name == null || _lib == null) return;
    final file = await _lib!.create(name);
    if (!mounted) return;
    await _open(SavedMap(file, DateTime.now()));
  }

  Future<void> _open(SavedMap m) async {
    final lib = _lib!;
    try {
      final doc = await lib.open(m.file);
      if (!mounted) return;
      // The editor saves when it is popped; wait for that write before
      // re-reading the list.
      Future<void>? lastSave;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => EditorPage(
            sheet: doc.map.sheets.first,
            title: m.name,
            onSave: () => lastSave = lib.save(m.file, doc),
          ),
        ),
      );
      await lastSave;
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('Cannot open ${m.name}: $e')));
      }
    }
    await refresh();
  }

  Future<void> _delete(SavedMap m) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Delete "${m.name}"?'),
        content: const Text('This cannot be undone.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            key: const Key('confirmDelete'),
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    await _lib!.delete(m.file);
    await refresh();
  }

  @override
  Widget build(BuildContext context) {
    final maps = _maps;
    Widget body;
    if (_error != null) {
      body = Center(child: Text('Cannot open the map folder: $_error'));
    } else if (maps == null) {
      body = const Center(child: CircularProgressIndicator());
    } else if (maps.isEmpty) {
      body = const Center(child: Text('No maps yet. Tap + to make one.'));
    } else {
      body = ListView.builder(
        itemCount: maps.length,
        itemBuilder: (_, i) {
          final m = maps[i];
          return ListTile(
            key: ValueKey(m.file.path),
            leading: const Icon(Icons.account_tree_outlined),
            title: Text(m.name),
            subtitle: Text(_when(m.modified)),
            onTap: () => _open(m),
            trailing: IconButton(
              tooltip: 'Delete',
              icon: const Icon(Icons.delete_outline),
              onPressed: () => _delete(m),
            ),
          );
        },
      );
    }
    return Scaffold(
      appBar: AppBar(title: const Text('Maps')),
      body: body,
      floatingActionButton: FloatingActionButton(
        key: const Key('newMap'),
        tooltip: 'New map',
        onPressed: _lib == null ? null : _newMap,
        child: const Icon(Icons.add),
      ),
    );
  }
}

String _when(DateTime t) {
  String two(int n) => n.toString().padLeft(2, '0');
  return '${t.year}-${two(t.month)}-${two(t.day)} ${two(t.hour)}:${two(t.minute)}';
}

Future<String?> _askName(BuildContext context) {
  final text = TextEditingController(text: 'Untitled');
  text.selection = const TextSelection(baseOffset: 0, extentOffset: 8);
  return showDialog<String>(
    context: context,
    builder: (c) => AlertDialog(
      title: const Text('New map'),
      content: TextField(
        key: const Key('newMapName'),
        controller: text,
        autofocus: true,
        decoration: const InputDecoration(labelText: 'Name'),
        onSubmitted: (v) => Navigator.pop(c, v),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(c),
          child: const Text('Cancel'),
        ),
        TextButton(
          key: const Key('createMap'),
          onPressed: () => Navigator.pop(c, text.text),
          child: const Text('Create'),
        ),
      ],
    ),
  );
}
