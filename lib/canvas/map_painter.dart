// Draws a laid-out sheet. Everything is painted in map coordinates
// (root centre at 0,0); the canvas widget handles pan/zoom.

import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';

import '../layout/layout.dart';
import '../layout/measure.dart';
import '../model/mind_map.dart';

/// Default colours, loosely after Xmind's default theme.
class MapTheme {
  final Color background = const Color(0xFFFFFFFF);
  final Color rootFill = const Color(0xFF2B3A4A);
  final Color rootText = Colors.white;
  final Color text = const Color(0xFF222222);
  final Color selection = const Color(0xFF2F80ED);
  final Color boundary = const Color(0xFF8A94A6);
  final Color relationship = const Color(0xFF5B6B7F);
  final List<Color> branchColors = const [
    Color(0xFFE0574F),
    Color(0xFFF2A33A),
    Color(0xFF3BAF6E),
    Color(0xFF2F80ED),
    Color(0xFF8E5BD9),
    Color(0xFF14A3A3),
  ];
  const MapTheme();
}

/// Caches text painters by (title, depth, width) across repaints.
class TextCache {
  final _cache = <(String, int, double, Color), TextPainter>{};

  TextPainter get(String title, int depth, double maxWidth, Color color) {
    final key = (title, depth, maxWidth, color);
    return _cache[key] ??= TextPainter(
      text: TextSpan(
          text: title.isEmpty ? ' ' : title,
          style: TopicStyle.forDepth(depth).textStyle.copyWith(color: color)),
      textDirection: TextDirection.ltr,
    )..layout(maxWidth: maxWidth);
  }

  void clear() {
    for (final p in _cache.values) {
      p.dispose();
    }
    _cache.clear();
  }
}

class MapPainter extends CustomPainter {
  final Sheet sheet;
  final MapLayout layout;
  final Set<String> selection;

  /// Map coordinate drawn at the canvas's top-left.
  final Offset origin;
  final TextCache texts;
  final MapTheme theme;

  /// Bumped by the owner whenever the sheet changes, to trigger repaint.
  final int revision;

  MapPainter({
    required this.sheet,
    required this.layout,
    required this.selection,
    required this.origin,
    required this.texts,
    required this.revision,
    this.theme = const MapTheme(),
  });

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.translate(-origin.dx, -origin.dy);

    final colors = _branchColors();

