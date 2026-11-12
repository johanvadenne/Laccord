import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_repositories.dart';
import 'package:laccord_mobile/data/sse_client.dart';
import 'package:laccord_mobile/domain/failure.dart';

import 'support/memory_session_storage.dart';

const _setCookie = {'set-cookie': 'laccord_session=nouveau; Path=/; HttpOnly'};

http.Response _json(Object body, [int status = 200, Map<String, String> headers = const {}]) =>
    http.Response(
      jsonEncode(body),
      status,
      headers: {'content-type': 'application/json', ...headers},
    );

class _Rig {
  _Rig(Future<http.Response> Function(http.Request) handler, {String? cookie}) {
    storage = InMemorySessionStorage(cookie: cookie);
    api = ApiClient(
      baseUrl: 'https://api.test',
      httpClient: MockClient((r) {
        sent.add(r);
        return handler(r);
      }),
      storage: storage,
    );
  }

  late final InMemorySessionStorage storage;
  late final ApiClient api;
  final List<http.BaseRequest> sent = [];
}

void main() {
  late401Tests();
  validationTests();
  group('redirections (jamais suivies)', () {
    test('la requête désactive le suivi des redirections', () async {
      final rig = _Rig((_) async => _json([]), cookie: 'c');
      await HttpGroupRepository(rig.api).listGroups();
      expect((rig.sent.single as http.Request).followRedirects, isFalse);
    });

    for (final status in [301, 302, 307, 308]) {
      test('$status devient une erreur typée, sans lire le corps ni le cookie', () async {
        final rig = _Rig(
          (_) async => http.Response('', status, headers: {
            'location': 'https://evil.example/',
            ..._setCookie,
          }),
          cookie: 'c',
        );
        final result = await HttpGroupRepository(rig.api).listGroups();
        expect(result.failureOrNull, isA<RedirectFailure>());
        expect(result.failureOrNull!.userMessage, isNot(contains('evil')));
        expect(await rig.storage.readCookie(), 'c');
      });
    }

    test('redirection sur verify-code : aucun cookie écrit', () async {
      final rig = _Rig(
        (_) async => http.Response('', 302, headers: {'location': '/x', ..._setCookie}),
      );
      final result = await HttpAuthRepository(rig.api).verifyCode('a@b.fr', '123456');
      expect(result.failureOrNull, isA<RedirectFailure>());
      expect(await rig.storage.readCookie(), isNull);
    });
  });

  group('le cookie n\'est écrit que par une réponse 2xx d\'authentification attendue', () {
    test('verify-code 200 : écrit', () async {
      final rig = _Rig((_) async => _json({'isNewUser': false}, 200, _setCookie));
      await HttpAuthRepository(rig.api).verifyCode('a@b.fr', '123456');
      expect(await rig.storage.readCookie(), 'nouveau');
    });

    test('verify-code 400 ou 500 avec Set-Cookie : ignoré', () async {
      for (final status in [400, 401, 429, 500]) {
        final rig = _Rig((_) async => _json({'error': 'X', 'message': 'non'}, status, _setCookie));
        await HttpAuthRepository(rig.api).verifyCode('a@b.fr', '123456');
        expect(await rig.storage.readCookie(), isNull, reason: 'statut $status');
      }
    });

    test('route authentifiée 2xx avec un jeton renouvelé (rotation) : remplace le cookie envoyé', () async {
      final rig = _Rig((_) async => _json([], 200, _setCookie), cookie: 'ancien');
      await HttpGroupRepository(rig.api).listGroups();
      expect(await rig.storage.readCookie(), 'nouveau');
    });

    test('request-code (route publique) : Set-Cookie ignoré', () async {
      final rig = _Rig((_) async => _json({'ok': true}, 200, _setCookie), cookie: 'ancien');
      await HttpAuthRepository(rig.api).requestCode('a@b.fr');
      expect(await rig.storage.readCookie(), 'ancien');
    });

    test('complete-profile (authentifié) : un jeton renouvelé remplace le cookie envoyé', () async {
      final rig = _Rig((_) async => _json({'name': 'Camille'}, 200, _setCookie), cookie: 'ancien');
      await HttpAuthRepository(rig.api).completeProfile('Camille');
      expect(await rig.storage.readCookie(), 'nouveau');
    });

    test('rotation : sans cookie envoyé, ou erreur 4xx/5xx, ou suppression (valeur vide) : rien n\'est écrit', () async {
      final noCookie = _Rig((_) async => _json([], 200, _setCookie));
      await HttpGroupRepository(noCookie.api).listGroups();
      expect(await noCookie.storage.readCookie(), isNull);
      for (final status in [400, 403, 404, 429, 500]) {
        final rig = _Rig((_) async => _json({'error': 'X', 'message': 'non'}, status, _setCookie), cookie: 'ancien');
        await HttpGroupRepository(rig.api).listGroups();
        expect(await rig.storage.readCookie(), 'ancien', reason: 'statut $status');
      }
      final cleared = _Rig((_) async => _json([], 200, {'set-cookie': 'laccord_session=; Max-Age=0; Path=/'}), cookie: 'ancien');
      await HttpGroupRepository(cleared.api).listGroups();
      expect(await cleared.storage.readCookie(), 'ancien');
    });

    test('rotation : une reconnexion survenue pendant la requête n\'est jamais écrasée (compare-and-swap)', () async {
      late _Rig rig;
      rig = _Rig((_) async {
        await rig.storage.writeCookie('reconnexion');
        return _json([], 200, _setCookie);
      }, cookie: 'ancien');
      await HttpGroupRepository(rig.api).listGroups();
      expect(await rig.storage.readCookie(), 'reconnexion');
    });

    test('rotation : même valeur renvoyée : aucune écriture', () async {
      final rig = _Rig((_) async => _json([], 200, {'set-cookie': 'laccord_session=ancien; Path=/; HttpOnly'}), cookie: 'ancien');
      await HttpGroupRepository(rig.api).listGroups();
      expect(await rig.storage.readCookie(), 'ancien');
    });
  });
}

