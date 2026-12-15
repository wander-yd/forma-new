// Automatic layout: computes where every topic goes. Pure geometry; drawing
// happens in the canvas. Topic sizes come from a [MeasureTopic] callback so
// this can be tested without rendering text.
//
// Structure (like Xmind's default "map"): the root sits at (0,0); its children
// are split between the right and left sides; each branch grows outward with
// a parent vertically centred on its block of children.

import 'dart:math' as math;
import 'dart:ui';

import '../model/mind_map.dart';

/// Size of a topic box at a given depth (0 = root).
typedef MeasureTopic = Size Function(Topic topic, int depth);

class LayoutConfig {
  /// Horizontal gap between a parent and its children.
  final double hGap;

  /// Vertical gap between siblings.
  final double vGap;

  /// Extra horizontal gap between the root and its children.
  final double rootHGap;

  /// Distance from the children's outer edge to a summary bracket, the
  /// bracket's width, and gap from bracket to summary topic.
  final double summaryGap, summaryBracket, summaryLabelGap;

  /// Padding around topics inside a boundary.
  final double boundaryPad;

  const LayoutConfig({
    this.hGap = 40,
    this.vGap = 12,
    this.rootHGap = 60,
    this.summaryGap = 10,
    this.summaryBracket = 12,
    this.summaryLabelGap = 10,
    this.boundaryPad = 8,
  });
}

/// A parent→child line, from the parent's outer edge to the child's inner edge.
class Connection {
  final String parentId, childId;
  final Offset from, to;
  const Connection(this.parentId, this.childId, this.from, this.to);
}

class SummaryLayout {
  final String summaryId, topicId;

  /// The bracket's box: spans the summarised children vertically.
  final Rect bracket;

  /// +1 if the bracket opens to the right, -1 to the left.
  final int side;
  const SummaryLayout(this.summaryId, this.topicId, this.bracket, this.side);
}

class BoundaryLayout {
  final String boundaryId;
  final Rect rect;
  const BoundaryLayout(this.boundaryId, this.rect);
}

class MapLayout {
  /// Box of every visible topic, by id.
  final Map<String, Rect> rects;

  /// Which side of the root each visible topic is on (+1 right, -1 left, 0 root).
  final Map<String, int> sides;
  final List<Connection> connections;
  final List<SummaryLayout> summaries;
  final List<BoundaryLayout> boundaries;

  MapLayout(this.rects, this.sides, this.connections, this.summaries,
      this.boundaries);

  /// Box enclosing everything (topics and boundaries).
  Rect get bounds {
    Rect? r;
    for (final x in [...rects.values, ...boundaries.map((b) => b.rect)]) {
      r = r == null ? x : r.expandToInclude(x);
    }
    return r ?? Rect.zero;
  }

  /// Topmost topic under [p], if any (summary/floating last so they win).
  String? hitTest(Offset p) {
    String? hit;
    rects.forEach((id, r) {
      if (r.contains(p)) hit = id;
    });
    return hit;
  }
}

/// Sizes computed in the first pass.
class _Block {
  final Size node;
  final List<_Block> children; // visible attached children
  final List<double> extraAfter; // padding after each child (for summaries)
  final List<(Summary, int, int, Size)> summaries; // summary, a, b, label size
  final double childrenHeight;
  final double height; // block height
  final double width; // node + gap + widest child block + summaries
  _Block(this.node, this.children, this.extraAfter, this.summaries,
      this.childrenHeight, this.height, this.width);
}

final _rangeRe = RegExp(r'^\((\d+),(\d+)\)$');

(int, int)? parseRange(String r) {
  final m = _rangeRe.firstMatch(r.replaceAll(' ', ''));
  return m == null ? null : (int.parse(m[1]!), int.parse(m[2]!));
}

class MapLayouter {
  final MeasureTopic measure;
  final LayoutConfig config;

  MapLayouter(this.measure, {this.config = const LayoutConfig()});

  final _rects = <String, Rect>{};
  final _sides = <String, int>{};
  final _connections = <Connection>[];
  final _summaries = <SummaryLayout>[];
  final _boundaries = <BoundaryLayout>[];

