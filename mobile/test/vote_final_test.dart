import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/vote_final_models.dart';
import 'package:laccord_mobile/presentation/debate/sujet_page_controller.dart';
import 'package:laccord_mobile/presentation/router.dart';

import 'support/debate_harness.dart';
import 'support/fakes.dart';
import 'support/memory_session_storage.dart';

class _RecordingStorage extends InMemorySessionStorage {
  _RecordingStorage() : super(cookie: 'cookie-de-test');

  final List<String> writes = [];

  @override
  Future<void> writeCookie(String value) async {
    writes.add('cookie');
    await super.writeCookie(value);
  }

  @override
  Future<void> writeProfilePending(bool value) async {
    writes.add('pending');
    await super.writeProfilePending(value);
  }
}

FinalVoteState _revealed() => const FinalVoteState(
      revealed: true,
      participantCount: 112,
      activeMemberCount: 140,
      warnLowParticipation: false,
      verdict: FinalVerdict.valide,
      motifLabel: 'Majorité pour',
      tally: FinalVoteTally(pour: 76, contre: 30, abstention: 6),
      quorumRatio: 0.2,
      participationRatio: 0.8,
      evolution: OpinionEvolution(
        eligible: true,
        qualifiedCount: 40,
        avantPourRatio: 0.5,
        apresPourRatio: 0.68,
      ),
      commentsByReponse: {
        FinalVoteValue.pour: FinalVoteCommentGroup(count: 2, comments: [
          FinalVoteComment(id: 'c2', text: 'Second dans l’ordre API', masked: false),
          FinalVoteComment(id: 'c1', text: 'Premier de la liste', masked: false),
        ]),
        FinalVoteValue.contre: FinalVoteCommentGroup(count: 3, comments: [
          FinalVoteComment(id: 'c3', text: 'Propos retiré', masked: true),
        ]),
        FinalVoteValue.abstention: FinalVoteCommentGroup(count: 1, comments: null),
      },
    );

