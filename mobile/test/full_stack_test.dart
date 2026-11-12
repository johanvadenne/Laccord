import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/core/theme.dart';
import 'package:laccord_mobile/presentation/providers.dart';
import 'package:laccord_mobile/presentation/router.dart';
import 'package:laccord_mobile/presentation/session_controller.dart';
import 'package:laccord_mobile/presentation/widgets/resync_on_resume.dart';

import 'support/fakes.dart';
import 'support/memory_session_storage.dart';

http.Response _json(Object body, [int status = 200]) => http.Response(
      jsonEncode(body),
      status,
      headers: {'content-type': 'application/json; charset=utf-8'},
    );

class _ClosingClient extends http.BaseClient {
  _ClosingClient(this._inner, this._onClose);

  final http.Client _inner;
  final void Function() _onClose;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) => _inner.send(request);

  @override
  void close() {
    _onClose();
    _inner.close();
  }
}

/// Application complète : vrais dépôts HTTP, vrai ApiClient, vrai client SSE,
/// seul le réseau est simulé.
class _FullStack {
  _FullStack(this.handler, {String? cookie = 'cookie-de-test'})
      : storage = InMemorySessionStorage(cookie: cookie) {
    container = ProviderContainer(
      overrides: [
        httpClientProvider.overrideWithValue(
          MockClient((request) async {
            requests.add(request);
            return handler(request);
          }),
        ),
        sseClientFactoryProvider.overrideWithValue(
          () => _ClosingClient(
            MockClient.streaming((request, _) async {
              sseRequests.add(request);
              final controller = StreamController<List<int>>();
              sseStreams.add(controller);
              return http.StreamedResponse(controller.stream, 200);
            }),
            () => sseClosed++,
          ),
        ),
        sessionStorageProvider.overrideWithValue(storage),
        announcerProvider.overrideWithValue(RecordingAnnouncer()),
        clockProvider.overrideWithValue(() => DateTime(2026, 10, 15, 14, 30)),
      ],
    );
  }

  final http.Response Function(http.Request) handler;
  final InMemorySessionStorage storage;
  final List<http.Request> requests = [];
  final List<http.BaseRequest> sseRequests = [];
  final List<StreamController<List<int>>> sseStreams = [];
  int sseClosed = 0;
  late final ProviderContainer container;

  Widget app() => UncontrolledProviderScope(
        container: container,
        child: Consumer(
          builder: (context, ref, _) => MaterialApp.router(
            theme: buildTheme(Brightness.light),
            locale: const Locale('fr'),
            localizationsDelegates: GlobalMaterialLocalizations.delegates,
            supportedLocales: const [Locale('fr')],
            routerConfig: ref.watch(routerProvider),
            builder: (context, child) => ResyncOnResume(child: child!),
          ),
        ),
      );

  bool _disposed = false;

  void dispose() {
    if (_disposed) return;
    _disposed = true;
    container.dispose();
  }
}

Map<String, Object?> _notification(String id, String lienUrl, {String? luAt}) => {
      'id': id,
      'groupId': 'g1',
      'sujetId': 'x',
      'type': 'REPONSE_CONTRIBUTION',
      'titre': 'Nouvelle réponse',
      'lienUrl': lienUrl,
      'important': false,
      'groupedCount': 1,
      'createdAt': '2026-10-15T08:00:00.000Z',
      'luAt': luAt,
    };

final _sujetJson = {
  'id': 'x',
  'projectId': 'p1',
  'groupId': 'g1',
  'title': 'Remplacer les bancs de la place',
  'description': 'Les bancs sont abîmés, que fait-on ?',
  'authorUserId': 'u',
  'status': 'DEBAT',
  'debatDeadlineAt': null,
  'voteInteretDeadlineAt': null,
  'createdAt': '2026-10-01T10:00:00.000Z',
};

/// Réponses de l'API pour le débat d'un sujet (chargées par la page sujet).
Object? _debateJson(String path) {
  switch (path) {
    case '/me':
      return {
        'id': 'u1',
        'email': 'a@example.test',
        'name': 'Alice',
        'memberships': [
          {'membershipId': 'm1', 'groupId': 'g1', 'groupName': 'G', 'role': 'MEMBRE', 'status': 'ACTIF'},
        ],
      };
    case '/groups':
      return [
        {'id': 'g1', 'name': 'G', 'type': 'ASSOCIATION', 'role': 'MEMBRE', 'status': 'ACTIF'},
      ];
    case '/groups/g1/members/names':
      return <Object>[];
    case '/sujets/x/vote-interet':
      return {'participantCount': 0, 'ownVote': null, 'breakdown': null};
    case '/sujets/x/avis':
      return {'hasGiven': false, 'ownValeur': null, 'breakdown': null};
    case '/sujets/x/balance':
      final side = {'shown': <Object>[], 'remainingCount': 0, 'totalCount': 0};
      return {'pour': side, 'contre': side};
    case '/sujets/x/points-accord':
      return {'top': <Object>[], 'othersCount': 0};
    case '/sujets/x/compte-rendu':
      return {
        'compteRendu': {
          'id': 'cr1',
          'statut': 'APPROUVE',
          'contenuActuel': {
            'enBref': ['Le débat a retenu un remplacement'],
            'sections': <String, Object>{},
          },
        },
        'notes': <Object>[],
      };
    case '/sujets/x/questions':
    case '/sujets/x/problemes':
      return <Object>[];
  }
  return null;
}

