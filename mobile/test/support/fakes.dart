import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:laccord_mobile/core/theme.dart';
import 'package:laccord_mobile/data/session_storage.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/group_models.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/domain/repositories.dart';
import 'package:laccord_mobile/domain/result.dart';
import 'package:laccord_mobile/presentation/announcer.dart';
import 'package:laccord_mobile/presentation/debate/debate_providers.dart';
import 'package:laccord_mobile/presentation/providers.dart';
import 'package:laccord_mobile/presentation/router.dart';
import 'package:laccord_mobile/presentation/widgets/resync_on_resume.dart';
import 'admin_fakes.dart';
import 'choix_fakes.dart';
import 'community_fakes.dart';
import 'debate_fakes.dart';
import 'discussion_fakes.dart';
import 'memory_session_storage.dart';

class FakeAuthRepository implements AuthRepository {
  FakeAuthRepository({this.validCode = '123456', this.newUser = false});

  final String validCode;
  bool newUser;

  /// Stockage où la « vraie » couche HTTP écrirait le cookie de session.
  SessionStorage? storage;

  /// Faux : le serveur répond 200 sans `Set-Cookie`.
  bool storeCookie = true;
  AppFailure? requestFailure;
  AppFailure? verifyFailure;
  final List<String> requestedEmails = [];
  int logoutCalls = 0;
  String? profileName;

  @override
  Future<Result<void>> requestCode(String email) async {
    requestedEmails.add(email);
    final f = requestFailure;
    return f == null ? const Ok(null) : Err(f);
  }

  @override
  Future<Result<LoginOutcome>> verifyCode(String email, String code) async {
    final f = verifyFailure;
    if (f != null) return Err(f);
    if (code != validCode) {
      return const Err(
        RejectedFailure(code: 'INVALID_CODE', message: 'Code incorrect ou expiré.'),
      );
    }
    if (storeCookie) await storage?.writeCookie('cookie-de-test');
    return Ok(LoginOutcome(isNewUser: newUser));
  }

  @override
  Future<Result<String>> completeProfile(String name) async {
    profileName = name;
    return Ok(name);
  }

  @override
  Future<Result<void>> logout() async {
    logoutCalls++;
    return const Ok(null);
  }
}

class FakeGroupRepository implements GroupRepository {
  List<Group> groups = const [];
  AppFailure? groupsFailure;
  Map<String, List<Project>> projects = {};
  Map<String, List<Sujet>> sujets = {};
  Map<String, Sujet> sujetById = {};
  Set<String> forbiddenSujets = {};
  Map<String, List<Participant>> participants = {};
  AppFailure? participantsFailure;

  @override
  Future<Result<List<Group>>> listGroups() async {
    final f = groupsFailure;
    return f == null ? Ok(groups) : Err(f);
  }

  @override
  Future<Result<List<Project>>> listProjects(String groupId) async {
    final p = projects[groupId];
    return p == null ? const Err(ForbiddenFailure()) : Ok(p);
  }

  @override
  Future<Result<Project>> getProject(String projectId) async {
    for (final list in projects.values) {
      for (final p in list) {
        if (p.id == projectId) return Ok(p);
      }
    }
    return const Err(NotFoundFailure());
  }

  @override
  Future<Result<List<Sujet>>> listSujets(String projectId) async {
    final s = sujets[projectId];
    return s == null ? const Err(NotFoundFailure()) : Ok(s);
  }

  @override
  Future<Result<List<Participant>>> listParticipants(String groupId) async {
    final f = participantsFailure;
    if (f != null) return Err(f);
    final p = participants[groupId];
    return p == null ? const Err(ForbiddenFailure()) : Ok(p);
  }

  @override
  Future<Result<Sujet>> getSujet(String sujetId) async {
    if (forbiddenSujets.contains(sujetId)) return const Err(ForbiddenFailure());
    final s = sujetById[sujetId];
    return s == null ? const Err(NotFoundFailure()) : Ok(s);
  }
}

class FakeNotificationRepository implements NotificationRepository {
  FakeNotificationRepository(this.items);

  List<AppNotification> items;
  AppFailure? listFailure;
  Set<String> forbiddenIds = {};

  /// Échec forcé de `markRead` (réseau, 5xx…).
  AppFailure? markFailure;
  int listCalls = 0;
  int unreadCalls = 0;
  int? unreadOverride;

  @override
  Future<Result<List<AppNotification>>> list() async {
    listCalls++;
    final f = listFailure;
    return f == null ? Ok(List.of(items)) : Err(f);
  }

  @override
  Future<Result<int>> unreadCount() async {
    unreadCalls++;
    return Ok(unreadOverride ?? items.where((n) => n.isUnread).length);
  }

