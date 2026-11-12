import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/choix_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/presentation/debate/debate_widgets.dart';

import 'support/debate_fakes.dart';
import 'support/debate_harness.dart';
import 'support/fakes.dart';

Choix _c(
  String id, {
  ChoixStatus status = ChoixStatus.discussion,
  String author = 'u2',
  String? retained,
  String sujet = 's1',
}) =>
    Choix(
      id: id,
      sujetId: sujet,
      authorUserId: author,
      title: 'Près du lac ou près de l’école ?',
      detail: 'Pour installer la zone',
      status: status,
      voteDebutAt: DateTime.utc(2026, 10, 18, 10),
      voteDeadlineAt: DateTime.utc(2026, 10, 25, 10),
      retainedOptionId: retained,
    );

TestHarness _withChoix(Choix c, {int options = 2}) {
  final h = debateHarness(debateSujet());
  h.choix.choixList.add(c);
  h.choix.optionMap[c.id] = [
    for (var i = 0; i < options; i++) ChoixOption(id: 'o$i', label: 'Option ${String.fromCharCode(65 + i)}', ordre: i),
  ];
  return h;
}

Future<void> tapBox(WidgetTester tester, String label) async {
  final finder = find.widgetWithText(LabeledCheckbox, label);
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('liste sur la page du sujet : statuts en texte', (tester) async {
    final h = _withChoix(_c('c1'));
    addTearDown(h.dispose);
    h.choix.choixList.add(_c('c2', status: ChoixStatus.vote));
    await openPath(tester, h, '/sujets/s1');
    expect(find.text('Choix à faire (2)'), findsOneWidget);
    expect(find.text('Discussion'), findsOneWidget);
    expect(find.text('Vote en cours'), findsOneWidget);
  });

  group('proposer un choix', () {
    testWidgets('2 à 4 options, validation, publication', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Participer');
      await tapText(tester, 'Proposer un choix à faire');
      expect(find.text('0 sur 100 caractères'), findsNWidgets(4));
      await tapText(tester, 'Proposer ce choix à faire');
      expect(find.textContaining('saisissez un texte'), findsWidgets);
      expect(h.choix.choixList, isEmpty);
      await tester.enterText(find.byType(TextField).at(0), 'Où installer la zone ?');
      await tester.enterText(find.byType(TextField).at(2), 'Au lac');
      await tapText(tester, 'Proposer ce choix à faire');
      expect(find.textContaining('saisissez un texte'), findsWidgets, reason: 'option 2 manquante');
      await tester.enterText(find.byType(TextField).at(3), 'À l’école');
      await tapText(tester, 'Proposer ce choix à faire');
      expect(h.choix.choixList.single.title, 'Où installer la zone ?');
      expect(h.choix.optionMap.values.single.map((o) => o.label), ['Au lac', 'À l’école']);
    });

    testWidgets('réponse perdue : Vérifier évite le doublon', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.choix.lostResponse.add('create');
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Participer');
      await tapText(tester, 'Proposer un choix à faire');
      await tester.enterText(find.byType(TextField).at(0), 'Où installer la zone ?');
      await tester.enterText(find.byType(TextField).at(2), 'Au lac');
      await tester.enterText(find.byType(TextField).at(3), 'À l’école');
      await tapText(tester, 'Proposer ce choix à faire');
      expect(find.textContaining('Nous ne savons pas'), findsOneWidget);
      await tapText(tester, 'Vérifier');
      expect(h.choix.choixList, hasLength(1));
      expect(find.text('Choix à faire (1)'), findsOneWidget);
    });
  });

  group('écran d’un choix', () {
    testWidgets('avantages et inconvénients : réaction, ajout, avis rapide', (tester) async {
      final h = _withChoix(_c('c1'));
      addTearDown(h.dispose);
      h.choix.seedItem('o0', ChoixItemType.avantage, 'Proche des maisons');
      await openPath(tester, h, '/sujets/s1/choix/c1');
      expect(find.text('Proche des maisons'), findsOneWidget);
      expect(find.text('— Béatrice'), findsOneWidget);
      await tapText(tester, "D'accord (0)");
      expect(find.text("D'accord (1)"), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r"D'accord, sélectionné, 1 personne")), findsOneWidget);

      await tester.enterText(find.byType(TextField).first, 'Facile d’accès');
      await tapText(tester, 'Ajouter cet avantage');
      expect(find.text('Facile d’accès'), findsOneWidget);

      expect(find.text('Donnez votre avis pour voir la répartition du groupe.'), findsOneWidget);
      await tapChip(tester, 'Option A');
      expect(find.textContaining('Option A : 2 · Option B : 1 · Je ne sais pas : 1'), findsOneWidget);
    });

    testWidgets('avis sans répartition de l’API : jamais déduite', (tester) async {
      final h = _withChoix(_c('c1'));
      addTearDown(h.dispose);
      h.choix.showAvisBreakdown = false;
      await openPath(tester, h, '/sujets/s1/choix/c1');
      await tapChip(tester, 'Je ne sais pas');
      expect(find.textContaining('Option A :'), findsNothing);
    });

    testWidgets('vote simple (2 options) : une option, « Les deux », « Aucune »', (tester) async {
      final h = _withChoix(_c('c1', status: ChoixStatus.vote));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/choix/c1');
      expect(find.text('3 personnes ont déjà voté. Votre vote reste modifiable jusqu’à l’échéance.'), findsOneWidget);
      expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed, isNull);
      await tapChip(tester, 'Option B', last: true);
      await tapText(tester, 'Enregistrer mon vote');
      expect(h.choix.castVotes.last.optionIds, ['o1']);
      expect(find.text('Votre vote est enregistré. Vous pouvez le modifier jusqu’à l’échéance.'), findsOneWidget);
      await tapChip(tester, 'Les deux me conviennent', last: true);
      await tapText(tester, 'Enregistrer mon vote');
      expect(h.choix.castVotes.last.lesDeuxConvient, isTrue);
      expect(h.choix.castVotes.last.optionIds, isEmpty);
      await tapChip(tester, 'Aucune ne me convient', last: true);
      await tapText(tester, 'Enregistrer mon vote');
      expect(h.choix.castVotes.last.aucuneConvient, isTrue);
      expect(h.choix.castVotes, hasLength(3));
    });

    testWidgets('vote par approbation (3 options) : cases, exclusivité de « Aucune »', (tester) async {
      final h = _withChoix(_c('c1', status: ChoixStatus.vote), options: 3);
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/choix/c1');
      expect(find.text('Les deux me conviennent'), findsNothing);
      expect(find.byType(Checkbox), findsNWidgets(4));
      await tapBox(tester, 'Option A');
      await tapBox(tester, 'Option C');
      await tapText(tester, 'Enregistrer mon vote');
      expect(h.choix.castVotes.last.optionIds, unorderedEquals(['o0', 'o2']));
      await tapBox(tester, 'Aucune ne me convient');
      await tapText(tester, 'Enregistrer mon vote');
      expect(h.choix.castVotes.last.aucuneConvient, isTrue);
      expect(h.choix.castVotes.last.optionIds, isEmpty);
      expect(h.choix.castVotes, hasLength(2));
    });

    testWidgets('course : une lecture lente lancée avant le vote n’écrase pas le vote enregistré', (tester) async {
      final h = _withChoix(_c('c1', status: ChoixStatus.vote));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/choix/c1');
      final gate = Completer<void>();
      h.choix.gates['results'] = gate;
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pump(const Duration(milliseconds: 50));
      await tapChip(tester, 'Option A', last: true);
      await tester.tap(find.text('Enregistrer mon vote'));
      await tester.pump(const Duration(milliseconds: 50));
      expect(h.choix.castVotes, hasLength(1));
      // La lecture périmée (sans vote) se termine APRÈS le vote.
      gate.complete();
      await tester.pumpAndSettle();
      expect(find.text('4 personnes ont déjà voté. Votre vote reste modifiable jusqu’à l’échéance.'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Option A, sélectionné')), findsWidgets);
    });

    testWidgets('résultats cachés tant que revealed est faux : aucune répartition', (tester) async {
      final h = _withChoix(_c('c1', status: ChoixStatus.vote));
      addTearDown(h.dispose);
      h.choix.finalTally = const ChoixTally(perOption: {'o0': 5, 'o1': 4}, aucuneConvient: 1);
      await openPath(tester, h, '/sujets/s1/choix/c1');
      expect(find.textContaining('voix'), findsNothing);
      expect(find.text('Résultats'), findsNothing);
    });

    testWidgets('résultats révélés : option retenue et voix', (tester) async {
      final h = _withChoix(_c('c1', status: ChoixStatus.optionRetenue, retained: 'o0'));
      addTearDown(h.dispose);
      h.choix
        ..revealed = true
        ..finalTally = const ChoixTally(perOption: {'o0': 5, 'o1': 4}, aucuneConvient: 1, lesDeuxConvient: 2);
      await openPath(tester, h, '/sujets/s1/choix/c1');
      expect(find.text('Option retenue.'), findsOneWidget);
      expect(find.text('Option A (option retenue) : 5 voix'), findsOneWidget);
      expect(find.text('Option B : 4 voix'), findsOneWidget);
      expect(find.text('Les deux conviennent : 2'), findsOneWidget);
      expect(find.text('Aucune ne convient : 1'), findsOneWidget);
      expect(find.text('Enregistrer mon vote'), findsNothing);
      expect(find.textContaining('lecture seule'), findsWidgets);
    });

    testWidgets('non déterminé : égalité dite', (tester) async {
      final h = _withChoix(_c('c1', status: ChoixStatus.nonDetermine));
      addTearDown(h.dispose);
      h.choix
        ..revealed = true
        ..finalTally = const ChoixTally(perOption: {'o0': 3, 'o1': 3}, aucuneConvient: 0);
      await openPath(tester, h, '/sujets/s1/choix/c1');
      expect(find.text('Non déterminé (égalité).'), findsOneWidget);
      expect(find.text('Égalité entre options : aucune n’a été retenue.'), findsOneWidget);
    });

    testWidgets('ajouter une option : auteur seulement', (tester) async {
      final other = _withChoix(_c('c1'));
      addTearDown(other.dispose);
      await openPath(tester, other, '/sujets/s1/choix/c1');
      expect(find.text('Ajouter une option (obligatoire)'), findsNothing);

      final h = _withChoix(_c('c1', author: meId));
      addTearDown(h.dispose);
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, h, '/sujets/s1/choix/c1');
      await tester.enterText(find.byType(TextField).last, 'Au centre');
      await tapText(tester, 'Ajouter cette option');
      expect(h.choix.optionMap['c1']!.map((o) => o.label), contains('Au centre'));
    });

    testWidgets('projet clos et choix d’un autre sujet', (tester) async {
      final closed = debateHarness(debateSujet(closedAt: DateTime.utc(2026, 9, 1)));
      addTearDown(closed.dispose);
      closed.choix.choixList.add(_c('c1', status: ChoixStatus.vote));
      closed.choix.optionMap['c1'] = const [
        ChoixOption(id: 'o0', label: 'Option A', ordre: 0),
        ChoixOption(id: 'o1', label: 'Option B', ordre: 1),
      ];
      await openPath(tester, closed, '/sujets/s1/choix/c1');
      expect(find.text('Enregistrer mon vote'), findsNothing);
      expect(find.textContaining('Ce projet est clos'), findsOneWidget);

      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.choix.choixList.add(_c('c9', sujet: 'autre'));
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, h, '/sujets/s1/choix/c9');
      expect(find.text('Choix introuvable'), findsOneWidget);
    });

    testWidgets('échec réseau du vote : rien de simulé', (tester) async {
      final h = _withChoix(_c('c1', status: ChoixStatus.vote));
      addTearDown(h.dispose);
      h.choix.failures['vote'] = const NetworkFailure();
      await openPath(tester, h, '/sujets/s1/choix/c1');
      await tapChip(tester, 'Option A', last: true);
      await tapText(tester, 'Enregistrer mon vote');
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      expect(find.textContaining('Votre vote est enregistré'), findsNothing);
      expect(h.choix.castVotes, isEmpty);
    });

    testWidgets('accessibilité 200 % / 320 dp', (tester) async {
      final h = _withChoix(_c('c1', status: ChoixStatus.vote), options: 3);
      addTearDown(h.dispose);
      h.choix.seedItem('o0', ChoixItemType.avantage, 'Proche des maisons et très pratique pour tout le monde');
      await openPath(tester, h, '/sujets/s1/choix/c1', scale: 2, size: const Size(320, 1800));
      expect(tester.takeException(), isNull);
      expect(await a11yScrollAudit(tester, steps: 12), isEmpty);
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, h, '/sujets/s1/choix-nouveau', scale: 2, size: const Size(320, 1800));
      expect(tester.takeException(), isNull);
      expect(await a11yScrollAudit(tester, steps: 8), isEmpty);
    });
  });
}