void main() {
  group('vote ouvert', () {
    testWidgets('participation en texte, récapitulatif, vote, confirmation sans célébration', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/vote-final');
      expect(find.text('11 votants sur 40 membres actifs'), findsOneWidget);
      expect(find.textContaining('Le résultat reste secret'), findsWidgets);
      expect(find.textContaining('Échéance : Se termine'), findsOneWidget);
      expect(find.text('Proposition soumise au vote'), findsOneWidget);
      // Pas de choix : le bouton est désactivé.
      expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed, isNull);
      await tapText(tester, 'Pour');
      await tester.enterText(find.byType(TextField).first, 'Bonne idée');
      await tapText(tester, 'Voter');
      expect(h.voteFinal.calls.where((c) => c == 'cast'), isEmpty, reason: 'récapitulatif d’abord');
      expect(find.text('Récapitulatif avant envoi'), findsOneWidget);
      expect(
        find.textContaining('Vous allez voter Pour. Le résultat reste secret jusqu’à la clôture. Vous pourrez modifier votre vote jusqu’à'),
        findsOneWidget,
      );
      await tapText(tester, 'Confirmer mon vote');
      expect(h.voteFinal.calls.where((c) => c == 'cast'), hasLength(1));
      expect(find.textContaining('Vous avez voté Pour · modifiable jusqu’à'), findsOneWidget);
      expect(find.text('12 votants sur 40 membres actifs'), findsOneWidget);
      expect(find.textContaining('Félicitations'), findsNothing);
      expect(find.textContaining('Merci'), findsNothing);
    });

    testWidgets('modifier le vote jusqu’à l’échéance (dernier vote gagnant)', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/vote-final');
      await tapText(tester, 'Pour');
      await tapText(tester, 'Voter');
      await tapText(tester, 'Confirmer mon vote');
      expect(find.textContaining('Votre vote actuel : Pour'), findsOneWidget);
      await tapText(tester, 'Contre');
      await tester.tap(find.byType(FilledButton));
      await tester.pumpAndSettle();
      expect(find.textContaining('Vous allez voter Contre'), findsOneWidget);
      await tapText(tester, 'Confirmer mon vote');
      expect(h.voteFinal.serverSideVote, FinalVoteValue.contre);
      expect(find.textContaining('Vous avez voté Contre'), findsOneWidget);
      expect(h.voteFinal.calls.where((c) => c == 'cast'), hasLength(2));
    });

    testWidgets('faible participation : avertissement avant de voter', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
      addTearDown(h.dispose);
      h.voteFinal.warnLow = true;
      h.voteFinal.active = 6;
      await openPath(tester, h, '/sujets/s1/vote-final');
      expect(find.textContaining('Moins de 10 membres actifs'), findsOneWidget);
      final warnY = tester.getTopLeft(find.textContaining('Moins de 10 membres actifs')).dy;
      final formY = tester.getTopLeft(find.text('Votre vote')).dy;
      expect(warnY, lessThan(formY));
    });

    testWidgets('le commentaire du vote reste privé pour le clavier', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/vote-final');
      final field = tester.widget<TextField>(find.byType(TextField).first);
      expect(field.enableSuggestions, isFalse);
      expect(field.autocorrect, isFalse);
      expect(field.enableIMEPersonalizedLearning, isFalse);
    });

    testWidgets('le commentaire est limité à 1000 caractères', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/vote-final');
      expect(find.text('0 sur 1000 caractères'), findsOneWidget);
    });

    testWidgets('échec réseau : rien n’est simulé, le vote peut être renvoyé', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
      addTearDown(h.dispose);
      h.voteFinal.failures['cast'] = const NetworkFailure();
      await openPath(tester, h, '/sujets/s1/vote-final');
      await tapText(tester, 'Pour');
      await tapText(tester, 'Voter');
      await tapText(tester, 'Confirmer mon vote');
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      expect(find.textContaining('Vous avez voté'), findsNothing);
      expect(h.voteFinal.serverSideVote, isNull);
      await tapText(tester, 'Pour');
      await tapText(tester, 'Voter');
      await tapText(tester, 'Confirmer mon vote');
      expect(find.textContaining('Vous avez voté Pour'), findsOneWidget);
    });

    testWidgets('double appui sur Confirmer : un seul envoi', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
      addTearDown(h.dispose);
      final gate = Completer<void>();
      h.voteFinal.gates.add(gate);
      await openPath(tester, h, '/sujets/s1/vote-final');
      await tapText(tester, 'Abstention');
      await tapText(tester, 'Voter');
      await tester.tap(find.text('Confirmer mon vote'));
      await tester.pump();
      await tester.tap(find.text('Envoi…'), warnIfMissed: false);
      await tester.pump();
      gate.complete();
      await tester.pumpAndSettle();
      expect(h.voteFinal.calls.where((c) => c == 'cast'), hasLength(1));
    });

    testWidgets('lecture seule : projet clos, suspendu', (tester) async {
      final closed = debateHarness(debateSujet(status: 'VOTE_FINAL', closedAt: DateTime.utc(2026, 9, 1)));
      addTearDown(closed.dispose);
      await openPath(tester, closed, '/sujets/s1/vote-final');
      expect(find.textContaining('Ce projet est clos'), findsOneWidget);
      expect(find.text('Voter'), findsNothing);
    });

    testWidgets('vote final pas encore ouvert', (tester) async {
      final h = debateHarness(debateSujet(status: 'RELECTURE'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/vote-final');
      expect(find.textContaining("n'est pas (ou plus) ouvert"), findsOneWidget);
      expect(find.text('Voter'), findsNothing);
    });
  });

  group('résultat à la clôture seulement', () {
    testWidgets('caché tant que revealed est faux : aucun chiffre de répartition', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
      addTearDown(h.dispose);
      h.voteFinal.revealedState = _revealed();
      await openPath(tester, h, '/sujets/s1/vote-final');
      expect(find.textContaining('Résultat :'), findsNothing);
      expect(find.textContaining('% pour'), findsNothing);
      expect(find.textContaining('Contre —'), findsNothing);
    });

    testWidgets('révélé : verdict, chiffres, évolution, commentaires dans l’ordre de l’API', (tester) async {
      final h = debateHarness(debateSujet(status: 'VALIDE'));
      addTearDown(h.dispose);
      h.voteFinal
        ..revealed = true
        ..revealedState = _revealed();
      await openPath(tester, h, '/sujets/s1/vote-final');
      expect(find.text('Résultat : Validé · 68 % pour · 112 votants'), findsOneWidget);
      expect(find.text('Majorité pour'), findsOneWidget);
      expect(find.text('Pour — 76 personnes (68 %)'), findsOneWidget);
      expect(find.text('Contre — 30 personnes (27 %)'), findsOneWidget);
      expect(find.text('Abstention — 6 personnes (5 %)'), findsOneWidget);
      expect(find.textContaining('Vote final favorable au Pour : 68 %'), findsOneWidget);
      final second = tester.getTopLeft(find.text('Second dans l’ordre API')).dy;
      final first = tester.getTopLeft(find.text('Premier de la liste')).dy;
      expect(second, lessThan(first), reason: 'ordre de l’API conservé');
      expect(find.text('Commentaire masqué : Propos retiré'), findsOneWidget);
      expect(find.textContaining('Moins de 5 votants'), findsOneWidget);
      expect(find.textContaining('position minoritaire'), findsOneWidget);
      expect(find.text('Voter'), findsNothing);
    });

    testWidgets('refusé au vote', (tester) async {
      final h = debateHarness(debateSujet(status: 'REFUSE_AU_VOTE'));
      addTearDown(h.dispose);
      h.voteFinal
        ..revealed = true
        ..revealedState = const FinalVoteState(
          revealed: true,
          participantCount: 20,
          activeMemberCount: 40,
          warnLowParticipation: false,
          verdict: FinalVerdict.refuseAuVote,
          motifLabel: 'Majorité contre',
          tally: FinalVoteTally(pour: 5, contre: 14, abstention: 1),
        );
      await openPath(tester, h, '/sujets/s1/vote-final');
      expect(find.textContaining('Résultat : Refusé au vote · 25 % pour · 20 votants'), findsOneWidget);
    });

    testWidgets('503 : dépouillement en cours, aucun résultat partiel, Réessayer', (tester) async {
      final h = debateHarness(debateSujet(status: 'VALIDE'));
      addTearDown(h.dispose);
      h.voteFinal
        ..revealed = true
        ..revealedState = _revealed()
        ..failures['state'] = const UnavailableFailure(code: 'SEALING_PENDING', retryAfterSeconds: 5);
      await openPath(tester, h, '/sujets/s1/vote-final');
      expect(
        find.textContaining('Le dépouillement est en cours, rien n’est perdu. Réessayez dans un instant.'),
        findsOneWidget,
      );
      expect(find.textContaining('Résultat :'), findsNothing);
      await tapText(tester, 'Réessayer');
      expect(find.textContaining('Résultat : Validé'), findsOneWidget);
    });
  });

  group('secret côté application', () {
    testWidgets('aucune écriture de stockage, état libéré à la sortie, rien dans la page ensuite', (tester) async {
      final storage = _RecordingStorage();
      final h = TestHarness(storage: storage, now: DateTime.utc(2026, 10, 15, 12));
      h.home.groups = [];
      h.groups.sujetById = {'s1': debateSujet(status: 'VOTE_FINAL')};
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/vote-final');
      await tapText(tester, 'Contre');
      await tester.enterText(find.byType(TextField).first, 'Mon secret');
      await tapText(tester, 'Voter');
      await tapText(tester, 'Confirmer mon vote');
      expect(find.textContaining('Vous avez voté Contre'), findsOneWidget);
      expect(storage.writes, isEmpty, reason: 'rien n’est écrit sur l’appareil');

      h.container.read(routerProvider).go('/');
      await tester.pumpAndSettle();
      expect(find.textContaining('Contre'), findsNothing);
      expect(find.textContaining('Mon secret'), findsNothing);
      expect(h.container.exists(sujetPageProvider('s1')), isFalse);
    });

    testWidgets('la page du sujet n’affiche jamais le vote final (même après avoir voté)', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/vote-final');
      await tapText(tester, 'Pour');
      await tapText(tester, 'Voter');
      await tapText(tester, 'Confirmer mon vote');
      h.container.read(routerProvider).go('/sujets/s1');
      await tester.pumpAndSettle();
      expect(find.text('Vote final en cours'), findsOneWidget);
      expect(find.textContaining('voté'), findsNothing);
    });
  });

  testWidgets('lisible à 200 % sur 320 dp, ouvert puis révélé (cibles ≥ 48 dp)', (tester) async {
    final h = debateHarness(debateSujet(status: 'VOTE_FINAL'));
    addTearDown(h.dispose);
    await openPath(tester, h, '/sujets/s1/vote-final', scale: 2, size: const Size(320, 1600));
    expect(tester.takeException(), isNull);
    expect(await a11yScrollAudit(tester, steps: 6), isEmpty);

    final r = debateHarness(debateSujet(status: 'VALIDE'));
    addTearDown(r.dispose);
    r.voteFinal
      ..revealed = true
      ..revealedState = _revealed();
    await tester.pumpWidget(const SizedBox());
    await openPath(tester, r, '/sujets/s1/vote-final', scale: 2, size: const Size(320, 1600));
    expect(tester.takeException(), isNull);
    expect(await a11yScrollAudit(tester, steps: 10), isEmpty);
  });
}
