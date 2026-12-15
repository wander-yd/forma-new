// Real topic sizes from text, used by the app (tests use fake sizes).

import 'package:flutter/painting.dart';

import '../model/mind_map.dart';

/// Look of a topic at one depth, loosely matching Xmind's default theme.
class TopicStyle {
  final double fontSize;
  final FontWeight weight;
  final EdgeInsets padding;
  final double maxWidth;
  const TopicStyle(this.fontSize, this.weight, this.padding, this.maxWidth);

  static const root =
      TopicStyle(28, FontWeight.w700, EdgeInsets.symmetric(horizontal: 28, vertical: 16), 320);
  static const main =
      TopicStyle(18, FontWeight.w600, EdgeInsets.symmetric(horizontal: 16, vertical: 10), 260);
  static const sub =
      TopicStyle(14, FontWeight.w400, EdgeInsets.symmetric(horizontal: 10, vertical: 6), 240);

  static TopicStyle forDepth(int depth) =>
      depth == 0 ? root : (depth == 1 ? main : sub);

  TextStyle get textStyle =>
      TextStyle(fontSize: fontSize, fontWeight: weight, height: 1.25);
}

/// Measures topics with [TextPainter], caching by text and depth.
class TextMeasurer {
  final _cache = <(String, int, double?), Size>{};

  /// Extra width reserved per marker icon and for a notes/link badge.
  static const double iconSize = 18, iconGap = 4;

  Size call(Topic t, int depth) {
    final custom = (t.extra['customWidth'] as num?)?.toDouble();
    final key = (t.title, depth, custom);
    final text = _cache[key] ??= _measureText(t.title, depth, custom);

    final s = TopicStyle.forDepth(depth);
    final icons = t.markers.length +
        (t.notes != null ? 1 : 0) +
        (t.href != null ? 1 : 0);
    final iconsWidth = icons * (iconSize + iconGap);
    final labelsHeight = t.labels.isEmpty ? 0.0 : 20.0;
    return Size(
      text.width + iconsWidth + s.padding.horizontal,
      (text.height < iconSize && icons > 0 ? iconSize : text.height) +
          labelsHeight +
          s.padding.vertical,
    );
  }

  Size _measureText(String title, int depth, double? customWidth) {
    final s = TopicStyle.forDepth(depth);
    final tp = TextPainter(
      text: TextSpan(text: title.isEmpty ? ' ' : title, style: s.textStyle),
      textDirection: TextDirection.ltr,
    )..layout(maxWidth: customWidth ?? s.maxWidth);
    final w = customWidth ?? tp.width;
    final size = Size(w.ceilToDouble(), tp.height.ceilToDouble());
    tp.dispose();
    return size;
  }
}
