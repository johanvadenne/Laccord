import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/event_models.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/router.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';

/// REV-5 : au retour d'un écran de détail, les listes et « À la une » se
/// rechargent sans action de l'utilisateur.
TestHarness _harness() {
  final h = TestHarness(storage: signedInStorage(), now: DateTime.utc(2026, 10, 15, 12));
  h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos')];
  h.groups.groups = const [
    Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
  ];
  h.seedGroupPage('g1');
  return h;
}

Future<void> _go(WidgetTester tester, TestHarness h, String path) async {
  tester.view.physicalSize = const Size(800, 3200);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(h.app());
  await tester.pumpAndSettle();
  h.container.read(routerProvider).go(path);
  await tester.pumpAndSettle();
}

Future<void> _back(WidgetTester tester) async {
  await tester.tap(find.byTooltip('Retour'));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('liste des annonces : « À confirmer » disparaît après « J\'ai lu »', (tester) async {
    final h = _harness();
    addTearDown(h.dispose);
    h.announcements.items = [announcement('a1', needsRead: true)];
    await _go(tester, h, '/groupes/g1/annonces');
    expect(find.text('À confirmer'), findsOneWidget);
    await tester.tap(find.textContaining("Coupure d'eau jeudi"));
    await tester.pumpAndSettle();
    await tester.tap(find.text("J'ai lu cette annonce"));
    await tester.pumpAndSettle();
    await _back(tester);
    expect(find.text('À confirmer'), findsNothing);
  });

  testWidgets('agenda : la réponse enregistrée apparaît dans la liste au retour', (tester) async {
    final h = _harness();
    addTearDown(h.dispose);
    h.events.events = [agendaEvent('e1', titre: 'Repas des anciens')];
    await _go(tester, h, '/groupes/g1/agenda');
    expect(find.text('Vous avez répondu peut-être.'), findsNothing);
    await tester.tap(find.text('Repas des anciens'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(OutlinedButton, 'Peut-être'));
    await tester.pumpAndSettle();
    await _back(tester);
    expect(find.text('Vous avez répondu peut-être.'), findsOneWidget);
  });

  testWidgets('sondages : « À répondre » disparaît après la réponse', (tester) async {
    final h = _harness();
    addTearDown(h.dispose);
    h.polls.polls = [poll('p1', question: 'Quel jour pour la fête ?')];
    await _go(tester, h, '/groupes/g1/sondages');
    expect(find.text('À répondre'), findsOneWidget);
    await tester.tap(find.text('Quel jour pour la fête ?'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Samedi'));
    await tester.pump();
    await tester.tap(find.text('Répondre'));
    await tester.pumpAndSettle();
    await _back(tester);
    expect(find.text('À répondre'), findsNothing);
  });

  testWidgets('page du groupe : « À la une » se recharge au retour', (tester) async {
    final h = _harness();
    addTearDown(h.dispose);
    h.announcements.items = [announcement('a1', needsRead: true)];
    await _go(tester, h, '/groupes/g1');
    final before = h.announcements.highlightCalls;
    await tester.tap(find.textContaining("Coupure d'eau jeudi"));
    await tester.pumpAndSettle();
    await tester.tap(find.text("J'ai lu cette annonce"));
    await tester.pumpAndSettle();
    await _back(tester);
    expect(h.announcements.highlightCalls, greaterThan(before));
    expect(find.text('À confirmer'), findsNothing);
  });

  testWidgets('la liste garde son contenu pendant le rechargement silencieux', (tester) async {
    final h = _harness();
    addTearDown(h.dispose);
    h.events.events = [agendaEvent('e1', titre: 'Repas des anciens')];
    await _go(tester, h, '/groupes/g1/agenda');
    await tester.tap(find.text('Repas des anciens'));
    await tester.pumpAndSettle();
    await _back(tester);
    expect(find.text('Repas des anciens'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    expect(h.events.listCalls.length, greaterThanOrEqualTo(2));
    expect(h.events.events.single.statutAffiche, EventDisplayStatus.aVenir);
  });
}
