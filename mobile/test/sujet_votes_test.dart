import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/failure.dart';

import 'support/debate_harness.dart';

void main() {
  group("vote d'intérêt", () {
    testWidgets('Oui / Non modifiable, état annoncé, répartition masquée par défaut', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_INTERET'));
      addTearDown(h.dispose);
      h.debate.interestOthers.addAll({'oui': 4, 'non': 2});
      await openPath(tester, h, '/sujets/s1');
      expect(find.text("Ce sujet mérite-t-il d'être débattu ?"), findsOneWidget);
      expect(find.text('6 personnes ont déjà répondu.'), findsOneWidget);
      expect(find.textContaining('reste cachée'), findsOneWidget);
      expect(find.textContaining('Répartition :'), findsNothing);

      await tapText(tester, 'Oui');
      expect(h.debate.calls.where((c) => c == 'voteInterest'), hasLength(1));
      expect(find.text('7 personnes ont déjà répondu.'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Oui, votre réponse actuelle, sélectionné')), findsOneWidget);

      await tapText(tester, 'Non');
      expect(find.bySemanticsLabel(RegExp('Non, votre réponse actuelle, sélectionné')), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Oui, votre réponse actuelle')), findsNothing);
    });

    testWidgets("répartition affichée seulement si l'API la renvoie", (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_INTERET'));
      addTearDown(h.dispose);
      h.debate.showInterestBreakdown = true;
      h.debate.interestOthers.addAll({'oui': 4, 'non': 2});
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Répartition : 4 Oui · 2 Non.'), findsOneWidget);
    });

    testWidgets('échec : message, valeur du serveur inchangée à l\'écran', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_INTERET'));
      addTearDown(h.dispose);
      h.debate.failures['voteInterest'] = const NetworkFailure();
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Oui');
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('votre réponse actuelle')), findsNothing);
      // L'utilisateur peut renvoyer : idempotent.
      await tapText(tester, 'Oui');
      expect(find.bySemanticsLabel(RegExp('Oui, votre réponse actuelle, sélectionné')), findsOneWidget);
    });

    testWidgets('sujet « pas retenu » : résultat si fourni', (tester) async {
      final h = debateHarness(debateSujet(status: 'PAS_RETENU'));
      addTearDown(h.dispose);
      h.debate.showInterestBreakdown = true;
      h.debate.interestOthers.addAll({'oui': 1, 'non': 9});
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Résultat : 1 Oui · 9 Non · 10 votants.'), findsOneWidget);
    });

    testWidgets('pas de vote en projet clos', (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_INTERET', closedAt: DateTime.utc(2026, 9, 1)));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Oui');
      expect(h.debate.calls.where((c) => c == 'voteInterest'), isEmpty);
    });
  });

  group('avis général', () {
    testWidgets('répartition seulement après avoir donné le sien', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Donnez votre avis pour voir la répartition des avis du groupe.'), findsOneWidget);
      expect(find.textContaining('Répartition :'), findsNothing);
      await tapText(tester, 'Pour');
      expect(find.text('Répartition : 4 Pour · 2 Contre · 1 Sans avis.'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Pour, sélectionné')), findsWidgets);
      await tapText(tester, 'Sans avis');
      expect(find.text('Répartition : 3 Pour · 2 Contre · 2 Sans avis.'), findsOneWidget);
    });

    testWidgets("répartition non fournie par l'API : jamais déduite", (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.showAvisBreakdown = false;
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Contre');
      expect(find.textContaining('Répartition :'), findsNothing);
    });
  });
}