  @override
  Future<Result<AppNotification>> markRead(String notificationId) async {
    final forced = markFailure;
    if (forced != null) return Err(forced);
    if (forbiddenIds.contains(notificationId)) {
      items = items.where((n) => n.id != notificationId).toList();
      return const Err(ForbiddenFailure());
    }
    final index = items.indexWhere((n) => n.id == notificationId);
    if (index == -1) return const Err(NotFoundFailure());
    final updated = items[index].copyWith(luAt: DateTime.utc(2026, 10, 15, 12));
    items = [...items]..[index] = updated;
    return Ok(updated);
  }

  /// Groupes dont les nouveautés ont été marquées lues (« Marquer comme lu »).
  final List<String?> markAllCalls = [];
  AppFailure? markAllFailure;

  /// Branchement avec les faux dépôts de l'accueil (nouveautés effacées).
  void Function(String? groupId)? onMarkAll;

  @override
  Future<Result<int>> markAllRead({String? groupId}) async {
    markAllCalls.add(groupId);
    final forced = markAllFailure;
    if (forced != null) return Err(forced);
    bool concerned(AppNotification n) => n.isUnread && (groupId == null || n.groupId == groupId);
    final unread = items.where(concerned).length;
    onMarkAll?.call(groupId);
    items = [
      for (final n in items) concerned(n) ? n.copyWith(luAt: DateTime.utc(2026, 10, 15, 12)) : n,
    ];
    return Ok(unread);
  }
}

class FakeRealtimeRepository implements RealtimeRepository {
  final StreamController<RealtimeEvent> controller =
      StreamController<RealtimeEvent>.broadcast();
  int listenCount = 0;
  int cancelCount = 0;

  bool get hasListener => controller.hasListener;

  @override
  Stream<RealtimeEvent> events() {
    return Stream<RealtimeEvent>.multi((multi) {
      listenCount++;
      final sub = controller.stream.listen(multi.add);
      multi.onCancel = () {
        cancelCount++;
        return sub.cancel();
      };
    });
  }

  /// Événement `home` : une action attendue ou une ligne d'information a changé.
  void pushHome(String groupId) => controller.add(HomeChangedEvent(groupId: groupId));

  void push(int unread) => controller.add(UnreadCountEvent(unreadCount: unread));

  /// Trame `ready` envoyée par le serveur à chaque (re)connexion.
  void pushReady() => controller.add(const ReadyEvent());
}

class RecordingAnnouncer implements Announcer {
  final List<String> messages = [];

  @override
  void announce(String message) => messages.add(message);

  @override
  void dispose() {}
}

AppNotification notif(
  String id, {
  required DateTime createdAt,
  DateTime? luAt,
  String titre = 'Nouvelle réponse à votre argument',
  String lienUrl = '/sujets/s1',
  int groupedCount = 1,
  bool important = false,
}) =>
    AppNotification(
      id: id,
      groupId: 'g1',
      sujetId: 's1',
      type: 'REPONSE_CONTRIBUTION',
      titre: titre,
      lienUrl: lienUrl,
      important: important,
      groupedCount: groupedCount,
      createdAt: createdAt,
      luAt: luAt,
    );

Sujet sujet({String id = 's1', String status = 'DEBAT'}) => Sujet(
      id: id,
      projectId: 'p1',
      groupId: 'g1',
      title: 'Remplacer les bancs de la place',
      description: 'Les bancs sont abîmés, que fait-on ?',
      status: status,
    );

/// Application complète sur des fakes en mémoire.
class TestHarness {
  TestHarness({
    FakeAuthRepository? auth,
    FakeGroupRepository? groups,
    FakeNotificationRepository? notifications,
    FakeRealtimeRepository? realtime,
    SessionStorage? storage,
    DateTime? now,
    FakeHomeRepository? home,
    FakeAnnouncementRepository? announcements,
    FakeEventRepository? events,
    FakePollRepository? polls,
    FakePreferencesRepository? prefs,
    FakeIdentityRepository? identity,
    FakeDebateRepository? debate,
    FakeDiscussionRepository? discussion,
    FakeVoteFinalRepository? voteFinal,
    FakeProposalRepository? proposals,
    FakeReviewRepository? review,
    FakeChoixRepository? choix,
    FakeAdminRepository? admin,
    this.homeRefreshDelay = Duration.zero,
    this.clockSource,
  })  : auth = auth ?? FakeAuthRepository(),
        groups = groups ?? FakeGroupRepository(),
        notifications = notifications ?? FakeNotificationRepository([]),
        realtime = realtime ?? FakeRealtimeRepository(),
        storage = storage ?? InMemorySessionStorage(),
        announcer = RecordingAnnouncer(),
        home = home ?? FakeHomeRepository(),
        announcements = announcements ?? FakeAnnouncementRepository(),
        events = events ?? FakeEventRepository(),
        polls = polls ?? FakePollRepository(),
        prefs = prefs ?? FakePreferencesRepository(),
        identity = identity ?? FakeIdentityRepository(),
        debate = debate ?? FakeDebateRepository(),
        discussion = discussion ?? FakeDiscussionRepository(),
        voteFinal = voteFinal ?? FakeVoteFinalRepository(),
        proposals = proposals ?? FakeProposalRepository(),
        review = review ?? FakeReviewRepository(),
        choix = choix ?? FakeChoixRepository(),
        admin = admin ?? FakeAdminRepository(),
        external = FakeExternalActions(),
        now = now ?? DateTime(2026, 10, 15, 14, 30) {
    this.auth.storage ??= this.storage;
    membership = FakeMembershipRepository(this.home);
    this.notifications.onMarkAll = this.home.clearNews;
  }