  MapLayout layout(Sheet sheet) {
    _rects.clear();
    _sides.clear();
    _connections.clear();
    _summaries.clear();
    _boundaries.clear();

    final root = sheet.rootTopic;
    final rootSize = measure(root, 0);
    final rootRect = Rect.fromCenter(
        center: Offset.zero, width: rootSize.width, height: rootSize.height);
    _rects[root.id] = rootRect;
    _sides[root.id] = 0;

    if (!root.folded && root.attached.isNotEmpty) {
      final blocks = [for (final c in root.attached) _size(c, 1)];
      final rightCount = _rightCount(root, blocks);
      final allRight = _isRightOnly(root.structureClass);

      final right = <int>[], left = <int>[];
      for (var i = 0; i < blocks.length; i++) {
        (allRight || i < rightCount ? right : left).add(i);
      }
      // Clockwise like Xmind: left side reads bottom-to-top.
      _placeRootSide(root, rootRect, blocks, right, 1);
      _placeRootSide(root, rootRect, blocks, left.reversed.toList(), -1);
    }

    // Root-level summaries and boundaries span sides; only "master" is handled.
    for (final b in root.boundaries) {
      if (b.range == 'master') {
        _boundaries.add(BoundaryLayout(
            b.id, _subtreeBounds(root).inflate(config.boundaryPad)));
      }
    }

    // Floating topics: position is the topic centre relative to the root centre.
    for (final f in root.detached) {
      final block = _size(f, 1);
      final p = f.position ?? Point2(0, rootRect.bottom + 80);
      final left = p.x - block.node.width / 2;
      final top = p.y - block.height / 2;
      _place(f, block, 1, left, top, 1);
    }

    return MapLayout(Map.of(_rects), Map.of(_sides), List.of(_connections),
        List.of(_summaries), List.of(_boundaries));
  }

  /// Logic chart / tree to the right: every branch on the right side.
  /// Other structures fall back to the two-sided map for now.
  static bool _isRightOnly(String? structure) =>
      structure != null &&
      (structure.contains('logic.right') || structure.contains('tree.right'));

  /// How many of the root's children go on the right.
  int _rightCount(Topic root, List<_Block> blocks) {
    // Xmind stores an explicit split for unbalanced maps.
    for (final e in (root.extra['extensions'] as List? ?? const [])) {
      if (e is Map && e['provider'] == 'org.xmind.ui.map.unbalanced') {
        for (final c in (e['content'] as List? ?? const [])) {
          if (c is Map && c['name'] == 'right-number') {
            final n = int.tryParse('${c['content']}');
            if (n != null) return n.clamp(0, blocks.length);
          }
        }
      }
    }
    // Otherwise split in order so both sides are about the same height.
    final total = blocks.fold<double>(0, (s, b) => s + b.height);
    var acc = 0.0;
    for (var i = 0; i < blocks.length; i++) {
      acc += blocks[i].height;
      if (acc >= total / 2) {
        // Keep this one on the right if that leaves the sides closer.
        final withIt = (2 * acc - total).abs();
        final without = (total - 2 * (acc - blocks[i].height)).abs();
        return withIt <= without ? i + 1 : math.max(i, 1);
      }
    }
    return blocks.length;
  }

  void _placeRootSide(Topic root, Rect rootRect, List<_Block> blocks,
      List<int> order, int side) {
    if (order.isEmpty) return;
    final h = order.fold<double>(0, (s, i) => s + blocks[i].height) +
        config.vGap * (order.length - 1);
    var y = -h / 2;
    for (final i in order) {
      final b = blocks[i];
      final child = root.attached[i];
      final edge = side > 0
          ? rootRect.right + config.rootHGap
          : rootRect.left - config.rootHGap;
      final r = _place(child, b, 1, edge, y, side);
      _connections.add(Connection(
          root.id,
          child.id,
          side > 0 ? rootRect.centerRight : rootRect.centerLeft,
          side > 0 ? r.centerLeft : r.centerRight));
      y += b.height + config.vGap;
    }
  }

  /// First pass: sizes of a topic's block (the topic plus visible descendants).
  _Block _size(Topic t, int depth) {
    final node = measure(t, depth);
    final kids = (t.folded ? const <Topic>[] : t.attached);
    final children = [for (final c in kids) _size(c, depth + 1)];
    final extraAfter = List<double>.filled(children.length, 0);

    final sums = <(Summary, int, int, Size)>[];
    if (children.isNotEmpty) {
      for (final s in t.summaries) {
        final r = parseRange(s.range);
        Topic? label;
        for (final x in t.summaryTopics) {
          if (x.id == s.topicId) label = x;
        }
        if (r == null || label == null) continue;
        final a = r.$1.clamp(0, children.length - 1);
        final b = r.$2.clamp(a, children.length - 1);
        final labelSize = measure(label, depth + 1);
        sums.add((s, a, b, labelSize));
        // Make the summarised range at least as tall as its label.
        var rangeH = config.vGap * (b - a);
        for (var i = a; i <= b; i++) {
          rangeH += children[i].height + extraAfter[i];
        }
        if (labelSize.height > rangeH) {
          extraAfter[b] += labelSize.height - rangeH;
        }
      }
    }

    var childrenHeight = 0.0;
    var widest = 0.0;
    for (var i = 0; i < children.length; i++) {
      childrenHeight += children[i].height + extraAfter[i];
      widest = math.max(widest, children[i].width);
    }
    if (children.length > 1) {
      childrenHeight += config.vGap * (children.length - 1);
    }

    var summaryWidth = 0.0;
    for (final (_, _, _, size) in sums) {
      summaryWidth = math.max(
          summaryWidth,
          config.summaryGap +
              config.summaryBracket +
              config.summaryLabelGap +
              size.width);
    }

    final height = math.max(node.height, childrenHeight);
    final width = children.isEmpty
        ? node.width
        : node.width + config.hGap + widest + summaryWidth;
    return _Block(
        node, children, extraAfter, sums, childrenHeight, height, width);
  }

