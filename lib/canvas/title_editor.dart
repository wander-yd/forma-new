// The in-place title editor shown over a topic while its title is edited.

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../layout/measure.dart';
import 'map_painter.dart';

/// Key handling inside the title editor: Escape cancels, Tab saves and adds
/// a child, Enter saves, Shift+Enter or Ctrl/Cmd+Enter inserts a line break.
KeyEventResult handleTitleKey(
  KeyEvent e,
  TextEditingController text, {
  required VoidCallback onCommit,
  required VoidCallback onCancel,
  required VoidCallback onTab,
}) {
  if (e is! KeyDownEvent) return KeyEventResult.ignored;
  if (e.logicalKey == LogicalKeyboardKey.escape) {
    onCancel();
    return KeyEventResult.handled;
  }
  if (e.logicalKey == LogicalKeyboardKey.tab) {
    onTab();
    return KeyEventResult.handled;
  }
  if (e.logicalKey == LogicalKeyboardKey.enter ||
      e.logicalKey == LogicalKeyboardKey.numpadEnter) {
    final kb = HardwareKeyboard.instance;
    // Like Xmind: Shift+Enter or Ctrl/Cmd+Enter breaks the line.
    if (kb.isShiftPressed || kb.isControlPressed || kb.isMetaPressed) {
      final v = text.value;
      text.value = TextEditingValue(
        text: v.text.replaceRange(v.selection.start, v.selection.end, '\n'),
        selection: TextSelection.collapsed(offset: v.selection.start + 1),
      );
    } else {
      onCommit();
    }
    return KeyEventResult.handled;
  }
  return KeyEventResult.ignored;
}

/// A text field placed over the edited topic. It follows pans/zooms of
/// [transform]; the inner Stack only hit-tests its child, so taps elsewhere
/// still reach the map.
class TitleEditor extends StatelessWidget {
  final Listenable transform;

  /// The topic's box on screen, or null if it is gone.
  final Rect? Function() rect;
  final double Function() scale;
  final TopicStyle style;
  final MapTheme theme;
  final TextEditingController controller;
  final FocusNode focusNode;
  final VoidCallback onCommit;

  const TitleEditor({
    super.key,
    required this.transform,
    required this.rect,
    required this.scale,
    required this.style,
    required this.theme,
    required this.controller,
    required this.focusNode,
    required this.onCommit,
  });

  @override
  Widget build(BuildContext context) {
    return Positioned.fill(
      child: AnimatedBuilder(
        animation: transform,
        builder: (context, _) {
          final r = rect();
          if (r == null) return const SizedBox.shrink();
          final s = scale();
          final pad = style.padding * s;
          return Stack(
            clipBehavior: Clip.none,
            children: [
              Positioned(
                left: r.left,
                top: r.top,
                child: Material(
                  key: const Key('titleEditor'),
                  color: Colors.white,
                  elevation: 2,
                  shape: RoundedRectangleBorder(
                    side: BorderSide(color: theme.selection, width: 2),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      minWidth: r.width,
                      maxWidth: style.maxWidth * s + pad.horizontal,
                    ),
                    child: IntrinsicWidth(
                      child: Padding(
                        padding: pad,
                        child: TextField(
                          controller: controller,
                          focusNode: focusNode,
                          maxLines: null,
                          textInputAction: TextInputAction.done,
                          onSubmitted: (_) => onCommit(),
                          onTapOutside: (_) => onCommit(),
                          style: style.textStyle.copyWith(
                            fontSize: style.fontSize * s,
                            color: theme.text,
                          ),
                          decoration: const InputDecoration.collapsed(
                            hintText: '',
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