/// Démonte l'arbre pour que le flux SSE (autoDispose) se ferme et libère ses minuteurs.
Future<void> _unmount(WidgetTester tester, _FullStack stack) async {
  await tester.pumpWidget(const SizedBox());
  stack.dispose();
  await tester.pump();
}

void main() {
  group('401 réel traversant ApiClient', () {
    testWidgets('retour à la connexion, stockage vidé, flux SSE fermé', (tester) async {
      final stack = _FullStack((request) {
        if (request.url.path == '/accueil') {
          return _json({'error': 'UNAUTHENTICATED', 'message': 'Session expirée.'}, 401);
        }
        if (request.url.path == '/notifications/unread-count') {
          return _json({'unreadCount': 1});
        }
        return _json({'error': 'NOT_FOUND', 'message': 'x'}, 404);
      });
      addTearDown(stack.dispose);

      await tester.pumpWidget(stack.app());
      await tester.pumpAndSettle();

      expect(find.text('Connexion'), findsOneWidget);
      expect(find.text('Votre session a expiré. Reconnectez-vous.'), findsOneWidget);
      expect(stack.container.read(sessionProvider).status, SessionStatus.unauthenticated);
      expect(await stack.storage.readCookie(), isNull);
      expect(await stack.storage.readProfilePending(), isFalse);
      // Le flux SSE ouvert pour l'accueil a été fermé.
      expect(stack.sseStreams, isNotEmpty);
      expect(stack.sseStreams.every((s) => !s.hasListener), isTrue);
      expect(stack.sseClosed, greaterThanOrEqualTo(1));
      // Le cookie est bien parti avec les requêtes authentifiées.
      expect(stack.requests.first.headers['cookie'], 'laccord_session=cookie-de-test');
      await _unmount(tester, stack);
    });

    testWidgets('401 sur le flux SSE seul : même déconnexion, sans reconnexion en boucle',
        (tester) async {
      final stack = _FullStack((request) {
        if (request.url.path == '/accueil') return _json({'groupes': <Object>[], 'generatedAt': '2026-10-15T12:00:00.000Z'});
        if (request.url.path == '/notifications/unread-count') return _json({'unreadCount': 0});
        return _json({'error': 'NOT_FOUND', 'message': 'x'}, 404);
      });
      addTearDown(stack.dispose);
      var sseOpens = 0;
      final container = ProviderContainer(
        overrides: [
          httpClientProvider.overrideWithValue(MockClient((r) async => stack.handler(r))),
          sseClientFactoryProvider.overrideWithValue(
            () => MockClient.streaming((request, _) async {
              sseOpens++;
              return http.StreamedResponse(const Stream<List<int>>.empty(), 401);
            }),
          ),
          sessionStorageProvider.overrideWithValue(stack.storage),
          announcerProvider.overrideWithValue(RecordingAnnouncer()),
        ],
      );
      addTearDown(container.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: Consumer(
            builder: (context, ref, _) => MaterialApp.router(
              theme: buildTheme(Brightness.light),
              locale: const Locale('fr'),
              localizationsDelegates: GlobalMaterialLocalizations.delegates,
              supportedLocales: const [Locale('fr')],
              routerConfig: ref.watch(routerProvider),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 5));

      expect(find.text('Connexion'), findsOneWidget);
      expect(await stack.storage.readCookie(), isNull);
      expect(sseOpens, 1);
      await _unmount(tester, stack);
    });
  });

  group('clic, marquage, navigation pour les lienUrl réels de l\'API', () {
    for (final entry in {
      'compte rendu': '/sujets/x/compte-rendu',
      'ancre d\'argument': '/sujets/x#argument-a1',
      'ancre avec requête': '/sujets/x?vue=debat#argument-a1',
    }.entries) {
      testWidgets('${entry.key} : ${entry.value}', (tester) async {
        var marked = false;
        final stack = _FullStack((request) {
          final path = request.url.path;
          if (path == '/accueil') return _json({'groupes': <Object>[], 'generatedAt': '2026-10-15T12:00:00.000Z'});
          if (path == '/notifications/unread-count') return _json({'unreadCount': 1});
          if (path == '/notifications') {
            return _json([
              {
                'day': '2026-10-15',
                'notifications': [
                  _notification('n1', entry.value, luAt: marked ? '2026-10-15T09:00:00.000Z' : null),
                ],
              },
            ]);
          }
          if (path == '/notifications/n1/lue' && request.method == 'POST') {
            marked = true;
            return _json(_notification('n1', entry.value, luAt: '2026-10-15T09:00:00.000Z'));
          }
          if (path == '/sujets/x') return _json(_sujetJson);
          final debate = _debateJson(path);
          if (debate != null) return _json(debate);
          return _json({'error': 'NOT_FOUND', 'message': 'x'}, 404);
        });
        addTearDown(stack.dispose);

        await tester.pumpWidget(stack.app());
        await tester.pumpAndSettle();
        stack.container.read(routerProvider).go('/notifications');
        await tester.pumpAndSettle();
        expect(find.text('Non lue'), findsOneWidget);

        await tester.tap(find.text('Nouvelle réponse'));
        await tester.pumpAndSettle();

        expect(marked, isTrue);
        expect(
          stack.requests.where((r) => r.method == 'POST').map((r) => r.url.path),
          ['/notifications/n1/lue'],
        );
        expect(
          find.text(entry.key == 'compte rendu' ? 'Compte rendu du débat' : 'Remplacer les bancs de la place'),
          findsOneWidget,
        );
        expect(stack.container.read(unreadCountProvider), 0);
        await _unmount(tester, stack);
      });
    }
  });
}
