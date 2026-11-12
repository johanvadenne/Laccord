import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/announcement_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/group_models.dart';
import 'package:laccord_mobile/domain/home_models.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/router.dart';
import 'package:laccord_mobile/presentation/widgets/selectable_chip.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';

const _project = Project(
  id: 'p1',
  groupId: 'g1',
  name: 'Embellir la place',
  pourquoi: 'Pour tous',
  resume: ProjectResume(enCours: 2, valides: 1, refuses: 0),
  actionsAttendues: 2,
  ligneAction: '2 votes à donner',
);

final _closed = Project(
  id: 'p2',
  groupId: 'g1',
  name: 'Éclairage du chemin',
  closed: true,
  closedAt: DateTime.utc(2026, 9, 30, 12),
  resume: const ProjectResume(enCours: 0, valides: 3, refuses: 1),
);

TestHarness _harness({
  List<Project>? projects,
  bool highlights = true,
}) {
  final h = TestHarness(storage: signedInStorage());
  h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos', news: 4, role: 'ADMINISTRATEUR')];
  h.groups.groups = const [
    Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'ADMINISTRATEUR', status: 'ACTIF'),
  ];
  h.groups.projects = {'g1': projects ?? [_project, _closed]};
  h.groups.participants = {
    'g1': const [
      Participant(userId: 'u1', name: 'Alice Martin', role: 'ADMINISTRATEUR'),
      Participant(userId: 'u2', name: 'Bruno Petit', role: 'MEMBRE'),
      Participant(userId: 'u3', name: null, role: 'MODERATEUR'),
    ],
  };
  if (highlights) {
    h.announcements.items = [
      announcement('a1', titre: 'Coupure d\'eau', niveau: AnnouncementLevel.urgent, needsRead: true),
    ];
    h.events.next = agendaEvent('e1', titre: 'Repas des anciens', full: true);
    h.polls.highlighted = poll('s1', question: 'Quel jour pour la fête ?');
  }
  return h;
}

Future<void> _openGroup(WidgetTester tester, TestHarness h, {String path = '/groupes/g1', double scale = 1}) async {
  if (scale == 1) {
    // Surface haute : tout l'écran est construit (listes paresseuses).
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
  }
  await tester.pumpWidget(h.app(textScale: scale));
  await tester.pumpAndSettle();
  h.container.read(routerProvider).go(path);
  await tester.pumpAndSettle();
}

