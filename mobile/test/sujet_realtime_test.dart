import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/data/realtime_event_decoder.dart';
import 'package:laccord_mobile/data/sse_parser.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/router.dart';

import 'support/debate_harness.dart';

void main() {
  group("décodage de l'événement SSE contribution", () {
    test('charge utile valide', () {
      final e = decodeRealtimeFrame(
        const SseFrame(event: 'contribution', data: '{"groupId":"g1","sujetId":"s1"}'),
      );
      expect(e, isA<ContributionEvent>());
      expect((e! as ContributionEvent).sujetId, 's1');
      expect((e as ContributionEvent).groupId, 'g1');
    });
    test('charge utile invalide ignorée sans exception', () {
      for (final data in [
        '',
        'pas du json',
        '[]',
        '{}',
        '{"groupId":"g1"}',
        '{"groupId":1,"sujetId":"s"}',
        '{"groupId":"","sujetId":"s"}',
      ]) {
        expect(decodeRealtimeFrame(SseFrame(event: 'contribution', data: data)), isNull, reason: data);
      }
    });
  });

  group('bandeau « nouvelles contributions »', () {
    testWidgets('annoncé sans insérer la contribution ; Afficher la montre', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(h.realtime.hasListener, isTrue, reason: 'le flux est ouvert tant que la page est affichée');
      expect(find.textContaining('nouvelle'), findsNothing);

      // Un autre membre publie.
      h.debate.seed('s1', Camp.pour, 'Publiée par un autre');
      h.realtime.controller.add(const ContributionEvent(groupId: 'g1', sujetId: 's1'));
      await tester.pumpAndSettle();
      expect(find.textContaining('1 nouvelle contribution'), findsOneWidget);
      expect(find.text('Publiée par un autre'), findsNothing, reason: 'jamais insérée sous les yeux');
      h.realtime.controller.add(const ContributionEvent(groupId: 'g1', sujetId: 's1'));
      await tester.pumpAndSettle();
      expect(find.textContaining('2 nouvelles contributions'), findsOneWidget);

      await tapText(tester, 'Afficher');
      expect(find.text('Publiée par un autre'), findsOneWidget);
      expect(find.textContaining('nouvelle'), findsNothing);
    });

    testWidgets("événement d'un autre sujet : ignoré", (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      h.realtime.controller.add(const ContributionEvent(groupId: 'g1', sujetId: 'autre'));
      await tester.pumpAndSettle();
      expect(find.textContaining('nouvelle'), findsNothing);
    });

    testWidgets('écho de sa propre publication : pas de bandeau', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final gate = Completer<void>();
      h.debate.gates['createArgument'] = gate;
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Participer');
      await tapText(tester, 'Donner une raison d’être pour');
      await tester.enterText(find.byType(TextField).first, 'Ma publication');
      await tester.tap(find.byType(FilledButton));
      await tester.pump();
      // L'événement arrive pendant l'envoi puis l'envoi se termine.
      h.realtime.controller.add(const ContributionEvent(groupId: 'g1', sujetId: 's1'));
      await tester.pump();
      gate.complete();
      await tester.pumpAndSettle();
      h.realtime.controller.add(const ContributionEvent(groupId: 'g1', sujetId: 's1'));
      await tester.pumpAndSettle();
      expect(find.textContaining('nouvelle'), findsNothing);
      expect(find.text('Ma publication'), findsOneWidget);
    });

    testWidgets('bandeau annoncé par une région vivante polie', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      h.realtime.controller.add(const ContributionEvent(groupId: 'g1', sujetId: 's1'));
      await tester.pumpAndSettle();
      final handle = tester.ensureSemantics();
      final node = tester.getSemantics(find.textContaining('1 nouvelle contribution'));
      expect(node.label, contains('1 nouvelle contribution'));
      handle.dispose();
    });
  });

  group('resynchronisation', () {
    testWidgets('au ready du flux : relecture', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      final before = h.debate.calls.where((c) => c == 'balance').length;
      h.debate.seed('s1', Camp.contre, 'Arrivée pendant la coupure');
      h.realtime.pushReady();
      await tester.pumpAndSettle();
      expect(h.debate.calls.where((c) => c == 'balance').length, greaterThan(before));
      expect(find.text('Arrivée pendant la coupure'), findsOneWidget);
    });

    testWidgets('au retour au premier plan', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      final before = h.debate.calls.where((c) => c == 'balance').length;
      h.debate.seed('s1', Camp.pour, "Pendant l'absence");
      for (final s in [
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused,
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        tester.binding.handleAppLifecycleStateChanged(s);
      }
      await tester.pumpAndSettle();
      expect(h.debate.calls.where((c) => c == 'balance').length, greaterThan(before));
      expect(find.text("Pendant l'absence"), findsOneWidget);
    });

    testWidgets('un brouillon de réponse survit à la resynchronisation', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Raison');
      await openPath(tester, h, '/sujets/s1');
      await tapContaining(tester, 'Voir le détail');
      await tester.enterText(find.byType(TextField).first, 'Brouillon en cours');
      h.realtime.pushReady();
      await tester.pumpAndSettle();
      expect(find.text('Brouillon en cours'), findsOneWidget);
    });
  });

  group('hors ligne : états, pas de mode hors ligne', () {
    testWidgets('premier chargement impossible : erreur et Réessayer', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.failures['balance'] = const NetworkFailure();
      await openPath(tester, h, '/sujets/s1');
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      await tapText(tester, 'Réessayer');
      expect(find.text('Remplacer les bancs de la place'), findsOneWidget);
    });

    testWidgets('perte de connexion après affichage : contenu conservé, heure, Réessayer', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Déjà affichée');
      await openPath(tester, h, '/sujets/s1');
      h.debate.failures['balance'] = const NetworkFailure();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text('Déjà affichée'), findsOneWidget);
      expect(find.text('Connexion perdue : informations chargées à 14:00.'), findsOneWidget);
      await tapText(tester, 'Réessayer');
      expect(find.textContaining('Connexion perdue'), findsNothing);
      expect(find.text('Déjà affichée'), findsOneWidget);
    });

    testWidgets('accès retiré pendant la lecture : plus aucune donnée', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Visible');
      await openPath(tester, h, '/sujets/s1');
      h.groups.forbiddenSujets = {'s1'};
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text('Visible'), findsNothing);
      expect(find.text('Sujet introuvable'), findsOneWidget);
    });

    testWidgets('réponse tardive après avoir quitté la page : jamais appliquée', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final gate = Completer<void>();
      h.debate.gates['balance'] = gate;
      h.debate.seed('s1', Camp.pour, 'Contribution lente');
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      h.container.read(routerProvider).go('/sujets/s1');
      await tester.pump();
      h.container.read(routerProvider).go('/');
      await tester.pumpAndSettle();
      gate.complete();
      await tester.pumpAndSettle();
      expect(find.text('Contribution lente'), findsNothing);
    });
  });

  group('liens profonds', () {
    testWidgets('#argument : défile jusqu\'à la raison d\'être, mise en évidence en texte', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      for (var i = 1; i <= 6; i++) {
        h.debate.seed('s1', Camp.pour, 'Raison $i', dAccord: 10 - i);
      }
      final target = h.debate.seed('s1', Camp.pour, 'Raison cachée parmi les autres');
      await openPath(tester, h, '/sujets/s1?argument=$target', size: const Size(800, 600));
      expect(find.text('Raison cachée parmi les autres'), findsOneWidget);
      expect(find.text('Contribution mise en évidence'), findsOneWidget);
      expect(find.textContaining('Voir les'), findsNothing, reason: 'tous chargés pour atteindre la contribution');
    });

    testWidgets('contribution introuvable : message, page lisible', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1?argument=inconnu');
      expect(find.text("Cette contribution n'est plus affichée sur cette page."), findsWidgets);
      expect(find.text('Remplacer les bancs de la place'), findsOneWidget);
    });

    testWidgets('section realisation : mention web, sans faux bouton', (tester) async {
      final h = debateHarness(debateSujet(status: 'REALISATION'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1?section=realisation');
      expect(find.textContaining("depuis l'application web"), findsOneWidget);
    });

    testWidgets('/vote-final ouvre le vote final', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/vote-final');
      expect(find.text('Proposition soumise au vote'), findsOneWidget);
    });
  });
}
