// The mind-map view: pan/zoom, painting, tap/double-tap, title editing and
// keyboard shortcuts.

import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../editor/editor_state.dart';
import '../editor/map_clipboard.dart';
import '../layout/layout.dart';
import '../layout/measure.dart';
import 'drag_drop.dart';
import 'map_painter.dart';
import 'navigation.dart';
import 'title_editor.dart';

class MapCanvas extends StatefulWidget {
  final EditorState editor;
  final MapTheme theme;

  /// Defaults to [MapClipboard.instance].
  final MapClipboard? clipboard;

  const MapCanvas({
    super.key,
    required this.editor,
    this.theme = const MapTheme(),
    this.clipboard,
  });

  @override
  State<MapCanvas> createState() => MapCanvasState();
}

class MapCanvasState extends State<MapCanvas> {
  /// Empty space around the map so it can be dragged past its edges.
  static const double margin = 1500;

  /// Two taps on the same topic within this time count as a double tap.
  static const doubleTapTime = Duration(milliseconds: 350);

  MapClipboard get clipboard => widget.clipboard ?? MapClipboard.instance;

  final _measurer = TextMeasurer();
  final _texts = TextCache();
  final transform = TransformationController();
  final canvasFocus = FocusNode(debugLabel: 'map canvas');
  late final FocusNode _editFocus = FocusNode(
    debugLabel: 'title editor',
    onKeyEvent: _onEditorKey,
  );
  final _editText = TextEditingController();

  late MapLayout layout;
  late Offset origin; // map coordinate at the child's top-left
  int _revision = 0;
  bool _centred = false;
  bool _userMoved = false;
  Size? _fittedTo;
  Size _viewport = Size.zero;

  /// Topic whose title is being edited, if any.
  String? editingId;

  String? _lastTapId;
  Duration _lastTapTime = const Duration(days: -1);
  Duration _pointerUpTime = Duration.zero;
  List<String> _lastSelection = const [];

  @override
  void initState() {
    super.initState();
    _relayout();
    _lastSelection = widget.editor.selection;
    widget.editor.addListener(_onChanged);
  }

