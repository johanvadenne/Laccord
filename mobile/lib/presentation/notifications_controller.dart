import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../domain/failure.dart';
import '../domain/models.dart';
import '../domain/notification_grouping.dart';
import '../domain/result.dart';
import 'providers.dart';
import 'session_controller.dart';

/// Compteur de la cloche. `null` tant qu'il est inconnu (chargement/erreur) :
/// la cloche n'affiche alors aucun chiffre plutôt qu'un faux zéro.
class UnreadCountController extends Notifier<int?> {
  /// Numéro de génération : toute lecture REST ou écriture plus récente
  /// invalide les réponses REST encore en vol (la plus récente gagne).
  int _generation = 0;

  @override
  int? build() {
    final authed = ref.watch(
      sessionProvider.select((s) => s.status == SessionStatus.authenticated),
    );
    if (!authed) return null;
    Future<void>.microtask(refresh);
    return null;
  }

  Future<void> refresh() async {
    final generation = ++_generation;
    final result = await ref.read(notificationRepositoryProvider).unreadCount();
    if (!ref.mounted || generation != _generation) return;
    if (result case Ok<int>(:final value)) state = value;
  }

  /// Mise à jour poussée par le serveur : annoncée (temporisée) si elle augmente.
  void applyRealtime(int count) {
    final previous = state;
    _generation++; // une réponse REST plus ancienne ne doit pas l'écraser
    if (previous == count) return;
    state = count;
    if (previous != null && count > previous) {
      ref.read(announcerProvider).announce(unreadCountLabel(count));
    }
  }

  void set(int count) {
    _generation++;
    state = count < 0 ? 0 : count;
  }

  void decrement() {
    final current = state;
    if (current != null && current > 0) {
      _generation++;
      state = current - 1;
    }
  }
}

sealed class NotificationsState {
  const NotificationsState();
}

final class NotificationsLoading extends NotificationsState {
  const NotificationsLoading();
}

final class NotificationsLoaded extends NotificationsState {
  const NotificationsLoaded(this.items);

  final List<AppNotification> items;
}

final class NotificationsFailed extends NotificationsState {
  const NotificationsFailed(this.failure);

  final AppFailure failure;
}

/// Liste du centre de notifications (marquage lu, « Tout lire »).
class NotificationsController extends Notifier<NotificationsState> {
  /// Génération des chargements : seule la dernière requête demandée (ou une
  /// modification locale plus récente) peut écrire l'état.
  int _generation = 0;

  @override
  NotificationsState build() {
    final authed = ref.watch(
      sessionProvider.select((s) => s.status == SessionStatus.authenticated),
    );
    if (!authed) return const NotificationsLoading();
    Future<void>.microtask(load);
    return const NotificationsLoading();
  }

  Future<void> load({bool silent = false}) async {
    final generation = ++_generation;
    if (!silent) state = const NotificationsLoading();
    final result = await ref.read(notificationRepositoryProvider).list();
    if (!ref.mounted || generation != _generation) return;
    state = switch (result) {
      Ok(:final value) => NotificationsLoaded(value),
      // Aucune donnée résiduelle en cas d'échec.
      Err(:final failure) => NotificationsFailed(failure),
    };
  }

  /// Marque lue. Renvoie l'échec éventuel ; sur 403/404 la liste est
  /// rechargée pour ne conserver aucune donnée résiduelle.
  Future<AppFailure?> markRead(AppNotification notification) async {
    final repo = ref.read(notificationRepositoryProvider);
    if (!notification.isUnread) return null;
    final result = await repo.markRead(notification.id);
    if (!ref.mounted) return null;
    switch (result) {
      case Ok(:final value):
        _generation++; // une liste demandée avant ce marquage est périmée
        final current = state;
        if (current is NotificationsLoaded) {
          state = NotificationsLoaded([
            for (final n in current.items) n.id == value.id ? value : n,
          ]);
        }
        ref.read(unreadCountProvider.notifier).decrement();
        return null;
      case Err(:final failure):
        if (failure is ForbiddenFailure || failure is NotFoundFailure) {
          await load();
        }
        return failure;
    }
  }

  /// « Tout lire ». Renvoie le nombre marqué, ou l'échec.
  Future<Result<int>> markAllRead(DateTime now) async {
    final result = await ref.read(notificationRepositoryProvider).markAllRead();
    if (!ref.mounted) return result;
    if (result case Ok<int>()) {
      _generation++;
      final current = state;
      if (current is NotificationsLoaded) {
        state = NotificationsLoaded([
          for (final n in current.items) n.isUnread ? n.copyWith(luAt: now) : n,
        ]);
      }
      ref.read(unreadCountProvider.notifier).set(0);
      final count = result.value;
      ref.read(announcerProvider).announce(
            count == 0
                ? 'Aucune notification à marquer comme lue.'
                : count == 1
                    ? '1 notification marquée comme lue.'
                    : '$count notifications marquées comme lues.',
          );
    }
    return result;
  }
}
