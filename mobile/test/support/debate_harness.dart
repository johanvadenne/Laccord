import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/access_models.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/router.dart';
import 'package:laccord_mobile/presentation/widgets/selectable_chip.dart';

import 'a11y.dart';
import 'community_fakes.dart';
import 'fakes.dart';

/// Sujet de test complet.
Sujet debateSujet({
  String id = 's1',
  String status = 'DEBAT',
  AnonymatMode? mode,
  DateTime? closedAt,
  String author = 'u2',
  DateTime? debatDeadline,
  DateTime? voteInteretDeadline,
  DateTime? finalDeadline,
  DateTime? finalProlonge,
  DateTime? relectureDeadline,
  String? refusMotif,
}) =>
    Sujet(
      id: id,
      projectId: 'p1',
      groupId: 'g1',
      title: 'Remplacer les bancs de la place',
      description: 'Les bancs sont abîmés, que fait-on ?',
      status: status,
      authorUserId: author,
      anonymatMode: mode,
      projectClosedAt: closedAt,
      debatDeadlineAt: debatDeadline ?? DateTime.utc(2026, 10, 16, 16),
      voteInteretDeadlineAt: voteInteretDeadline ?? DateTime.utc(2026, 10, 16, 16),
      voteFinalDeadline: finalDeadline ?? DateTime.utc(2026, 10, 20, 16),
      voteFinalProlongeAt: finalProlonge,
      relectureDeadline: relectureDeadline ?? DateTime.utc(2026, 10, 18, 16),
      refusMotif: refusMotif,
    );

/// Application sur des fakes, avec un sujet [sujet] dans le groupe g1.
TestHarness debateHarness(
  Sujet sujet, {
  GroupRole role = GroupRole.membre,
  MembershipStatus status = MembershipStatus.actif,
  AnonymatMode? groupMode,
  bool deletion = false,
  DateTime? now,
}) {
  final h = TestHarness(storage: signedInStorage(), now: now ?? DateTime.utc(2026, 10, 15, 12));
  h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos')];
  h.groups.groups = [
    Group(
      id: 'g1',
      name: 'Les Voisins du Clos',
      type: 'ASSOCIATION',
      role: 'MEMBRE',
      status: 'ACTIF',
      anonymatMode: groupMode,
    ),
  ];
  h.groups.sujetById = {sujet.id: sujet};
  h.identity.setMembership(role, status, deletion: deletion);
  if (sujet.anonymatMode != null || groupMode != null) {
    h.debate.modes[sujet.id] = effectiveAnonymat(sujet.anonymatMode, groupMode);
  }
  return h;
}

/// Ouvre [path] dans l'application (écran haut pour éviter le défilement).
Future<void> openPath(
  WidgetTester tester,
  TestHarness h,
  String path, {
  double scale = 1,
  Size size = const Size(800, 4000),
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(h.app(textScale: scale));
  await tester.pumpAndSettle();
  h.container.read(routerProvider).go(path);
  await tester.pumpAndSettle();
}

/// Appuie sur un contrôle de texte exact et attend la fin des animations.
Future<void> tapText(WidgetTester tester, String text) async {
  final finder = find.text(text);
  await tester.ensureVisible(finder.first);
  await tester.tap(finder.first);
  await tester.pumpAndSettle();
}

/// Comme [tapText] pour un libellé qui contient [text].
Future<void> tapContaining(WidgetTester tester, String text) async {
  final finder = find.textContaining(text);
  await tester.ensureVisible(finder.first);
  await tester.tap(finder.first);
  await tester.pumpAndSettle();
}

/// Parcourt la page de haut en bas et cumule les problèmes d'accessibilité
/// (contrôle sans libellé, cible < 48 dp) de chaque position de défilement.
Future<List<String>> a11yScrollAudit(WidgetTester tester, {int steps = 14}) async {
  final problems = <String>{...a11yProblems(tester)};
  final scrollable = find.byType(Scrollable).first;
  for (var i = 0; i < steps; i++) {
    await tester.drag(scrollable, const Offset(0, -450));
    await tester.pumpAndSettle();
    problems.addAll(a11yProblems(tester));
  }
  return problems.toList();
}

/// Appuie sur la puce de sélection portant exactement ce libellé.
Future<void> tapChip(WidgetTester tester, String label, {bool last = false}) async {
  final finder = find.widgetWithText(SelectableChip, label);
  final target = last ? finder.last : finder.first;
  await tester.ensureVisible(target);
  await tester.tap(target);
  await tester.pumpAndSettle();
}
