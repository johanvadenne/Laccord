import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../domain/failure.dart';
import '../domain/home_models.dart';
import '../domain/result.dart';
import 'providers.dart';
import 'session_controller.dart';

/// Délai de coalescence des rafraîchissements poussés par le temps réel : une
/// rafale de notifications ne déclenche qu'une seule lecture de l'accueil.
const Duration homeRefreshDebounce = Duration(milliseconds: 400);

/// État de l'accueil. `items` est `null` tant qu'aucune lecture n'a réussi.
class HomeState {
  const HomeState({
    this.items,
    this.fresh,
    this.orderPending = false,
    this.loading = true,
    this.failure,
    this.busyIds = const {},
  });

  /// Blocs affichés, dans l'ordre vu par l'utilisateur.
  final List<HomeGroup>? items;

  /// Dernière lecture serveur (ordre à appliquer au retour sur l'écran).
  final List<HomeGroup>? fresh;

  /// L'ordre serveur diffère de l'ordre affiché (R-222).
  final bool orderPending;
  final bool loading;

  /// Échec de la première lecture (aucun bloc à montrer).
  final AppFailure? failure;

  /// Groupes dont une action est en cours (menu désactivé, double appui sans
  /// effet).
  final Set<String> busyIds;

  /// Nombre de groupes épinglés d'après la dernière lecture serveur (borne
  /// « Descendre » sur le dernier épinglé).
  int get pinnedCount =>
      (fresh ?? items ?? const <HomeGroup>[]).where((g) => g.epingle).length;

  HomeState copyWith({
    List<HomeGroup>? items,
    List<HomeGroup>? fresh,
    bool? orderPending,
    bool? loading,
    AppFailure? failure,
    bool clearFailure = false,
    Set<String>? busyIds,
  }) =>
      HomeState(
        items: items ?? this.items,
        fresh: fresh ?? this.fresh,
        orderPending: orderPending ?? this.orderPending,
        loading: loading ?? this.loading,
        failure: clearFailure ? null : (failure ?? this.failure),
        busyIds: busyIds ?? this.busyIds,
      );
}

/// Issue d'une action sur un bloc : réussie, refusée, ou ignorée (un double
/// appui pendant que l'action précédente n'est pas terminée n'est PAS un
/// succès et n'annonce rien).
class HomeActionResult {
  const HomeActionResult._({this.failure, this.ignored = false});

  static const HomeActionResult done = HomeActionResult._();
  static const HomeActionResult ignoredBusy = HomeActionResult._(ignored: true);
  factory HomeActionResult.failed(AppFailure failure) =>
      HomeActionResult._(failure: failure);

  final AppFailure? failure;
  final bool ignored;

  bool get succeeded => failure == null && !ignored;
}

/// Accueil : lecture agrégée, mises à jour temps réel et actions des blocs.
///
/// - Une génération numérote chaque lecture REST : seule la plus récente peut
///   écrire l'état (pas de course entre rafraîchissement REST et SSE).
/// - Une mise à jour poussée remplace le contenu des blocs et retire tout de
///   suite les groupes disparus, mais garde l'ordre affiché ; les ajouts et
///   changements d'ordre ne sont appliqués qu'au retour sur l'écran ou après
///   une action de l'utilisateur.
class HomeController extends Notifier<HomeState> {
  int _generation = 0;
  Timer? _debounce;

  @override
  HomeState build() {
    // Une nouvelle session (ou une déconnexion) invalide toute lecture encore
    // en vol : elle ne doit jamais écrire les données d'un autre utilisateur.
    _generation++;
    _debounce?.cancel();
    ref.onDispose(() => _debounce?.cancel());
    final authed = ref.watch(
      sessionProvider.select((s) => s.status == SessionStatus.authenticated),
    );
    if (!authed) return const HomeState(loading: false);
    Future<void>.microtask(load);
    return const HomeState();
  }

  /// Première lecture, « Réessayer » ou tirer pour rafraîchir. Renvoie
  /// l'échec éventuel (déjà affiché si aucun bloc n'est connu).
  Future<AppFailure?> load() async {
    final generation = ++_generation;
    if (state.items == null) {
      state = state.copyWith(loading: true, clearFailure: true);
    }
    final result = await ref.read(homeRepositoryProvider).load();
    if (!ref.mounted || generation != _generation) return null;
    switch (result) {
      case Ok(:final value):
        state = state.copyWith(
          items: value.groups,
          fresh: value.groups,
          orderPending: false,
          loading: false,
          clearFailure: true,
        );
        return null;
      case Err(:final failure):
        state = state.copyWith(
          loading: false,
          failure: state.items == null ? failure : null,
          clearFailure: state.items != null,
        );
        return failure;
    }
  }

  /// Lecture silencieuse déclenchée par un événement temps réel, la
  /// reconnexion ou le retour au premier plan : contenu à jour, groupes
  /// disparus retirés, ordre conservé. Annonce discrètement un changement
  /// visible.
  Future<void> refreshQuietly() async {
    if (state.items == null) {
      await load();
      return;
    }
    final generation = ++_generation;
    final result = await ref.read(homeRepositoryProvider).load();
    if (!ref.mounted || generation != _generation) return;
    if (result is! Ok<HomeData>) return;
    final current = state.items;
    if (current == null) return;
    final fresh = result.value.groups;
    final merge = mergeHomeUpdate(current, fresh);
    final visible = hasMeaningfulHomeChange(current, merge.items) || merge.orderChanged;
    state = state.copyWith(
      items: merge.items,
      fresh: fresh,
      orderPending: merge.orderChanged,
      loading: false,
    );
    if (visible) {
      ref.read(announcerProvider).announce('Liste des groupes mise à jour.');
    }
  }

