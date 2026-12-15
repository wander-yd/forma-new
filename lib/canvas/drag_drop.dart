// Where dragged topics land, and the command that moves them there.
// Pure functions of the layout and sheet, so they can be tested directly.
//
// Rules (after Xmind, see the XMind research notes (not published)):
//  - over a topic: become its last child;
//  - just above/below a topic, in its column: go between it and its sibling;
//  - anywhere else: become floating topics at that point;
//  - never into a dragged topic or anything inside one (no drop).

import 'package:flutter/rendering.dart';

import '../editor/commands.dart';
import '../layout/layout.dart';
import '../layout/measure.dart';
import '../model/mind_map.dart';

/// Size of the landing marker, in map units (Xmind: 50×18).
const dropMarkerSize = Size(50, 18);

/// How far above/below a topic still counts as "between siblings".
const _siblingReach = 28.0;

/// How far a topic's box is grown when testing "over a topic".
const _overSlop = 6.0;

sealed class Drop {
  const Drop();
}

/// Become children of [parentId], inserted before the [slot]-th child that
/// is not being dragged ([slot] = that count means at the end).
class DropInto extends Drop {
  final String parentId;
  final int slot;

  /// Where to draw the landing marker (map coordinates).
  final Rect marker;
  const DropInto(this.parentId, this.slot, this.marker);
}

/// Become floating topics, the primary one centred at [point] (map
/// coordinates, which are relative to the root's centre).
class DropFloating extends Drop {
  final Offset point;
  const DropFloating(this.point);
}

bool _isSummaryLabel(Topic t) => t.parent?.summaryTopics.contains(t) ?? false;

bool _inside(Topic t, Set<Topic> dragged) {
  for (Topic? p = t; p != null; p = p.parent) {
    if (dragged.contains(p)) return true;
  }
  return false;
}

/// The topics a drag of [ids] actually moves: not the root, not summary
/// labels, and not topics inside another dragged topic. Keeps [ids] order.
List<Topic> draggableTopics(Sheet sheet, List<String> ids) {
  final picked = [
    for (final id in ids)
      if (sheet.topicById(id) case final t?)
        if (!t.isRoot && !_isSummaryLabel(t)) t,
  ];
  final set = picked.toSet();
  return [
    for (final t in picked)
      if (t.parent == null || !_inside(t.parent!, set)) t,
  ];
}

/// Where [dragged] would land if dropped at map point [p], or null if the
/// drop isn't allowed there.
Drop? dropTarget(MapLayout layout, Sheet sheet, Offset p, List<Topic> dragged) {
  if (dragged.isEmpty) return null;
  final set = dragged.toSet();

  // 1. Over the middle of a topic: become its last child. Near its top or
  //    bottom edge (outer quarters), an attached topic instead takes the
  //    drop as a sibling (step 2).
  String? over;
  layout.rects.forEach((id, r) {
    if (r.inflate(_overSlop).contains(p)) over = id; // topmost wins
  });
  if (over != null) {
    final t = sheet.topicById(over!);
    if (t == null) return null;
    final r = layout.rects[t.id]!;
    final edge = r.height / 4;
    final nearEdge = p.dy < r.top + edge || p.dy > r.bottom - edge;
    final attached = t.parent?.attached.contains(t) ?? false;
    if (nearEdge && attached && !set.contains(t)) {
      return _between(layout, t, p, set);
    }
    if (_inside(t, set) || _isSummaryLabel(t)) return null;
    final side = layout.sides[t.id] ?? 0;
    final markerX = side < 0
        ? r.left - 12 - dropMarkerSize.width
        : r.right + 12;
    final others = t.attached.where((c) => !set.contains(c)).length;
    return DropInto(
      t.id,
      others,
      Rect.fromLTWH(
        markerX,
        r.center.dy - dropMarkerSize.height / 2,
        dropMarkerSize.width,
        dropMarkerSize.height,
      ),
    );
  }

  // 2. Just above or below an attached topic in its column: between siblings.
  Topic? best;
  var bestD = double.infinity;
  layout.rects.forEach((id, r) {
    if (p.dx < r.left || p.dx > r.right) return;
    final d = p.dy < r.top
        ? r.top - p.dy
        : p.dy > r.bottom
        ? p.dy - r.bottom
        : 0.0;
    if (d > _siblingReach || d >= bestD) return;
    final t = sheet.topicById(id);
    if (t == null || set.contains(t)) return;
    final parent = t.parent;
    if (parent == null || !parent.attached.contains(t)) return;
    best = t;
    bestD = d;
  });
  if (best != null) return _between(layout, best!, p, set);

  // 3. Anywhere else: floating topics.
  return DropFloating(p);
}

