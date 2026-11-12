import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_repositories.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/domain/result.dart';
import 'support/memory_session_storage.dart';

http.Response json(Object body, [int status = 200, Map<String, String>? headers]) =>
    http.Response(
      jsonEncode(body),
      status,
      headers: {'content-type': 'application/json; charset=utf-8', ...?headers},
    );

({ApiClient api, InMemorySessionStorage storage, List<http.BaseRequest> sent, List<int> unauthorized})
    build(Future<http.Response> Function(http.Request) handler, {String? cookie}) {
  final storage = InMemorySessionStorage(cookie: cookie);
  final sent = <http.BaseRequest>[];
  final unauthorized = <int>[];
  final client = MockClient((request) {
    sent.add(request);
    return handler(request);
  });
  final api = ApiClient(
    baseUrl: 'http://api.test',
    httpClient: client,
    storage: storage,
    onUnauthorized: (_) => unauthorized.add(1),
    timeout: const Duration(milliseconds: 300),
  );
  return (api: api, storage: storage, sent: sent, unauthorized: unauthorized);
}

void main() {
  group('extractSessionCookie', () {
    test('extrait la valeur dans un set-cookie complet', () {
      expect(
        extractSessionCookie(
          'laccord_session=abc.def%2Bxyz; Max-Age=2592000; Path=/; Expires=Sat, 14 Nov 2026 10:00:00 GMT; HttpOnly; SameSite=Lax',
        ),
        'abc.def%2Bxyz',
      );
    });

    test('plusieurs cookies concaténés', () {
      expect(extractSessionCookie('autre=1; Path=/, laccord_session=zzz; Path=/'), 'zzz');
    });

    test('cookie supprimé ou absent', () {
      expect(extractSessionCookie('laccord_session=; Max-Age=0; Path=/'), isNull);
      expect(extractSessionCookie('autre=1'), isNull);
      expect(extractSessionCookie(null), isNull);
    });
  });

  group('HttpAuthRepository', () {
    test('verifyCode : session capturée dans le stockage, cookie renvoyé ensuite', () async {
      final t = build((req) async {
        if (req.url.path == '/auth/verify-code') {
          expect(jsonDecode(req.body), {'email': 'a@b.fr', 'code': '123456'});
          return json(
            {'isNewUser': true, 'invitationToken': null},
            200,
            {'set-cookie': 'laccord_session=signe.valeur; Path=/; HttpOnly'},
          );
        }
        return json({'unreadCount': 2});
      });
      final auth = HttpAuthRepository(t.api);
      final result = await auth.verifyCode('a@b.fr', '123456');
      expect((result as Ok).value.isNewUser, isTrue);
      expect(await t.storage.readCookie(), 'signe.valeur');

      await HttpNotificationRepository(t.api).unreadCount();
      expect(t.sent.last.headers['cookie'], 'laccord_session=signe.valeur');
    });

    test('code erroné (400) : message français de l\'API, pas de cookie', () async {
      final t = build((_) async => json(
            {'error': 'INVALID_CODE', 'message': 'Code incorrect ou expiré.'},
            400,
          ));
      final result = await HttpAuthRepository(t.api).verifyCode('a@b.fr', '000000');
      expect(result, isA<Err<LoginOutcome>>());
      final failure = (result as Err<LoginOutcome>).failure;
      expect(failure, isA<RejectedFailure>());
      expect(failure.userMessage, 'Code incorrect ou expiré.');
      expect(await t.storage.readCookie(), isNull);
      expect(t.unauthorized, isEmpty);
    });

    test('429 sur request-code : message de l\'API', () async {
      final t = build((_) async => json(
            {'error': 'RATE_LIMITED', 'message': 'Patientez 60 secondes.'},
            429,
          ));
      final result = await HttpAuthRepository(t.api).requestCode('a@b.fr');
      expect((result as Err).failure.userMessage, 'Patientez 60 secondes.');
    });

    test('réseau coupé : NetworkFailure en français', () async {
      final t = build((_) async => throw http.ClientException('boom'));
      final result = await HttpAuthRepository(t.api).requestCode('a@b.fr');
      expect((result as Err).failure, isA<NetworkFailure>());
      expect(result.failure.userMessage, contains('Connexion impossible'));
    });

    test('délai dépassé : NetworkFailure', () async {
      final t = build((_) => Completer<http.Response>().future);
      final result = await HttpAuthRepository(t.api).requestCode('a@b.fr');
      expect((result as Err).failure, isA<NetworkFailure>());
    });

    test('completeProfile envoie le nom et renvoie le nom enregistré', () async {
      final t = build((req) async {
        expect(req.url.path, '/auth/complete-profile');
        return json({'name': 'Camille'});
      }, cookie: 'c');
      final result = await HttpAuthRepository(t.api).completeProfile('Camille');
      expect((result as Ok).value, 'Camille');
    });
  });

  group('HttpGroupRepository', () {
    test('listGroups parse le contrat', () async {
      final t = build((_) async => json([
            {
              'id': 'g1',
              'name': 'Les Voisins',
              'type': 'ASSOCIATION',
              'role': 'MEMBRE',
              'status': 'ACTIF',
              'anonymatMode': 'NOMINATIF',
              'seuilMasquageAuto': 3,
            },
          ]), cookie: 'c');
      final result = await HttpGroupRepository(t.api).listGroups();
      final groups = (result as Ok<List<Group>>).value;
      expect(groups.single.name, 'Les Voisins');
      expect(groups.single.isActive, isTrue);
    });

    test('401 : UnauthenticatedFailure et rappel de déconnexion', () async {
      final t = build((_) async => json({'error': 'UNAUTHENTICATED', 'message': 'x'}, 401),
          cookie: 'c');
      final result = await HttpGroupRepository(t.api).listGroups();
      expect((result as Err).failure, isA<UnauthenticatedFailure>());
      expect(t.unauthorized, hasLength(1));
    });

    test('403 et 404 typés, sans donnée', () async {
      final t403 = build((_) async => json({'error': 'FORBIDDEN', 'message': 'x'}, 403));
      expect(((await HttpGroupRepository(t403.api).getSujet('s1')) as Err).failure,
          isA<ForbiddenFailure>());
      final t404 = build((_) async => json({'error': 'NOT_FOUND', 'message': 'x'}, 404));
      expect(((await HttpGroupRepository(t404.api).getSujet('s1')) as Err).failure,
          isA<NotFoundFailure>());
    });

    test('corps hors contrat : InvalidResponseFailure, pas d\'exception', () async {
      final t = build((_) async => json({'pas': 'une liste'}));
      final result = await HttpGroupRepository(t.api).listGroups();
      expect((result as Err).failure, isA<InvalidResponseFailure>());
    });

    test('5xx : ServerFailure', () async {
      final t = build((_) async => http.Response('<html>boom</html>', 502));
      final result = await HttpGroupRepository(t.api).listGroups();
      expect((result as Err).failure, isA<ServerFailure>());
    });

    test('sujet : échéance selon le statut et identifiants encodés', () async {
      final t = build((req) async {
        expect(req.url.path, '/sujets/s%2F1');
        return json({
          'id': 's1',
          'projectId': 'p1',
          'groupId': 'g1',
          'title': 'Titre',
          'description': 'Desc',
          'authorUserId': 'u',
          'status': 'DEBAT',
          'debatDeadlineAt': '2026-10-20T10:00:00.000Z',
          'voteInteretDeadlineAt': null,
          'createdAt': '2026-10-01T10:00:00.000Z',
        });
      });
      final sujet = ((await HttpGroupRepository(t.api).getSujet('s/1')) as Ok<Sujet>).value;
      expect(sujet.status, 'DEBAT');
      expect(sujet.deadline, DateTime.utc(2026, 10, 20, 10));
    });
  });

  group('HttpNotificationRepository', () {
    final payload = [
      {
        'day': '2026-10-15',
        'notifications': [
          {
            'id': 'n1',
            'groupId': 'g1',
            'sujetId': 's1',
            'type': 'REPONSE_CONTRIBUTION',
            'titre': 'Réponse',
            'lienUrl': '/sujets/s1',
            'important': false,
            'groupedCount': 2,
            'createdAt': '2026-10-15T08:00:00.000Z',
            'luAt': null,
          },
        ],
      },
      {
        'day': '2026-10-14',
        'notifications': [
          {
            'id': 'n2',
            'groupId': 'g1',
            'sujetId': null,
            'type': 'ADHESION_DECISION',
            'titre': 'Accepté',
            'lienUrl': '/groupes/g1',
            'important': true,
            'groupedCount': 1,
            'createdAt': '2026-10-14T08:00:00.000Z',
            'luAt': '2026-10-14T09:00:00.000Z',
          },
        ],
      },
    ];

    test('list aplatit les jours et lit les champs réels', () async {
      final t = build((_) async => json(payload), cookie: 'c');
      final items = ((await HttpNotificationRepository(t.api).list()) as Ok<List<AppNotification>>).value;
      expect(items.map((n) => n.id), ['n1', 'n2']);
      expect(items[0].isUnread, isTrue);
      expect(items[0].groupedCount, 2);
      expect(items[1].isUnread, isFalse);
      expect(items[1].important, isTrue);
    });

    test('markRead : POST sur la bonne route', () async {
      final t = build((req) async {
        expect(req.method, 'POST');
        expect(req.url.path, '/notifications/n1/lue');
        return json({
          ...(payload[0]['notifications']! as List<Object?>).first! as Map<String, Object?>,
          'luAt': '2026-10-15T09:00:00.000Z',
        });
      }, cookie: 'c');
      final result = await HttpNotificationRepository(t.api).markRead('n1');
      expect((result as Ok<AppNotification>).value.isUnread, isFalse);
    });

    test('markRead d\'une notification d\'autrui : 403 sans donnée', () async {
      final t = build((_) async => json({'error': 'FORBIDDEN', 'message': 'x'}, 403), cookie: 'c');
      final result = await HttpNotificationRepository(t.api).markRead('n9');
      expect((result as Err).failure, isA<ForbiddenFailure>());
    });

    test('tout-lire et compteur', () async {
      final t = build((req) async {
        if (req.url.path == '/notifications/tout-lire') return json({'count': 4});
        return json({'unreadCount': 7});
      }, cookie: 'c');
      final repo = HttpNotificationRepository(t.api);
      expect(((await repo.markAllRead()) as Ok<int>).value, 4);
      expect(((await repo.unreadCount()) as Ok<int>).value, 7);
    });
  });
}