    for (final b in layout.boundaries) {
      _boundary(canvas, b.rect);
    }
    for (final c in layout.connections) {
      _connection(canvas, c, colors[c.childId] ?? theme.boundary);
    }
    for (final s in layout.summaries) {
      _summary(canvas, s, colors[s.topicId] ?? theme.boundary);
    }
    for (final t in sheet.allTopics) {
      final r = layout.rects[t.id];
      if (r != null) _topic(canvas, t, r, colors[t.id]);
    }
    for (final rel in sheet.relationships) {
      _relationship(canvas, rel);
    }
    canvas.restore();
  }

  /// Each main topic gets a colour; its descendants inherit it.
  Map<String, Color> _branchColors() {
    final out = <String, Color>{};
    void walk(Topic t, Color c) {
      out[t.id] = c;
      for (final k in t.allChildren) {
        walk(k, c);
      }
    }

    final root = sheet.rootTopic;
    for (var i = 0; i < root.attached.length; i++) {
      walk(root.attached[i], theme.branchColors[i % theme.branchColors.length]);
    }
    for (final f in root.detached) {
      walk(f, theme.boundary);
    }
    return out;
  }

  void _connection(Canvas canvas, Connection c, Color color) {
    final mid = (c.from.dx + c.to.dx) / 2;
    final path = Path()
      ..moveTo(c.from.dx, c.from.dy)
      ..cubicTo(mid, c.from.dy, mid, c.to.dy, c.to.dx, c.to.dy);
    canvas.drawPath(
        path,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2
          ..color = color);
  }

  void _topic(Canvas canvas, Topic t, Rect r, Color? branch) {
    final depth = t.depth;
    final style = TopicStyle.forDepth(depth);
    final rr = RRect.fromRectAndRadius(r, Radius.circular(depth == 0 ? 10 : 6));
    final isSummaryLabel = t.parent?.summaryTopics.contains(t) ?? false;
    final isFloating = t.parent?.detached.contains(t) ?? false;

    Color textColor = theme.text;
    if (depth == 0) {
      canvas.drawRRect(rr, Paint()..color = theme.rootFill);
      textColor = theme.rootText;
    } else if (depth == 1 || isSummaryLabel || isFloating) {
      final c = branch ?? theme.boundary;
      canvas.drawRRect(rr, Paint()..color = c.withValues(alpha: 0.14));
      canvas.drawRRect(
          rr,
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.5
            ..color = c);
    } else {
      // Sub topics: text with a branch-coloured underline.
      canvas.drawLine(
          r.bottomLeft,
          r.bottomRight,
          Paint()
            ..strokeWidth = 2
            ..color = branch ?? theme.boundary);
    }

    // Content: [icons][title] then labels underneath.
    var x = r.left + style.padding.left;
    final contentTop = r.top + style.padding.top;
    for (final m in t.markers) {
      _marker(canvas, Offset(x + TextMeasurer.iconSize / 2, contentTop + TextMeasurer.iconSize / 2), m);
      x += TextMeasurer.iconSize + TextMeasurer.iconGap;
    }
    if (t.notes != null) {
      _glyph(canvas, Offset(x, contentTop), '✎', textColor);
      x += TextMeasurer.iconSize + TextMeasurer.iconGap;
    }
    if (t.href != null) {
      _glyph(canvas, Offset(x, contentTop), '🔗', textColor);
      x += TextMeasurer.iconSize + TextMeasurer.iconGap;
    }

    final custom = (t.extra['customWidth'] as num?)?.toDouble();
    final tp = texts.get(t.title, depth, custom ?? style.maxWidth, textColor);
    tp.paint(canvas, Offset(x, contentTop));

    if (t.labels.isNotEmpty) {
      var lx = r.left + style.padding.left;
      final ly = contentTop + tp.height + 2;
      for (final l in t.labels) {
        final lp = TextPainter(
          text: TextSpan(
              text: l,
              style: const TextStyle(fontSize: 11, color: Color(0xFF555555))),
          textDirection: TextDirection.ltr,
        )..layout();
        final chip = Rect.fromLTWH(lx, ly, lp.width + 10, 16);
        canvas.drawRRect(RRect.fromRectAndRadius(chip, const Radius.circular(8)),
            Paint()..color = const Color(0xFFE9ECF1));
        lp.paint(canvas, Offset(lx + 5, ly + (16 - lp.height) / 2));
        lx += chip.width + 4;
        lp.dispose();
      }
    }

    if (t.folded && t.attached.isNotEmpty) {
      _foldBadge(canvas, t, r, branch ?? theme.boundary);
    }

    if (selection.contains(t.id)) {
      canvas.drawRRect(
          rr.inflate(4),
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 2.5
            ..color = theme.selection);
    }
  }

  void _marker(Canvas canvas, Offset c, String id) {
    // Placeholder icons: colour from the marker family, priority shows its number.
    final color = id.contains('red')
        ? const Color(0xFFE0574F)
        : id.contains('green')
            ? const Color(0xFF3BAF6E)
            : id.contains('yellow') || id.contains('orange')
                ? const Color(0xFFF2A33A)
                : id.contains('purple')
                    ? const Color(0xFF8E5BD9)
                    : const Color(0xFF2F80ED);
    canvas.drawCircle(c, TextMeasurer.iconSize / 2, Paint()..color = color);
    final m = RegExp(r'priority-(\d+)').firstMatch(id);
    if (m != null) {
      final tp = TextPainter(
          text: TextSpan(
              text: m[1],
              style: const TextStyle(
                  fontSize: 11, color: Colors.white, fontWeight: FontWeight.w700)),
          textDirection: TextDirection.ltr)
        ..layout();
      tp.paint(canvas, c - Offset(tp.width / 2, tp.height / 2));
      tp.dispose();
    }
  }

  void _glyph(Canvas canvas, Offset at, String g, Color color) {
    final tp = TextPainter(
        text: TextSpan(text: g, style: TextStyle(fontSize: 13, color: color)),
        textDirection: TextDirection.ltr)
      ..layout();
    tp.paint(canvas, at + Offset(0, (TextMeasurer.iconSize - tp.height) / 2));
    tp.dispose();
  }

  void _foldBadge(Canvas canvas, Topic t, Rect r, Color color) {
    final side = layout.sides[t.id] ?? 1;
    final c = Offset(side >= 0 ? r.right + 11 : r.left - 11, r.center.dy);
    canvas.drawCircle(c, 9, Paint()..color = Colors.white);
    canvas.drawCircle(
        c,
        9,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.5
          ..color = color);
    final count = t.walk().length - 1;
    final tp = TextPainter(
        text: TextSpan(
            text: count > 99 ? '99+' : '$count',
            style: TextStyle(fontSize: 9, color: color, fontWeight: FontWeight.w700)),
        textDirection: TextDirection.ltr)
      ..layout();
    tp.paint(canvas, c - Offset(tp.width / 2, tp.height / 2));
    tp.dispose();
  }

  void _summary(Canvas canvas, SummaryLayout s, Color color) {
    final b = s.bracket;
    final inner = s.side > 0 ? b.left : b.right;
    final outer = s.side > 0 ? b.right : b.left;
    final path = Path()
      ..moveTo(inner, b.top)
      ..quadraticBezierTo(outer, b.top, outer, b.center.dy)
      ..quadraticBezierTo(outer, b.bottom, inner, b.bottom);
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..color = color;
    canvas.drawPath(path, paint);
    final label = layout.rects[s.topicId];
    if (label != null) {
      canvas.drawLine(Offset(outer, b.center.dy),
          s.side > 0 ? label.centerLeft : label.centerRight, paint);
    }
  }

  void _boundary(Canvas canvas, Rect r) {
    final rr = RRect.fromRectAndRadius(r, const Radius.circular(12));
    canvas.drawRRect(rr, Paint()..color = theme.boundary.withValues(alpha: 0.06));
    _dashed(canvas, Path()..addRRect(rr), theme.boundary, 1.5);
  }

  void _relationship(Canvas canvas, Relationship rel) {
    final a = layout.rects[rel.end1Id], b = layout.rects[rel.end2Id];
    if (a == null || b == null) return;
    final p1 = a.center, p2 = b.center;
    // Bow the curve to one side so it doesn't run along the branch lines.
    final d = p2 - p1;
    final normal = Offset(-d.dy, d.dx) / (d.distance == 0 ? 1 : d.distance);
    final ctrl = (p1 + p2) / 2 + normal * math.min(80, d.distance / 3);
    final start = _edgePoint(a, ctrl), end = _edgePoint(b, ctrl);
    final path = Path()
      ..moveTo(start.dx, start.dy)
      ..quadraticBezierTo(ctrl.dx, ctrl.dy, end.dx, end.dy);
    _dashed(canvas, path, theme.relationship, 1.5);

    // Arrow head at end2.
    final dir = (end - ctrl) / math.max((end - ctrl).distance, 1);
    final left = end - dir * 10 + Offset(-dir.dy, dir.dx) * 5;
    final right = end - dir * 10 - Offset(-dir.dy, dir.dx) * 5;
    canvas.drawPath(Path()..addPolygon([end, left, right], true),
        Paint()..color = theme.relationship);

    if (rel.title != null && rel.title!.isNotEmpty) {
      final mid = Offset(0.25 * start.dx + 0.5 * ctrl.dx + 0.25 * end.dx,
          0.25 * start.dy + 0.5 * ctrl.dy + 0.25 * end.dy);
      final tp = TextPainter(
          text: TextSpan(
              text: rel.title,
              style: TextStyle(fontSize: 12, color: theme.relationship)),
          textDirection: TextDirection.ltr)
        ..layout(maxWidth: 160);
      final box = Rect.fromCenter(
          center: mid, width: tp.width + 8, height: tp.height + 4);
      canvas.drawRect(box, Paint()..color = theme.background);
      tp.paint(canvas, box.topLeft + const Offset(4, 2));
      tp.dispose();
    }
  }

  /// Where the line from [r]'s centre towards [toward] leaves [r].
  Offset _edgePoint(Rect r, Offset toward) {
    final d = toward - r.center;
    if (d == Offset.zero) return r.center;
    final sx = d.dx == 0 ? double.infinity : (r.width / 2) / d.dx.abs();
    final sy = d.dy == 0 ? double.infinity : (r.height / 2) / d.dy.abs();
    return r.center + d * math.min(sx, sy);
  }

  void _dashed(Canvas canvas, Path path, Color color, double width,
      {double dash = 6, double gap = 4}) {
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = width
      ..color = color;
    for (final ui.PathMetric m in path.computeMetrics()) {
      for (var d = 0.0; d < m.length; d += dash + gap) {
        canvas.drawPath(m.extractPath(d, math.min(d + dash, m.length)), paint);
      }
    }
  }

  @override
  bool shouldRepaint(MapPainter old) =>
      old.revision != revision ||
      old.origin != origin ||
      old.layout != layout ||
      !_sameSet(old.selection, selection);

  static bool _sameSet(Set<String> a, Set<String> b) =>
      a.length == b.length && a.containsAll(b);
}
