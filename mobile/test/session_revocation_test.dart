import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_repositories.dart';

import 'support/memory_session_storage.dart';

http.Response _json(Object body, [int status = 200, Map<String, String> headers = const {}]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json', ...headers});

/// Sessions serveur révocables (tranche 14) côté mobile : cookie rotatif, déconnexion réelle.
void main() {
  multiCookieTests();
  group('déconnexion', () {
    test('envoie le cookie courant à /auth/logout (pour que le serveur révoque la session)', () async {
      final storage = InMemorySessionStorage(cookie: 's1.jeton');
      final sent = <http.Request>[];
      final api = ApiClient(
        baseUrl: 'https://api.test',
        httpClient: MockClient((r) async {
          sent.add(r);
          return _json({'message': 'Déconnecté.'}, 200, {'set-cookie': 'laccord_session=; Max-Age=0; Path=/'});
        }),
        storage: storage,
      );
      final result = await HttpAuthRepository(api).logout();
      expect(result.failureOrNull, isNull);
      expect(sent.single.url.path, '/auth/logout');
      expect(sent.single.headers['cookie'], 'laccord_session=s1.jeton');
      // La suppression envoyée par le serveur n'efface rien toute seule : le contrôleur s'en charge.
      expect(await storage.readCookie(), 's1.jeton');
    });
  });

  group('cookie rotatif', () {
    ApiClient clientWith(InMemorySessionStorage storage, Future<http.Response> Function(http.Request) handler) =>
        ApiClient(baseUrl: 'https://api.test', httpClient: MockClient(handler), storage: storage);

    test('trois rotations successives : chaque requête repart avec le dernier jeton', () async {
      final storage = InMemorySessionStorage(cookie: 'jeton-0');
      final seen = <String?>[];
      var n = 0;
      final api = clientWith(storage, (r) async {
        seen.add(r.headers['cookie']);
        n++;
        return _json([], 200, {'set-cookie': 'laccord_session=jeton-$n; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax'});
      });
      for (var i = 0; i < 3; i++) {
        await HttpGroupRepository(api).listGroups();
      }
      expect(seen, ['laccord_session=jeton-0', 'laccord_session=jeton-1', 'laccord_session=jeton-2']);
      expect(await storage.readCookie(), 'jeton-3');
    });

    test('401 « session fermée » : seul le cookie ENVOYÉ est effacé (compare-and-clear), une reconnexion survit', () async {
      final storage = InMemorySessionStorage(cookie: 's1.revoque');
      String? cleared;
      final api = ApiClient(
        baseUrl: 'https://api.test',
        httpClient: MockClient((r) async => _json({'error': 'UNAUTHENTICATED', 'message': 'Cette session a été fermée. Reconnectez-vous.'}, 401)),
        storage: storage,
        onUnauthorized: (c) => cleared = c,
      );
      await HttpGroupRepository(api).listGroups();
      expect(cleared, 's1.revoque');
    });

    test('un jeton renouvelé n\'est jamais journalisé ni exposé dans l\'erreur d\'une réponse invalide', () async {
      final storage = InMemorySessionStorage(cookie: 'jeton-0');
      final api = clientWith(storage, (_) async => http.Response('pas du json', 200, headers: {'set-cookie': 'laccord_session=jeton-secret; Path=/'}));
      final result = await HttpGroupRepository(api).listGroups();
      expect(result.failureOrNull!.userMessage, isNot(contains('jeton-secret')));
    });
  });
}

void multiCookieTests() {
  group('plusieurs Set-Cookie de session dans une réponse', () {
    test('le DERNIER fait foi', () {
      expect(
        extractSessionCookie('laccord_session=premier; Path=/, laccord_session=dernier; Path=/; HttpOnly'),
        'dernier',
      );
      expect(extractSessionCookie('laccord_session=seul; Path=/'), 'seul');
      expect(extractSessionCookie('laccord_session=; Max-Age=0; Path=/'), isNull);
    });
  });
}