  /// Second pass: places [t]'s block with its inner edge at [edge]
  /// (left edge when side > 0, right edge when side < 0) and top at [top].
  /// Returns the topic's own rect.
  Rect _place(Topic t, _Block b, int depth, double edge, double top, int side) {
    final nodeTop = top + (b.height - b.node.height) / 2;
    final rect = side > 0
        ? Rect.fromLTWH(edge, nodeTop, b.node.width, b.node.height)
        : Rect.fromLTWH(edge - b.node.width, nodeTop, b.node.width,
            b.node.height);
    _rects[t.id] = rect;
    _sides[t.id] = side;
    if (b.children.isNotEmpty) _placeChildren(t, b, depth, rect, top, side);
    _placeBoundaries(t);
    return rect;
  }

  void _placeChildren(
      Topic t, _Block b, int depth, Rect rect, double top, int side) {
    final childEdge =
        side > 0 ? rect.right + config.hGap : rect.left - config.hGap;
    var y = top + (b.height - b.childrenHeight) / 2;
    final childTops = <double>[];
    for (var i = 0; i < b.children.length; i++) {
      final child = t.attached[i];
      childTops.add(y);
      final r = _place(child, b.children[i], depth + 1, childEdge, y, side);
      _connections.add(Connection(
          t.id,
          child.id,
          side > 0 ? rect.centerRight : rect.centerLeft,
          side > 0 ? r.centerLeft : r.centerRight));
      y += b.children[i].height + b.extraAfter[i] + config.vGap;
    }

    // Summaries: a bracket beyond the summarised children, then the label.
    for (final (s, a, bIdx, labelSize) in b.summaries) {
      final yTop = childTops[a];
      final yBottom = childTops[bIdx] + b.children[bIdx].height;
      var outer = 0.0;
      for (var i = a; i <= bIdx; i++) {
        outer = math.max(outer, b.children[i].width);
      }
      final bracketX = side > 0
          ? childEdge + outer + config.summaryGap
          : childEdge - outer - config.summaryGap - config.summaryBracket;
      final bracket =
          Rect.fromLTWH(bracketX, yTop, config.summaryBracket, yBottom - yTop);
      _summaries.add(SummaryLayout(s.id, s.topicId, bracket, side));

      final cy = (yTop + yBottom) / 2;
      final labelLeft = side > 0
          ? bracket.right + config.summaryLabelGap
          : bracket.left - config.summaryLabelGap - labelSize.width;
      _rects[s.topicId] = Rect.fromLTWH(labelLeft, cy - labelSize.height / 2,
          labelSize.width, labelSize.height);
      _sides[s.topicId] = side;
    }
  }

  /// Boundaries around the whole topic or a range of its children.
  void _placeBoundaries(Topic t) {
    for (final bd in t.boundaries) {
      Rect? r;
      if (bd.range == 'master') {
        r = _subtreeBounds(t);
      } else {
        final p = parseRange(bd.range);
        if (p != null) {
          for (var i = p.$1; i <= p.$2 && i < t.attached.length; i++) {
            if (i < 0 || t.folded) continue;
            final sub = _subtreeBounds(t.attached[i]);
            r = r == null ? sub : r.expandToInclude(sub);
          }
        }
      }
      if (r != null) {
        _boundaries.add(BoundaryLayout(bd.id, r.inflate(config.boundaryPad)));
      }
    }
  }

  /// Union of the placed rects of [t] and its visible descendants
  /// (including summary labels).
  Rect _subtreeBounds(Topic t) {
    var r = _rects[t.id]!;
    for (final c in t.allChildren) {
      if (_rects.containsKey(c.id) && !t.detached.contains(c)) {
        r = r.expandToInclude(_subtreeBounds(c));
      }
    }
    return r;
  }
}
