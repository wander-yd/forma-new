// Arrow-key navigation between topics, following what's on screen.

import 'package:flutter/services.dart';

import '../layout/layout.dart';
import '../model/mind_map.dart';

/// The topic an arrow [key] moves to from [current], or null to stay.
/// Left/right go towards or away from the root depending on the side;
/// up/down move among siblings on the same side.
Topic? nextTopic(MapLayout layout, Topic current, LogicalKeyboardKey key) {
  final t = current;
  final side = layout.sides[t.id] ?? 0;
  final rect = layout.rects[t.id];
  if (rect == null) return null;

  List<Topic> visibleChildren(Topic p, int onSide) => [
    for (final c in p.folded ? const <Topic>[] : p.attached)
      if (layout.rects.containsKey(c.id) &&
          (onSide == 0 || layout.sides[c.id] == onSide))
        c,
  ];

  Topic? nearest(List<Topic> list) {
    Topic? best;
    var bestD = double.infinity;
    for (final c in list) {
      final d = (layout.rects[c.id]!.center.dy - rect.center.dy).abs();
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  if (key == LogicalKeyboardKey.arrowRight ||
      key == LogicalKeyboardKey.arrowLeft) {
    final dir = key == LogicalKeyboardKey.arrowRight ? 1 : -1;
    if (t.isRoot) return nearest(visibleChildren(t, dir));
    if (side == dir) return nearest(visibleChildren(t, 0)); // outward
    return t.parent; // inward: back towards the root
  }
  final p = t.parent;
  if (p == null || !p.attached.contains(t)) return null;
  final sibs = visibleChildren(
    p,
    p.isRoot ? side : 0,
  )..sort((a, b) => layout.rects[a.id]!.top.compareTo(layout.rects[b.id]!.top));
  final i = sibs.indexOf(t);
  final j = key == LogicalKeyboardKey.arrowUp ? i - 1 : i + 1;
  return j >= 0 && j < sibs.length ? sibs[j] : null;
}