class _MutableRig {
  _MutableRig({required String cookie, required this.swapTo}) {
    storage = InMemorySessionStorage(cookie: cookie);
    api = ApiClient(
      baseUrl: 'https://api.test',
      httpClient: MockClient((r) async {
        // Pendant que la requête est en vol, une nouvelle session est ouverte.
        await storage.writeCookie(swapTo);
        return _json({'error': 'UNAUTHENTICATED', 'message': 'x'}, 401);
      }),
      storage: storage,
      onUnauthorized: (_) => unauthorized++,
    );
  }

  final String swapTo;
  late final InMemorySessionStorage storage;
  late final ApiClient api;
  int unauthorized = 0;
}

void late401Tests() {
  group('401 tardif d\'une ancienne session', () {
    test('ne déconnecte pas la nouvelle session', () async {
      final rig = _MutableRig(cookie: 'ancien', swapTo: 'nouveau');
      final result = await HttpGroupRepository(rig.api).listGroups();
      expect(result.failureOrNull, isA<UnauthenticatedFailure>());
      expect(rig.unauthorized, 0);
      expect(await rig.storage.readCookie(), 'nouveau');
    });

    test('le même cookie reste déconnecté normalement', () async {
      var unauthorized = 0;
      final storage = InMemorySessionStorage(cookie: 'actuel');
      final api = ApiClient(
        baseUrl: 'https://api.test',
        httpClient: MockClient((_) async => _json({'error': 'UNAUTHENTICATED', 'message': 'x'}, 401)),
        storage: storage,
        onUnauthorized: (_) => unauthorized++,
      );
      await HttpGroupRepository(api).listGroups();
      expect(unauthorized, 1);
    });

    test('flux SSE : un 401 reçu avec l\'ancien cookie est ignoré', () async {
      var unauthorized = 0;
      final storage = InMemorySessionStorage(cookie: 'ancien');
      final api = ApiClient(
        baseUrl: 'https://api.test',
        httpClient: MockClient((_) async => _json({}, 200)),
        storage: storage,
        onUnauthorized: (_) => unauthorized++,
      );
      final repo = SseRealtimeRepository(
        api: api,
        clientFactory: () => MockClient.streaming((req, _) async {
          await storage.writeCookie('nouveau');
          return http.StreamedResponse(const Stream<List<int>>.empty(), 401);
        }),
      );
      final done = Completer<void>();
      final sub = repo.events().listen((_) {}, onDone: done.complete);
      await done.future.timeout(const Duration(seconds: 2));
      await sub.cancel();
      expect(unauthorized, 0);
    });

    test('flux SSE : un 401 avec le cookie courant déconnecte', () async {
      var unauthorized = 0;
      final storage = InMemorySessionStorage(cookie: 'actuel');
      final api = ApiClient(
        baseUrl: 'https://api.test',
        httpClient: MockClient((_) async => _json({}, 200)),
        storage: storage,
        onUnauthorized: (_) => unauthorized++,
      );
      final repo = SseRealtimeRepository(
        api: api,
        clientFactory: () => MockClient.streaming(
          (req, _) async => http.StreamedResponse(const Stream<List<int>>.empty(), 401),
        ),
      );
      final done = Completer<void>();
      final sub = repo.events().listen((_) {}, onDone: done.complete);
      await done.future.timeout(const Duration(seconds: 2));
      await sub.cancel();
      await Future<void>.delayed(Duration.zero);
      expect(unauthorized, 1);
    });
  });
}

