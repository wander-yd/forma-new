// Files opened from other apps ("Open with" / "Share"), from MainActivity.kt.

import 'package:flutter/services.dart';

/// One file handed over by another app. [error] is set if Android could not
/// read it.
class IncomingFile {
  final String name;
  final Uint8List? bytes;
  final String? error;
  IncomingFile(this.name, {this.bytes, this.error});

  static IncomingFile? fromMap(Object? m) {
    if (m is! Map) return null;
    return IncomingFile(
      m['name'] as String? ?? 'Imported.xmind',
      bytes: m['bytes'] as Uint8List?,
      error: m['error'] as String?,
    );
  }
}

/// Source of incoming files; swapped for a fake in tests.
abstract class IncomingFiles {
  /// The file that launched the app, once; null if none.
  Future<IncomingFile?> takePending();

  /// Called for files opened while the app is already running.
  set onOpened(void Function(IncomingFile f)? cb);
}

class PlatformIncomingFiles implements IncomingFiles {
  static const _channel = MethodChannel('mindmap/open');
  void Function(IncomingFile f)? _cb;

  PlatformIncomingFiles() {
    _channel.setMethodCallHandler((call) async {
      if (call.method != 'opened') return;
      final f = IncomingFile.fromMap(call.arguments);
      if (f != null) _cb?.call(f);
    });
  }

  @override
  Future<IncomingFile?> takePending() async {
    try {
      return IncomingFile.fromMap(await _channel.invokeMethod('takePending'));
    } on MissingPluginException {
      return null; // not on Android (tests, desktop)
    }
  }

  @override
  set onOpened(void Function(IncomingFile f)? cb) => _cb = cb;
}
