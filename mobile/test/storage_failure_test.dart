import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_repositories.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/presentation/providers.dart';
import 'package:laccord_mobile/presentation/session_controller.dart';

import 'support/fakes.dart';
import 'support/memory_session_storage.dart';

const _storageMessage = "Impossible d'enregistrer la session sur cet appareil.";

Future<void> _submitCode(WidgetTester tester) async {
  await tester.enterText(find.byType(TextField).first, 'camille@exemple.fr');
  await tester.tap(find.text('Recevoir le code'));
  await tester.pumpAndSettle();
  await tester.enterText(find.byType(TextField).last, '123456');
  await tester.tap(find.text('Se connecter'));
  await tester.pumpAndSettle();
}

void main() {
  test('StorageFailure : message français explicite', () {
    expect(const StorageFailure().userMessage, _storageMessage);
  });

  test('ApiClient : échec d\'écriture du cookie devient un échec typé', () async {
    final storage = FailingWriteStorage()..failCookieWrites = true;
    final api = ApiClient(
      baseUrl: 'http://api.test',
      httpClient: MockClient(
        (_) async => http.Response(
          jsonEncode({'isNewUser': false}),
          200,
          headers: {
            'content-type': 'application/json',
            'set-cookie': 'laccord_session=abc; Path=/; HttpOnly',
          },
        ),
      ),
      storage: storage,
    );
    final result = await HttpAuthRepository(api).verifyCode('a@b.fr', '123456');
    expect(result.failureOrNull, isA<StorageFailure>());
    expect(await storage.readCookie(), isNull);
  });

  group('SessionController', () {
    test('profil en attente non enregistrable : échec typé, pas de session', () async {
      final storage = FailingWriteStorage()..failPendingWrites = true;
      final h = TestHarness(auth: FakeAuthRepository(newUser: true), storage: storage);
      addTearDown(h.dispose);
      final controller = h.container.read(sessionProvider.notifier);
      await Future<void>.delayed(Duration.zero);

      final result = await controller.verifyCode('a@b.fr', '123456');

      expect(result.failureOrNull, isA<StorageFailure>());
      expect(h.container.read(sessionProvider).status, SessionStatus.unauthenticated);
      expect(await storage.readCookie(), isNull, reason: 'pas de demi-session conservée');
    });

    test('200 sans cookie stocké : échec explicite plutôt qu\'une fausse connexion', () async {
      final auth = FakeAuthRepository()..storeCookie = false;
      final h = TestHarness(auth: auth);
      addTearDown(h.dispose);
      final controller = h.container.read(sessionProvider.notifier);
      await Future<void>.delayed(Duration.zero);

      final result = await controller.verifyCode('a@b.fr', '123456');

      expect(result.failureOrNull, isA<StorageFailure>());
      expect(h.container.read(sessionProvider).status, SessionStatus.unauthenticated);
    });

    test('complete-profile : drapeau non effaçable, échec typé', () async {
      final storage = FailingWriteStorage(cookie: 'c', profilePending: true);
      final h = TestHarness(storage: storage);
      addTearDown(h.dispose);
      final controller = h.container.read(sessionProvider.notifier);
      await Future<void>.delayed(Duration.zero);
      storage.failPendingWrites = true;

      final result = await controller.completeProfile('Camille');

      expect(result.failureOrNull, isA<StorageFailure>());
      expect(h.container.read(sessionProvider).status, SessionStatus.needsProfile);
    });
  });

  group('écran de connexion', () {
    testWidgets('échec de stockage : message clair, bouton de nouveau actif', (tester) async {
      final storage = FailingWriteStorage()..failPendingWrites = true;
      final h = TestHarness(storage: storage);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();

      await _submitCode(tester);

      expect(find.text(_storageMessage), findsOneWidget);
      final button = tester.widget<FilledButton>(find.byType(FilledButton));
      expect(button.onPressed, isNotNull);
    });
  });
}
