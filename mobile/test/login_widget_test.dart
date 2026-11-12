import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/presentation/providers.dart';
import 'package:laccord_mobile/presentation/session_controller.dart';

import 'support/fakes.dart';

Future<void> _goToCodeStep(WidgetTester tester) async {
  await tester.enterText(find.byType(TextField).first, 'camille@exemple.fr');
  await tester.ensureVisible(find.text('Recevoir le code'));
  await tester.tap(find.text('Recevoir le code'));
  await tester.pumpAndSettle();
}

void main() {
  noticeTests();
  testWidgets('démarre sur la connexion sans session', (tester) async {
    final h = TestHarness();
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    expect(find.text('Connexion'), findsOneWidget);
    expect(find.text('Adresse e-mail'), findsOneWidget);
  });

  testWidgets('succès : e-mail, code, accueil (utilisateur existant)', (tester) async {
    final h = TestHarness();
    addTearDown(h.dispose);
    h.groups.groups = const [];
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();

    await _goToCodeStep(tester);
    expect(h.auth.requestedEmails, ['camille@exemple.fr']);
    expect(find.text('Code à 6 chiffres'), findsOneWidget);

    await tester.enterText(find.byType(TextField).last, '123456');
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();

    expect(h.container.read(sessionProvider).status, SessionStatus.authenticated);
    expect(find.text('Mes groupes'), findsOneWidget);
  });

  testWidgets('nouvel utilisateur : écran de profil puis accueil', (tester) async {
    final h = TestHarness(auth: FakeAuthRepository(newUser: true));
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await _goToCodeStep(tester);
    await tester.enterText(find.byType(TextField).last, '123456');
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();

    expect(find.text('Bienvenue'), findsOneWidget);
    expect(await h.storage.readProfilePending(), isTrue);

    await tester.enterText(find.byType(TextField), 'Camille');
    await tester.tap(find.text('Enregistrer et continuer'));
    await tester.pumpAndSettle();

    expect(h.auth.profileName, 'Camille');
    expect(find.text('Mes groupes'), findsOneWidget);
    expect(await h.storage.readProfilePending(), isFalse);
  });

  testWidgets('code erroné : message annoncé dans une région vivante, champ vidé', (tester) async {
    final h = TestHarness();
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await _goToCodeStep(tester);

    await tester.enterText(find.byType(TextField).last, '000000');
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();

    expect(find.text('Code incorrect ou expiré.'), findsOneWidget);
    expect(h.container.read(sessionProvider).status, SessionStatus.unauthenticated);
    expect(
      find.ancestor(
        of: find.text('Code incorrect ou expiré.'),
        matching: find.byWidgetPredicate(
          (w) => w is Semantics && w.properties.liveRegion == true,
        ),
      ),
      findsWidgets,
    );
    final field = tester.widget<TextField>(find.byType(TextField).last);
    expect(field.controller!.text, isEmpty);
  });

  testWidgets('code mal formé : validation locale sans appel', (tester) async {
    final h = TestHarness();
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await _goToCodeStep(tester);
    await tester.enterText(find.byType(TextField).last, '12');
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();
    expect(find.text('Le code comporte exactement 6 chiffres.'), findsOneWidget);
  });

  testWidgets('champ code : clavier numérique, autofill, 6 chiffres', (tester) async {
    final h = TestHarness();
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await _goToCodeStep(tester);
    final field = tester.widget<TextField>(find.byType(TextField).last);
    expect(field.keyboardType, TextInputType.number);
    expect(field.autofillHints, contains('oneTimeCode'));
    await tester.enterText(find.byType(TextField).last, '12ab3456789');
    expect(tester.widget<TextField>(find.byType(TextField).last).controller!.text, '123456');
  });

  testWidgets('erreur réseau : message clair en français', (tester) async {
    final h = TestHarness();
    addTearDown(h.dispose);
    h.auth.requestFailure = const NetworkFailure();
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, 'camille@exemple.fr');
    await tester.tap(find.text('Recevoir le code'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Connexion impossible'), findsOneWidget);
    // On reste à l'étape e-mail et on peut réessayer.
    expect(find.text('Recevoir le code'), findsOneWidget);
  });

  testWidgets('e-mail invalide : message sans appel réseau', (tester) async {
    final h = TestHarness();
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, 'pas-un-email');
    await tester.tap(find.text('Recevoir le code'));
    await tester.pumpAndSettle();
    expect(find.textContaining('adresse e-mail valide'), findsOneWidget);
    expect(h.auth.requestedEmails, isEmpty);
  });

  testWidgets('lisible à 200 % sans débordement', (tester) async {
    tester.view.physicalSize = const Size(360 * 3, 640 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final h = TestHarness();
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app(textScale: 2));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await _goToCodeStep(tester);
    await tester.enterText(find.byType(TextField).last, '000000');
    await tester.ensureVisible(find.text('Se connecter'));
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}

void noticeTests() {
  group('bandeau « session expirée »', () {
    Future<TestHarness> expired(WidgetTester tester) async {
      final h = TestHarness(storage: signedInStorage());
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await h.container.read(sessionProvider.notifier).expire('cookie-de-test');
      await tester.pumpAndSettle();
      return h;
    }

    testWidgets('affiché après expiration, effacé dès que l\'utilisateur saisit', (tester) async {
      await expired(tester);
      expect(find.text('Votre session a expiré. Reconnectez-vous.'), findsOneWidget);

      await tester.enterText(find.byType(TextField).first, 'c');
      await tester.pump();

      expect(find.text('Votre session a expiré. Reconnectez-vous.'), findsNothing);
    });

    testWidgets('effacé aussi une fois le code demandé', (tester) async {
      final h = await expired(tester);
      expect(h.container.read(sessionProvider).notice, isNotNull);
      await _goToCodeStep(tester);
      expect(h.container.read(sessionProvider).notice, isNull);
      expect(find.text('Votre session a expiré. Reconnectez-vous.'), findsNothing);
    });
  });
}