void main() {
  group('page du groupe : « À la une »', () {
    testWidgets('annonce (niveau annoncé en premier), prochain événement, sondage indicatif', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await _openGroup(tester, h);

      expect(find.text('À la une'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r'^Annonce urgente : Coupure d.eau')), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r'^Prochain événement : Repas des anciens, 15 nov\.')), findsOneWidget);
      expect(find.text('Complet'), findsWidgets);
      expect(find.text('Sondage indicatif : Quel jour pour la fête ?'), findsOneWidget);
      expect(find.text('À répondre'), findsOneWidget);
      // Liens permanents.
      expect(find.text('Toutes les annonces'), findsOneWidget);
      expect(find.text('Agenda'), findsOneWidget);
      expect(find.text('Sondages'), findsOneWidget);
    });

    testWidgets('rien à la une : le titre disparaît, les liens restent', (tester) async {
      final h = _harness(highlights: false);
      addTearDown(h.dispose);
      await _openGroup(tester, h);
      expect(find.text('À la une'), findsNothing);
      expect(find.text('Toutes les annonces'), findsOneWidget);
    });

    testWidgets('un bloc « À la une » en échec n\'empêche pas la page : message et réessayer', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.announcements.listFailure = const NetworkFailure();
      await _openGroup(tester, h);
      expect(find.text('Embellir la place'), findsOneWidget);
      expect(find.textContaining('« À la une » est incomplet'), findsOneWidget);
      h.announcements.listFailure = null;
      await tester.tap(find.text('Réessayer'));
      await tester.pumpAndSettle();
      expect(find.textContaining('« À la une » est incomplet'), findsNothing);
      expect(find.text('À la une'), findsOneWidget);
    });

    testWidgets('liens vers les annonces, l\'agenda et les sondages', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await _openGroup(tester, h);
      await tester.tap(find.text('Toutes les annonces'));
      await tester.pumpAndSettle();
      expect(find.text('Annonces'), findsOneWidget);
      await tester.tap(find.byTooltip('Retour'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agenda'));
      await tester.pumpAndSettle();
      expect(find.widgetWithText(AppBar, 'Agenda'), findsOneWidget);
      await tester.tap(find.byTooltip('Retour'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(OutlinedButton, 'Sondages'));
      await tester.pumpAndSettle();
      expect(find.widgetWithText(AppBar, 'Sondages'), findsOneWidget);
    });
  });

  group('onglets Projets / Projets clos / Participants', () {
    testWidgets('projets en cours : résumé, ligne d\'action, indicateur en texte', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await _openGroup(tester, h);
      expect(find.text('Embellir la place'), findsOneWidget);
      expect(find.text('2 votes à donner'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('2 actions attendues')), findsOneWidget);
      expect(find.text('Éclairage du chemin'), findsNothing, reason: 'projet clos dans son onglet');
    });

    testWidgets('projets clos : mention en texte, date, recherche insensible aux accents', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await _openGroup(tester, h);
      await tester.tap(find.text('Projets clos'));
      await tester.pumpAndSettle();
      expect(find.text('Éclairage du chemin'), findsOneWidget);
      expect(find.text('Projet clos'), findsOneWidget);
      expect(find.textContaining('Clos le 30 septembre 2026'), findsOneWidget);
      expect(find.textContaining('3 sujets validés, 1 refusé'), findsOneWidget);

      await tester.enterText(find.byType(TextField), 'ECLAIRAGE');
      await tester.pumpAndSettle();
      expect(find.text('Éclairage du chemin'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'zzz');
      await tester.pumpAndSettle();
      expect(find.text('Éclairage du chemin'), findsNothing);
      expect(find.textContaining('Aucun projet clos ne correspond'), findsOneWidget);
    });

    testWidgets('participants : noms, rôles en texte, nom manquant', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await _openGroup(tester, h);
      await tester.tap(find.text('Participants'));
      await tester.pumpAndSettle();
      expect(find.text('Participants (3)'), findsOneWidget);
      expect(find.text('Alice Martin'), findsOneWidget);
      expect(find.text('Administrateur'), findsOneWidget);
      expect(find.text('Modérateur'), findsOneWidget);
      expect(find.text('(nom non renseigné)'), findsOneWidget);
    });

    testWidgets('lien de notification vers les demandes : onglet Participants direct', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await _openGroup(tester, h, path: '/groupes/g1?onglet=participants');
      expect(find.text('Participants (3)'), findsOneWidget);
    });

    testWidgets('aucun projet : état vide expliqué', (tester) async {
      final h = _harness(projects: const []);
      addTearDown(h.dispose);
      await _openGroup(tester, h);
      expect(find.text('Aucun projet en cours'), findsOneWidget);
    });

    testWidgets('onglet sélectionné annoncé aux lecteurs d\'écran', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await _openGroup(tester, h);
      expect(find.bySemanticsLabel('Projets, onglet sélectionné'), findsOneWidget);
      await tester.tap(find.text('Participants'));
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel('Participants, onglet sélectionné'), findsOneWidget);
      expect(find.bySemanticsLabel('Projets, onglet sélectionné'), findsNothing);
    });
  });

  group('ouverture du groupe', () {
    testWidgets('les nouveautés du groupe sont marquées lues (jamais les actions)', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      expect(h.home.groups.single.nouveautes, 4);
      h.container.read(routerProvider).go('/groupes/g1');
      await tester.pumpAndSettle();
      expect(h.notifications.markAllCalls, ['g1']);
      expect(h.home.groups.single.nouveautes, 0);
    });

    testWidgets('403 : message clair, aucune donnée du groupe, pas de marquage', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.groups.projects = {};
      await _openGroup(tester, h);
      expect(find.text("Vous n'avez pas accès à cet élément."), findsOneWidget);
      expect(find.text('À la une'), findsNothing);
      expect(h.notifications.markAllCalls, isEmpty);
    });
  });

  group('groupes non accessibles', () {
    testWidgets('membre suspendu : message clair, aucun contenu, aucune requête', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.home.groups = [
        homeGroup('g1', name: 'Les Voisins du Clos', status: HomeStatus.suspendu, info: 'Vous êtes suspendu'),
      ];
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      h.container.read(routerProvider).go('/groupes/g1');
      await tester.pumpAndSettle();
      expect(find.text('Accès suspendu'), findsOneWidget);
      expect(find.textContaining('Les contenus du groupe ne sont plus accessibles'), findsOneWidget);
      expect(find.text('Embellir la place'), findsNothing);
      expect(h.notifications.markAllCalls, isEmpty);
    });

    testWidgets('demande en attente ouverte par adresse directe : pas encore membre', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.home.groups = [
        homeGroup('g1', name: 'Les Voisins du Clos', status: HomeStatus.enAttente, info: 'Demande en attente de validation'),
      ];
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      h.container.read(routerProvider).go('/groupes/g1');
      await tester.pumpAndSettle();
      expect(find.text("Vous n'êtes pas encore membre"), findsOneWidget);
      expect(find.text('Demande en attente de validation'), findsWidgets);
    });
  });

  group('paramètres du groupe : quitter', () {
    testWidgets('confirmation, départ, retour à l\'accueil sans le groupe', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await _openGroup(tester, h);
      await tester.tap(find.byTooltip('Paramètres du groupe Les Voisins du Clos'));
      await tester.pumpAndSettle();
      expect(find.text('Paramètres du groupe'), findsOneWidget);
      expect(find.textContaining('désignez d\'abord un autre administrateur'), findsOneWidget);

      await tester.tap(find.widgetWithText(OutlinedButton, 'Quitter le groupe'));
      await tester.pumpAndSettle();
      expect(find.text('Quitter « Les Voisins du Clos » ?'), findsOneWidget);
      await tester.tap(find.text('Non, rester dans le groupe'));
      await tester.pumpAndSettle();
      expect(h.membership.calls, isEmpty);

      await tester.tap(find.widgetWithText(OutlinedButton, 'Quitter le groupe'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Oui, quitter le groupe'));
      await tester.pumpAndSettle();
      expect(h.membership.calls, ['leave:g1']);
      expect(find.text('Mes groupes'), findsOneWidget);
      expect(find.text('Les Voisins du Clos'), findsNothing);
      expect(find.textContaining('Vous avez quitté'), findsOneWidget);
      expect(h.announcer.messages.last, contains('Vous avez quitté'));
    });

    testWidgets('départ réussi mais relecture de l\'accueil en échec : le groupe quitté disparaît quand même', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await _openGroup(tester, h, path: '/groupes/g1/parametres');
      h.home.loadFailure = const NetworkFailure(); // la relecture suivante échoue
      await tester.tap(find.widgetWithText(OutlinedButton, 'Quitter le groupe'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Oui, quitter le groupe'));
      await tester.pumpAndSettle();
      expect(find.text('Mes groupes'), findsOneWidget);
      expect(find.text('Les Voisins du Clos'), findsNothing, reason: 'jamais affiché comme encore membre');
      expect(find.textContaining('Vous avez quitté'), findsOneWidget);
    });

    testWidgets('dernier administrateur : refus expliqué, on reste dans le groupe', (tester) async {

      final h = _harness();
      addTearDown(h.dispose);
      h.membership.leaveFailure = const RejectedFailure(
        code: 'LAST_ADMIN',
        message: 'Vous êtes le dernier administrateur : désignez-en un autre avant de partir.',
      );
      await _openGroup(tester, h, path: '/groupes/g1/parametres');
      await tester.tap(find.widgetWithText(OutlinedButton, 'Quitter le groupe'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Oui, quitter le groupe'));
      await tester.pumpAndSettle();
      expect(find.textContaining('dernier administrateur'), findsWidgets);
      expect(find.text('Paramètres du groupe'), findsOneWidget);
      expect(h.home.groups, isNotEmpty);
    });
  });

  testWidgets('page du groupe lisible à 200 % sans débordement (chaque onglet)', (tester) async {
    tester.view.physicalSize = const Size(360 * 3, 640 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final h = _harness();
    addTearDown(h.dispose);
    await _openGroup(tester, h, scale: 2);
    expect(tester.takeException(), isNull);
    for (final tab in ['Projets clos', 'Participants', 'Projets']) {
      await tester.scrollUntilVisible(
        find.widgetWithText(SelectableChip, tab),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.widgetWithText(SelectableChip, tab));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(SelectableChip, tab));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull, reason: tab);
    }
    h.container.read(routerProvider).go('/groupes/g1/parametres');
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}