/// Drop next to attached topic [s]: before it if [p] is above its centre,
/// after it if below (as seen on screen).
Drop? _between(MapLayout layout, Topic s, Offset p, Set<Topic> set) {
  final parent = s.parent!;
  if (_inside(parent, set)) return null;
  final r = layout.rects[s.id]!;
  final above = p.dy < r.center.dy;
  // On the root's left side, list order runs bottom to top on screen.
  final reversed = parent.isRoot && (layout.sides[s.id] ?? 1) < 0;
  final before = above != reversed;
  final others = parent.attached.where((c) => !set.contains(c)).toList();
  final i = others.indexOf(s);
  final y = above ? r.top - 4 : r.bottom + 4;
  return DropInto(
    parent.id,
    before ? i : i + 1,
    Rect.fromCenter(
      center: Offset(r.left + dropMarkerSize.width / 2, y),
      width: dropMarkerSize.width,
      height: 4,
    ),
  );
}

/// The command that performs [drop] for [dragged] ([primaryId] is the topic
/// under the finger), or null if nothing would change.
Command? dropCommand(
  Sheet sheet,
  MapLayout layout,
  Drop drop,
  List<Topic> dragged,
  String primaryId,
) {
  if (dragged.isEmpty) return null;
  final ids = [for (final t in dragged) t.id];
  switch (drop) {
    case DropInto(:final parentId, :final slot):
      final parent = sheet.topicById(parentId);
      if (parent == null) return null;
      // Simulate the moves on a list of ids so each MoveTopic gets the index
      // it will see when it runs.
      final cur = [for (final c in parent.attached) c.id];
      final original = [...cur];
      final others = cur.where((id) => !ids.contains(id)).toList();
      final anchor = slot < others.length ? others[slot] : null;
      final cmds = <Command>[];
      String? prev;
      for (final id in ids) {
        cur.remove(id);
        final at = prev != null
            ? cur.indexOf(prev) + 1
            : anchor != null
            ? cur.indexOf(anchor)
            : cur.length;
        cur.insert(at, id);
        cmds.add(MoveTopic(id, parentId, at));
        prev = id;
      }
      final allThere = dragged.every(
        (t) => identical(t.parent, parent) && parent.attached.contains(t),
      );
      if (allThere && _sameList(cur, original)) return null;
      return Batch(cmds, select: ids);
    case DropFloating(:final point):
      final primary = layout.rects[primaryId]?.center;
      final cmds = <Command>[];
      for (final t in dragged) {
        final c = layout.rects[t.id]?.center;
        final at = primary == null || c == null ? point : point + (c - primary);
        cmds.add(DetachTopic(t.id, Point2(at.dx, at.dy)));
      }
      return Batch(cmds, select: ids);
  }
}

/// A drag in progress: what is dragged, where it started and where it is.
class DragSession {
  final List<Topic> dragged;
  final String primaryId;
  final Offset start; // map coordinates
  Offset current;
  Drop? drop;
  DragSession(this.dragged, this.primaryId, this.start) : current = start;
}

/// Xmind's drag colour, rgb(46,189,255).
const dragColor = Color(0xFF2EBDFF);

/// Paints a drag over the map (child coordinates = map − [origin]): the
/// dragged topics faded to 30 %, a 70 % preview under the finger, and the
/// landing marker.
class DragOverlayPainter extends CustomPainter {
  final DragSession drag;
  final MapLayout layout;
  final Sheet sheet;
  final Offset origin;
  final Color background;

  DragOverlayPainter({
    required this.drag,
    required this.layout,
    required this.sheet,
    required this.origin,
    required this.background,
  });

  @override
  void paint(Canvas canvas, Size size) {
    // Fade the originals (and their subtrees) by covering them at 70 %.
    final veil = Paint()..color = background.withValues(alpha: 0.7);
    for (final t in drag.dragged) {
      for (final x in t.walk()) {
        final r = layout.rects[x.id];
        if (r != null) canvas.drawRect(r.shift(-origin).inflate(2), veil);
      }
    }

    // Preview under the finger.
    final delta = drag.current - drag.start;
    final fill = Paint()..color = const Color(0xB3FFFFFF);
    final border = Paint()
      ..color = dragColor.withValues(alpha: 0.7)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    for (final t in drag.dragged) {
      final r = layout.rects[t.id];
      if (r == null) continue;
      final box = RRect.fromRectAndRadius(
        r.shift(delta - origin),
        const Radius.circular(6),
      );
      canvas.drawRRect(box, fill);
      canvas.drawRRect(box, border);
      final style = TopicStyle.forDepth(t.depth);
      final tp = TextPainter(
        text: TextSpan(
          text: t.title,
          style: style.textStyle.copyWith(
            color: const Color(0xFF333333).withValues(alpha: 0.7),
          ),
        ),
        textDirection: TextDirection.ltr,
      )..layout(maxWidth: style.maxWidth);
      tp.paint(canvas, box.outerRect.topLeft + style.padding.topLeft);
      tp.dispose();
    }

    // Landing marker.
    if (drag.drop case DropInto(:final marker)) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          marker.shift(-origin),
          const Radius.circular(4),
        ),
        Paint()..color = dragColor,
      );
    }
  }

  @override
  bool shouldRepaint(DragOverlayPainter old) => true;
}

bool _sameList(List<String> a, List<String> b) {
  if (a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}
