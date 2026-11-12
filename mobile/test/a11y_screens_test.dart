import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/announcement_models.dart';
import 'package:laccord_mobile/domain/event_models.dart';
import 'package:laccord_mobile/domain/group_models.dart';
import 'package:laccord_mobile/domain/home_models.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/domain/poll_models.dart';
import 'package:laccord_mobile/presentation/router.dart';

import 'support/a11y.dart';
import 'support/community_fakes.dart';
import 'support/fakes.dart';

/// Balayage d'accessibilité de CHAQUE nouvel écran, à 100 % puis 200 % de
/// taille de police : aucun débordement, aucun contrôle sans libellé, aucune
/// cible tactile inférieure à 48 dp.
TestHarness _harness() {
  final h = TestHarness(
    storage: signedInStorage(),
    now: DateTime.utc(2026, 10, 15, 12),
    notifications: FakeNotificationRepository([
      notif('n1', createdAt: DateTime(2026, 10, 15, 9)),
    ]),
  );
  h.home.groups = [
    homeGroup('g1', name: 'Les Voisins du Clos', news: 3, actions: 2, pinned: true, position: 0, role: 'ADMINISTRATEUR'),
    homeGroup('g2', name: 'Atelier vélo', status: HomeStatus.enAttente, info: 'Demande en attente de validation'),
    homeGroup('g3', name: 'Jardin', status: HomeStatus.refuse, info: 'Votre demande a été refusée'),
    homeGroup('g4', name: 'Chorale', status: HomeStatus.suspendu, info: 'Vous êtes suspendu'),
    homeGroup('g5', name: 'Quartier nord', news: 120),
  ];
  h.groups.groups = const [
    Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'ADMINISTRATEUR', status: 'ACTIF'),
    Group(id: 'g5', name: 'Quartier nord', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
  ];
  h.groups.projects = {
    'g1': [
      const Project(
        id: 'p1',
        groupId: 'g1',
        name: 'Embellir la place',
        resume: ProjectResume(enCours: 1, valides: 1, refuses: 0),
        actionsAttendues: 2,
        ligneAction: '2 votes à donner',
      ),
      Project(id: 'p2', groupId: 'g1', name: 'Éclairage', closed: true, closedAt: DateTime.utc(2026, 9, 1)),
    ],
  };
  h.groups.participants = {
    'g1': const [
      Participant(userId: 'u1', name: 'Alice Martin', role: 'ADMINISTRATEUR'),
      Participant(userId: 'u2', name: 'Bruno Petit', role: 'MEMBRE'),
    ],
  };
  h.announcements.items = [
    announcement('a1', titre: 'Coupure d\'eau', niveau: AnnouncementLevel.urgent, needsRead: true, pinned: true),
    announcement('a2', titre: 'Fête', niveau: AnnouncementLevel.information, projectId: 'p1', projectName: 'Embellir la place'),
  ];
  h.events.events = [
    agendaEvent('e1', placesMax: 10, placesRestantes: 4, personnesMax: 4),
    agendaEvent('e2', titre: 'Annulé', display: EventDisplayStatus.annule, status: EventStatus.annule, canRespond: false, startsAt: DateTime.utc(2026, 12, 1, 10)),
  ];
  h.events.next = h.events.events.first;
  h.polls.polls = [
    poll('s1'),
    poll('s2', format: PollFormat.dates, answered: true),
  ];
  h.polls.highlighted = h.polls.polls.first;
  h.polls.resultsById['s2'] = PollResults(
    visible: true,
    raison: null,
    participantCount: 3,
    seuilAnonymeMin: 3,
    view: const PollResultsView(
      repondants: 3,
      options: [
        PollOptionResult(optionId: 'd1', position: 0, nombre: 3, siBesoin: 0, non: 0, pourcentage: 100, pourcentageSiBesoin: 0, meilleure: true),
        PollOptionResult(optionId: 'd2', position: 1, nombre: 1, siBesoin: 1, non: 1, pourcentage: 33, pourcentageSiBesoin: 33, meilleure: false),
      ],
      meilleuresOptions: ['d1'],
      enTete: [],
    ),
  );
  h.membership.invitations['CodeValide123'] = 'Jardin partagé';
  return h;
}