  /// Demande de rafraîchissement poussée par le temps réel : les demandes
  /// rapprochées sont coalescées (une rafale de 20 notifications ne fait pas
  /// 20 lectures de l'accueil).
  void scheduleRefresh() {
    final delay = ref.read(homeRefreshDebounceProvider);
    _debounce?.cancel();
    if (delay == Duration.zero) {
      refreshQuietly().ignore();
      return;
    }
    _debounce = Timer(delay, () {
      if (ref.mounted) refreshQuietly().ignore();
    });
  }

  /// Applique l'ordre serveur déjà connu (sans réseau).
  void applyKnownOrder() {
    final fresh = state.fresh;
    if (state.orderPending && fresh != null) {
      state = state.copyWith(items: fresh, fresh: fresh, orderPending: false);
    }
  }

  /// Retour sur l'écran : l'ordre serveur déjà connu est appliqué, puis une
  /// lecture silencieuse complète.
  void applyPendingOrder() {
    applyKnownOrder();
    refreshQuietly().ignore();
  }

  /// Relit puis applique l'ordre (après une action de l'utilisateur). Renvoie
  /// `true` si la lecture a abouti.
  Future<bool> _reloadApplyingOrder() async {
    final generation = ++_generation;
    final result = await ref.read(homeRepositoryProvider).load();
    if (!ref.mounted || generation != _generation) return false;
    if (result is Ok<HomeData>) {
      state = state.copyWith(
        items: result.value.groups,
        fresh: result.value.groups,
        orderPending: false,
        loading: false,
      );
      return true;
    }
    return false;
  }

  void _setBusy(String groupId, {required bool busy}) {
    final next = {...state.busyIds};
    if (busy) {
      next.add(groupId);
    } else {
      next.remove(groupId);
    }
    state = state.copyWith(busyIds: next);
  }

  /// Exécute une action sur un groupe, une seule à la fois par groupe : un
  /// double appui renvoie [HomeActionResult.ignoredBusy].
  Future<HomeActionResult> _act(
    String groupId,
    Future<Result<Object?>> Function() action,
    String announcement,
  ) async {
    if (state.busyIds.contains(groupId)) return HomeActionResult.ignoredBusy;
    _setBusy(groupId, busy: true);
    try {
      final result = await action();
      if (!ref.mounted) return HomeActionResult.done;
      switch (result) {
        case Ok():
          final reloaded = await _reloadApplyingOrder();
          if (ref.mounted) {
            // Si la relecture échoue, la liste affichée n'est pas celle du
            // serveur : on ne dit pas « épinglé en haut ».
            ref.read(announcerProvider).announce(
                  reloaded
                      ? announcement
                      : "Action effectuée, mais la liste n'a pas pu être actualisée.",
                );
          }
          return HomeActionResult.done;
        case Err(:final failure):
          // 403/404/409 : l'état affiché est périmé, on le relit.
          if (failure is ForbiddenFailure ||
              failure is NotFoundFailure ||
              failure is RejectedFailure) {
            await _reloadApplyingOrder();
          }
          return HomeActionResult.failed(failure);
      }
    } finally {
      if (ref.mounted) _setBusy(groupId, busy: false);
    }
  }

  bool isBusy(String groupId) => state.busyIds.contains(groupId);

  Future<HomeActionResult> pin(HomeGroup g) => _act(
        g.groupId,
        () => ref.read(homeRepositoryProvider).pin(g.groupId),
        '${g.name} épinglé en haut de la liste.',
      );

  Future<HomeActionResult> unpin(HomeGroup g) => _act(
        g.groupId,
        () => ref.read(homeRepositoryProvider).unpin(g.groupId),
        '${g.name} désépinglé.',
      );

  Future<HomeActionResult> move(HomeGroup g, {required bool up}) => _act(
        g.groupId,
        () => ref.read(homeRepositoryProvider).move(g.groupId, up: up),
        up ? "${g.name} monté d'un cran." : "${g.name} descendu d'un cran.",
      );

  /// « Marquer comme lu » : efface les nouveautés du groupe (jamais les
  /// actions attendues, R-233).
  Future<HomeActionResult> markRead(HomeGroup g) async {
    final outcome = await _act(
      g.groupId,
      () => ref.read(notificationRepositoryProvider).markAllRead(groupId: g.groupId),
      'Nouveautés de ${g.name} marquées comme lues.',
    );
    if (outcome.succeeded && ref.mounted) {
      await ref.read(unreadCountProvider.notifier).refresh();
    }
    return outcome;
  }

  Future<HomeActionResult> cancelRequest(HomeGroup g) => _act(
        g.groupId,
        () => ref.read(membershipRepositoryProvider).cancelRequest(g.groupId),
        "Demande d'adhésion à ${g.name} annulée.",
      );

  Future<HomeActionResult> acknowledgeRefusal(HomeGroup g) => _act(
        g.groupId,
        () => ref.read(membershipRepositoryProvider).acknowledgeRefusal(g.groupId),
        '${g.name} retiré de la liste.',
      );

  /// Retire un groupe de la liste affichée sans réseau (groupe quitté dont la
  /// relecture de l'accueil a échoué).
  void forget(String groupId) {
    if (!ref.mounted) return;
    bool keep(HomeGroup g) => g.groupId != groupId;
    state = state.copyWith(
      items: state.items?.where(keep).toList(),
      fresh: state.fresh?.where(keep).toList(),
    );
  }

  /// Après avoir quitté un groupe ou envoyé une demande d'adhésion. Renvoie

  /// `true` si la liste a pu être relue.
  Future<bool> reload() => _reloadApplyingOrder();
}
