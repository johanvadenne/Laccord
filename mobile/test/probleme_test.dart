import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/failure.dart';

import 'support/debate_fakes.dart';
import 'support/debate_harness.dart';

Probleme _p(
  String id, {
  ProblemeStatus status = ProblemeStatus.ouvert,
  String author = 'u2',
  String? retained,
  String sujet = 's1',
}) =>
    Probleme(
      id: id,
      sujetId: sujet,
      authorUserId: author,
      title: 'Comment protéger les enfants ?',
      detail: 'Les abeilles piquent',
      status: status,
      createdAt: DateTime.utc(2026, 10, 12),
      retainedSolutionId: retained,
      closedAt: status == ProblemeStatus.ouvert ? null : DateTime.utc(2026, 10, 13),
    );

Solution _s(String id, {String? parent, int support = 1, int remaining = 4, String author = 'u3'}) => Solution(
      id: id,
      problemeId: 'p1',
      authorUserId: author,
      title: 'Installer un grillage $id',
      detail: 'Un grillage fin',
      parentSolutionId: parent,
      createdAt: DateTime.utc(2026, 10, 13),
      supportCount: support,
      ownSupport: false,
      replyCount: 0,
      remainingForRetention: remaining,
    );

void main() {
  testWidgets('liste sur la page du sujet : statuts en texte', (tester) async {
    final h = debateHarness(debateSujet());
    addTearDown(h.dispose);
    h.discussion.problemeList.addAll([
      _p('p1'),
      _p('p2', status: ProblemeStatus.resolu),
      _p('p3', status: ProblemeStatus.nonResolu),
    ]);
    await openPath(tester, h, '/sujets/s1');
    expect(find.text('Problèmes à résoudre (3)'), findsOneWidget);
    expect(find.text('Ouvert'), findsOneWidget);
    expect(find.text('Résolu'), findsOneWidget);
    expect(find.text('Non résolu'), findsOneWidget);
  });

  testWidgets('signaler un problème : titre 200, détail 2000, doublon évité', (tester) async {
    final h = debateHarness(debateSujet());
    addTearDown(h.dispose);
    h.discussion.lostResponse.add('reportProbleme');
    await openPath(tester, h, '/sujets/s1');
    await tapText(tester, 'Participer');
    await tapText(tester, 'Signaler un problème à résoudre');
    expect(find.text('0 sur 200 caractères'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'Les ronces envahissent');
    await tapText(tester, 'Signaler ce problème');
    await tapText(tester, 'Vérifier');
    expect(h.discussion.problemeList, hasLength(1));
    expect(find.text('Problèmes à résoudre (1)'), findsOneWidget);
  });

  group('écran d’un problème', () {
    testWidgets('avis rapide : répartition seulement si fournie', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.problemeList.add(_p('p1'));
      await openPath(tester, h, '/sujets/s1/problemes/p1');
      expect(find.text('Est-ce un vrai problème selon vous ?'), findsOneWidget);
      expect(find.text('Donnez votre avis pour voir la répartition des avis du groupe.'), findsOneWidget);
      await tapText(tester, 'Je ne sais pas');
      expect(find.textContaining('Répartition : 4 Oui · 1 Non · 1 Je ne sais pas.'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Je ne sais pas, sélectionné')), findsOneWidget);
    });

    testWidgets('avis sans répartition de l’API : jamais déduite', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion
        ..problemeList.add(_p('p1'))
        ..showProblemeBreakdown = false;
      await openPath(tester, h, '/sujets/s1/problemes/p1');
      await tapText(tester, 'Oui');
      expect(find.textContaining('Répartition :'), findsNothing);
    });

    testWidgets('solutions : « Me convient », jauge, amélioration, auteur', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.problemeList.add(_p('p1'));
      h.discussion.solutionMap['p1'] = [_s('a'), _s('b', parent: 'a')];
      await openPath(tester, h, '/sujets/s1/problemes/p1');
      expect(find.text('Solutions (2)'), findsOneWidget);
      expect(find.text('Encore 4 soutiens pour la retenir.'), findsNWidgets(2));
      expect(find.textContaining('Amélioration proposée : Installer un grillage b'), findsOneWidget);
      expect(find.text("Amélioration d'une solution précédente."), findsOneWidget);
      await tapText(tester, 'Me convient (1)');
      expect(find.text('Me convient (2)'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Me convient, sélectionné, 2 personnes')), findsOneWidget);
    });

    testWidgets('proposer une solution puis réponse perdue : Vérifier', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.problemeList.add(_p('p1'));
      h.discussion.lostResponse.add('proposeSolution');
      await openPath(tester, h, '/sujets/s1/problemes/p1');
      await tapText(tester, 'Proposer une solution');
      expect(find.text('Par exemple : Installer un grillage'), findsOneWidget);
      await tester.enterText(find.byType(TextField).first, 'Planter des fleurs');
      await tapText(tester, 'Proposer cette solution');
      expect(find.textContaining('Nous ne savons pas'), findsOneWidget);
      await tapText(tester, 'Vérifier');
      expect(h.discussion.solutionMap['p1'], hasLength(1));
      expect(find.text('Planter des fleurs'), findsOneWidget);
    });

    testWidgets('proposer une amélioration et répondre à une solution', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.problemeList.add(_p('p1'));
      h.discussion.solutionMap['p1'] = [_s('a')];
      await openPath(tester, h, '/sujets/s1/problemes/p1');
      await tapContaining(tester, 'Voir le détail');
      await tester.enterText(find.byType(TextField).first, 'Bonne idée');
      await tapText(tester, 'Envoyer la réponse');
      expect(find.text('Bonne idée'), findsOneWidget);
      expect(find.text('— Vous'), findsWidgets);
      await tapText(tester, 'Proposer une amélioration');
      await tester.enterText(find.byType(TextField).first, 'Avec un portillon');
      await tapText(tester, 'Publier l’amélioration');
      expect(h.discussion.solutionMap['p1']!.last.parentSolutionId, 'a');
      expect(find.text('Solutions (2)'), findsOneWidget);
    });

    testWidgets('solution retenue mise en évidence, problème clos en lecture seule', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.problemeList.add(_p('p1', status: ProblemeStatus.resolu, retained: 'a'));
      h.discussion.solutionMap['p1'] = [_s('a')];
      await openPath(tester, h, '/sujets/s1/problemes/p1');
      expect(find.text('Solution retenue'), findsOneWidget);
      expect(find.text('Résolu.'), findsOneWidget);
      expect(find.text('Proposer une solution'), findsNothing);
      expect(find.text('Est-ce un vrai problème selon vous ?'), findsNothing);
      expect(find.textContaining('Me convient (1)'), findsNothing);
    });

    testWidgets('problème d’un autre sujet : rien affiché', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.problemeList.add(_p('p9', sujet: 'autre'));
      await openPath(tester, h, '/sujets/s1/problemes/p9');
      expect(find.text('Problème introuvable'), findsOneWidget);
    });

    testWidgets('perte de connexion en lecture : contenu conservé', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.problemeList.add(_p('p1'));
      await openPath(tester, h, '/sujets/s1/problemes/p1');
      h.discussion.failures['probleme'] = const NetworkFailure();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text('Comment protéger les enfants ?'), findsOneWidget);
      expect(find.textContaining('Connexion perdue'), findsOneWidget);
    });

    testWidgets('accessibilité 200 % / 320 dp', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.discussion.problemeList.add(_p('p1', author: meId));
      h.discussion.solutionMap['p1'] = [_s('a'), _s('b', parent: 'a', author: meId)];
      await openPath(tester, h, '/sujets/s1/problemes/p1', scale: 2, size: const Size(320, 1600));
      expect(tester.takeException(), isNull);
      expect(await a11yScrollAudit(tester, steps: 10), isEmpty);
    });
  });
}
