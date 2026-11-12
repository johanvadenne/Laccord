import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/router.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';

/// REV-3 : courses et erreurs transitoires sur les écrans de détail.
TestHarness _harness() {
  final h = TestHarness(storage: signedInStorage(), now: DateTime.utc(2026, 10, 15, 12));
  h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos')];
  h.groups.groups = const [
    Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
  ];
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

void main() {
  group('annonce', () {
    testWidgets("un GET lent ne ramène pas l'état d'avant « J'ai lu »", (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.announcements.items = [announcement('a1', needsRead: true)];
      await _go(tester, h, '/groupes/g1/annonces/a1');

      final slow = Completer<void>();
      h.announcements.getGate = slow;
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pump();
      h.announcements.getGate = null;
      await tester.tap(find.text("J'ai lu cette annonce"));
      await tester.pumpAndSettle();
      expect(find.text('Lecture confirmée'), findsOneWidget);

      slow.complete(); // la lecture lente arrive APRÈS l'enregistrement
      await tester.pumpAndSettle();
      expect(find.text('Lecture confirmée'), findsOneWidget);
      expect(find.text("J'ai lu cette annonce"), findsNothing);
    });

    testWidgets("erreur réseau à l'actualisation : contenu conservé, bandeau et Réessayer", (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.announcements.items = [announcement('a1', titre: "Coupure d'eau jeudi")];
      await _go(tester, h, '/groupes/g1/annonces/a1');
      h.announcements.getFailure = const NetworkFailure();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text("Annonce : Coupure d'eau jeudi"), findsOneWidget);
      expect(find.text('Actualisation impossible'), findsOneWidget);
      h.announcements.getFailure = null;
      await tester.tap(find.text('Réessayer'));
      await tester.pumpAndSettle();
      expect(find.text('Actualisation impossible'), findsNothing);
      expect(find.text("Annonce : Coupure d'eau jeudi"), findsOneWidget);
    });

    testWidgets("404 à l'actualisation : la page est vidée", (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.announcements.items = [announcement('a1', titre: "Coupure d'eau jeudi")];
      await _go(tester, h, '/groupes/g1/annonces/a1');
      h.announcements.getFailure = const NotFoundFailure();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text("Annonce : Coupure d'eau jeudi"), findsNothing);
      expect(find.text('Actualisation impossible'), findsNothing);
    });

    testWidgets('Actualiser garde le contenu (pas de spinner plein écran)', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.announcements.items = [announcement('a1', titre: "Coupure d'eau jeudi")];
      await _go(tester, h, '/groupes/g1/annonces/a1');
      final slow = Completer<void>();
      h.announcements.getGate = slow;
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pump();
      expect(find.text("Annonce : Coupure d'eau jeudi"), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      slow.complete();
      await tester.pumpAndSettle();
    });
  });

  group('événement', () {
    testWidgets("un GET lent ne ramène pas l'état d'avant la réponse", (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.events.events = [agendaEvent('e1')];
      await _go(tester, h, '/groupes/g1/evenements/e1');

      final slow = Completer<void>();
      h.events.getGate = slow;
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pump();
      h.events.getGate = null;
      await tester.tap(find.widgetWithText(OutlinedButton, 'Peut-être'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Réponse enregistrée.'), findsOneWidget);

      slow.complete();
      await tester.pumpAndSettle();
      expect(find.text('Vous avez répondu peut-être.'), findsOneWidget);
    });

    testWidgets("erreur serveur à l'actualisation : contenu conservé, bandeau et Réessayer", (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.events.events = [agendaEvent('e1', titre: 'Repas des anciens')];
      await _go(tester, h, '/groupes/g1/evenements/e1');
      h.events.getFailure = const ServerFailure();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text('Repas des anciens'), findsWidgets);
      expect(find.text('Actualisation impossible'), findsOneWidget);
      h.events.getFailure = null;
      await tester.tap(find.text('Réessayer'));
      await tester.pumpAndSettle();
      expect(find.text('Actualisation impossible'), findsNothing);
    });

    testWidgets("403 à l'actualisation : la page est vidée", (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.events.events = [agendaEvent('e1', titre: 'Repas des anciens')];
      await _go(tester, h, '/groupes/g1/evenements/e1');
      h.events.getFailure = const ForbiddenFailure();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text('Repas des anciens'), findsNothing);
    });

    testWidgets('Actualiser garde le contenu (pas de spinner plein écran)', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.events.events = [agendaEvent('e1', titre: 'Repas des anciens')];
      await _go(tester, h, '/groupes/g1/evenements/e1');
      final slow = Completer<void>();
      h.events.getGate = slow;
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pump();
      expect(find.text('Repas des anciens'), findsWidgets);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      slow.complete();
      await tester.pumpAndSettle();
    });
  });

  group('sondage', () {
    testWidgets("un GET lent ne ramène pas l'état d'avant la réponse", (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.polls.polls = [poll('p1')];
      await _go(tester, h, '/groupes/g1/sondages/p1');

      final slow = Completer<void>();
      h.polls.getGate = slow;
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pump();
      h.polls.getGate = null;
      await tester.tap(find.text('Samedi'));
      await tester.pump();
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Réponse enregistrée.'), findsOneWidget);

      slow.complete();
      await tester.pumpAndSettle();
      expect(find.textContaining('Réponse enregistrée.'), findsOneWidget);
      expect(find.text('Modifier ma réponse'), findsOneWidget);
    });

    testWidgets('un rechargement ne re-sème pas la sélection en cours de saisie', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.polls.polls = [poll('p1')];
      await _go(tester, h, '/groupes/g1/sondages/p1');
      await tester.tap(find.text('Dimanche'));
      await tester.pump();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(h.polls.submitted.single.single.optionId, 'o2', reason: 'la sélection saisie a été gardée');
    });

    testWidgets("erreur réseau à l'actualisation : contenu conservé, bandeau et Réessayer", (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.polls.polls = [poll('p1', question: 'Quel jour pour la fête ?')];
      await _go(tester, h, '/groupes/g1/sondages/p1');
      h.polls.getFailure = const NetworkFailure();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text('Quel jour pour la fête ?'), findsOneWidget);
      expect(find.text('Actualisation impossible'), findsOneWidget);
      h.polls.getFailure = null;
      await tester.tap(find.text('Réessayer'));
      await tester.pumpAndSettle();
      expect(find.text('Actualisation impossible'), findsNothing);
    });

    testWidgets('Actualiser garde le contenu (pas de spinner plein écran)', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.polls.polls = [poll('p1', question: 'Quel jour pour la fête ?')];
      await _go(tester, h, '/groupes/g1/sondages/p1');
      final slow = Completer<void>();
      h.polls.getGate = slow;
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pump();
      expect(find.text('Quel jour pour la fête ?'), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      slow.complete();
      await tester.pumpAndSettle();
    });
  });
}
