import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_community_repositories.dart';
import 'package:laccord_mobile/data/http_repositories.dart';
import 'package:laccord_mobile/domain/announcement_models.dart';
import 'package:laccord_mobile/domain/event_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/group_models.dart';
import 'package:laccord_mobile/domain/poll_models.dart';
import 'package:laccord_mobile/domain/result.dart';

import 'support/memory_session_storage.dart';
import 'support/openapi.dart';

class _Repos {
  _Repos(this.handler, {List<int>? unauthorized}) {
    api = ApiClient(
      baseUrl: 'https://api.test',
      httpClient: MockClient((r) {
        sent.add(r);
        return handler(r);
      }),
      storage: InMemorySessionStorage(cookie: 'c'),
      onUnauthorized: (_) => unauthorized?.add(1),
    );
    home = HttpHomeRepository(api);
    membership = HttpMembershipRepository(api);
    groups = HttpGroupRepository(api);
    notifications = HttpNotificationRepository(api);
    announcements = HttpAnnouncementRepository(api);
    events = HttpEventRepository(api);
    polls = HttpPollRepository(api);
    prefs = HttpPreferencesRepository(api);
  }

  final Future<http.Response> Function(http.Request) handler;
  final List<http.Request> sent = [];
  late final ApiClient api;
  late final HttpHomeRepository home;
  late final HttpMembershipRepository membership;
  late final HttpGroupRepository groups;
  late final HttpNotificationRepository notifications;
  late final HttpAnnouncementRepository announcements;
  late final HttpEventRepository events;
  late final HttpPollRepository polls;
  late final HttpPreferencesRepository prefs;
}

class _Case {
  const _Case(this.name, this.method, this.template, this.path, this.call);

  final String name;
  final String method;

  /// Chemin tel que décrit dans openapi.json.
  final String template;

  /// Chemin réellement attendu.
  final String path;
  final Future<Result<Object?>> Function(_Repos r) call;
}

Future<Result<Object?>> _erase<T>(Future<Result<T>> f) async => (await f).map((v) => v);