const _screens = <String, String>{
  'accueil': '/',
  'page du groupe': '/groupes/g1',
  'paramètres du groupe': '/groupes/g1/parametres',
  'annonces': '/groupes/g1/annonces',
  'annonce à confirmer': '/groupes/g1/annonces/a1',
  'agenda': '/groupes/g1/agenda',
  'événement': '/groupes/g1/evenements/e1',
  'événement annulé': '/groupes/g1/evenements/e2',
  'sondages': '/groupes/g1/sondages',
  'sondage à choix': '/groupes/g1/sondages/s1',
  'sondage de dates et résultats': '/groupes/g1/sondages/s2',
  'préférences de notification': '/preferences-notifications',
  'rejoindre un groupe': '/rejoindre',
};

void main() {
  // Menus et boîtes de dialogue : même exigence que les écrans.
  for (final scale in [1.0, 2.0]) {
    Future<TestHarness> open(WidgetTester tester, String path) async {
      tester.view.physicalSize = const Size(360 * 3, 640 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final h = _harness();
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app(textScale: scale));
      await tester.pumpAndSettle();
      if (path != '/') {
        h.container.read(routerProvider).go(path);
        await tester.pumpAndSettle();
      }
      return h;
    }

    void expectClean(WidgetTester tester, String what) {
      expect(tester.takeException(), isNull, reason: '$what : aucun débordement');
      expect(a11yProblems(tester), isEmpty, reason: what);
    }

    final label = '${(scale * 100).round()} %';

    testWidgets('menu d\'un groupe actif (administrateur) à $label', (tester) async {
      final semantics = tester.ensureSemantics();
      await open(tester, '/');
      await tester.tap(find.byTooltip('Actions pour Les Voisins du Clos'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Marquer comme lu'), findsWidgets);
      expectClean(tester, 'menu du groupe');
      semantics.dispose();
    });

    testWidgets('menu d\'une demande en attente et sa confirmation à $label', (tester) async {
      final semantics = tester.ensureSemantics();
      await open(tester, '/');
      await tester.scrollUntilVisible(
        find.byTooltip('Actions pour Atelier vélo'),
        100,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.byTooltip('Actions pour Atelier vélo'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Actions pour Atelier vélo'));


      await tester.pumpAndSettle();
      expectClean(tester, 'menu de la demande');
      await tester.tap(find.text("Annuler ma demande d'adhésion"));
      await tester.pumpAndSettle();
      expect(find.text("Annuler la demande d'adhésion ?"), findsOneWidget);
      expectClean(tester, 'confirmation d\'annulation');
      semantics.dispose();
    });

    testWidgets('confirmation de déconnexion à $label', (tester) async {
      final semantics = tester.ensureSemantics();
      await open(tester, '/');
      await tester.tap(find.byTooltip('Se déconnecter'));
      await tester.pumpAndSettle();
      expect(find.text('Se déconnecter ?'), findsOneWidget);
      expectClean(tester, 'confirmation de déconnexion');
      semantics.dispose();
    });

    testWidgets('confirmation pour quitter un groupe à $label', (tester) async {
      final semantics = tester.ensureSemantics();
      // Membre simple : le dernier administrateur ne peut pas partir.
      await open(tester, '/groupes/g5/parametres');
      await tester.scrollUntilVisible(
        find.widgetWithText(OutlinedButton, 'Quitter le groupe'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.widgetWithText(OutlinedButton, 'Quitter le groupe'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Quitter «'), findsOneWidget);
      expectClean(tester, 'confirmation de départ');
      semantics.dispose();
    });
  }

  for (final scale in [1.0, 2.0]) {

    for (final entry in _screens.entries) {
      testWidgets('${entry.key} à ${(scale * 100).round()} % : lisible, libellés, cibles >= 48 dp', (tester) async {
        tester.view.physicalSize = const Size(360 * 3, 640 * 3);
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        final h = _harness();
        addTearDown(h.dispose);
        final semantics = tester.ensureSemantics();

        await tester.pumpWidget(h.app(textScale: scale));
        await tester.pumpAndSettle();
        if (entry.value != '/') {
          h.container.read(routerProvider).go(entry.value);
          await tester.pumpAndSettle();
        }
        expect(tester.takeException(), isNull, reason: 'aucun débordement');
        expect(a11yProblems(tester), isEmpty);

        // Fait défiler jusqu'en bas : les éléments hors écran sont aussi contrôlés.
        final scrollable = find.byType(Scrollable);
        if (scrollable.evaluate().isNotEmpty) {
          for (var i = 0; i < 6; i++) {
            await tester.drag(scrollable.first, const Offset(0, -500));
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull, reason: 'aucun débordement après défilement $i');
            expect(a11yProblems(tester), isEmpty, reason: 'après défilement $i');
          }
        }
        semantics.dispose();
      });
    }
  }
}
