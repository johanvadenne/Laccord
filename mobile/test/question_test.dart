import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/failure.dart';

import 'support/debate_fakes.dart';
import 'support/debate_harness.dart';

Question _q(
  String id, {
  String author = 'u2',
  QuestionStatus status = QuestionStatus.ouverte,
  String? retained,
  int interested = 0,
  String title = 'Où sera installée la zone ?',
  String sujet = 's1',
}) =>
    Question(
      id: id,
      sujetId: sujet,
      authorUserId: author,
      title: title,
      detail: 'Précision sur la question',
      status: status,
      createdAt: DateTime.utc(2026, 10, 12),
      retainedResponseId: retained,
      closedAt: status == QuestionStatus.ouverte ? null : DateTime.utc(2026, 10, 13),
      interestedCount: interested,
    );

QuestionResponse _r(String id, String qid, {String author = 'u3', String text = 'Près du lac', int support = 0}) =>
    QuestionResponse(
      id: id,
      questionId: qid,
      authorUserId: author,
      text: text,
      createdAt: DateTime.utc(2026, 10, 13),
      supportCount: support,
      ownSupport: false,
    );

void main() {
  group('liste des questions sur la page du sujet', () {
    testWidgets('statut en texte, personnes intéressées', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.questionList.addAll([
        _q('q1', interested: 3),
        _q('q2', status: QuestionStatus.repondue, title: 'Déjà tranchée'),
        _q('q3', status: QuestionStatus.sansReponse, title: 'Sans suite'),
      ]);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Questions (3)'), findsOneWidget);
      expect(find.text('En attente de réponse'), findsOneWidget);
      expect(find.text('Répondue'), findsOneWidget);
      expect(find.text('Sans réponse'), findsOneWidget);
      expect(find.text('3 personnes intéressées'), findsOneWidget);
    });
  });

  group('poser une question', () {
    testWidgets('titre 300, détail 2000, publiée dans la liste', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Participer');
      await tapText(tester, 'Poser une question');
      expect(find.text('0 sur 300 caractères'), findsOneWidget);
      expect(find.text('0 sur 2000 caractères'), findsOneWidget);
      await tapText(tester, 'Poser la question');
      expect(find.textContaining('saisissez un texte'), findsOneWidget);
      await tester.enterText(find.byType(TextField).first, 'Qui entretiendra les bancs ?');
      await tapText(tester, 'Poser la question');
      expect(h.discussion.questionList.single.title, 'Qui entretiendra les bancs ?');
      expect(find.text('Questions (1)'), findsOneWidget);
    });

    testWidgets('réponse perdue : Vérifier évite le doublon', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.lostResponse.add('askQuestion');
      await openPath(tester, h, '/sujets/s1/question-nouvelle');
      await tester.enterText(find.byType(TextField).first, 'Ma question');
      await tapText(tester, 'Poser la question');
      expect(find.textContaining('Nous ne savons pas'), findsOneWidget);
      await tapText(tester, 'Vérifier');
      expect(h.discussion.questionList, hasLength(1));
      expect(find.text('Questions (1)'), findsOneWidget);
    });
  });

  group('écran d’une question', () {
    testWidgets('détail, auteur, « Je me pose aussi la question », réponses', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.questionList.add(_q('q1'));
      h.discussion.responses['q1'] = [_r('r1', 'q1', support: 2)];
      await openPath(tester, h, '/sujets/s1/questions/q1');
      expect(find.text('Où sera installée la zone ?'), findsOneWidget);
      expect(find.text('Posée par Béatrice'), findsOneWidget);
      expect(find.text('Près du lac'), findsOneWidget);
      expect(find.text('— Chloé'), findsOneWidget);
      await tapText(tester, 'Je me pose aussi la question');
      expect(find.bySemanticsLabel(RegExp('Je me pose aussi la question, sélectionné')), findsOneWidget);
      await tapText(tester, 'Cette réponse m’aide');
      expect(find.text('Cette réponse m’aide · 3'), findsOneWidget);
    });

    testWidgets('répondre ; réponse perdue : pas de doublon', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.questionList.add(_q('q1'));
      h.discussion.lostResponse.add('answerQuestion');
      await openPath(tester, h, '/sujets/s1/questions/q1');
      await tester.enterText(find.byType(TextField).first, 'Sur la place');
      await tapText(tester, 'Envoyer la réponse');
      expect(find.textContaining('Nous ne savons pas'), findsOneWidget);
      await tapText(tester, 'Vérifier');
      expect(h.discussion.responses['q1'], hasLength(1));
      expect(find.text('Sur la place'), findsOneWidget);
      expect(find.text('— Vous'), findsOneWidget);
    });

    testWidgets('retenir : réservé à l’auteur de la question, avec confirmation', (tester) async {
      final other = debateHarness(debateSujet());
      addTearDown(other.dispose);
      other.discussion.questionList.add(_q('q1'));
      other.discussion.responses['q1'] = [_r('r1', 'q1')];
      await openPath(tester, other, '/sujets/s1/questions/q1');
      expect(find.text('Retenir cette réponse'), findsNothing);

      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.questionList.add(_q('q1', author: meId));
      h.discussion.responses['q1'] = [_r('r1', 'q1')];
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, h, '/sujets/s1/questions/q1');
      await tapText(tester, 'Retenir cette réponse');
      expect(find.text('Retenir cette réponse ?'), findsOneWidget);
      await tapText(tester, 'Annuler');
      expect(h.discussion.questionList.single.status, QuestionStatus.ouverte);
      await tapText(tester, 'Retenir cette réponse');
      await tester.tap(find.text('Retenir').last);
      await tester.pumpAndSettle();
      expect(h.discussion.questionList.single.status, QuestionStatus.repondue);
      expect(find.text('Réponse retenue par l’auteur'), findsOneWidget);
      expect(find.textContaining('lecture seule'), findsWidgets);
      expect(find.text('Envoyer la réponse'), findsNothing);
      expect(find.text('Je me pose aussi la question'), findsNothing);
    });

    testWidgets('question close : lecture seule', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.questionList.add(_q('q1', status: QuestionStatus.sansReponse));
      await openPath(tester, h, '/sujets/s1/questions/q1');
      expect(find.text('Clôturée sans réponse retenue.'), findsOneWidget);
      expect(find.text('Envoyer la réponse'), findsNothing);
    });

    testWidgets('question d’un autre sujet ou introuvable : rien d’affiché', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.questionList.add(_q('q9', sujet: 'autre'));
      await openPath(tester, h, '/sujets/s1/questions/q9');
      expect(find.text('Question introuvable'), findsOneWidget);
      expect(find.text('Où sera installée la zone ?'), findsNothing);
    });

    testWidgets('projet clos : lecture, pas de formulaire', (tester) async {
      final h = debateHarness(debateSujet(closedAt: DateTime.utc(2026, 9, 1)));
      addTearDown(h.dispose);
      h.discussion.questionList.add(_q('q1'));
      await openPath(tester, h, '/sujets/s1/questions/q1');
      expect(find.text('Envoyer la réponse'), findsNothing);
      expect(find.textContaining('Ce projet est clos'), findsOneWidget);
    });

    testWidgets('perte de connexion à l’actualisation : contenu conservé avec l’heure', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.questionList.add(_q('q1'));
      await openPath(tester, h, '/sujets/s1/questions/q1');
      h.discussion.failures['question'] = const NetworkFailure();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text('Où sera installée la zone ?'), findsOneWidget);
      expect(find.textContaining('Connexion perdue : informations chargées à 14:00'), findsOneWidget);
    });

    testWidgets('accessibilité 200 % / 320 dp', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.questionList.add(_q('q1', author: meId));
      h.discussion.responses['q1'] = [_r('r1', 'q1', text: 'Une réponse assez longue pour passer à la ligne')];
      await openPath(tester, h, '/sujets/s1/questions/q1', scale: 2, size: const Size(320, 1600));
      expect(tester.takeException(), isNull);
      expect(await a11yScrollAudit(tester, steps: 8), isEmpty);
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, h, '/sujets/s1/question-nouvelle', scale: 2, size: const Size(320, 1600));
      expect(tester.takeException(), isNull);
      expect(await a11yScrollAudit(tester, steps: 6), isEmpty);
    });
  });
}