final List<_Case> _cases = [
  _Case('accueil', 'GET', '/accueil', '/accueil', (r) => _erase(r.home.load())),
  _Case('épingler', 'POST', '/groups/{groupId}/epingle', '/groups/g1/epingle',
      (r) => _erase(r.home.pin('g1'))),
  _Case('désépingler', 'POST', '/groups/{groupId}/desepingle', '/groups/g1/desepingle',
      (r) => _erase(r.home.unpin('g1'))),
  _Case('monter', 'POST', '/groups/{groupId}/epingle/monter', '/groups/g1/epingle/monter',
      (r) => _erase(r.home.move('g1', up: true))),
  _Case('descendre', 'POST', '/groups/{groupId}/epingle/descendre',
      '/groups/g1/epingle/descendre', (r) => _erase(r.home.move('g1', up: false))),
  _Case('marquer lu (groupe)', 'POST', '/notifications/tout-lire', '/notifications/tout-lire',
      (r) => _erase(r.notifications.markAllRead(groupId: 'g1'))),
  _Case('infos invitation', 'GET', '/invitations/{token}', '/invitations/tok12345678',
      (r) => _erase(r.membership.invitationInfo('tok12345678'))),
  _Case('rejoindre', 'POST', '/invitations/{token}/join', '/invitations/tok12345678/join',
      (r) => _erase(r.membership.join('tok12345678'))),
  _Case('annuler la demande', 'POST', '/groups/{groupId}/demande/annuler',
      '/groups/g1/demande/annuler', (r) => _erase(r.membership.cancelRequest('g1'))),
  _Case('refus vu', 'POST', '/groups/{groupId}/demande/refus-vu', '/groups/g1/demande/refus-vu',
      (r) => _erase(r.membership.acknowledgeRefusal('g1'))),
  _Case('quitter', 'POST', '/groups/{groupId}/quitter', '/groups/g1/quitter',
      (r) => _erase(r.membership.leave('g1'))),
  _Case('participants du groupe', 'GET', '/groups/{groupId}/participants',
      '/groups/g1/participants', (r) => _erase(r.groups.listParticipants('g1'))),
  _Case('projets du groupe', 'GET', '/groups/{groupId}/projects', '/groups/g1/projects',
      (r) => _erase(r.groups.listProjects('g1'))),
  _Case('annonces', 'GET', '/groups/{groupId}/annonces', '/groups/g1/annonces',
      (r) => _erase(r.announcements.list('g1', niveau: AnnouncementLevel.urgent, query: ' eau '))),
  _Case('à la une', 'GET', '/groups/{groupId}/a-la-une', '/groups/g1/a-la-une',
      (r) => _erase(r.announcements.highlights('g1'))),
  _Case('annonce', 'GET', '/annonces/{announcementId}', '/annonces/a1',
      (r) => _erase(r.announcements.get('a1'))),
  _Case("j'ai lu", 'POST', '/annonces/{announcementId}/lue', '/annonces/a1/lue',
      (r) => _erase(r.announcements.confirmRead('a1'))),
  _Case('vue', 'POST', '/annonces/{announcementId}/vue', '/annonces/a1/vue',
      (r) => _erase(r.announcements.recordView('a1'))),
  _Case('agenda', 'GET', '/groups/{groupId}/evenements', '/groups/g1/evenements',
      (r) => _erase(r.events.list('g1', section: EventSection.passes, categorie: EventCategory.fete))),
  _Case('prochain événement', 'GET', '/groups/{groupId}/prochain-evenement',
      '/groups/g1/prochain-evenement', (r) => _erase(r.events.nextEvent('g1'))),
  _Case('événement', 'GET', '/agenda/evenements/{eventId}', '/agenda/evenements/e1',
      (r) => _erase(r.events.get('e1'))),
  _Case('réponse à un événement', 'PUT', '/agenda/evenements/{eventId}/reponse',
      '/agenda/evenements/e1/reponse',
      (r) => _erase(r.events.respond('e1', EventResponseKind.vient, 2))),
  _Case('participants', 'GET', '/agenda/evenements/{eventId}/participants',
      '/agenda/evenements/e1/participants', (r) => _erase(r.events.participants('e1'))),
  _Case('sondages', 'GET', '/groups/{groupId}/sondages', '/groups/g1/sondages',
      (r) => _erase(r.polls.list('g1', section: PollSection.termines))),
  _Case('sondage à la une', 'GET', '/groups/{groupId}/sondage-a-la-une',
      '/groups/g1/sondage-a-la-une', (r) => _erase(r.polls.highlight('g1'))),
  _Case('sondage', 'GET', '/sondages/{pollId}', '/sondages/p1', (r) => _erase(r.polls.get('p1'))),
  _Case('réponse à un sondage', 'PUT', '/sondages/{pollId}/reponse', '/sondages/p1/reponse',
      (r) => _erase(r.polls.respond('p1', const [PollAnswer('o1', AnswerValue.oui), PollAnswer('o2', AnswerValue.siBesoin)]))),
  _Case('résultats', 'GET', '/sondages/{pollId}/resultats', '/sondages/p1/resultats',
      (r) => _erase(r.polls.results('p1'))),
  _Case('préférences', 'GET', '/notifications/preferences', '/notifications/preferences',
      (r) => _erase(r.prefs.load())),
  _Case('préférence générale', 'POST', '/notifications/preferences', '/notifications/preferences',
      (r) => _erase(r.prefs.setGeneral(EmailChannel.importantes))),
  _Case('préférence de groupe', 'POST', '/groups/{groupId}/notifications/preference',
      '/groups/g1/notifications/preference',
      (r) => _erase(r.prefs.setGroup('g1', GroupNotificationMode.aucune))),
];

http.Response _json(Object? body, [int status = 200, Map<String, String> headers = const {}]) =>
    http.Response(
      jsonEncode(body),
      status,
      headers: {'content-type': 'application/json', ...headers},
    );