  @override
  void didUpdateWidget(MapCanvas oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.editor != widget.editor) {
      oldWidget.editor.removeListener(_onChanged);
      widget.editor.addListener(_onChanged);
      _centred = false;
      _userMoved = false;
      _fittedTo = null;
      editingId = null;
      _relayout();
    }
  }

  @override
  void dispose() {
    widget.editor.removeListener(_onChanged);
    transform.dispose();
    canvasFocus.dispose();
    _editFocus.dispose();
    _editText.dispose();
    _texts.clear();
    super.dispose();
  }

  EditorState get editor => widget.editor;

  void _onChanged() {
    setState(_relayout);
    // A topic being edited may have been removed (e.g. by undo).
    if (editingId != null && editor.sheet.topicById(editingId!) == null) {
      setState(() => editingId = null);
    }
    final pending = editor.takePendingEdit();
    if (pending != null) {
      startEditing(pending);
    } else if (!_sameList(editor.selection, _lastSelection)) {
      // Scroll to a newly selected topic (not one that stayed selected, so
      // multi-select taps don't move the map under the finger).
      final added = editor.selection.where(
        (id) => !_lastSelection.contains(id),
      );
      if (added.isNotEmpty) ensureVisible(added.first);
    }
    _lastSelection = editor.selection;
  }

  static bool _sameList(List<String> a, List<String> b) =>
      a.length == b.length &&
      Iterable.generate(a.length).every((i) => a[i] == b[i]);

  void _relayout() {
    layout = MapLayouter(_measurer.call).layout(editor.sheet);
    final newOrigin = layout.bounds.topLeft - const Offset(margin, margin);
    // The child grows/shrinks at the top-left when the map changes; shift the
    // view by the same amount so what's on screen stays put.
    if (_centred) {
      // screen = M · child, and child = map − origin; translating M by
      // delta (in child space) keeps every map point at the same screen spot.
      final delta = newOrigin - origin;
      transform.value = transform.value.clone()
        ..translateByDouble(delta.dx, delta.dy, 0, 1);
    }
    origin = newOrigin;
    _revision++;
  }

  // ---------------------------------------------------------------- view

  /// Current zoom, from the x axis only. (getMaxScaleOnAxis also looks at
  /// z, which fitToView leaves at 1, so it reads 1 when zoomed out.)
  double get scale {
    final m = transform.value.storage;
    return Offset(m[0], m[1]).distance;
  }

  /// A topic's box in viewport (screen) coordinates.
  Rect? screenRectOf(String id) {
    final r = layout.rects[id];
    return r == null
        ? null
        : MatrixUtils.transformRect(transform.value, r.shift(-origin));
  }

  /// Zooms so the whole map fits in [viewport] (never above 100%),
  /// centred on the map.
  void fitToView(Size viewport) {
    final b = layout.bounds.inflate(24);
    final s = [
      1.0,
      viewport.width / b.width,
      viewport.height / b.height,
    ].reduce((a, c) => a < c ? a : c).clamp(0.2, 1.0);
    final inChild = b.center - origin;
    transform.value = Matrix4.identity()
      ..translateByDouble(viewport.width / 2, viewport.height / 2, 0, 1)
      ..scaleByDouble(s, s, 1, 1)
      ..translateByDouble(-inChild.dx, -inChild.dy, 0, 1);
  }

  /// Pans the smallest amount needed to bring a topic fully on screen.
  void ensureVisible(String id) {
    final r = screenRectOf(id);
    if (r == null || _viewport.isEmpty) return;
    final view = (Offset.zero & _viewport).deflate(16);
    var dx = 0.0, dy = 0.0;
    if (r.width > view.width || r.left < view.left) {
      dx = view.left - r.left;
    } else if (r.right > view.right) {
      dx = view.right - r.right;
    }
    if (r.height > view.height || r.top < view.top) {
      dy = view.top - r.top;
    } else if (r.bottom > view.bottom) {
      dy = view.bottom - r.bottom;
    }
    if (dx == 0 && dy == 0) return;
    transform.value = Matrix4.identity()
      ..translateByDouble(dx, dy, 0, 1)
      ..multiply(transform.value);
  }

  /// Converts a point in the child (canvas) to map coordinates.
  Offset toMap(Offset childPoint) => childPoint + origin;

  // ---------------------------------------------------------------- taps

  void _onTap(TapUpDetails d) {
    if (menuFor != null) {
      // Like a popup: the first tap outside only closes the menu.
      setState(() => menuFor = null);
      return;
    }
    if (editingId != null) commitEdit();
    canvasFocus.requestFocus();
    final id = layout.hitTest(toMap(d.localPosition));
    if (editor.multiSelect) {
      // Taps add/remove topics; no double-tap editing in this mode.
      if (id != null) editor.toggleInSelection(id);
      _lastTapId = null;
      return;
    }
    // Time of the pointer-up event itself. (Frame time stamps go stale while
    // the app is idle, since no frames are drawn.)
    final now = _pointerUpTime;
    final isDouble =
        id != null && id == _lastTapId && now - _lastTapTime < doubleTapTime;
    _lastTapId = id;
    _lastTapTime = now;
    if (isDouble) {
      _lastTapId = null;
      startEditing(id);
    } else {
      editor.select(id == null ? [] : [id]);
    }
  }

  // ---------------------------------------------------------- drag & drop

  /// Hold this long on a topic to pick it up (Xmind: 300 ms).
  static const liftDelay = Duration(milliseconds: 300);

  /// The drag in progress, if any.
  DragSession? drag;

  /// Topic whose long-press menu is open, if any.
  String? menuFor;
  Offset _liftAt = Offset.zero;

  /// Moving the finger this far after lifting closes the menu (a drag).
  static const menuCloseDistance = 8.0;

  void _onLift(LongPressStartDetails d) {
    if (editingId != null) commitEdit();
    final p = toMap(d.localPosition);
    final id = layout.hitTest(p);
    if (id == null) return;
    if (!editor.selection.contains(id)) {
      editor.multiSelect ? editor.toggleInSelection(id) : editor.select([id]);
    }
    // Like Xmind, the menu opens at the moment of lifting; moving the
    // finger turns it into a drag and the menu goes away.
    HapticFeedback.selectionClick();
    setState(() {
      menuFor = id;
      _liftAt = d.localPosition;
    });
    // The topic under the finger goes first; it leads the drag.
    final ids = [id, ...editor.selection.where((s) => s != id)];
    final dragged = draggableTopics(editor.sheet, ids);
    if (dragged.isEmpty || dragged.first.id != id) return; // e.g. the root
    setState(() => drag = DragSession(dragged, id, p));
  }

  void _onDragMove(LongPressMoveUpdateDetails d) {
    if (menuFor != null &&
        (d.localPosition - _liftAt).distance > menuCloseDistance) {
      setState(() => menuFor = null);
    }
    final s = drag;
    if (s == null) return;
    final p = toMap(d.localPosition);
    setState(() {
      s.current = p;
      s.drop = dropTarget(layout, editor.sheet, p, s.dragged);
    });
  }

  void _onDrop(LongPressEndDetails d) {
    final s = drag;
    if (s == null) return;
    setState(() => drag = null);
    final target = s.drop;
    if (target == null) return;
    final cmd = dropCommand(
      editor.sheet,
      layout,
      target,
      s.dragged,
      s.primaryId,
    );
    if (cmd != null) editor.execute(cmd);
  }

  void _cancelDrag() {
    if (drag != null) setState(() => drag = null);
  }

  // ---------------------------------------------------------- title edit

  void startEditing(String id) {
    final t = editor.sheet.topicById(id);
    if (t == null) return;
    if (!editor.selection.contains(id)) editor.select([id]);
    ensureVisible(id);
    // Stop auto-fitting: the soft keyboard is about to resize the view.
    _userMoved = true;
    setState(() {
      editingId = id;
      _editText.value = TextEditingValue(
        text: t.title,
        selection: TextSelection(baseOffset: 0, extentOffset: t.title.length),
      );
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && editingId == id) _editFocus.requestFocus();
    });
  }

  /// Edits the first selected topic (F2 / Space / Edit button).
  void startEditingSelected() {
    final t = editor.selectedTopic;
    if (t != null) startEditing(t.id);
  }

  /// Saves the edited title (undoable). Unchanged titles add no history.
  void commitEdit() {
    final id = editingId;
    if (id == null) return;
    setState(() => editingId = null);
    editor.editTitle(id, _editText.text);
    canvasFocus.requestFocus();
  }

  void cancelEdit() {
    if (editingId == null) return;
    setState(() => editingId = null);
    canvasFocus.requestFocus();
  }

  KeyEventResult _onEditorKey(FocusNode node, KeyEvent e) => handleTitleKey(
    e,
    _editText,
    onCommit: commitEdit,
    onCancel: cancelEdit,
    // Like Xmind: save, then add a child and edit it.
    onTab: () {
      commitEdit();
      editor.addChild();
    },
  );

  Widget _titleEditor() {
    final id = editingId!;
    return TitleEditor(
      transform: transform,
      rect: () => screenRectOf(id),
      scale: () => scale,
      style: TopicStyle.forDepth(editor.sheet.topicById(id)!.depth),
      theme: widget.theme,
      controller: _editText,
      focusNode: _editFocus,
      onCommit: commitEdit,
    );
  }

  // ------------------------------------------------------ long-press menu

  Widget _menu(Size viewport) {
    final id = menuFor!;
    final r = screenRectOf(id);
    if (r == null) return const SizedBox.shrink();
    final isRoot = id == editor.sheet.rootTopic.id;
    void run(void Function() f) {
      setState(() => menuFor = null);
      f();
    }

    final items = <(Key, IconData, String, void Function()?)>[
      (
        const Key('menuCopy'),
        Icons.copy,
        'Copy',
        () => run(() => clipboard.copy(editor)),
      ),
      (
        const Key('menuCut'),
        Icons.content_cut,
        'Cut',
        isRoot ? null : () => run(() => clipboard.cut(editor)),
      ),
      (
        const Key('menuPaste'),
        Icons.content_paste,
        'Paste',
        () => run(() => clipboard.paste(editor)),
      ),
      (
        const Key('menuDuplicate'),
        Icons.control_point_duplicate,
        'Duplicate',
        isRoot ? null : () => run(editor.duplicate),
      ),
      (
        const Key('menuDelete'),
        Icons.delete_outline,
        'Delete',
        isRoot ? null : () => run(editor.deleteSelected),
      ),
      (
        const Key('menuMultiSelect'),
        Icons.checklist,
        'Select more',
        editor.multiSelect ? null : () => run(editor.toggleMultiSelect),
      ),
    ];
    const h = 56.0;
    // Above the topic if there is room, otherwise below it.
    final top = r.top - h - 8 >= 0 ? r.top - h - 8 : r.bottom + 8;
    return Positioned(
      left: 8,
      right: 8,
      top: top.clamp(0, (viewport.height - h).clamp(0, double.infinity)),
      child: Center(
        child: Material(
          key: const Key('topicMenu'),
          elevation: 6,
          borderRadius: BorderRadius.circular(12),
          color: Theme.of(context).colorScheme.surfaceContainerHigh,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (final (key, icon, label, onTap) in items)
                  InkWell(
                    key: key,
                    onTap: onTap,
                    borderRadius: BorderRadius.circular(12),
                    child: Opacity(
                      opacity: onTap == null ? 0.35 : 1,
                      child: Container(
                        constraints: const BoxConstraints(
                          minHeight: h,
                          minWidth: 64,
                        ),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 6,
                          vertical: 6,
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(icon, size: 20),
                            const SizedBox(height: 2),
                            Text(label, style: const TextStyle(fontSize: 11)),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // ------------------------------------------------------------ keyboard

  KeyEventResult _onKey(FocusNode node, KeyEvent e) {
    if (editingId != null) return KeyEventResult.ignored;
    if (e is! KeyDownEvent && e is! KeyRepeatEvent) {
      return KeyEventResult.ignored;
    }
    final k = e.logicalKey;
    final kb = HardwareKeyboard.instance;
    final ctrl = kb.isControlPressed || kb.isMetaPressed;
    final shift = kb.isShiftPressed;

    void Function()? action;
    if (ctrl && k == LogicalKeyboardKey.keyZ) {
      action = shift ? editor.redo : editor.undo;
    } else if (ctrl && k == LogicalKeyboardKey.keyY) {
      action = editor.redo;
    } else if (ctrl && k == LogicalKeyboardKey.keyA) {
      action = editor.selectAll;
    } else if (ctrl && k == LogicalKeyboardKey.keyC) {
      action = () => clipboard.copy(editor);
    } else if (ctrl && k == LogicalKeyboardKey.keyX) {
      action = () => clipboard.cut(editor);
    } else if (ctrl && k == LogicalKeyboardKey.keyV) {
      action = () => clipboard.paste(editor);
    } else if (ctrl && k == LogicalKeyboardKey.keyD) {
      action = editor.duplicate;
    } else if (ctrl && k == LogicalKeyboardKey.slash) {
      // Xmind Android binds ToggleFold to Ctrl+/ (plain / kept as well).
      action = editor.toggleFold;
    } else if (ctrl) {
      return KeyEventResult.ignored;
    } else if (k == LogicalKeyboardKey.tab) {
      action = editor.addChild;
    } else if (k == LogicalKeyboardKey.enter ||
        k == LogicalKeyboardKey.numpadEnter) {
      action = () => editor.addSibling(before: shift);
    } else if (k == LogicalKeyboardKey.delete ||
        k == LogicalKeyboardKey.backspace) {
      action = editor.deleteSelected;
    } else if (k == LogicalKeyboardKey.f2 || k == LogicalKeyboardKey.space) {
      action = startEditingSelected;
    } else if (k == LogicalKeyboardKey.escape) {
      // Xmind's canvas treats Escape as "cancel": drop the selection.
      if (editor.selection.isEmpty) return KeyEventResult.ignored;
      action = () => editor.select(const []);
    } else if (k == LogicalKeyboardKey.slash) {
      action = editor.toggleFold;
    } else if (k == LogicalKeyboardKey.arrowLeft ||
        k == LogicalKeyboardKey.arrowRight ||
        k == LogicalKeyboardKey.arrowUp ||
        k == LogicalKeyboardKey.arrowDown) {
      action = () => navigate(k);
    }
    if (action == null) return KeyEventResult.ignored;
    action();
    return KeyEventResult.handled;
  }

  /// Arrow-key selection (see [nextTopic]); selects the root if nothing is.
  void navigate(LogicalKeyboardKey key) {
    final t = editor.selectedTopic;
    if (t == null) {
      editor.select([editor.sheet.rootTopic.id]);
      return;
    }
    final next = nextTopic(layout, t, key);
    if (next != null) editor.select([next.id]);
  }

  // --------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    final size = layout.bounds.size + const Offset(2 * margin, 2 * margin);
    return LayoutBuilder(
      builder: (context, constraints) {
        // Fit on open, and again whenever the view size changes (the first
        // frame on a device can come before the final size), until the user
        // has moved the map themselves.
        final viewport = constraints.biggest;
        final resized = viewport != _viewport;
        _viewport = viewport;
        if (!_userMoved && !viewport.isEmpty && viewport != _fittedTo) {
          _fittedTo = viewport;
          _centred = true;
          fitToView(viewport);
        } else if (resized && editingId != null) {
          // E.g. the soft keyboard appeared: keep the edited topic visible.
          final id = editingId!;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted && editingId == id) ensureVisible(id);
          });
        }
        return Focus(
          focusNode: canvasFocus,
          autofocus: true,
          onKeyEvent: _onKey,
          child: ColoredBox(
            color: widget.theme.background,
            child: Stack(
              children: [
                Positioned.fill(
                  child: InteractiveViewer(
                    transformationController: transform,
                    constrained: false,
                    minScale: 0.2,
                    maxScale: 3,
                    boundaryMargin: const EdgeInsets.all(double.infinity),
                    onInteractionStart: (_) => _userMoved = true,
                    // Pointer events reach this Listener before the tap
                    // callback fires.
                    child: Listener(
                      onPointerUp: (e) => _pointerUpTime = e.timeStamp,
                      child: RawGestureDetector(
                        gestures: {
                          TapGestureRecognizer:
                              GestureRecognizerFactoryWithHandlers<
                                TapGestureRecognizer
                              >(
                                TapGestureRecognizer.new,
                                (r) => r.onTapUp = _onTap,
                              ),
                          // Like Xmind: hold 300 ms to pick topics up.
                          LongPressGestureRecognizer:
                              GestureRecognizerFactoryWithHandlers<
                                LongPressGestureRecognizer
                              >(
                                () => LongPressGestureRecognizer(
                                  duration: liftDelay,
                                ),
                                (r) => r
                                  ..onLongPressStart = _onLift
                                  ..onLongPressMoveUpdate = _onDragMove
                                  ..onLongPressEnd = _onDrop
                                  ..onLongPressCancel = _cancelDrag,
                              ),
                        },
                        child: CustomPaint(
                          size: size,
                          painter: MapPainter(
                            sheet: editor.sheet,
                            layout: layout,
                            selection: editor.selection.toSet(),
                            origin: origin,
                            texts: _texts,
                            revision: _revision,
                            theme: widget.theme,
                          ),
                          foregroundPainter: drag == null
                              ? null
                              : DragOverlayPainter(
                                  drag: drag!,
                                  layout: layout,
                                  sheet: editor.sheet,
                                  origin: origin,
                                  background: widget.theme.background,
                                ),
                        ),
                      ),
                    ),
                  ),
                ),
                if (editingId != null) _titleEditor(),
                if (menuFor != null && drag?.drop == null) _menu(viewport),
              ],
            ),
          ),
        );
      },
    );
  }
}
