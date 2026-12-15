// The clipboard for topics: plain text on the system clipboard (so other
// apps can paste it), plus the full copy kept in memory (like Xmind's
// cachedItems) so a paste inside the app keeps notes, markers, links...

import 'package:flutter/services.dart';

import 'editor_state.dart';
import 'paste_rules.dart';

class MapClipboard {
  /// The one the app uses. Tests can swap [readText] / [writeText].
  static final instance = MapClipboard();

  Future<String?> Function() readText = () async =>
      (await Clipboard.getData(Clipboard.kTextPlain))?.text;
  Future<void> Function(String) writeText = (s) =>
      Clipboard.setData(ClipboardData(text: s));

  Clip? _clip;
  String? _text;

  Future<void> put(Clip clip) async {
    _clip = clip;
    _text = clipToText(clip);
    await writeText(_text!);
  }

  /// What to paste: our own clip if the system clipboard still holds the
  /// text we put there, otherwise its text turned into topics.
  Future<Clip?> get() async {
    final text = await readText();
    if (text == null || text.trim().isEmpty) return null;
    if (_clip != null && text == _text) return _clip;
    return decodeClip(text) ?? textToClip(text);
  }

  // Actions used by the keyboard shortcuts and the long-press menu.

  Future<void> copy(EditorState e) async {
    final c = e.copySelection();
    if (c != null) await put(c);
  }

  Future<void> cut(EditorState e) async {
    final c = e.cutSelection();
    if (c != null) await put(c);
  }

  Future<void> paste(EditorState e) async {
    final c = await get();
    if (c != null) e.paste(c);
  }
}
