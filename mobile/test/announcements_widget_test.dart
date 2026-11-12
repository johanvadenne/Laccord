import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/announcement_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/router.dart';
import 'package:laccord_mobile/presentation/widgets/selectable_chip.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';

TestHarness _harness(List<Announcement> items) {
  final h = TestHarness(storage: signedInStorage());
  h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos', actions: 1)];
  h.groups.groups = const [
    Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
  ];
  h.groups.projects = {
    'g1': const [Project(id: 'p1', groupId: 'g1', name: 'Embellir la place')],
  };
  h.announcements.items = items;
  return h;
}

Future<void> _go(WidgetTester tester, TestHarness h, String path, {double scale = 1}) async {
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
  group('liste des annonces', () {
    testWidgets('en cours d\'abord, niveau annoncé en premier, étiquettes en texte', (tester) async {
      final h = _harness([
        announcement('a1', titre: 'Coupure d\'eau', niveau: AnnouncementLevel.urgent, needsRead: true, pinned: true),
        announcement('a2', titre: 'Fête des voisins', niveau: AnnouncementLevel.information, projectId: 'p1', projectName: 'Embellir la place'),
        announcement('a3', titre: 'Ancienne info', statut: AnnouncementStatus.archivee, endsAt: DateTime.utc(2026, 9, 1)),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces');

      expect(find.text('2 annonces'), findsOneWidget);
      expect(find.text("Coupure d'eau"), findsOneWidget);
      expect(find.text('Ancienne info'), findsNothing, reason: 'archives dans leur section');
      // Lecture d'écran : niveau, puis titre, puis étiquettes.
      final label = tester.getSemantics(find.bySemanticsLabel(RegExp(r'^Annonce urgente : Coupure d.eau'))).label;
      expect(label, startsWith("Annonce urgente : Coupure d'eau"));
      expect(label, contains('Épinglée'));
      expect(label, contains('À confirmer'));
      expect(find.text('Épinglée'), findsOneWidget);
      expect(find.text('À confirmer'), findsOneWidget);
      expect(find.textContaining('Projet : Embellir la place'), findsOneWidget);
    });

    testWidgets('archives : section dédiée avec date de fin en texte', (tester) async {
      final h = _harness([
        announcement('a1'),
        announcement('a3', titre: 'Ancienne info', statut: AnnouncementStatus.archivee, endsAt: DateTime.utc(2026, 9, 1, 10)),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces');
      await tester.tap(find.widgetWithText(SelectableChip, 'Archives'));
      await tester.pumpAndSettle();
      expect(find.text('Ancienne info'), findsOneWidget);
      expect(find.text("Coupure d'eau jeudi"), findsNothing);
      expect(find.textContaining('Archivée depuis le 1er septembre 2026'), findsWidgets);
    });

    testWidgets('annonces programmées ou retirées : invisibles pour un membre', (tester) async {
      final h = _harness([
        announcement('a1', titre: 'Visible'),
        announcement('a2', titre: 'Programmée secrète', statut: AnnouncementStatus.programmee),
        announcement('a3', titre: 'Retirée secrète', statut: AnnouncementStatus.retiree),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces');
      expect(find.text('Visible'), findsOneWidget);
      expect(find.textContaining('secrète'), findsNothing);
      // Et sous leur adresse directe : 404, aucune donnée.
      h.container.read(routerProvider).go('/groupes/g1/annonces/a2');
      await tester.pumpAndSettle();
      expect(find.textContaining('secrète'), findsNothing);
      expect(find.text("Cet élément n'existe pas ou n'est plus disponible."), findsOneWidget);
    });

    testWidgets('filtres niveau et projet, recherche, réinitialisation', (tester) async {
      final h = _harness([
        announcement('a1', titre: 'Coupure d\'eau', niveau: AnnouncementLevel.urgent),
        announcement('a2', titre: 'Fête des voisins', projectId: 'p1', projectName: 'Embellir la place'),
        announcement('a3', titre: 'Travaux rue haute', niveau: AnnouncementLevel.important),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces');

      await tester.tap(find.text('Tous les niveaux'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Urgent').last);
      await tester.pumpAndSettle();
      expect(h.announcements.listCalls.last['niveau'], AnnouncementLevel.urgent);
      expect(find.text("Coupure d'eau"), findsOneWidget);
      expect(find.text('Fête des voisins'), findsNothing);

      await tester.tap(find.text('Urgent').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tous les niveaux').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tous les projets'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Embellir la place').last);
      await tester.pumpAndSettle();
      expect(h.announcements.listCalls.last['projectId'], 'p1');
      expect(find.text('Fête des voisins'), findsOneWidget);
      expect(find.text('Travaux rue haute'), findsNothing);

      await tester.enterText(find.byType(TextField), 'introuvable');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(h.announcements.listCalls.last['q'], 'introuvable');
      expect(find.text('Aucune annonce ne correspond'), findsOneWidget);

      await tester.tap(find.text('Retirer les filtres'));
      await tester.pumpAndSettle();
      expect(find.text('3 annonces'), findsOneWidget);
    });

    testWidgets('pagination : « Voir plus » charge la suite sans doublon, double appui ignoré', (tester) async {
      final h = _harness([
        for (var i = 0; i < 25; i++) announcement('a$i', titre: 'Annonce numéro $i'),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces');
      expect(find.text('25 annonces'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text("Voir plus d'annonces"),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text("Voir plus d'annonces"));
      await tester.pumpAndSettle();
      final calls = h.announcements.listCalls.length;
      await tester.tap(find.text("Voir plus d'annonces"));
      await tester.tap(find.text("Voir plus d'annonces"), warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(h.announcements.listCalls.length, calls + 1, reason: 'une seule page demandée');
      expect(h.announcements.listCalls.last['offset'], 20);
      expect(find.text("Voir plus d'annonces"), findsNothing);
      await tester.scrollUntilVisible(
        find.text('Annonce numéro 24'),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Annonce numéro 24'), findsOneWidget);
    });

    testWidgets('liste vide et erreur : états expliqués', (tester) async {
      final h = _harness(const []);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces');
      expect(find.text('Aucune annonce en cours'), findsOneWidget);

      h.announcements.listFailure = const ServerFailure();
      await tester.tap(find.widgetWithText(SelectableChip, 'Archives'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Le service rencontre un problème'), findsOneWidget);
      h.announcements.listFailure = null;
      await tester.tap(find.text('Réessayer'));
      await tester.pumpAndSettle();
      expect(find.text('Aucune annonce archivée'), findsOneWidget);
    });

    testWidgets('403 : message clair, aucune annonce', (tester) async {
      final h = _harness([announcement('a1')]);
      addTearDown(h.dispose);
      h.announcements.listFailure = const ForbiddenFailure();
      await _go(tester, h, '/groupes/g1/annonces');
      expect(find.text("Vous n'avez pas accès à cet élément."), findsOneWidget);
      expect(find.text("Coupure d'eau jeudi"), findsNothing);
    });
  });

  group('détail d\'une annonce', () {
    testWidgets('niveau annoncé en premier, vue enregistrée une fois', (tester) async {
      final h = _harness([announcement('a1', titre: 'Coupure d\'eau', niveau: AnnouncementLevel.urgent)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces/a1');
      expect(find.text("Annonce urgente : Coupure d'eau"), findsOneWidget);
      expect(find.text('Urgent'), findsOneWidget, reason: 'badge visuel en texte');
      expect(find.textContaining('Publiée par Camille le 12 octobre 2026'), findsOneWidget);
      expect(find.textContaining('Sans date de fin', findRichText: true), findsOneWidget);
      expect(h.announcements.viewCalls, 1);
    });

    testWidgets('« J\'ai lu » : un seul bouton, idempotent, action de l\'accueil relue', (tester) async {
      final h = _harness([announcement('a1', needsRead: true)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces/a1');
      expect(find.text('Confirmation de lecture'), findsOneWidget);

      final gate = Completer<void>();
      h.announcements.readGate = gate;
      final homeLoads = h.home.loadCalls;
      await tester.tap(find.text("J'ai lu cette annonce"));
      await tester.pump();
      // Double appui pendant l'envoi : une seule requête.
      await tester.tap(find.text('Envoi…'), warnIfMissed: false);
      await tester.pump();
      expect(h.announcements.readCalls, 1);
      gate.complete();
      await tester.pumpAndSettle();

      expect(find.text('Lecture confirmée'), findsOneWidget);
      expect(find.text('Lecture confirmée.'), findsOneWidget, reason: 'région vivante');
      expect(h.announcer.messages.last, 'Lecture confirmée.');
      expect(h.home.loadCalls, greaterThan(homeLoads), reason: 'l\'accueil se relit');

      // Rappuyer ne renvoie rien.
      await tester.tap(find.text('Lecture confirmée'));
      await tester.pumpAndSettle();
      expect(h.announcements.readCalls, 1);
    });

    testWidgets('déjà confirmée : bouton à l\'état « Lecture confirmée » d\'emblée', (tester) async {
      final h = _harness([announcement('a1', needsRead: true, confirmed: true)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces/a1');
      expect(find.text('Lecture confirmée'), findsOneWidget);
      expect(find.text("J'ai lu cette annonce"), findsNothing);
    });

    testWidgets('sans confirmation demandée ou pour son auteur : aucun bouton', (tester) async {
      final h = _harness([
        announcement('a1'),
        announcement('a2', needsRead: true, isAuthor: true),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces/a1');
      expect(find.text('Confirmation de lecture'), findsNothing);
      h.container.read(routerProvider).go('/groupes/g1/annonces/a2');
      await tester.pumpAndSettle();
      expect(find.text('Confirmation de lecture'), findsNothing);
      expect(h.announcements.viewCalls, 1, reason: 'jamais de vue pour l\'auteur');
    });

    testWidgets('échec réseau puis réessai ; l\'annonce reste affichée', (tester) async {
      final h = _harness([announcement('a1', needsRead: true)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces/a1');
      h.announcements.readFailure = const NetworkFailure();
      await tester.tap(find.text("J'ai lu cette annonce"));
      await tester.pumpAndSettle();
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      expect(find.text("J'ai lu cette annonce"), findsOneWidget);
      h.announcements.readFailure = null;
      await tester.tap(find.text("J'ai lu cette annonce"));
      await tester.pumpAndSettle();
      expect(find.text('Lecture confirmée'), findsOneWidget);
    });

    testWidgets('projet clos (403) : message explicite, annonce toujours affichée', (tester) async {
      final h = _harness([announcement('a1', needsRead: true)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces/a1');
      h.announcements.readFailure = const ForbiddenFailure(code: 'PROJECT_CLOSED', apiMessage: 'Ce projet est clos.');
      await tester.tap(find.text("J'ai lu cette annonce"));
      await tester.pumpAndSettle();
      expect(find.text('Ce projet est clos.'), findsOneWidget);
      expect(find.text("Annonce : Coupure d'eau jeudi"), findsOneWidget);
    });

    testWidgets('annonce retirée entre-temps (404) : plus aucune donnée', (tester) async {
      final h = _harness([announcement('a1', needsRead: true)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces/a1');
      h.announcements.readFailure = const NotFoundFailure();
      await tester.tap(find.text("J'ai lu cette annonce"));
      await tester.pumpAndSettle();
      expect(find.text("Annonce : Coupure d'eau jeudi"), findsNothing);
      expect(find.text("Cet élément n'existe pas ou n'est plus disponible."), findsOneWidget);
    });

    testWidgets('annonce d\'un autre groupe sous une mauvaise adresse : introuvable', (tester) async {
      final h = _harness([announcement('a1', groupId: 'g2')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces/a1');
      expect(find.textContaining("Coupure d'eau"), findsNothing);
      expect(find.text("Cet élément n'existe pas ou n'est plus disponible."), findsOneWidget);
    });

    testWidgets('annonce archivée : mention en texte', (tester) async {
      final h = _harness([
        announcement('a1', statut: AnnouncementStatus.archivee, endsAt: DateTime.utc(2026, 9, 1, 10)),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/annonces/a1');
      expect(find.text('Annonce archivée depuis le 1er septembre 2026.'), findsOneWidget);
      expect(find.text('Archivée'), findsOneWidget);
    });
  });

  testWidgets('liste et détail lisibles à 200 % sans débordement', (tester) async {
    tester.view.physicalSize = const Size(360 * 3, 640 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final h = _harness([
      announcement(
        'a1',
        titre: 'Coupure générale de l\'eau potable dans tout le quartier',
        niveau: AnnouncementLevel.urgent,
        needsRead: true,
        pinned: true,
        projectId: 'p1',
        projectName: 'Embellir la place du village et des alentours',
      ),
    ]);
    addTearDown(h.dispose);
    await _go(tester, h, '/groupes/g1/annonces', scale: 2);
    expect(tester.takeException(), isNull);
    h.container.read(routerProvider).go('/groupes/g1/annonces/a1');
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.scrollUntilVisible(
      find.text("J'ai lu cette annonce"),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(tester.takeException(), isNull);
  });
}
