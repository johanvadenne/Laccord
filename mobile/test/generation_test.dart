import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/domain/repositories.dart';
import 'package:laccord_mobile/domain/result.dart';
import 'package:laccord_mobile/presentation/notifications_controller.dart';
import 'package:laccord_mobile/presentation/providers.dart';

import 'support/fakes.dart';

/// Dépôt dont chaque réponse est libérée à la main (ordre d'arrivée maîtrisé).
class _DeferredNotifications implements NotificationRepository {
  final List<Completer<Result<List<AppNotification>>>> lists = [];
  final List<Completer<Result<int>>> counts = [];
  final List<Completer<Result<AppNotification>>> reads = [];

  @override
  Future<Result<List<AppNotification>>> list() {
    final c = Completer<Result<List<AppNotification>>>();
    lists.add(c);
    return c.future;
  }

  @override
  Future<Result<int>> unreadCount() {
    final c = Completer<Result<int>>();
    counts.add(c);
    return c.future;
  }

  @override
  Future<Result<AppNotification>> markRead(String notificationId) {
    final c = Completer<Result<AppNotification>>();
    reads.add(c);
    return c.future;
  }

  @override
  Future<Result<int>> markAllRead({String? groupId}) async => const Ok(0);
}

final _t = DateTime(2026, 10, 15, 9);

Future<(ProviderContainer, _DeferredNotifications)> _setup() async {
  final repo = _DeferredNotifications();
  final container = ProviderContainer(
    overrides: [
      notificationRepositoryProvider.overrideWithValue(repo),
      sessionStorageProvider.overrideWithValue(signedInStorage()),
      announcerProvider.overrideWithValue(RecordingAnnouncer()),
    ],
  );
  addTearDown(container.dispose);
  container.read(sessionProvider); // amorce la restauration de session
  await pumpEventQueue();
  return (container, repo);
}

List<String> _ids(NotificationsState s) =>
    s is NotificationsLoaded ? [for (final n in s.items) n.id] : <String>[];

void main() {
  group('compteur : la valeur la plus récente gagne', () {
    test('une réponse REST plus ancienne n\'écrase pas une valeur SSE plus récente', () async {
      final (container, repo) = await _setup();
      final controller = container.read(unreadCountProvider.notifier);
      container.read(unreadCountProvider);
      await pumpEventQueue();
      expect(repo.counts, hasLength(1)); // lecture initiale en vol

      controller.applyRealtime(5); // l'événement SSE arrive avant la réponse REST
      repo.counts.first.complete(const Ok(2));
      await pumpEventQueue();

      expect(container.read(unreadCountProvider), 5);
    });

    test('plusieurs refresh concurrents : la dernière requête gagne', () async {
      final (container, repo) = await _setup();
      final controller = container.read(unreadCountProvider.notifier);
      await pumpEventQueue();
      final first = controller.refresh();
      final second = controller.refresh();
      await pumpEventQueue();
      expect(repo.counts, hasLength(3));

      repo.counts[2].complete(const Ok(7)); // la plus récente répond d'abord
      repo.counts[1].complete(const Ok(3)); // une plus ancienne répond ensuite
      repo.counts[0].complete(const Ok(1));
      await Future.wait([first, second]);
      await pumpEventQueue();

      expect(container.read(unreadCountProvider), 7);
    });

    test('un marquage local plus récent n\'est pas écrasé par une lecture en vol', () async {
      final (container, repo) = await _setup();
      final controller = container.read(unreadCountProvider.notifier);
      await pumpEventQueue(); // lecture initiale déjà partie
      controller.applyRealtime(4);
      final pending = controller.refresh();
      await pumpEventQueue();
      controller.set(0); // « Tout lire »
      repo.counts.last.complete(const Ok(4));
      await pending;
      expect(container.read(unreadCountProvider), 0);
    });
  });

  group('liste : la dernière requête demandée gagne', () {
    test('load concurrents répondant dans le désordre', () async {
      final (container, repo) = await _setup();
      final controller = container.read(notificationsProvider.notifier);
      container.read(notificationsProvider);
      await pumpEventQueue();
      expect(repo.lists, hasLength(1));

      final a = controller.load(silent: true);
      final b = controller.load(silent: true);
      await pumpEventQueue();
      expect(repo.lists, hasLength(3));

      repo.lists[2].complete(Ok([notif('récente', createdAt: _t)]));
      await b;
      repo.lists[1].complete(Ok([notif('ancienne', createdAt: _t)]));
      repo.lists[0].complete(Ok([notif('initiale', createdAt: _t)]));
      await a;
      await pumpEventQueue();

      expect(_ids(container.read(notificationsProvider)), ['récente']);
    });

    test('une erreur ancienne n\'écrase pas une liste plus récente', () async {
      final (container, repo) = await _setup();
      final controller = container.read(notificationsProvider.notifier);
      container.read(notificationsProvider);
      await pumpEventQueue();
      final newer = controller.load(silent: true);
      await pumpEventQueue();
      repo.lists[1].complete(Ok([notif('ok', createdAt: _t)]));
      await newer;
      repo.lists[0].complete(Ok(const <AppNotification>[]));
      await pumpEventQueue();
      expect(_ids(container.read(notificationsProvider)), ['ok']);
    });

    test('une liste demandée avant un marquage lu ne ressuscite pas la non lue', () async {
      final (container, repo) = await _setup();
      final controller = container.read(notificationsProvider.notifier);
      container.read(notificationsProvider);
      await pumpEventQueue();
      final unread = notif('a', createdAt: _t);
      repo.lists[0].complete(Ok([unread]));
      await pumpEventQueue();

      final stale = controller.load(silent: true); // demandée avant le marquage
      await pumpEventQueue();
      final marking = controller.markRead(unread);
      await pumpEventQueue();
      repo.reads.single.complete(Ok(unread.copyWith(luAt: _t)));
      await marking;
      repo.lists[1].complete(Ok([unread])); // réponse périmée : toujours non lue
      await stale;
      await pumpEventQueue();

      final state = container.read(notificationsProvider) as NotificationsLoaded;
      expect(state.items.single.isUnread, isFalse);
    });
  });
}
