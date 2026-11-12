import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/presentation/router.dart';

import 'support/debate_harness.dart';

Future<void> _openForm(WidgetTester tester, {String side = 'pour'}) async {
  await tapText(tester, 'Participer');
  expect(find.text('Que voulez-vous faire ?'), findsOneWidget);
  await tapText(tester, 'Donner une raison d’être $side');
}

Future<void> _type(WidgetTester tester, String text, {int field = 0}) async {
  await tester.enterText(find.byType(TextField).at(field), text);
  await tester.pump();
}

void main() {
  group('feuille Participer', () {
    testWidgets('vocabulaire R-670, jamais « Argument » ni « Dilemme »', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Participer');
      for (final label in [
        'Donner une raison d’être pour',
        'Donner une raison d’être contre',
        'Poser une question',
        'Signaler un problème à résoudre',
      ]) {
        expect(find.text(label), findsOneWidget);
      }
      expect(find.textContaining('Argument'), findsNothing);
      expect(find.textContaining('Dilemme'), findsNothing);
    });
  });

  group('donner une raison d’être selon le mode d’anonymat', () {
    testWidgets('Nominatif : rien de plus, estAnonyme jamais envoyé', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      expect(find.byType(Checkbox), findsNothing);
      expect(find.textContaining('mode Anonyme'), findsNothing);
      expect(find.text('Par exemple : Ça protège les abeilles'), findsOneWidget);
      await _type(tester, 'Ça protège les abeilles');
      await tapText(tester, 'Donner une raison d’être pour');
      expect(h.debate.createBodies.single.containsKey('estAnonyme'), isFalse);
      expect(find.text('Ça protège les abeilles'), findsOneWidget);
      expect(find.text('— Vous'), findsOneWidget);
      expect(find.text('Contribution mise en évidence'), findsOneWidget);
    });

    testWidgets('Anonyme : texte « publiée sous Membre N », pas de choix', (tester) async {
      final h = debateHarness(debateSujet(mode: AnonymatMode.anonyme));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester, side: 'contre');
      expect(find.textContaining('publiée sous « Membre N », jamais sous votre nom'), findsOneWidget);
      expect(find.byType(Checkbox), findsNothing);
      await _type(tester, 'Risque pour les enfants');
      await tapText(tester, 'Donner une raison d’être contre');
      expect(h.debate.createBodies.single.containsKey('estAnonyme'), isFalse);
      expect(find.text('— Vous (Membre 1) (contribution anonyme)'), findsOneWidget);
    });

    testWidgets('Mixte : case décochée par défaut, estAnonyme = false puis true', (tester) async {
      final h = debateHarness(debateSujet(mode: AnonymatMode.mixte));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      final box = find.byType(Checkbox);
      expect(box, findsOneWidget);
      expect(tester.widget<Checkbox>(box).value, isFalse);
      expect(find.textContaining('Publier anonymement'), findsOneWidget);
      await _type(tester, 'Première');
      await tapText(tester, 'Donner une raison d’être pour');
      expect(h.debate.createBodies.last['estAnonyme'], isFalse);
      expect(find.text('— Vous'), findsOneWidget);

      await _openForm(tester);
      await tester.tap(find.byType(Checkbox));
      await tester.pump();
      await _type(tester, 'Seconde');
      await tapText(tester, 'Donner une raison d’être pour');
      expect(h.debate.createBodies.last['estAnonyme'], isTrue);
      expect(find.text('— Vous (Membre 1) (contribution anonyme)'), findsOneWidget);
    });

    testWidgets('mode hérité du groupe', (tester) async {
      final h = debateHarness(debateSujet(), groupMode: AnonymatMode.mixte);
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      expect(find.byType(Checkbox), findsOneWidget);
    });
  });

  group('mode d’anonymat inconnu : jamais supposé nominatif', () {
    testWidgets('lecture des groupes en échec : envoi suspendu, brouillon conservé, Réessayer', (tester) async {
      final h = debateHarness(debateSujet(), groupMode: AnonymatMode.mixte);
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      h.groups.groupsFailure = const ServerFailure();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      await _openForm(tester);
      expect(find.text('Mode d’anonymat à vérifier'), findsOneWidget);
      await _type(tester, 'Mon brouillon');
      expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed, isNull);
      expect(h.debate.createBodies, isEmpty);
      // Le groupe redevient lisible : le mode Mixte (case anonyme) est connu.
      h.groups.groupsFailure = null;
      await tapText(tester, 'Réessayer');
      expect(find.text('Mode d’anonymat à vérifier'), findsNothing);
      expect(find.byType(Checkbox), findsOneWidget);
      expect(find.text('Mon brouillon'), findsOneWidget);
    });

    testWidgets('groupe introuvable dans la liste : même blocage', (tester) async {
      final h = debateHarness(debateSujet(), groupMode: AnonymatMode.mixte);
      addTearDown(h.dispose);
      h.groups.groups = const [];
      await openPath(tester, h, '/sujets/s1/raison/pour');
      expect(find.text('Mode d’anonymat à vérifier'), findsOneWidget);
      expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed, isNull);
    });

    testWidgets('le mode propre au sujet suffit, même si le groupe est illisible', (tester) async {
      final h = debateHarness(debateSujet(mode: AnonymatMode.anonyme));
      addTearDown(h.dispose);
      h.groups.groupsFailure = const ServerFailure();
      await openPath(tester, h, '/sujets/s1/raison/pour');
      expect(find.text('Mode d’anonymat à vérifier'), findsNothing);
      expect(find.textContaining('mode Anonyme'), findsOneWidget);
    });
  });

  group('saisie', () {
    testWidgets('champ vide : erreur « (obligatoire) », focus sur le champ, aucun envoi', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      expect(find.textContaining('(obligatoire)'), findsWidgets);
      await tapText(tester, 'Donner une raison d’être pour');
      expect(find.textContaining('saisissez un texte'), findsOneWidget);
      expect(h.debate.createBodies, isEmpty);
      final field = tester.widget<TextField>(find.byType(TextField).first);
      expect(field.focusNode?.hasFocus, isTrue);
    });

    testWidgets('compteur de caractères et limite de 200', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      expect(find.text('0 sur 200 caractères'), findsOneWidget);
      await _type(tester, 'a' * 250);
      expect(find.text('200 sur 200 caractères'), findsOneWidget);
    });

    testWidgets('erreur de champ renvoyée par le serveur relayée', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.failures['createArgument'] = const RejectedFailure(
        code: 'INVALID_INPUT',
        message: 'Le texte contient une adresse.',
        fieldErrors: {'text': 'Le texte contient une adresse.'},
      );
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      await _type(tester, 'voir x@y.fr');
      await tapText(tester, 'Donner une raison d’être pour');
      expect(find.text('Le texte contient une adresse.'), findsWidgets);
    });
  });

  group('jamais de doublon silencieux', () {
    testWidgets('double appui : une seule publication', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final gate = Completer<void>();
      h.debate.gates['createArgument'] = gate;
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      await _type(tester, 'Une seule fois');
      await tester.tap(find.byType(FilledButton));
      await tester.pump();
      expect(find.text('Envoi en cours…'), findsWidgets);
      // Le bouton est désactivé : un second appui ne fait rien.
      await tester.tap(find.byType(FilledButton), warnIfMissed: false);
      await tester.pump();
      gate.complete();
      await tester.pumpAndSettle();
      expect(h.debate.createBodies, hasLength(1));
    });

    testWidgets('retour arrière pendant l’envoi : aucun état fantôme ni exception', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final gate = Completer<void>();
      h.debate.gates['createArgument'] = gate;
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      await _type(tester, 'Départ avant la réponse');
      await tester.tap(find.byType(FilledButton));
      await tester.pump();
      h.container.read(routerProvider).go('/');
      await tester.pumpAndSettle();
      gate.complete();
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Départ avant la réponse'), findsNothing);
    });

    testWidgets('nouvelle contribution hors des trois affichées : chargée et mise en évidence', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      for (var i = 1; i <= 4; i++) {
        h.debate.seed('s1', Camp.pour, 'Soutenue $i', dAccord: 10 + i);
      }
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Voir l’autre raison d’être pour'), findsOneWidget);
      await _openForm(tester);
      await _type(tester, 'Toute nouvelle');
      await tapText(tester, 'Donner une raison d’être pour');
      expect(find.text('Toute nouvelle'), findsOneWidget);
      expect(find.text('Contribution mise en évidence'), findsOneWidget);
    });

    testWidgets('réponse perdue : « Vérifier » retrouve la contribution, brouillon vidé', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.lostResponse.add('createArgument');
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      await _type(tester, 'Publiée mais réponse perdue');
      await tapText(tester, 'Donner une raison d’être pour');
      expect(find.textContaining('Nous ne savons pas si votre contribution a été enregistrée'), findsOneWidget);
      expect(h.debate.createBodies, hasLength(1), reason: 'aucun renvoi automatique');
      await tapText(tester, 'Vérifier');
      expect(h.debate.createBodies, hasLength(1));
      // Retour à la page : la contribution est là, une seule fois.
      expect(find.text('Publiée mais réponse perdue'), findsOneWidget);
      expect(h.debate.storedFor('s1'), hasLength(1));
    });

    testWidgets('rien enregistré : brouillon conservé et « Renvoyer »', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.failures['createArgument'] = const NetworkFailure();
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      await _type(tester, 'Pas partie');
      await tapText(tester, 'Donner une raison d’être pour');
      expect(find.textContaining('Nous ne savons pas'), findsOneWidget);
      await tapText(tester, 'Vérifier');
      expect(find.textContaining("n'a pas été enregistrée"), findsOneWidget);
      expect(find.text('Pas partie'), findsOneWidget, reason: 'texte conservé');
      await tapText(tester, 'Renvoyer');
      expect(h.debate.storedFor('s1'), hasLength(1));
      expect(find.text('— Vous'), findsOneWidget);
    });

    testWidgets('étape terminée en cours de saisie : brouillon conservé, page rafraîchie', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.failures['createArgument'] = const RejectedFailure(
        code: 'NOT_IN_DEBAT',
        message: "Le débat n'est pas ouvert.",
      );
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      await _type(tester, 'Trop tard');
      // Le sujet passe en relecture côté serveur.
      h.groups.sujetById = {'s1': debateSujet(status: 'RELECTURE')};
      await tapText(tester, 'Donner une raison d’être pour');
      expect(find.text("Le débat n'est pas ouvert."), findsWidgets);
      expect(find.text('Trop tard'), findsOneWidget);
    });

    testWidgets('restriction de participation : message de l’API', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.failures['createArgument'] = const ForbiddenFailure(
        code: 'RESTRICTED',
        apiMessage: 'Vous ne pouvez plus publier de contribution sur ce sujet (restriction en cours).',
      );
      await openPath(tester, h, '/sujets/s1');
      await _openForm(tester);
      await _type(tester, 'Essai');
      await tapText(tester, 'Donner une raison d’être pour');
      expect(find.textContaining('restriction en cours'), findsOneWidget);
    });
  });

  testWidgets('formulaire lisible à 200 % sur 320 dp (cibles, libellés)', (tester) async {
    final h = debateHarness(debateSujet(mode: AnonymatMode.mixte));
    addTearDown(h.dispose);
    await openPath(tester, h, '/sujets/s1/raison/pour', scale: 2, size: const Size(320, 1400));
    expect(tester.takeException(), isNull);
    expect(await a11yScrollAudit(tester, steps: 6), isEmpty);
  });
}
