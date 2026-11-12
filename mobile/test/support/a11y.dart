import 'dart:ui' show Tristate;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

/// Contrôles tactiles de l'arbre sémantique qui posent problème :
/// - sans libellé (icône muette) ;
/// - plus petits que [minDp] dans l'une des deux dimensions.
///
/// Les barrières de fond (écran entier) et les contrôles désactivés sont
/// ignorés. Un contrôle partiellement défilé hors de la zone visible a un
/// rectangle sémantique tronqué par la zone de défilement : sa taille n'est
/// mesurable que lorsqu'il est entier (le test fait défiler pour le voir
/// entier à un moment ou à un autre).
List<String> a11yProblems(WidgetTester tester, {double minDp = 48}) {
  // Racine de l'arbre : contient aussi les menus et boîtes de dialogue ouverts.
  final root = tester.binding.renderViews.first.owner?.semanticsOwner?.rootSemanticsNode;


  if (root == null) return ['arbre sémantique indisponible'];
  final dpr = tester.view.devicePixelRatio;
  final screen = tester.view.physicalSize / dpr;
  // Zones de défilement (coordonnées logiques).
  final viewports = [
    for (final e in find.byType(Scrollable).evaluate()) tester.getRect(find.byElementPredicate((x) => x == e)),
  ];
  final problems = <String>[];

  bool clippedByViewport(Rect r) {
    for (final v in viewports) {
      if (!v.overlaps(r)) continue;
      if (r.top <= v.top + 1 || r.bottom >= v.bottom - 1) return true;
    }
    return false;
  }

  void visit(SemanticsNode node, Matrix4 parent) {
    final transform = node.transform == null ? parent : parent.multiplied(node.transform!);
    final data = node.getSemanticsData();
    if (!data.flagsCollection.isHidden) {
      final tappable = data.hasAction(SemanticsAction.tap) || data.hasAction(SemanticsAction.longPress);
      final enabled = data.flagsCollection.isEnabled != Tristate.isFalse;
      if (tappable && enabled) {
        final physical = MatrixUtils.transformRect(transform, node.rect);
        final rect = Rect.fromLTRB(
          physical.left / dpr,
          physical.top / dpr,
          physical.right / dpr,
          physical.bottom / dpr,
        );
        final isBarrier = rect.width >= screen.width - 1 && rect.height >= screen.height - 1;
        if (!isBarrier) {
          final name = [data.label, data.tooltip, data.value].where((s) => s.trim().isNotEmpty).join(' ');
          if (name.isEmpty) problems.add('contrôle sans libellé à ${rect.topLeft}');
          if (!clippedByViewport(rect) && (rect.width < minDp - 0.5 || rect.height < minDp - 0.5)) {
            problems.add(
              '« $name » : cible ${rect.width.toStringAsFixed(0)}×${rect.height.toStringAsFixed(0)} dp (< $minDp)',
            );
          }
        }
      }
    }
    node.visitChildren((child) {
      visit(child, transform);
      return true;
    });
  }

  visit(root, Matrix4.identity());
  return problems;
}
