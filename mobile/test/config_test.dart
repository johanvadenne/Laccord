import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/core/config.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_repositories.dart';
import 'package:laccord_mobile/data/sse_client.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/presentation/config_error_app.dart';

import 'support/memory_session_storage.dart';

void main() {
  platformTests();
  group('API_BASE_URL', () {
    test('debug : défaut local réservé au mode debug', () {
      expect(resolveApiBaseUrl('', release: false), 'http://localhost:3001');
      expect(apiBaseUrlError('http://localhost:3001', release: false), isNull);
      expect(apiBaseUrlError('http://10.0.2.2:3001', release: false), isNull);
    });

    test('release : valeur absente = échec explicite, jamais de repli sur localhost', () {
      expect(resolveApiBaseUrl('', release: true), '');
      expect(apiBaseUrlError('', release: true), contains('API_BASE_URL'));
    });

    test('release : https obligatoire', () {
      expect(apiBaseUrlError('http://api.laccord.fr', release: true), contains('https'));
      expect(apiBaseUrlError('http://localhost:3001', release: true), contains('https'));
      expect(apiBaseUrlError('ftp://api.laccord.fr', release: true), contains('https'));
      expect(apiBaseUrlError('api.laccord.fr', release: true), isNotNull);
    });

    test('hôte vide ou identifiants dans l\'URL refusés', () {
      expect(apiBaseUrlError('https://', release: true), isNotNull);
      expect(apiBaseUrlError('https:///chemin', release: true), isNotNull);
      expect(apiBaseUrlError('https://user:pass@api.laccord.fr', release: true), isNotNull);
      expect(apiBaseUrlError('http://', release: false), isNotNull);
    });

    test('release : https valide accepté (avec port et préfixe)', () {
      expect(apiBaseUrlError('https://api.laccord.fr', release: true), isNull);
      expect(apiBaseUrlError('https://api.laccord.fr:8443/v1', release: true), isNull);
      expect(resolveApiBaseUrl('https://api.laccord.fr', release: true), 'https://api.laccord.fr');
    });

    test('le message d\'erreur ne recopie pas l\'URL fournie (identifiants éventuels)', () {
      final error = apiBaseUrlError('https://user:secret@api.laccord.fr', release: true)!;
      expect(error, isNot(contains('secret')));
    });
  });

  group('ApiClient exigeant https (release)', () {
    ApiClient client(String baseUrl, List<http.BaseRequest> sent, {String? cookie}) => ApiClient(
          baseUrl: baseUrl,
          requireHttps: true,
          httpClient: MockClient((r) async {
            sent.add(r);
            return http.Response(jsonEncode([]), 200, headers: {'content-type': 'application/json'});
          }),
          storage: InMemorySessionStorage(cookie: cookie),
        );

    test('base http : aucune requête, aucun cookie, échec explicite', () async {
      final sent = <http.BaseRequest>[];
      final api = client('http://api.laccord.fr', sent, cookie: 'secret');
      final result = await HttpGroupRepository(api).listGroups();
      expect(result.failureOrNull, isA<ConfigurationFailure>());
      expect(sent, isEmpty);
      expect(await api.authHeaders(), isEmpty);
    });

    test('flux SSE : aucune connexion hors https', () async {
      var opened = 0;
      final api = ApiClient(
        baseUrl: 'http://api.laccord.fr',
        requireHttps: true,
        httpClient: MockClient((_) async => http.Response('[]', 200)),
        storage: InMemorySessionStorage(cookie: 'secret'),
      );
      final repo = SseRealtimeRepository(
        api: api,
        clientFactory: () => MockClient.streaming((req, _) async {
          opened++;
          return http.StreamedResponse(const Stream<List<int>>.empty(), 200);
        }),
      );
      await repo.events().toList();
      expect(opened, 0);
    });

    test('base https : requête envoyée avec le cookie', () async {
      final sent = <http.BaseRequest>[];
      final api = client('https://api.laccord.fr', sent, cookie: 'secret');
      await HttpGroupRepository(api).listGroups();
      expect(sent.single.headers['cookie'], 'laccord_session=secret');
    });
  });

  testWidgets('écran d\'erreur de configuration', (tester) async {
    await tester.pumpWidget(const ConfigErrorApp(message: 'API_BASE_URL manquante.'));
    expect(find.text('Configuration invalide'), findsOneWidget);
    expect(find.text('API_BASE_URL manquante.'), findsOneWidget);
  });
}

void platformTests() {
  group('plateformes', () {
    test('le web est refusé explicitement (compilation seulement)', () {
      expect(unsupportedPlatformError(web: true), contains('web'));
      expect(unsupportedPlatformError(web: false), isNull);
    });
  });
}
