import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/home_models.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/providers.dart';
import 'package:laccord_mobile/presentation/router.dart';
import 'package:laccord_mobile/presentation/session_controller.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';
import 'support/memory_session_storage.dart';

TestHarness _signedIn({
  List<HomeGroup>? groups,
  List<AppNotification> notifications = const [],
}) {
  final h = TestHarness(
    storage: signedInStorage(),
    notifications: FakeNotificationRepository(notifications),
  );
  h.home.groups = groups ??
      [homeGroup('g1', name: 'Les Voisins du Clos', info: 'Rien de nouveau')];
  h.groups.groups = const [
    Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
  ];
  return h;
}

Future<void> _open(WidgetTester tester, TestHarness h, {double scale = 1}) async {
  await tester.pumpWidget(h.app(textScale: scale));
  await tester.pumpAndSettle();
}

/// Libellé sémantique complet d'un bloc de groupe.
String _semanticsOf(WidgetTester tester, String name) {
  final finder = find.bySemanticsLabel(RegExp('^$name'));
  return tester.getSemantics(finder.first).label;
}

void main() {
  testWidgets('session persistée : accueil direct au redémarrage', (tester) async {
    final h = _signedIn();
    addTearDown(h.dispose);
    await _open(tester, h);
    expect(find.text('Mes groupes'), findsOneWidget);
    expect(find.text('Les Voisins du Clos'), findsOneWidget);
    expect(find.text('Connexion'), findsNothing);
  });

  testWidgets('profil en attente persisté : retour à l\'écran de profil', (tester) async {
    final h = TestHarness(
      storage: InMemorySessionStorage(cookie: 'cookie-de-test', profilePending: true),
    );
    addTearDown(h.dispose);
    await _open(tester, h);
    expect(find.text('Bienvenue'), findsOneWidget);
  });

  group('états de l\'accueil', () {
    testWidgets('chargement : squelette annoncé, puis les blocs', (tester) async {
      final h = _signedIn();
      addTearDown(h.dispose);
      final gate = Completer<void>();
      h.home.loadGate = gate;
      await tester.pumpWidget(h.app());
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.bySemanticsLabel('Chargement des groupes'), findsOneWidget);
      expect(find.text('Les Voisins du Clos'), findsNothing);
      gate.complete();
      await tester.pumpAndSettle();
      expect(find.text('Les Voisins du Clos'), findsOneWidget);
      expect(find.bySemanticsLabel('Chargement des groupes'), findsNothing);
    });

    testWidgets('aucun groupe : explication et bouton « Rejoindre un groupe »', (tester) async {
      final h = _signedIn(groups: const []);
      addTearDown(h.dispose);
      await _open(tester, h);
      expect(find.text("Aucun groupe pour l'instant"), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Rejoindre un groupe'), findsOneWidget);
    });

    testWidgets('erreur réseau : message clair et « Réessayer »', (tester) async {
      final h = _signedIn();
      addTearDown(h.dispose);
      h.home.loadFailure = const NetworkFailure();
      await _open(tester, h);
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      expect(find.text('Les Voisins du Clos'), findsNothing);

      h.home.loadFailure = null;
      await tester.tap(find.text('Réessayer'));
      await tester.pumpAndSettle();
      expect(find.text('Les Voisins du Clos'), findsOneWidget);
    });

    testWidgets('503 : message de service indisponible, jamais de trace brute', (tester) async {
      final h = _signedIn();
      addTearDown(h.dispose);
      h.home.loadFailure = const UnavailableFailure(retryAfterSeconds: 30);
      await _open(tester, h);
      expect(find.textContaining('momentanément indisponible'), findsOneWidget);
      expect(find.textContaining('Exception'), findsNothing);
    });
  });

  group('blocs : indicateurs, épinglés, états', () {
    testWidgets('épinglés d\'abord (ordre du serveur) avec mention « Épinglé »', (tester) async {
      final h = _signedIn(groups: [
        homeGroup('b', name: 'Bravo'),
        homeGroup('a', name: 'Alpha', pinned: true, position: 0),
      ]);
      addTearDown(h.dispose);
      await _open(tester, h);
      final alpha = tester.getTopLeft(find.text('Alpha')).dy;
      final bravo = tester.getTopLeft(find.text('Bravo')).dy;
      expect(alpha, lessThan(bravo));
      expect(find.text('Épinglé'), findsOneWidget);
      expect(_semanticsOf(tester, 'Alpha'), contains('épinglé'));
    });

    testWidgets('« N actions attendues » prioritaire sur les nouveautés, « 99+ » plafonné', (tester) async {
      final h = _signedIn(groups: [
        homeGroup('a', name: 'Alpha', actions: 2, news: 30),
        homeGroup('b', name: 'Bravo', news: 150),
        homeGroup('c', name: 'Charlie', actions: 120),
        homeGroup('d', name: 'Delta'),
      ]);
      addTearDown(h.dispose);
      await _open(tester, h);
      expect(_semanticsOf(tester, 'Alpha'), contains('2 actions attendues'));
      expect(_semanticsOf(tester, 'Alpha'), isNot(contains('nouveautés')));
      expect(_semanticsOf(tester, 'Bravo'), contains('150 nouveautés'));
      expect(_semanticsOf(tester, 'Charlie'), contains('120 actions attendues'));
      expect(find.text('99+'), findsNWidgets(2)); // plafond visuel
      expect(find.text('2'), findsOneWidget);
      expect(_semanticsOf(tester, 'Delta'), isNot(contains('attendue')));
    });

    testWidgets('demande en attente : non cliquable, annulation avec confirmation', (tester) async {
      final h = _signedIn(groups: [
        homeGroup('g1', name: 'Les Voisins du Clos'),
        homeGroup(
          'g2',
          name: 'Atelier vélo',
          status: HomeStatus.enAttente,
          info: 'Demande en attente de validation',
          infoType: InfoLineType.attente,
        ),
      ]);
      addTearDown(h.dispose);
      await _open(tester, h);

      expect(find.text('Demande en attente de validation'), findsOneWidget);
      expect(find.byIcon(Icons.chevron_right), findsOneWidget, reason: 'seul le groupe actif');
      expect(tester.getSemantics(find.bySemanticsLabel(RegExp('^Atelier vélo')).first).flagsCollection.isButton, isFalse);
      await tester.tap(find.text('Atelier vélo'));
      await tester.pumpAndSettle();
      expect(find.text('Mes groupes'), findsOneWidget, reason: 'aucune navigation vers un 403');

      await tester.tap(find.byTooltip('Actions pour Atelier vélo'));
      await tester.pumpAndSettle();
      await tester.tap(find.text("Annuler ma demande d'adhésion"));
      await tester.pumpAndSettle();
      expect(find.text("Annuler la demande d'adhésion ?"), findsOneWidget);

      await tester.tap(find.text('Garder ma demande'));
      await tester.pumpAndSettle();
      expect(find.text('Atelier vélo'), findsOneWidget);
      expect(h.membership.calls, isEmpty);

      await tester.tap(find.byTooltip('Actions pour Atelier vélo'));
      await tester.pumpAndSettle();
      await tester.tap(find.text("Annuler ma demande d'adhésion"));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Annuler ma demande'));
      await tester.pumpAndSettle();
      expect(h.membership.calls, ['cancel:g2']);
      expect(find.text('Atelier vélo'), findsNothing);
      expect(h.announcer.messages.last, contains('annulée'));
    });

    testWidgets('demande refusée : « J\'ai compris » retire le bloc', (tester) async {
      final h = _signedIn(groups: [
        homeGroup(
          'g2',
          name: 'Atelier vélo',
          status: HomeStatus.refuse,
          info: 'Votre demande a été refusée',
          infoType: InfoLineType.refus,
        ),
      ]);
      addTearDown(h.dispose);
      await _open(tester, h);
      expect(find.text('Votre demande a été refusée'), findsOneWidget);
      await tester.tap(find.text("J'ai compris"));
      await tester.pumpAndSettle();
      expect(h.membership.calls, ['ack:g2']);
      expect(find.text('Atelier vélo'), findsNothing);
    });

    testWidgets('membre suspendu : bloc ouvrable, aucun menu d\'action', (tester) async {
      final h = _signedIn(groups: [
        homeGroup('g1', name: 'Les Voisins du Clos', status: HomeStatus.suspendu, info: 'Vous êtes suspendu'),
      ]);
      addTearDown(h.dispose);
      await _open(tester, h);
      expect(find.byTooltip('Actions pour Les Voisins du Clos'), findsNothing);
      expect(find.byIcon(Icons.chevron_right), findsOneWidget);
    });
  });

  group('menu du groupe (sans appui long)', () {
    testWidgets('Marquer comme lu : désactivé sans nouveauté, efface les nouveautés sinon', (tester) async {
      final h = _signedIn(groups: [
        homeGroup('a', name: 'Alpha', news: 3),
        homeGroup('b', name: 'Bravo'),
      ]);
      addTearDown(h.dispose);
      await _open(tester, h);

      await tester.tap(find.byTooltip('Actions pour Bravo'));
      await tester.pumpAndSettle();
      final disabled = find.textContaining('Marquer comme lu (aucune nouveauté');
      expect(disabled, findsOneWidget);
      await tester.tap(disabled, warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(h.notifications.markAllCalls, isEmpty);
      await tester.tapAt(const Offset(5, 5)); // ferme le menu
      await tester.pumpAndSettle();

      await tester.tap(find.byTooltip('Actions pour Alpha'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Marquer comme lu'));
      await tester.pumpAndSettle();
      expect(h.notifications.markAllCalls, ['a']);
      expect(_semanticsOf(tester, 'Alpha'), isNot(contains('nouveauté')));
      expect(h.announcer.messages.last, contains('marquées comme lues'));
    });

    testWidgets('Épingler monte le groupe, Désépingler le replace, Monter/Descendre réordonnent', (tester) async {
      final h = _signedIn(groups: [
        homeGroup('a', name: 'Alpha'),
        homeGroup('b', name: 'Bravo'),
        homeGroup('c', name: 'Charlie'),
      ]);
      addTearDown(h.dispose);
      await _open(tester, h);

      double y(String name) => tester.getTopLeft(find.text(name)).dy;

      await tester.tap(find.byTooltip('Actions pour Charlie'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Épingler en haut'));
      await tester.pumpAndSettle();
      expect(y('Charlie'), lessThan(y('Alpha')));
      expect(h.announcer.messages.last, contains('épinglé'));

      await tester.tap(find.byTooltip('Actions pour Bravo'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Épingler en haut'));
      await tester.pumpAndSettle();
      // Un nouvel épinglé passe en tête : Bravo (0), Charlie (1).
      expect(y('Bravo'), lessThan(y('Charlie')));

      await tester.tap(find.byTooltip('Actions pour Bravo'));
      await tester.pumpAndSettle();
      expect(find.text('Monter'), findsNothing, reason: 'premier épinglé');
      expect(find.text('Descendre'), findsOneWidget);
      await tester.tapAt(const Offset(5, 5));
      await tester.pumpAndSettle();

      await tester.tap(find.byTooltip('Actions pour Charlie'));
      await tester.pumpAndSettle();
      expect(find.text('Descendre'), findsNothing, reason: 'dernier épinglé');
      await tester.tap(find.text('Monter'));
      await tester.pumpAndSettle();
      expect(y('Charlie'), lessThan(y('Bravo')));

      await tester.tap(find.byTooltip('Actions pour Charlie'));
      await tester.pumpAndSettle();
      expect(find.text('Monter'), findsNothing, reason: 'premier épinglé');
      await tester.tap(find.text('Désépingler'));
      await tester.pumpAndSettle();
      // Charlie retrouve sa place parmi les non épinglés.
      expect(y('Bravo'), lessThan(y('Alpha')));
      expect(y('Alpha'), lessThan(y('Charlie')));
      expect(find.text('Épinglé'), findsOneWidget);
    });

    testWidgets('au clavier : Tab jusqu\'au bouton, Entrée ouvre le menu, flèches et Entrée choisissent', (tester) async {
      final h = _signedIn(groups: [homeGroup('a', name: 'Alpha'), homeGroup('b', name: 'Bravo')]);
      addTearDown(h.dispose);
      await _open(tester, h);

      var guard = 0;
      bool onMenuButton() {
        final ctx = FocusManager.instance.primaryFocus?.context;
        if (ctx == null) return false;
        var found = false;
        ctx.visitAncestorElements((e) {
          final w = e.widget;
          if (w is Tooltip && w.message == 'Actions pour Alpha') found = true;
          return !found;
        });
        return found;
      }

      while (!onMenuButton() && guard++ < 30) {
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pump();
      }
      expect(onMenuButton(), isTrue, reason: 'le bouton « ⋯ » est atteignable au clavier');
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(find.text('Épingler en haut'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown); // « Marquer comme lu » (désactivé) ignoré
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(h.home.calls, ['pin:a']);
    });

    testWidgets('lecteur d\'écran : le bouton du menu porte « Actions pour … » et une action de tap', (tester) async {
      final h = _signedIn(groups: [homeGroup('a', name: 'Alpha')]);
      addTearDown(h.dispose);
      await _open(tester, h);
      final node = tester.getSemantics(find.byTooltip('Actions pour Alpha'));
      expect(node.tooltip, contains('Actions pour Alpha'));
      expect(node.flagsCollection.isButton, isTrue);
      expect(node.getSemanticsData().hasAction(SemanticsAction.tap), isTrue);
    });

    testWidgets('échec d\'une action : message en français, état conservé', (tester) async {
      final h = _signedIn(groups: [homeGroup('a', name: 'Alpha')]);
      addTearDown(h.dispose);
      await _open(tester, h);
      h.home.actionFailure = const NetworkFailure();
      await tester.tap(find.byTooltip('Actions pour Alpha'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Épingler en haut'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      expect(find.text('Épinglé'), findsNothing);
    });
  });

  group('rejoindre un groupe par code ou lien collé', () {
    testWidgets('lien collé : nom du groupe, demande envoyée, bloc en attente sur l\'accueil', (tester) async {
      final h = _signedIn();
      addTearDown(h.dispose);
      h.membership.invitations['Ab3dEf5678'] = 'Jardin partagé';
      await _open(tester, h);

      await tester.ensureVisible(find.text('Rejoindre un groupe'));
      await tester.tap(find.text('Rejoindre un groupe'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'https://app.vad-n.fr/rejoindre/Ab3dEf5678');
      await tester.tap(find.text('Continuer'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Jardin partagé'), findsOneWidget);

      await tester.tap(find.text('Demander à rejoindre'));
      await tester.pumpAndSettle();
      expect(h.membership.calls, ['info:Ab3dEf5678', 'join:Ab3dEf5678']);
      expect(find.textContaining('Votre demande est envoyée'), findsOneWidget);

      await tester.tap(find.text('Retour à mes groupes'));
      await tester.pumpAndSettle();
      expect(find.text('Jardin partagé'), findsOneWidget);
      expect(find.text('Demande en attente de validation'), findsOneWidget);
    });

    testWidgets('code invalide ou inconnu : erreurs claires, aucune requête pour un code invalide', (tester) async {
      final h = _signedIn();
      addTearDown(h.dispose);
      await _open(tester, h);
      h.container.read(routerProvider).go('/rejoindre');
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'abc');
      await tester.tap(find.text('Continuer'));
      await tester.pumpAndSettle();
      expect(find.textContaining("n'est pas valide"), findsOneWidget);
      expect(h.membership.calls, isEmpty);

      await tester.enterText(find.byType(TextField), 'CodeInconnu123');
      await tester.tap(find.text('Continuer'));
      await tester.pumpAndSettle();
      expect(find.textContaining("n'existe pas ou n'est plus valide"), findsOneWidget);
    });
  });

  group('temps réel (SSE) : événement `home`', () {
    testWidgets('le contenu change tout de suite, l\'ordre seulement au retour sur l\'écran', (tester) async {
      final h = _signedIn(groups: [homeGroup('a', name: 'Alpha'), homeGroup('b', name: 'Bravo')]);
      addTearDown(h.dispose);
      h.seedGroupPage('a');
      await _open(tester, h);
      double y(String name) => tester.getTopLeft(find.text(name)).dy;
      expect(y('Alpha'), lessThan(y('Bravo')));

      // Le serveur met Bravo en tête avec une nouvelle action attendue.
      h.home.groups = [
        homeGroup('b', name: 'Bravo', actions: 1, info: 'Un vote est ouvert', pinned: true, position: 0),
        homeGroup('a', name: 'Alpha'),
      ];
      h.realtime.pushHome('b');
      await tester.pumpAndSettle();
      expect(find.text('Un vote est ouvert'), findsOneWidget, reason: 'contenu immédiat');
      expect(y('Alpha'), lessThan(y('Bravo')), reason: 'ordre inchangé sous le doigt');
      expect(h.announcer.messages.last, 'Liste des groupes mise à jour.');

      // Ouvrir un groupe puis revenir : l'ordre est appliqué.
      await tester.tap(find.text('Alpha'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Retour'));
      await tester.pumpAndSettle();
      expect(y('Bravo'), lessThan(y('Alpha')));
    });

    testWidgets('une reconnexion du flux (`ready`) relit l\'accueil par REST', (tester) async {
      final h = _signedIn();
      addTearDown(h.dispose);
      await _open(tester, h);
      final before = h.home.loadCalls;
      h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos', info: 'Pendant la coupure')];
      h.realtime.pushReady();
      await tester.pumpAndSettle();
      expect(h.home.loadCalls, greaterThan(before));
      expect(find.text('Pendant la coupure'), findsOneWidget);
    });

    testWidgets('une mise à jour sans changement visible n\'est pas annoncée', (tester) async {
      final h = _signedIn();
      addTearDown(h.dispose);
      await _open(tester, h);
      h.realtime.pushHome('g1');
      await tester.pumpAndSettle();
      expect(h.announcer.messages.where((m) => m.contains('mise à jour')), isEmpty);
    });

    testWidgets('réponse REST périmée : la plus récente gagne (génération)', (tester) async {
      final h = _signedIn();
      addTearDown(h.dispose);
      await _open(tester, h);
      final controller = h.container.read(homeProvider.notifier);

      // Première lecture lente, deuxième rapide.
      final slow = Completer<void>();
      h.home.loadGate = slow;
      h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos', info: 'ANCIEN')];
      final first = controller.refreshQuietly();
      await tester.pump();
      h.home.loadGate = null;
      h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos', info: 'RECENT')];
      await controller.refreshQuietly();
      await tester.pumpAndSettle();
      slow.complete();
      await first;
      await tester.pumpAndSettle();
      expect(find.text('RECENT'), findsOneWidget);
      expect(find.text('ANCIEN'), findsNothing);
    });

    testWidgets('retour au premier plan : l\'ordre reçu en direct est appliqué', (tester) async {
      final h = _signedIn(groups: [homeGroup('a', name: 'Alpha'), homeGroup('b', name: 'Bravo')]);
      addTearDown(h.dispose);
      await _open(tester, h);
      double y(String name) => tester.getTopLeft(find.text(name)).dy;
      h.home.groups = [
        homeGroup('b', name: 'Bravo', pinned: true, position: 0),
        homeGroup('a', name: 'Alpha'),
      ];
      h.realtime.pushHome('b');
      await tester.pumpAndSettle();
      expect(y('Alpha'), lessThan(y('Bravo')), reason: 'pas de réordonnancement sous le doigt');
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(y('Bravo'), lessThan(y('Alpha')));
    });

    testWidgets('lecture en vol quand la session change : jamais écrite pour le nouvel utilisateur', (tester) async {
      final h = _signedIn(groups: [homeGroup('a', name: 'Alpha')]);
      addTearDown(h.dispose);
      await _open(tester, h);
      final gate = Completer<void>();
      h.home.loadGate = gate;
      final inFlight = h.container.read(homeProvider.notifier).refreshQuietly();
      await tester.pump();
      await h.container.read(sessionProvider.notifier).expire('cookie-de-test');
      await tester.pumpAndSettle();
      h.home.loadGate = null;
      gate.complete();
      await inFlight;
      await tester.pumpAndSettle();
      expect(h.container.read(homeProvider).items, isNull, reason: 'état réinitialisé, rien d\'ancien');
      expect(find.text('Alpha'), findsNothing);
    });

    testWidgets('le flux est fermé quand l\'accueil n\'est plus affiché', (tester) async {
      final h = _signedIn();
      addTearDown(h.dispose);
      await _open(tester, h);
      expect(h.realtime.hasListener, isTrue);
      await h.container.read(sessionProvider.notifier).logout();
      await tester.pumpAndSettle();
      expect(h.realtime.hasListener, isFalse);
    });
  });

  testWidgets('401 sur l\'accueil : retour à la connexion avec message', (tester) async {
    final h = _signedIn();
    addTearDown(h.dispose);
    await _open(tester, h);
    await h.container.read(sessionProvider.notifier).expire('cookie-de-test');
    await tester.pumpAndSettle();
    expect(find.text('Connexion'), findsOneWidget);
    expect(find.text('Votre session a expiré. Reconnectez-vous.'), findsOneWidget);
    expect(await h.storage.readCookie(), isNull);
  });

  testWidgets('déconnexion : confirmation, session et stockage effacés', (tester) async {
    final h = _signedIn();
    addTearDown(h.dispose);
    await _open(tester, h);
    await tester.tap(find.byTooltip('Se déconnecter'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Se déconnecter'));
    await tester.pumpAndSettle();
    expect(h.auth.logoutCalls, 1);
    expect(await h.storage.readCookie(), isNull);
    expect(find.text('Connexion'), findsOneWidget);
    expect(h.container.read(sessionProvider).status, SessionStatus.unauthenticated);
    expect(h.realtime.hasListener, isFalse);
  });

  testWidgets('navigation groupe -> projet -> sujets -> page du sujet', (tester) async {
    final h = _signedIn();
    addTearDown(h.dispose);
    h.groups.projects = {
      'g1': const [Project(id: 'p1', groupId: 'g1', name: 'Embellir la place', pourquoi: 'Pour tous')],
    };
    h.groups.participants = {'g1': const []};
    h.groups.sujets = {'p1': [sujet()]};
    h.groups.sujetById = {'s1': sujet()};
    await _open(tester, h);

    await tester.tap(find.text('Les Voisins du Clos'));
    await tester.pumpAndSettle();
    expect(find.text('Embellir la place'), findsOneWidget);
    await tester.tap(find.text('Embellir la place'));
    await tester.pumpAndSettle();
    expect(find.text('Remplacer les bancs de la place'), findsOneWidget);
    expect(find.text('Débat'), findsOneWidget);
    await tester.tap(find.text('Remplacer les bancs de la place'));
    await tester.pumpAndSettle();

    expect(find.text('Étape 4 sur 9 : Débat'), findsOneWidget);
    expect(find.text('Les bancs sont abîmés, que fait-on ?'), findsOneWidget);
    expect(find.textContaining('Consultation seule'), findsNothing);
  });

  testWidgets('sujet interdit (403) : message clair, aucune donnée', (tester) async {
    final h = _signedIn();
    addTearDown(h.dispose);
    h.groups.forbiddenSujets = {'s9'};
    await _open(tester, h);
    h.container.read(routerProvider).go('/sujets/s9');
    await tester.pumpAndSettle();
    expect(find.text('Sujet introuvable'), findsOneWidget);
    expect(find.textContaining("n'y avez pas accès"), findsOneWidget);
  });

  testWidgets('accueil lisible à 200 % sans débordement (tous les états de bloc)', (tester) async {
    tester.view.physicalSize = const Size(360 * 3, 640 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final h = _signedIn(groups: [
      homeGroup('a', name: 'Les Voisins du Clos et leurs très nombreux amis', pinned: true, position: 0, actions: 120, info: 'Un vote final est ouvert, il se termine bientôt'),
      homeGroup('b', name: 'Bravo', news: 150),
      homeGroup('c', name: 'Atelier vélo', status: HomeStatus.enAttente, info: 'Demande en attente de validation'),
      homeGroup('d', name: 'Jardin', status: HomeStatus.refuse, info: 'Votre demande a été refusée'),
      homeGroup('e', name: 'Chorale', status: HomeStatus.suspendu, info: 'Vous êtes suspendu'),
    ]);
    addTearDown(h.dispose);
    await _open(tester, h, scale: 2);
    final ex = tester.takeException();
    expect(ex, isNull);
    expect(find.textContaining('Les Voisins du Clos'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Rejoindre un groupe'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    final ex2 = tester.takeException();
    expect(ex2, isNull);
    expect(find.text('Rejoindre un groupe'), findsOneWidget);
  });

  testWidgets('accueil vide et erreur lisibles à 200 %', (tester) async {
    tester.view.physicalSize = const Size(360 * 3, 640 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final h = _signedIn(groups: const []);
    addTearDown(h.dispose);
    await _open(tester, h, scale: 2);
    expect(tester.takeException(), isNull);
    expect(find.text('Rejoindre un groupe'), findsOneWidget);
  });
}
