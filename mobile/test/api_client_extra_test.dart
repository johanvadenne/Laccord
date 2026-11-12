import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/result.dart';

import 'support/memory_session_storage.dart';

http.Response _json(Object body, int status, [Map<String, String> headers = const {}]) =>
    http.Response(
      jsonEncode(body),
      status,
      headers: {'content-type': 'application/json', ...headers},
    );

({ApiClient api, List<http.Request> sent}) _rig(
  Future<http.Response> Function(http.Request) handler, {
  List<int>? unauthorized,
}) {
  final sent = <http.Request>[];
  final api = ApiClient(
    baseUrl: 'https://api.test',
    httpClient: MockClient((r) {
      sent.add(r);
      return handler(r);
    }),
    storage: InMemorySessionStorage(cookie: 'c'),
    onUnauthorized: (_) => unauthorized?.add(1),
  );
  return (api: api, sent: sent);
}

AppFailure _failure(Result<Object?> r) => (r as Err<Object?>).failure;

void main() {
  test('PUT : méthode, corps JSON et cookie', () async {
    final t = _rig((_) async => _json({'ok': true}, 200));
    final r = await t.api.put('/sondages/p1/reponse', body: {'reponses': <Object>[]});
    expect(r.isOk, isTrue);
    expect(t.sent.single.method, 'PUT');
    expect(t.sent.single.headers['cookie'], 'laccord_session=c');
    expect(jsonDecode(t.sent.single.body), {'reponses': <Object>[]});
  });

  test('503 SEALING_PENDING avec Retry-After : échec typé', () async {
    final t = _rig((_) async => _json(
          {'error': 'SEALING_PENDING', 'message': 'Scellement en cours.'},
          503,
          {'retry-after': '60'},
        ));
    final f = _failure(await t.api.get('/sondages/p1/resultats'));
    expect(f, isA<UnavailableFailure>());
    f as UnavailableFailure;
    expect(f.code, 'SEALING_PENDING');
    expect(f.retryAfterSeconds, 60);
    expect(f.userMessage, contains('scellé'));
    expect(f.userMessage, contains('1 minute'));
  });

  test('503 sans corps ni Retry-After : message de service indisponible', () async {
    final t = _rig((_) async => http.Response('', 503));
    final f = _failure(await t.api.get('/accueil'));
    expect(f, isA<UnavailableFailure>());
    expect((f as UnavailableFailure).code, isNull);
    expect(f.retryAfterSeconds, isNull);
    expect(f.userMessage, isNot(contains('Exception')));
  });

  test('Retry-After absurde ou négatif : ignoré', () async {
    for (final value in ['-5', 'abc', '999999999']) {
      final t = _rig((_) async => _json({'error': 'X', 'message': 'm'}, 503, {'retry-after': value}));
      final f = _failure(await t.api.get('/x')) as UnavailableFailure;
      expect(f.retryAfterSeconds, isNull, reason: value);
    }
  });

  test('429 : message de l\'API et délai conseillé', () async {
    final t = _rig((_) async => _json(
          {'error': 'RATE_LIMITED', 'message': 'Trop de réponses en peu de temps.'},
          429,
          {'retry-after': '30'},
        ));
    final f = _failure(await t.api.put('/x', body: {}));
    expect(f, isA<RateLimitedFailure>());
    expect(f.userMessage, 'Trop de réponses en peu de temps.');
    expect((f as RateLimitedFailure).retryAfterSeconds, 30);
  });

  test('429 sans message : texte par défaut en français', () async {
    final t = _rig((_) async => http.Response('', 429));
    final f = _failure(await t.api.get('/x'));
    expect(f.userMessage, contains('Trop'));
  });

  test('403 PROJECT_CLOSED conserve le code et le message de l\'API', () async {
    final t = _rig((_) async => _json(
          {'error': 'PROJECT_CLOSED', 'message': 'Ce projet est clos.'},
          403,
        ));
    final f = _failure(await t.api.put('/x', body: {}));
    expect(f, isA<ForbiddenFailure>());
    expect((f as ForbiddenFailure).code, 'PROJECT_CLOSED');
    expect(f.userMessage, 'Ce projet est clos.');
  });

  test('403 générique : message neutre, sans donnée résiduelle', () async {
    final t = _rig((_) async => _json(
          {'error': 'FORBIDDEN', 'message': 'Détail interne : membre u-123.'},
          403,
        ));
    final f = _failure(await t.api.get('/x'));
    expect(f.userMessage, "Vous n'avez pas accès à cet élément.");
  });

  test('409 : code métier conservé (ex. EVENT_FULL)', () async {
    final t = _rig((_) async => _json(
          {'error': 'EVENT_FULL', 'message': "L'événement est complet."},
          409,
        ));
    final f = _failure(await t.api.put('/x', body: {})) as RejectedFailure;
    expect(f.code, 'EVENT_FULL');
    expect(f.userMessage, "L'événement est complet.");
  });

  test('getText : renvoie le corps brut (text/calendar), sans le décoder en JSON', () async {
    const ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
    final t = _rig((_) async => http.Response(
          ics,
          200,
          headers: {'content-type': 'text/calendar; charset=utf-8'},
        ));
    final r = await t.api.getText('/agenda/evenements/e1/calendrier.ics');
    expect((r as Ok<String>).value, ics);
    expect(t.sent.single.headers['accept'], contains('text/calendar'));
  });

  test('getText : 401 déclenche la déconnexion, 404 reste typé', () async {
    final unauthorized = <int>[];
    final t = _rig((_) async => http.Response('', 401), unauthorized: unauthorized);
    expect(_failure(await t.api.getText('/x')), isA<UnauthenticatedFailure>());
    expect(unauthorized, [1]);
    final t2 = _rig((_) async => http.Response('', 404));
    expect(_failure(await t2.api.getText('/x')), isA<NotFoundFailure>());
  });

  test('getText : HTTPS obligatoire en release (aucune requête)', () async {
    final sent = <http.Request>[];
    final api = ApiClient(
      baseUrl: 'http://api.test',
      httpClient: MockClient((r) async {
        sent.add(r);
        return http.Response('x', 200);
      }),
      storage: InMemorySessionStorage(cookie: 'c'),
      requireHttps: true,
    );
    expect(_failure(await api.getText('/x')), isA<ConfigurationFailure>());
    expect(sent, isEmpty);
  });
}
