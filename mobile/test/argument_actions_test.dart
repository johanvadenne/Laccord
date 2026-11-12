import 'dart:ui' show Tristate;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/failure.dart';

import 'support/debate_harness.dart';

void main() {
  group('réactions', () {
    testWidgets("D'accord / Pas d'accord : état annoncé, modifiable", (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Ça protège les abeilles', dAccord: 23);
      await openPath(tester, h, '/sujets/s1');
      expect(find.bySemanticsLabel(RegExp(r"D'accord, 23 personnes")), findsOneWidget);
      await tapText(tester, "D'accord (23)");
      expect(find.text("D'accord (24)"), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r"D'accord, sélectionné, 24 personnes")), findsOneWidget);
      await tapContaining(tester, 'Voir le détail');
      await tapText(tester, "Pas d'accord (0)");
      expect(find.text("D'accord (23)"), findsOneWidget);
      expect(find.text("Pas d'accord (1)"), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r"Pas d'accord, sélectionné, 1 personne")), findsOneWidget);
    });

    testWidgets('impossible sur sa propre contribution : explication en texte', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'La mienne', author: meId);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Vous ne pouvez pas réagir à votre propre contribution.'), findsOneWidget);
      await tapText(tester, "D'accord (0)");
      expect(h.debate.calls.where((c) => c == 'react'), isEmpty);
    });

    testWidgets('échec de réaction : message, compteur inchangé', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Ça protège les abeilles');
      h.debate.failures['react'] = const RejectedFailure(
        code: 'NOT_IN_DEBAT',
        message: "Le débat n'est pas ouvert.",
      );
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, "D'accord (0)");
      expect(find.text("Le débat n'est pas ouvert."), findsOneWidget);
    });
  });

  group('puces inactives annoncées comme désactivées', () {
    bool disabled(WidgetTester tester, Pattern label) {
      final node = tester.getSemantics(find.bySemanticsLabel(label));
      return node.getSemanticsData().flagsCollection.isEnabled == Tristate.isFalse;
    }

    testWidgets('sa propre contribution et projet clos', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'La mienne', author: meId);
      await openPath(tester, h, '/sujets/s1');
      expect(disabled(tester, RegExp("D'accord, 0 personne")), isTrue);
      final closed = debateHarness(debateSujet(closedAt: DateTime.utc(2026, 9, 1)));
      addTearDown(closed.dispose);
      closed.debate.seed('s1', Camp.contre, 'Autre', author: 'u2');
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, closed, '/sujets/s1');
      expect(disabled(tester, RegExp("D'accord, 0 personne")), isTrue);
    });

    testWidgets("actives quand l'action est permise", (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.contre, 'Autre', author: 'u2');
      await openPath(tester, h, '/sujets/s1');
      expect(disabled(tester, RegExp("D'accord, 0 personne")), isFalse);
    });

    testWidgets("vote d'intérêt en projet clos", (tester) async {
      final h = debateHarness(debateSujet(status: 'VOTE_INTERET', closedAt: DateTime.utc(2026, 9, 1)));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(disabled(tester, RegExp(r'^Oui')), isTrue);
    });
  });

  group('réponses', () {
    testWidgets('répondre : publiée, auteur « Vous », compteur à jour', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Ça protège les abeilles');
      await openPath(tester, h, '/sujets/s1');
      await tapContaining(tester, 'Voir le détail (0 réponse)');
      expect(find.text('Aucune réponse pour le moment.'), findsOneWidget);
      await tester.enterText(find.byType(TextField).first, 'Je suis d’accord');
      await tapText(tester, 'Envoyer la réponse');
      expect(find.text('Je suis d’accord'), findsOneWidget);
      expect(find.text('— Vous'), findsWidgets);
      expect(find.textContaining('Voir le détail (1 réponse)'), findsNothing, reason: 'déjà ouvert');
    });

    testWidgets('limite de 300 caractères et champ vide', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Ça protège les abeilles');
      await openPath(tester, h, '/sujets/s1');
      await tapContaining(tester, 'Voir le détail');
      expect(find.text('0 sur 300 caractères'), findsOneWidget);
      await tapText(tester, 'Envoyer la réponse');
      expect(find.textContaining('saisissez un texte'), findsOneWidget);
      expect(h.debate.calls.where((c) => c == 'reply'), isEmpty);
    });

    testWidgets("réponses d'un sujet anonyme : aucune identité", (tester) async {
      final h = debateHarness(debateSujet(mode: AnonymatMode.anonyme));
      addTearDown(h.dispose);
      final id = h.debate.seed('s1', Camp.pour, 'Raison', author: 'u2');
      h.debate.stored(id).replies.add(('u3', 'Une réponse', false));
      await openPath(tester, h, '/sujets/s1');
      await tapContaining(tester, 'Voir le détail (1 réponse)');
      expect(find.text('Une réponse'), findsOneWidget);
      expect(find.text('— Membre anonyme'), findsOneWidget);
      expect(find.textContaining('Chloé'), findsNothing);
    });

    testWidgets('réponse perdue : « Vérifier » évite le doublon', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final id = h.debate.seed('s1', Camp.pour, 'Raison');
      h.debate.lostResponse.add('reply');
      await openPath(tester, h, '/sujets/s1');
      await tapContaining(tester, 'Voir le détail');
      await tester.enterText(find.byType(TextField).first, 'Réponse unique');
      await tapText(tester, 'Envoyer la réponse');
      expect(find.textContaining('Nous ne savons pas'), findsOneWidget);
      await tapText(tester, 'Vérifier');
      expect(h.debate.stored(id).replies, hasLength(1));
      expect(find.textContaining('Nous ne savons pas'), findsNothing);
    });
  });

  testWidgets('échec du chargement des réponses : erreur annoncée et Réessayer', (tester) async {
    final h = debateHarness(debateSujet());
    addTearDown(h.dispose);
    final id = h.debate.seed('s1', Camp.pour, 'Raison');
    h.debate.stored(id).replies.add(('u3', 'Une réponse', false));
    await openPath(tester, h, '/sujets/s1');
    h.debate.failures['replies'] = const NetworkFailure();
    await tapContaining(tester, 'Voir le détail');
    expect(find.text('Réponses indisponibles'), findsOneWidget);
    expect(find.textContaining('Chargement des réponses'), findsNothing);
    expect(find.textContaining('Connexion impossible'), findsOneWidget);
    await tapText(tester, 'Réessayer');
    expect(find.text('Une réponse'), findsOneWidget);
    expect(find.text('Réponses indisponibles'), findsNothing);
  });

  group('« Vérifier » ne conclut qu\'avec certitude', () {
    testWidgets('texte identique déjà publié par la personne : pas de faux succès, brouillon conservé', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final id = h.debate.seed('s1', Camp.pour, 'Raison');
      h.debate.stored(id).replies.add((meId, 'Même texte', false));
      h.debate.failures['reply'] = const NetworkFailure();
      await openPath(tester, h, '/sujets/s1');
      await tapContaining(tester, 'Voir le détail');
      await tester.enterText(find.byType(TextField).first, 'Même texte');
      await tapText(tester, 'Envoyer la réponse');
      expect(find.textContaining('Nous ne savons pas'), findsOneWidget);
      await tapText(tester, 'Vérifier');
      expect(find.textContaining("n'a pas été enregistrée"), findsOneWidget);
      expect(find.text('Même texte'), findsWidgets);
      expect(h.debate.stored(id).replies, hasLength(1), reason: 'aucun renvoi automatique');
      await tapText(tester, 'Renvoyer');
      expect(h.debate.stored(id).replies, hasLength(2));
    });

    testWidgets("réponse anonyme d'un autre au même texte : impossible de confirmer, brouillon conservé", (tester) async {
      final h = debateHarness(debateSujet(mode: AnonymatMode.anonyme));
      addTearDown(h.dispose);
      final id = h.debate.seed('s1', Camp.pour, 'Raison', author: 'u2');
      h.debate.failures['reply'] = const NetworkFailure();
      await openPath(tester, h, '/sujets/s1');
      await tapContaining(tester, 'Voir le détail');
      await tester.enterText(find.byType(TextField).first, 'Texte courant');
      await tapText(tester, 'Envoyer la réponse');
      expect(find.textContaining('Nous ne savons pas'), findsOneWidget);
      // Pendant ce temps, un autre membre publie la même phrase (anonyme).
      h.debate.stored(id).replies.add(('u3', 'Texte courant', false));
      await tapText(tester, 'Vérifier');
      expect(find.text('Impossible de confirmer'), findsOneWidget);
      expect(find.text('Texte courant'), findsWidgets);
      expect(find.text('Renvoyer'), findsOneWidget);
    });

    testWidgets('raison d’être au texte identique déjà publiée : pas de faux succès', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Ça protège', author: meId);
      h.debate.failures['createArgument'] = const NetworkFailure();
      await openPath(tester, h, '/sujets/s1/raison/pour');
      await tester.enterText(find.byType(TextField).first, 'Ça protège');
      await tapText(tester, 'Donner une raison d’être pour');
      await tapText(tester, 'Vérifier');
      expect(find.textContaining("n'a pas été enregistrée"), findsOneWidget);
      expect(find.text('Renvoyer'), findsOneWidget);
    });

    testWidgets('base de comparaison illisible avant l’envoi : jamais de succès présumé', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final id = h.debate.seed('s1', Camp.pour, 'Raison');
      h.debate.lostResponse.add('reply');
      await openPath(tester, h, '/sujets/s1');
      await tapContaining(tester, 'Voir le détail');
      h.debate.failures['replies'] = const NetworkFailure();
      await tester.enterText(find.byType(TextField).first, 'Perdue');
      await tapText(tester, 'Envoyer la réponse');
      await tapText(tester, 'Vérifier');
      expect(find.text('Impossible de confirmer'), findsOneWidget);
      expect(h.debate.stored(id).replies, hasLength(1));
    });
  });

  group("actions de l'auteur", () {
    testWidgets('modifier tant que non verrouillée', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final id = h.debate.seed('s1', Camp.pour, 'Avant', author: meId);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Préciser'), findsNothing);
      await tapText(tester, 'Modifier');
      await tester.enterText(find.byType(TextField).first, 'Après');
      await tapText(tester, 'Enregistrer la modification');
      expect(h.debate.stored(id).text, 'Après');
      expect(find.text('Après'), findsOneWidget);
    });

    testWidgets('verrouillée : Préciser publie une nouvelle contribution liée', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final id = h.debate.seed('s1', Camp.pour, 'Ancienne', author: meId, dAccord: 2);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Modifier'), findsNothing);
      await tapText(tester, 'Préciser');
      await tester.enterText(find.byType(TextField).first, 'Version précisée');
      await tapText(tester, 'Publier la précision');
      expect(h.debate.stored(id).precisedBy, isNotNull);
      expect(find.text('Version précisée'), findsOneWidget);
      expect(find.text("Précision d'une contribution précédente."), findsOneWidget);
      expect(find.text('Voir la nouvelle version'), findsOneWidget);
    });

    testWidgets('retirer : confirmation, puis disparition ou « retiré par son auteur »', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Sans réaction', author: meId);
      h.debate.seed('s1', Camp.contre, 'Avec réaction', author: meId, pasDAccord: 1);
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Retirer');
      expect(find.text('Retirer cette contribution ?'), findsOneWidget);
      await tapText(tester, 'Annuler');
      expect(h.debate.calls.where((c) => c == 'withdraw'), isEmpty);
      await tapText(tester, 'Retirer');
      await tester.tap(find.text('Retirer').last);
      await tester.pumpAndSettle();
      expect(find.text('Sans réaction'), findsNothing);
      await tapText(tester, 'Retirer');
      await tester.tap(find.text('Retirer').last);
      await tester.pumpAndSettle();
      expect(find.text('Retiré par son auteur'), findsOneWidget);
    });

    testWidgets("jamais de modification d'une contribution d'autrui", (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'D’un autre', author: 'u2');
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Modifier'), findsNothing);
      expect(find.text('Retirer'), findsNothing);
      expect(find.text('Signaler'), findsOneWidget);
    });
  });

  group('signalement', () {
    testWidgets('motif obligatoire, confirmation annoncée', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Contenu litigieux', author: 'u2');
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Signaler');
      for (final m in ['Propos insultants', 'Hors sujet', 'Information fausse', 'Données personnelles', 'Autre']) {
        expect(find.text(m), findsOneWidget);
      }
      await tapText(tester, 'Envoyer le signalement');
      expect(find.text('Choisissez un motif (obligatoire).'), findsOneWidget);
      expect(h.debate.calls.where((c) => c.startsWith('report')), isEmpty);
      await tapText(tester, 'Hors sujet');
      expect(find.bySemanticsLabel(RegExp('Hors sujet, sélectionné')), findsOneWidget);
      await tapText(tester, 'Envoyer le signalement');
      expect(find.text('Signalement enregistré. Un modérateur va l’examiner.'), findsOneWidget);
      expect(h.debate.calls, contains('report:HORS_SUJET'));
    });
  });

  group('lecture seule', () {
    testWidgets('projet clos : aucune action d’écriture', (tester) async {
      final h = debateHarness(debateSujet(closedAt: DateTime.utc(2026, 9, 1)));
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'La mienne', author: meId);
      h.debate.seed('s1', Camp.contre, 'Autre', author: 'u2');
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Modifier'), findsNothing);
      expect(find.text('Retirer'), findsNothing);
      await tapContaining(tester, 'Voir le détail');
      expect(find.text('Envoyer la réponse'), findsNothing);
    });
  });
}

const String meId = 'me';
