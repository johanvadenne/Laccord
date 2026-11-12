import 'dart:async';

import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter/widgets.dart' show ModalRoute, RouteObserver;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../core/config.dart';
import '../data/api_client.dart';
import '../data/http_community_repositories.dart';
import '../data/http_repositories.dart';
import '../data/session_storage.dart';
import '../data/sse_client.dart';
import '../domain/group_models.dart';
import '../domain/models.dart';
import '../domain/repositories.dart';
import '../domain/result.dart';
import 'announcer.dart';
import 'debate/debate_providers.dart' show debateResyncProvider, newContributionsProvider;
import 'external_actions.dart';
import 'home_controller.dart';
import 'notifications_controller.dart';
import 'session_controller.dart';

// --- Infrastructure (surchargée par des fakes dans les tests) ---

final apiBaseUrlProvider = Provider<String>(
  (ref) => resolveApiBaseUrl(kApiBaseUrl, release: !kDebugMode),
);

/// Incrémenté au retour au premier plan : les écrans qui lisent l'horloge se
/// reconstruisent (« Se termine aujourd'hui » ne reste pas affiché après minuit).
final clockTickProvider = NotifierProvider<ClockTick, int>(ClockTick.new);

class ClockTick extends Notifier<int> {
  @override
  int build() => 0;

  void tick() => state++;
}

final clockProvider = Provider<Clock>((ref) {
  ref.watch(clockTickProvider);
  // Nouvelle fermeture à chaque tick : les dépendants sont notifiés.
  return () => systemClock();
});


final sessionStorageProvider =
    Provider<SessionStorage>((ref) => SecureSessionStorage());

final httpClientProvider = Provider<http.Client>((ref) {
  final client = http.Client();
  ref.onDispose(client.close);
  return client;
});

/// Fabrique de clients HTTP dédiés au flux SSE (un client par connexion, pour
/// que la fermeture annule réellement la requête).
final sseClientFactoryProvider =
    Provider<http.Client Function()>((ref) => http.Client.new);

final announcerProvider = Provider<Announcer>((ref) {
  final announcer = DebouncedAnnouncer();
  ref.onDispose(announcer.dispose);
  return announcer;
});

/// Sorties de l'application (navigateur, calendrier) : remplacées en test.
final externalActionsProvider = Provider<ExternalActions>(
  (ref) => PlatformExternalActions(),
);

/// Observe la pile de navigation (retour sur l'accueil : ordre appliqué).
final routeObserverProvider = Provider<RouteObserver<ModalRoute<void>>>(
  (ref) => RouteObserver<ModalRoute<void>>(),
);

final apiClientProvider = Provider<ApiClient>((ref) {
  return ApiClient(
    baseUrl: ref.watch(apiBaseUrlProvider),
    httpClient: ref.watch(httpClientProvider),
    storage: ref.watch(sessionStorageProvider),
    requireHttps: !kDebugMode,
    onUnauthorized: (sent) => ref.read(sessionProvider.notifier).expire(sent),
  );
});

// --- Dépôts ---

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => HttpAuthRepository(ref.watch(apiClientProvider)),
);

final groupRepositoryProvider = Provider<GroupRepository>(
  (ref) => HttpGroupRepository(ref.watch(apiClientProvider)),
);

final notificationRepositoryProvider = Provider<NotificationRepository>(
  (ref) => HttpNotificationRepository(ref.watch(apiClientProvider)),
);

final homeRepositoryProvider = Provider<HomeRepository>(
  (ref) => HttpHomeRepository(ref.watch(apiClientProvider)),
);

final membershipRepositoryProvider = Provider<MembershipRepository>(
  (ref) => HttpMembershipRepository(ref.watch(apiClientProvider)),
);

final announcementRepositoryProvider = Provider<AnnouncementRepository>(
  (ref) => HttpAnnouncementRepository(ref.watch(apiClientProvider)),
);

final eventRepositoryProvider = Provider<EventRepository>(
  (ref) => HttpEventRepository(ref.watch(apiClientProvider)),
);

final pollRepositoryProvider = Provider<PollRepository>(
  (ref) => HttpPollRepository(ref.watch(apiClientProvider)),
);

final preferencesRepositoryProvider = Provider<PreferencesRepository>(
  (ref) => HttpPreferencesRepository(ref.watch(apiClientProvider)),
);

