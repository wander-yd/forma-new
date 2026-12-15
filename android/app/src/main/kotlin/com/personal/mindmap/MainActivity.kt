package com.personal.mindmap

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/**
 * Passes files opened from other apps ("Open with" / "Share") to Dart.
 *
 * Dart calls `takePending` once it is ready, which returns the file that
 * started the app (or null). Files arriving while the app runs are pushed
 * with `opened`. Each file is sent as {name, bytes}; Dart imports a copy.
 */
class MainActivity : FlutterActivity() {
    private var channel: MethodChannel? = null
    private var pending: Map<String, Any>? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val ch = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "mindmap/open")
        ch.setMethodCallHandler { call, result ->
            if (call.method == "takePending") {
                result.success(pending)
                pending = null
            } else if (call.method == "documentsDir") {
                // Same folder path_provider's getApplicationDocumentsDirectory
                // used (".../app_flutter"), so earlier maps are still found.
                result.success(getDir("flutter", MODE_PRIVATE).path)
            } else {
                result.notImplemented()
            }
        }
        channel = ch
        pending = readIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val file = readIntent(intent) ?: return
        channel?.invokeMethod("opened", file)
    }

    private fun readIntent(intent: Intent?): Map<String, Any>? {
        val uri: Uri = when (intent?.action) {
            Intent.ACTION_VIEW -> intent.data
            Intent.ACTION_SEND -> streamExtra(intent)
            else -> null
        } ?: return null
        return try {
            val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return null
            mapOf("name" to displayName(uri), "bytes" to bytes)
        } catch (e: Exception) {
            mapOf("name" to displayName(uri), "error" to (e.message ?: e.toString()))
        }
    }

    @Suppress("DEPRECATION")
    private fun streamExtra(intent: Intent): Uri? =
        if (Build.VERSION.SDK_INT >= 33) {
            intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
            intent.getParcelableExtra(Intent.EXTRA_STREAM)
        }

    private fun displayName(uri: Uri): String {
        try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { c ->
                    if (c.moveToFirst() && !c.isNull(0)) return c.getString(0)
                }
        } catch (_: Exception) {
        }
        return uri.lastPathSegment?.substringAfterLast('/') ?: "Imported.xmind"
    }
}