void validationTests() {
  group('400 de validation de l\'API (forme zod)', () {
    Future<AppFailure?> failureFor(Object body, [int status = 400]) async {
      final rig = _Rig((_) async => _json(body, status), cookie: 'c');
      final result = await HttpAuthRepository(rig.api).completeProfile('');
      return result.failureOrNull;
    }

    test('affiche les messages des champs, sans trace brute', () async {
      final failure = await failureFor({
        'success': false,
        'error': {
          'issues': [
            {
              'code': 'too_small',
              'message': 'Le nom doit contenir au moins 1 caractère.',
              'path': ['name'],
            },
            {
              'code': 'invalid_string',
              'message': 'Le nom doit contenir au moins 1 caractère.',
              'path': ['name'],
            },
            {'code': 'custom', 'message': 'Le nom est trop long.', 'path': ['name']},
          ],
          'name': 'ZodError',
        },
      });
      expect(failure, isA<RejectedFailure>());
      final text = failure!.userMessage;
      expect(text, contains('Le nom doit contenir au moins 1 caractère.'));
      expect(text, contains('Le nom est trop long.'));
      expect('Le nom doit contenir'.allMatches(text), hasLength(1), reason: 'doublons retirés');
      expect(text, isNot(contains('ZodError')));
      expect(text, isNot(contains('{')));
      expect(text, isNot(contains('path')));
    });

    test('message de niveau racine toujours prioritaire', () async {
      final failure = await failureFor({'error': 'X', 'message': 'Message de l\'API.'});
      expect(failure!.userMessage, 'Message de l\'API.');
    });

    test('forme inconnue : message générique', () async {
      for (final body in <Object>[
        {'success': false, 'error': {'issues': <Object>[], 'name': 'ZodError'}},
        {'success': false, 'error': 'boum'},
        {'error': {'issues': 'pas une liste'}},
        <Object>[1, 2],
      ]) {
        final failure = await failureFor(body);
        expect(failure, isA<RejectedFailure>());
        expect(failure!.userMessage, contains("n'a pas pu être traitée"));
      }
    });

    test('messages démesurés tronqués, nombre limité', () async {
      final failure = await failureFor({
        'error': {
          'issues': [
            for (var i = 0; i < 10; i++) {'message': 'Erreur numéro $i ${'x' * 400}'},
          ],
        },
      });
      expect(failure!.userMessage.length, lessThan(600));
    });
  });
}