final realtimeRepositoryProvider = Provider<RealtimeRepository>(
  (ref) => SseRealtimeRepository(
    api: ref.watch(apiClientProvider),
    clientFactory: ref.watch(sseClientFactoryProvider),
  ),
);

// --- État ---

final sessionProvider =
    NotifierProvider<SessionController, SessionState>(SessionController.new);

/// Délai de coalescence des rafraîchissements de l'accueil poussés par le temps réel.
final homeRefreshDebounceProvider = Provider<Duration>((ref) => homeRefreshDebounce);

final homeProvider =
    NotifierProvider<HomeController, HomeState>(HomeController.new);

final unreadCountProvider =
    NotifierProvider<UnreadCountController, int?>(UnreadCountController.new);

final notificationsProvider =
    NotifierProvider<NotificationsController, NotificationsState>(
  NotificationsController.new,
);

/// Relit par REST le compteur et la liste des notifications (silencieusement).
/// Appelée à chaque `ready` du flux SSE et au retour de l'application au
/// premier plan ; sans effet hors session.
final resyncProvider = Provider<void Function()>((ref) {
  return () {
    final authed = ref.read(sessionProvider).status == SessionStatus.authenticated;
    if (!authed) return;
    unawaited(ref.read(unreadCountProvider.notifier).refresh());
    // Les écrans du débat ouverts se relisent aussi.
    ref.read(debateResyncProvider.notifier).bump();
    // Accueil jamais ouvert : il sera chargé à l'ouverture.
    if (ref.exists(homeProvider)) {
      unawaited(ref.read(homeProvider.notifier).refreshQuietly());
    }
    // Liste jamais ouverte : elle sera chargée à l'ouverture du centre.
    if (ref.exists(notificationsProvider)) {
      unawaited(ref.read(notificationsProvider.notifier).load(silent: true));
    }
  };
});

/// Écoute le flux SSE tant qu'au moins un écran la surveille (accueil,
/// centre de notifications). Fermé automatiquement quand plus personne
/// n'écoute ou que la session disparaît.
final realtimeSyncProvider = Provider.autoDispose<void>((ref) {
  final isAuthed = ref.watch(
    sessionProvider.select((s) => s.status == SessionStatus.authenticated),
  );
  if (!isAuthed) return;
  final subscription = ref.read(realtimeRepositoryProvider).events().listen(
    (event) {
      switch (event) {
        case UnreadCountEvent():
          ref.read(unreadCountProvider.notifier).applyRealtime(event.unreadCount);
          // La ligne d'information d'un bloc peut changer sans que le
          // compteur bouge (réponses regroupées) : l'accueil se relit.
          ref.read(homeProvider.notifier).scheduleRefresh();
        case HomeChangedEvent():
          ref.read(homeProvider.notifier).scheduleRefresh();
        case ContributionEvent():
          ref.read(newContributionsProvider.notifier).add(event.sujetId);
        case ReadyEvent():
          // (Re)connexion : rien n'est rejoué, on relit l'état par REST.
          ref.read(resyncProvider)();
      }
    },
    onError: (Object _) {},
  );
  ref.onDispose(subscription.cancel);
});

// --- Données en lecture ---

final groupsProvider = FutureProvider.autoDispose<Result<List<Group>>>((ref) {
  ref.watch(sessionProvider.select((s) => s.status));
  return ref.watch(groupRepositoryProvider).listGroups();
});

final projectsProvider =
    FutureProvider.autoDispose.family<Result<List<Project>>, String>(
  (ref, groupId) => ref.watch(groupRepositoryProvider).listProjects(groupId),
);

final projectProvider =
    FutureProvider.autoDispose.family<Result<Project>, String>(
  (ref, projectId) => ref.watch(groupRepositoryProvider).getProject(projectId),
);

final sujetsProvider =
    FutureProvider.autoDispose.family<Result<List<Sujet>>, String>(
  (ref, projectId) => ref.watch(groupRepositoryProvider).listSujets(projectId),
);

final sujetProvider = FutureProvider.autoDispose.family<Result<Sujet>, String>(
  (ref, sujetId) => ref.watch(groupRepositoryProvider).getSujet(sujetId),
);

final participantsProvider =
    FutureProvider.autoDispose.family<Result<List<Participant>>, String>(
  (ref, groupId) => ref.watch(groupRepositoryProvider).listParticipants(groupId),
);
