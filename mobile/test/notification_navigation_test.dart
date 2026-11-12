import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/announcement_models.dart';
import 'package:laccord_mobile/domain/group_models.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/router.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';

TestHarness _harness(Map<String, String> links) {
  final created = DateTime(2026, 10, 15, 9);
  final h = TestHarness(
    storage: signedInStorage(),
    notifications: FakeNotificationRepository([
      for (final e in links.entries)
        notif('n-${e.key}', createdAt: created, titre: 'Notif ${e.key}', lienUrl: e.value),
    ]),
  );
  h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos')];
  h.groups.groups = const [
    Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
  ];
  h.groups.projects = {'g1': const []};
  h.groups.participants = {
    'g1': const [Participant(userId: 'u1', name: 'Alice Martin', role: 'ADMINISTRATEUR')],
  };
  h.announcements.items = [announcement('a1', titre: 'Coupure d\'eau', niveau: AnnouncementLevel.urgent)];
  h.events.events = [agendaEvent('e1', titre: 'Repas des anciens')];
  h.polls.polls = [poll('p1', question: 'Quel jour pour la fête ?')];
  h.groups.sujetById = {'s1': sujet()};
  return h;
}

Future<void> _openCenter(WidgetTester tester, TestHarness h) async {
  tester.view.physicalSize = const Size(800, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(h.app());
  await tester.pumpAndSettle();
  h.container.read(routerProvider).go('/notifications');
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('annonce : la notification ouvre l\'annonce et se marque lue', (tester) async {
    final h = _harness({'annonce': '/groupes/g1/annonces/a1'});
    addTearDown(h.dispose);
    await _openCenter(tester, h);
    await tester.tap(find.text('Notif annonce'));
    await tester.pumpAndSettle();
    expect(find.text("Annonce urgente : Coupure d'eau"), findsOneWidget);
    expect(h.notifications.items.single.isUnread, isFalse);
  });

  testWidgets('événement : ouvre le détail de l\'événement', (tester) async {
    final h = _harness({'evt': '/groupes/g1/evenements/e1'});
    addTearDown(h.dispose);
    await _openCenter(tester, h);
    await tester.tap(find.text('Notif evt'));
    await tester.pumpAndSettle();
    expect(find.text('Repas des anciens'), findsWidgets);
    expect(find.text('Votre réponse'), findsOneWidget);
  });

  testWidgets('sondage : ouvre le sondage', (tester) async {
    final h = _harness({'sondage': '/groupes/g1/sondages/p1'});
    addTearDown(h.dispose);
    await _openCenter(tester, h);
    await tester.tap(find.text('Notif sondage'));
    await tester.pumpAndSettle();
    expect(find.text('Quel jour pour la fête ?'), findsOneWidget);
    expect(find.text('Sondage indicatif'), findsOneWidget);
  });

  testWidgets('demande d\'adhésion : page du groupe, onglet Participants', (tester) async {
    final h = _harness({'demande': '/groupes/g1/membres'});
    addTearDown(h.dispose);
    await _openCenter(tester, h);
    await tester.tap(find.text('Notif demande'));
    await tester.pumpAndSettle();
    expect(find.text('Participants (1)'), findsOneWidget);
    expect(find.text('Alice Martin'), findsOneWidget);
  });

  testWidgets('groupe : page du groupe', (tester) async {
    final h = _harness({'groupe': '/groupes/g1'});
    addTearDown(h.dispose);
    await _openCenter(tester, h);
    await tester.tap(find.text('Notif groupe'));
    await tester.pumpAndSettle();
    expect(find.text('Toutes les annonces'), findsOneWidget);
  });

  testWidgets('demande refusée (lien « / ») : retour à l\'accueil', (tester) async {
    final h = _harness({'refus': '/'});
    addTearDown(h.dispose);
    await _openCenter(tester, h);
    await tester.tap(find.text('Notif refus'));
    await tester.pumpAndSettle();
    expect(find.text('Mes groupes'), findsOneWidget);
    expect(find.text('Les Voisins du Clos'), findsOneWidget);
  });

  testWidgets('sujet : détail du sujet (inchangé)', (tester) async {
    final h = _harness({'sujet': '/sujets/s1#argument-a9'});
    addTearDown(h.dispose);
    await _openCenter(tester, h);
    await tester.tap(find.text('Notif sujet'));
    await tester.pumpAndSettle();
    expect(find.text('Remplacer les bancs de la place'), findsOneWidget);
  });

  testWidgets('liens externes, inconnus ou non gérés : on reste dans le centre, aucune sortie', (tester) async {
    final h = _harness({
      'externe': 'https://evil.example/groupes/g1',
      'double': '//evil.example/x',
      'js': 'javascript:alert(1)',
      'tache': '/taches/t1',
      'sanction': '/groupes/g1/sanctions',
    });
    addTearDown(h.dispose);
    await _openCenter(tester, h);
    for (final key in ['externe', 'double', 'js', 'tache', 'sanction']) {
      await tester.tap(find.text('Notif $key'));
      await tester.pumpAndSettle();
      expect(find.text('Notifications'), findsWidgets, reason: key);
      expect(find.text('Mes groupes'), findsNothing, reason: key);
    }
    expect(h.external.openedLinks, isEmpty);
  });
}
