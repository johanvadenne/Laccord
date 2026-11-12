import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/presentation/providers.dart';
import 'package:laccord_mobile/presentation/session_controller.dart';

import 'support/fakes.dart';
import 'support/memory_session_storage.dart';

/// REV-4 : un 401 tardif croisé avec une reconnexion ne déconnecte jamais la
/// nouvelle session (compare-and-clear).
void main() {
  Future<ProviderContainer> setup(InMemorySessionStorage storage) async {
    final container = ProviderContainer(
      overrides: [
        sessionStorageProvider.overrideWithValue(storage),
        announcerProvider.overrideWithValue(RecordingAnnouncer()),
      ],
    );
    addTearDown(container.dispose);
    container.read(sessionProvider);
    await pumpEventQueue();
    return container;
  }

  test('expire(cookie envoyé) efface la session quand le cookie est inchangé', () async {
    final storage = InMemorySessionStorage(cookie: 'ancien');
    final container = await setup(storage);
    expect(container.read(sessionProvider).status, SessionStatus.authenticated);
    await container.read(sessionProvider.notifier).expire('ancien');
    expect(container.read(sessionProvider).status, SessionStatus.unauthenticated);
    expect(await storage.readCookie(), isNull);
  });

  test('expire(ancien) après une reconnexion : rien n\'est effacé', () async {
    final storage = InMemorySessionStorage(cookie: 'ancien');
    final container = await setup(storage);
    await storage.writeCookie('nouveau'); // reconnexion pendant le vol du 401
    await container.read(sessionProvider.notifier).expire('ancien');
    expect(container.read(sessionProvider).status, SessionStatus.authenticated);
    expect(await storage.readCookie(), 'nouveau');
  });

  test('401 dont la requête est partie sans cookie : aucune expiration', () async {
    var calls = 0;
    final storage = InMemorySessionStorage();
    final api = ApiClient(
      baseUrl: 'https://api.test',
      httpClient: MockClient((r) async => http.Response('{"error":"UNAUTHENTICATED"}', 401)),
      storage: storage,
      onUnauthorized: (_) => calls++,
    );
    await api.get('/accueil');
    expect(calls, 0);
  });

  test('401 : le cookie réellement envoyé est transmis', () async {
    String? seen;
    final storage = InMemorySessionStorage(cookie: 'abc');
    final api = ApiClient(
      baseUrl: 'https://api.test',
      httpClient: MockClient((r) async => http.Response('{"error":"UNAUTHENTICATED"}', 401)),
      storage: storage,
      onUnauthorized: (sent) => seen = sent,
    );
    await api.get('/accueil');
    expect(seen, 'abc');
  });
}
