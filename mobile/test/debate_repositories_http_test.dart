import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_debate_repositories.dart';
import 'package:laccord_mobile/domain/access_models.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/result.dart';
import 'package:laccord_mobile/domain/vote_final_models.dart';

import 'support/memory_session_storage.dart';

http.Response _json(Object body, [int status = 200, Map<String, String>? headers]) => http.Response(
      jsonEncode(body),
      status,
      headers: {'content-type': 'application/json; charset=utf-8', ...?headers},
    );

class _T {
  _T(Future<http.Response> Function(http.Request) handler, {String? cookie})
      : storage = InMemorySessionStorage(cookie: cookie ?? 'c0') {
    api = ApiClient(
      baseUrl: 'http://api.test',
      httpClient: MockClient((r) {
        sent.add(r);
        return handler(r);
      }),
      storage: storage,
      onUnauthorized: (_) => unauthorized++,
      timeout: const Duration(milliseconds: 300),
    );
  }

  final InMemorySessionStorage storage;
  late final ApiClient api;
  final List<http.Request> sent = [];
  int unauthorized = 0;
}

Map<String, Object?> _arg({String id = 'a1', bool own = false, String? display}) => {
      'id': id,
      'sujetId': 's1',
      'authorUserId': 'ne-jamais-lire',
      'orientation': 'POUR',
      'text': 'Ça protège',
      'detail': null,
      'linkedFromArgumentId': null,
      'withdrawnAt': null,
      'withdrawnTextCleared': false,
      'createdAt': '2026-10-14T10:00:00.000Z',
      'dAccordCount': 2,
      'pasDAccordCount': 0,
      'replyCount': 1,
      'locked': true,
      'precisedByArgumentId': null,
      'ownReaction': null,
      'estAnonyme': false,
      'displayAuthorUserId': display,
      'pseudonymeNumero': null,
      'isOwnContribution': own,
      'isMasked': false,
      'maskedReason': null,
    };