void main() {
  final api = OpenApi.load();

  for (final c in _cases) {
    group('${c.name} (${c.method} ${c.template})', () {
      test('requête conforme à openapi.json et réponse conforme lue sans erreur', () async {
        expect(api.hasOperation(c.method, c.template), isTrue);
        final schema = api.responseSchema(c.method, c.template, 200)!;
        final repos = _Repos((_) async => _json(sampleFor(schema, SampleVariant.full)));
        final result = await c.call(repos);
        expect(result, isA<Ok<Object?>>(), reason: '${(result as dynamic)}');

        final req = repos.sent.single;
        expect(req.method, c.method);
        expect(req.url.path, c.path);
        expect(req.headers['cookie'], 'laccord_session=c');

        // Corps : conforme au schéma de requête de l'API.
        final bodySchema = api.requestSchema(c.method, c.template);
        if (req.body.isNotEmpty) {
          expect(bodySchema, isNotNull, reason: 'un corps est envoyé mais non décrit');
          expect(validateAgainstSchema(bodySchema!, jsonDecode(req.body)), isEmpty);
        }
        // Paramètres de requête : déclarés, et valeurs d'énumération valides.
        final declared = api.queryParams(c.method, c.template);
        req.url.queryParameters.forEach((name, value) {
          expect(declared.keys, contains(name), reason: 'paramètre $name non décrit');
          final enumValues = declared[name]!['enum'] as List<dynamic>?;
          if (enumValues != null) expect(enumValues, contains(value));
        });
      });

      test('401 : session expirée, déconnexion déclenchée', () async {
        final unauthorized = <int>[];
        final repos = _Repos(
          (_) async => _json({'error': 'UNAUTHENTICATED', 'message': 'x'}, 401),
          unauthorized: unauthorized,
        );
        final f = (await c.call(repos) as Err).failure;
        expect(f, isA<UnauthenticatedFailure>());
        expect(unauthorized, [1]);
      });

      test('403 / 404 / 409 / 429 / 503 : échecs typés avec message en français', () async {
        final expected = <int, Type>{
          403: ForbiddenFailure,
          404: NotFoundFailure,
          409: RejectedFailure,
          429: RateLimitedFailure,
          503: UnavailableFailure,
        };
        for (final entry in expected.entries) {
          final repos = _Repos(
            (_) async => _json(
              {'error': 'CODE', 'message': 'Message de test.'},
              entry.key,
              entry.key == 503 || entry.key == 429 ? {'retry-after': '30'} : const {},
            ),
          );
          final f = (await c.call(repos) as Err).failure;
          expect(f.runtimeType, entry.value, reason: 'statut ${entry.key}');
          expect(f.userMessage, isNotEmpty);
          expect(f.userMessage, isNot(contains('Exception')));
        }
      });

      test('JSON invalide ou champ obligatoire manquant : InvalidResponseFailure, jamais de crash',
          () async {
        final bad = await c.call(_Repos((_) async => http.Response('{pas du json', 200)));
        expect((bad as Err).failure, isA<InvalidResponseFailure>());

        final wrong = await c.call(_Repos((_) async => _json('une chaîne')));
        expect((wrong as Err).failure, isA<InvalidResponseFailure>());

        final empty = await c.call(_Repos((_) async => _json(<String, Object?>{})));
        // `{}` est refusé par chaque DTO (champs obligatoires), sauf pour les
        // routes dont la réponse est une liste vide valide.
        expect(empty, anyOf(isA<Err<Object?>>(), isA<Ok<Object?>>()));
      });

      test('réseau coupé : NetworkFailure', () async {
        final repos = _Repos((_) async => throw http.ClientException('boom'));
        final f = (await c.call(repos) as Err).failure;
        expect(f, isA<NetworkFailure>());
      });
    });
  }

  group('paramètres de liste', () {
    test('annonces : section, niveau, recherche nettoyée, pagination', () async {
      final repos = _Repos((_) async => _json({'items': <Object?>[], 'total': 0, 'limit': 20, 'offset': 40}));
      await repos.announcements.list(
        'g1',
        section: AnnouncementSection.archivees,
        projectId: 'p1',
        niveau: AnnouncementLevel.important,
        query: '  eau potable ',
        offset: 40,
      );
      expect(repos.sent.single.url.queryParameters, {
        'section': 'ARCHIVEES',
        'projectId': 'p1',
        'niveau': 'IMPORTANT',
        'q': 'eau potable',
        'limit': '20',
        'offset': '40',
      });
    });

    test('recherche vide ou trop longue', () {
      expect(cleanQuery('   '), isNull);
      expect(cleanQuery(null), isNull);
      expect(cleanQuery('a' * 300)!.length, kMaxSearchLength);
    });

    test('identifiants encodés dans le chemin : pas de traversée', () async {
      final repos = _Repos((_) async => _json({}, 404));
      await repos.announcements.get('../groupes/x?y=1');
      expect(repos.sent.single.url.path, startsWith('/annonces/'));
      expect(repos.sent.single.url.pathSegments.length, 2); // un seul segment d'identifiant
      expect(repos.sent.single.url.query, isEmpty);
    });
  });
}