  /// Délai de coalescence du temps réel (zéro : immédiat, sans minuterie).
  final Duration homeRefreshDelay;

  /// Horloge pilotable par le test (heure qui avance) ; sinon `now` fixe.
  final DateTime Function()? clockSource;

  final FakeAuthRepository auth;
  final FakeGroupRepository groups;
  final FakeNotificationRepository notifications;
  final FakeRealtimeRepository realtime;
  final SessionStorage storage;
  final RecordingAnnouncer announcer;
  final DateTime now;
  final FakeHomeRepository home;
  late final FakeMembershipRepository membership;
  final FakeAnnouncementRepository announcements;
  final FakeEventRepository events;
  final FakePollRepository polls;
  final FakePreferencesRepository prefs;
  final FakeIdentityRepository identity;
  final FakeDebateRepository debate;
  final FakeDiscussionRepository discussion;
  final FakeVoteFinalRepository voteFinal;
  final FakeProposalRepository proposals;
  final FakeReviewRepository review;
  final FakeChoixRepository choix;
  final FakeAdminRepository admin;
  final FakeExternalActions external;

  late final ProviderContainer container = ProviderContainer(
    overrides: [
      authRepositoryProvider.overrideWithValue(auth),
      groupRepositoryProvider.overrideWithValue(groups),
      notificationRepositoryProvider.overrideWithValue(notifications),
      realtimeRepositoryProvider.overrideWithValue(realtime),
      sessionStorageProvider.overrideWithValue(storage),
      announcerProvider.overrideWithValue(announcer),
      homeRepositoryProvider.overrideWithValue(home),
      membershipRepositoryProvider.overrideWithValue(membership),
      announcementRepositoryProvider.overrideWithValue(announcements),
      eventRepositoryProvider.overrideWithValue(events),
      pollRepositoryProvider.overrideWithValue(polls),
      preferencesRepositoryProvider.overrideWithValue(prefs),
      identityRepositoryProvider.overrideWithValue(identity),
      debateRepositoryProvider.overrideWithValue(debate),
      discussionRepositoryProvider.overrideWithValue(discussion),
      voteFinalRepositoryProvider.overrideWithValue(voteFinal),
      proposalRepositoryProvider.overrideWithValue(proposals),
      reviewRepositoryProvider.overrideWithValue(review),
      choixRepositoryProvider.overrideWithValue(choix),
      adminRepositoryProvider.overrideWithValue(admin),
      externalActionsProvider.overrideWithValue(external),
      if (clockSource case final source?)
        clockProvider.overrideWith((ref) {
          ref.watch(clockTickProvider);
          return () => source();
        })
      else
        clockProvider.overrideWithValue(() => now),

      homeRefreshDebounceProvider.overrideWithValue(homeRefreshDelay),
    ],
  );

  Widget app({double textScale = 1.0}) {
    return UncontrolledProviderScope(
      container: container,
      child: Consumer(
        builder: (context, ref, _) => MaterialApp.router(
          theme: buildTheme(Brightness.light),
          locale: const Locale('fr'),
          localizationsDelegates: GlobalMaterialLocalizations.delegates,
          supportedLocales: const [Locale('fr')],
          routerConfig: ref.watch(routerProvider),
          builder: (context, child) => ResyncOnResume(
            child: MediaQuery(
              data: MediaQuery.of(context).copyWith(
                textScaler: TextScaler.linear(textScale),
              ),
              child: child!,
            ),
          ),
        ),
      ),
    );
  }

  /// Données minimales pour qu'une page de groupe s'ouvre (projets, participants).
  void seedGroupPage(String groupId) {
    groups.projects = {...groups.projects, groupId: const []};
    groups.participants = {...groups.participants, groupId: const []};
  }

  void dispose() => container.dispose();
}

/// Session déjà ouverte (cookie factice, jamais un vrai secret).
SessionStorage signedInStorage() => InMemorySessionStorage(cookie: 'cookie-de-test');