void main() {
  group('ApiClient.patch', () {
    test('méthode, corps JSON, cookie, rotation du jeton', () async {
      final t = _T((req) async {
        expect(req.method, 'PATCH');
        expect(req.headers['cookie'], 'laccord_session=c0');
        expect(jsonDecode(req.body), {'text': 'Nouveau'});
        return _json({'ok': true}, 200, {'set-cookie': 'laccord_session=c1; Path=/'});
      });
      final r = await t.api.patch('/arguments/a1', body: {'text': 'Nouveau'});
      expect(r.isOk, isTrue);
      expect(await t.storage.readCookie(), 'c1');
    });

    test('401 tardif d’une ancienne session : la nouvelle n’est pas déconnectée', () async {
      late final _T t;
      t = _T((req) async {
        await t.storage.writeCookie('nouvelle');
        return _json({'error': 'UNAUTHENTICATED', 'message': 'x'}, 401);
      });
      final r = await t.api.patch('/arguments/a1', body: {'text': 'x'});
      expect(r.failureOrNull, isA<UnauthenticatedFailure>());
      expect(t.unauthorized, 0);
    });

    test('erreur réseau : échec typé', () async {
      final t = _T((req) async => throw http.ClientException('coupé'));
      final r = await t.api.patch('/arguments/a1', body: {'text': 'x'});
      expect(r.failureOrNull, isA<NetworkFailure>());
    });
  });

  group('HttpDebateRepository', () {
    test('identifiants encodés, jamais de segment brut', () async {
      final t = _T((req) async {
        expect(req.url.path, '/arguments/a%2F1/replies');
        return _json(<Object>[]);
      });
      final r = await HttpDebateRepository(t.api).replies('a/1');
      expect(r.isOk, isTrue);
      expect(t.sent.single.url.toString(), contains('a%2F1'));
    });

    test('estAnonyme envoyé seulement s’il est fourni', () async {
      final bodies = <Map<String, dynamic>>[];
      final t = _T((req) async {
        bodies.add(jsonDecode(req.body) as Map<String, dynamic>);
        return _json(_arg(own: true), 201);
      });
      final repo = HttpDebateRepository(t.api);
      await repo.createArgument('s1', orientation: Camp.pour, text: ' Texte ');
      await repo.createArgument('s1', orientation: Camp.contre, text: 'Texte', detail: ' ', estAnonyme: false);
      await repo.createArgument('s1', orientation: Camp.pour, text: 'Texte', detail: 'D', estAnonyme: true);
      expect(bodies[0], {'orientation': 'POUR', 'text': 'Texte'});
      expect(bodies[0].containsKey('estAnonyme'), isFalse);
      expect(bodies[1], {'orientation': 'CONTRE', 'text': 'Texte', 'estAnonyme': false});
      expect(bodies[2]['estAnonyme'], isTrue);
      expect(bodies[2]['detail'], 'D');
    });

    test('l’identifiant d’auteur d’une raison d’être n’est jamais lu', () async {
      final t = _T((req) async => _json(_arg(display: 'u2')));
      final r = await HttpDebateRepository(t.api).edit('a1', text: 'x');
      final a = (r as Ok<Argument>).value;
      expect(a.displayAuthorUserId, 'u2');
      expect(a.toString().contains('ne-jamais-lire'), isFalse);
    });

    test('énumération inconnue d’un élément de liste : élément écarté, liste lisible', () async {
      final t = _T((req) async => _json([_arg(id: 'a1'), {..._arg(id: 'a2'), 'orientation': 'NEUTRE'}]));
      final r = await HttpDebateRepository(t.api).arguments('s1', Camp.pour);
      expect((r as Ok<List<Argument>>).value.map((a) => a.id), ['a1']);
    });

    test('réaction inconnue : ignorée sans crash', () async {
      final t = _T((req) async => _json({..._arg(), 'ownReaction': 'INCONNUE'}));
      final r = await HttpDebateRepository(t.api).edit('a1', text: 'x');
      expect((r as Ok<Argument>).value.ownReaction, isNull);
    });

    test('champ obligatoire manquant : échec typé, pas d’exception', () async {
      final broken = _arg()..remove('createdAt');
      final t = _T((req) async => _json(broken));
      final r = await HttpDebateRepository(t.api).edit('a1', text: 'x');
      expect(r.failureOrNull, isA<InvalidResponseFailure>());
    });

    test('champs inconnus ignorés', () async {
      final t = _T((req) async => _json({..._arg(), 'nouveauChamp': 12, 'autre': {'x': 1}}));
      final r = await HttpDebateRepository(t.api).edit('a1', text: 'x');
      expect(r.isOk, isTrue);
    });

    test('JSON invalide : échec typé', () async {
      final t = _T((req) async => http.Response('pas du json', 200));
      final r = await HttpDebateRepository(t.api).balance('s1');
      expect(r.failureOrNull, isA<InvalidResponseFailure>());
    });

    test('textes de l’API passés par sanitizeDisplay (bidi, invisibles)', () async {
      final t = _T((req) async => _json({..._arg(), 'text': 'a\u202Eb\u200Bc'}));
      final r = await HttpDebateRepository(t.api).edit('a1', text: 'x');
      expect((r as Ok<Argument>).value.text, 'abc');
    });

    test('refus typés : 400 par champ, 401, 403 par code, 404, 409, 429, 503', () async {
      Future<AppFailure?> fail(int status, Object body, {Map<String, String>? headers}) async {
        final t = _T((req) async => _json(body, status, headers));
        final r = await HttpDebateRepository(t.api).react('a1', Reaction.dAccord);
        return r.failureOrNull;
      }

      final f400 = await fail(400, {
        'error': 'INVALID_INPUT',
        'message': 'Le texte est obligatoire.',
        'fields': [
          {'path': 'text', 'message': 'Le texte est obligatoire.'},
        ],
      });
      expect(f400, isA<RejectedFailure>());
      expect((f400! as RejectedFailure).fieldErrors, {'text': 'Le texte est obligatoire.'});
      expect(f400.userMessage, 'Le texte est obligatoire.');

      expect(await fail(401, {'error': 'UNAUTHENTICATED', 'message': 'x'}), isA<UnauthenticatedFailure>());

      final closed = await fail(403, {'error': 'PROJECT_CLOSED', 'message': 'Ce projet est clos : il est consultable en lecture seule.'});
      expect((closed! as ForbiddenFailure).isProjectClosed, isTrue);
      expect(closed.userMessage, contains('Ce projet est clos'));

      final deletion = await fail(403, {'error': 'ACCOUNT_DELETION_PENDING', 'message': 'La suppression de votre compte est en cours.'});
      expect((deletion! as ForbiddenFailure).isDeletionPending, isTrue);
      expect(deletion.userMessage, contains('vous pouvez seulement'));

      final restricted = await fail(403, {
        'error': 'RESTRICTED',
        'message': 'Vous ne pouvez plus réagir aux contributions de ce sujet (restriction en cours).',
      });
      expect((restricted! as ForbiddenFailure).isRestricted, isTrue);
      expect(restricted.userMessage, contains('restriction en cours'));

      final plain = await fail(403, {'error': 'FORBIDDEN', 'message': 'Seul un membre actif du groupe peut participer.'});
      expect(plain!.userMessage, "Vous n'avez pas accès à cet élément.", reason: 'lecture : message neutre');
      expect((plain as ForbiddenFailure).writeMessage, contains('membre actif'));

      expect(await fail(404, {'error': 'NOT_FOUND', 'message': 'x'}), isA<NotFoundFailure>());

      final stage = await fail(409, {'error': 'NOT_IN_DEBAT', 'message': "Le débat n'est pas ouvert."});
      expect((stage! as RejectedFailure).message, "Le débat n'est pas ouvert.");
      expect((stage as RejectedFailure).isConflict, isTrue);

      final limited = await fail(429, {'error': 'RATE_LIMITED', 'message': 'Trop de requêtes.'}, headers: {'retry-after': '30'});
      expect((limited! as RateLimitedFailure).retryAfterSeconds, 30);

      final unavailable = await fail(503, {'error': 'SEALING_PENDING', 'message': 'x'}, headers: {'retry-after': '5'});
      expect((unavailable! as UnavailableFailure).retryAfterSeconds, 5);
    });
  });

  group('HttpVoteFinalRepository', () {
    Map<String, Object?> participation({bool revealed = false}) => {
          'revealed': revealed,
          'participantCount': 12,
          'ownVote': 'POUR',
          'activeMemberCount': 40,
          'warnLowParticipation': false,
          'verdict': 'VALIDE',
          'motifLabel': 'Majorité pour',
          'tally': {'pour': 8, 'contre': 3, 'abstention': 1},
          'prolonge': false,
          'commentsByReponse': {
            'POUR': {
              'count': 1,
              'comments': [
                {'id': 'c1', 'text': 'Oui', 'masked': false},
              ],
            },
          },
        };

    test('non révélé : le résultat reçu est ignoré (jamais de résultat partiel)', () async {
      final t = _T((req) async => _json(participation()));
      final r = await HttpVoteFinalRepository(t.api).state('s1');
      final s = (r as Ok<FinalVoteState>).value;
      expect(s.revealed, isFalse);
      expect(s.tally, isNull);
      expect(s.verdict, isNull);
      expect(s.commentsByReponse, isEmpty);
      expect(s.participantCount, 12);
      expect(s.ownVote, FinalVoteValue.pour);
    });

    test('révélé : verdict, répartition, commentaires dans l’ordre', () async {
      final t = _T((req) async => _json(participation(revealed: true)));
      final r = await HttpVoteFinalRepository(t.api).state('s1');
      final s = (r as Ok<FinalVoteState>).value;
      expect(s.verdict, FinalVerdict.valide);
      expect(s.tally!.total, 12);
      expect(s.commentsByReponse[FinalVoteValue.pour]!.comments!.single.text, 'Oui');
    });

    test('503 : échec typé avec Retry-After, aucun état', () async {
      final t = _T((req) async => _json({'error': 'CONVERSION_PENDING', 'message': 'x'}, 503, {'retry-after': '3'}));
      final r = await HttpVoteFinalRepository(t.api).state('s1');
      expect((r.failureOrNull! as UnavailableFailure).code, 'CONVERSION_PENDING');
    });

    test('le vote part dans le corps, jamais dans l’URL', () async {
      final t = _T((req) async {
        expect(req.url.toString(), 'http://api.test/sujets/s1/vote-final');
        expect(req.url.query, isEmpty);
        expect(jsonDecode(req.body), {'valeur': 'CONTRE', 'commentaire': 'Non'});
        return _json({'participantCount': 13, 'ownVote': 'CONTRE', 'activeMemberCount': 40, 'warnLowParticipation': true});
      });
      final r = await HttpVoteFinalRepository(t.api).cast('s1', FinalVoteValue.contre, commentaire: ' Non ');
      final receipt = (r as Ok<FinalVoteReceipt>).value;
      expect(receipt.ownVote, FinalVoteValue.contre);
      expect(receipt.warnLowParticipation, isTrue);
    });
  });

  group('HttpIdentityRepository', () {
    test('GET /me : identité et adhésions, énumérations inconnues tolérées', () async {
      final t = _T((req) async {
        expect(req.url.path, '/me');
        return _json({
          'id': 'u1',
          'email': 'a@example.test',
          'name': 'Alice',
          'memberships': [
            {'membershipId': 'm', 'groupId': 'g1', 'groupName': 'G', 'role': 'ADMINISTRATEUR', 'status': 'ACTIF'},
            {'membershipId': 'm2', 'groupId': 'g2', 'groupName': 'H', 'role': 'NOUVEAU_ROLE', 'status': 'AUTRE'},
          ],
          'suppression': {'requestedAt': '2026-10-01T10:00:00.000Z', 'scheduledFor': '2026-10-31T10:00:00.000Z'},
        });
      });
      final r = await HttpIdentityRepository(t.api).me();
      final me = (r as Ok<Me>).value;
      expect(me.id, 'u1');
      expect(me.membershipOf('g1')!.role, GroupRole.administrateur);
      expect(me.membershipOf('g1')!.isActive, isTrue);
      expect(me.membershipOf('g2')!.role, GroupRole.inconnu);
      expect(me.membershipOf('g2')!.isActive, isFalse);
      expect(me.deletionRequested, isTrue);
    });
  });
}
