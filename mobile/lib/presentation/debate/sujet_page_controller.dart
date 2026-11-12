/// Contrôleur de la page d'un sujet (tranche 16).
///
/// - Une lecture lente d'un autre sujet ou d'une génération précédente
///   n'écrase jamais l'état courant (compteur de génération).
/// - Une actualisation qui échoue garde le contenu affiché et son heure.
/// - Les écritures ne sont jamais optimistes : l'état suit la réponse du
///   serveur (relecture après chaque écriture réussie).
library;

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/access_models.dart';
import '../../domain/choix_models.dart';
import '../../domain/debate_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/models.dart';
import '../../domain/result.dart';
import '../../domain/review_models.dart';
import '../providers.dart';
import 'debate_providers.dart';
import 'sujet_page_state.dart';

final sujetPageProvider = NotifierProvider.autoDispose
    .family<SujetPageController, SujetPageState, String>(SujetPageController.new);

class SujetPageController extends Notifier<SujetPageState> {
  SujetPageController(this.sujetId);

  final String sujetId;
  int _generation = 0;

  @override
  SujetPageState build() {
    // Une autre session ne retrouve jamais l'état de la précédente.
    ref.watch(sessionProvider.select((s) => s.status));
    ref.onDispose(() => _generation++);
    Future<void>.microtask(load);
    return const SujetPageState();
  }

  Future<void> load() async {
    final generation = ++_generation;
    final hadData = state.data != null;
    state = state.copyWith(
      loading: !hadData,
      refreshing: hadData,
      clearFailure: true,
      clearRefreshFailure: true,
    );
    final result = await _fetch(state.data);
    if (!ref.mounted || generation != _generation) return;
    switch (result) {
      case Ok(:final value):
        state = state.copyWith(
          data: value,
          loading: false,
          refreshing: false,
          loadedAt: ref.read(clockProvider)(),
        );
      case Err(:final failure):
        if (hadData && !clearsContent(failure)) {
          state = state.copyWith(
            loading: false,
            refreshing: false,
            refreshFailure: failure,
          );
        } else {
          state = state.copyWith(
            clearData: true,
            loading: false,
            refreshing: false,
            failure: failure,
          );
        }
    }
  }

  /// 403/404 : l'élément n'est plus accessible, plus aucune donnée résiduelle.
  static bool clearsContent(AppFailure f) => f is NotFoundFailure || f is ForbiddenFailure;

  Future<Result<SujetData>> _fetch(SujetData? previous) async {
    final sujetResult = await ref.read(groupRepositoryProvider).getSujet(sujetId);
    final Sujet sujet;
    switch (sujetResult) {
      case Err(:final failure):
        return Err(failure);
      case Ok(:final value):
        sujet = value;
    }
    final meFuture = ref.read(identityRepositoryProvider).me();
    final groupsFuture = ref.read(groupRepositoryProvider).listGroups();
    final namesFuture = ref.read(debateRepositoryProvider).memberNames(sujet.groupId);
    final me = await meFuture;
    final groups = await groupsFuture;
    final names = await namesFuture;
    final Me meValue;
    switch (me) {
      case Err(:final failure):
        return Err(failure);
      case Ok(:final value):
        meValue = value;
    }
    // Groupe introuvable ou lecture en échec : mode inconnu (jamais supposé).
    final group = switch (groups) {
      Ok(:final value) => value.where((g) => g.id == sujet.groupId).firstOrNull,
      Err() => null,
    };
    final groupMode = group?.anonymatMode;
    final access = SujetAccess(
      sujet: sujet,
      userId: meValue.id,
      membership: meValue.membershipOf(sujet.groupId),
      anonymat: effectiveAnonymat(sujet.anonymatMode, groupMode, groupKnown: group != null),
      deletionPending: meValue.deletionRequested,
    );
    final data = SujetData(
      sujet: sujet,
      me: meValue,
      access: access,
      names: switch (names) {
        Ok(:final value) => memberNamesMap(value),
        Err() => const {},
      },
      namesFailed: names is Err,
    );
    // Rien n'est chargé pour une proposition que l'on ne peut pas voir.
    if (!access.isActive) return Ok(data);
    if (sujet.status == 'EN_ATTENTE_VALIDATION' && !access.canSeePending) return Ok(data);
    return _fetchStage(data, previous);
  }

  Future<Result<SujetData>> _fetchStage(SujetData base, SujetData? previous) async {
    final debate = ref.read(debateRepositoryProvider);
    final discussion = ref.read(discussionRepositoryProvider);
    var data = base;
    final status = base.sujet.status;
    if (status == 'VOTE_INTERET' || status == 'PAS_RETENU' || status == 'DEBAT') {
      final interest = await debate.interest(sujetId);
      switch (interest) {
        case Ok(:final value):
          data = data.copyWith(interest: value);
        case Err(:final failure):
          // En débat, le rappel du vote d'intérêt est accessoire.
          if (status != 'DEBAT' || failure is NetworkFailure) return Err(failure);
      }
    }
    if (status != 'DEBAT') return Ok(data);
    final results = await Future.wait<Result<Object?>>([
      debate.avis(sujetId),
      debate.balance(sujetId),
      discussion.questions(sujetId),
      discussion.problemes(sujetId),
      ref.read(reviewRepositoryProvider).pointsAccord(sujetId),
      ref.read(choixRepositoryProvider).list(sujetId),
    ]);
    // Les points d'accord sont accessoires : leur échec ne bloque pas la page.
    for (final r in results.take(4)) {
      if (r case Err(:final failure)) return Err(failure);
    }
    data = data.copyWith(
      avis: (results[0] as Ok<Object?>).value as AvisSummary,
      balance: (results[1] as Ok<Object?>).value as Balance,
      questions: (results[2] as Ok<Object?>).value as List<Question>,
      problemes: (results[3] as Ok<Object?>).value as List<Probleme>,
      pointsAccord: switch (results[4]) {
        Ok(:final value) => value as PointsAccord,
        Err() => null,
      },
      choix: switch (results[5]) {
        Ok(:final value) => value as List<Choix>,
        Err() => null,
      },
    );
    // Les camps déjà dépliés et les réponses déjà ouvertes sont relus aussi.
    final sides = <Camp, List<Argument>>{};
    for (final side in (previous?.fullSides.keys ?? const <Camp>[])) {
      final list = await debate.arguments(sujetId, side);
      if (list case Ok(:final value)) sides[side] = value;
    }
    final replies = <String, List<Reply>>{};
    for (final id in (previous?.replies.keys ?? const <String>[])) {
      final list = await debate.replies(id);
      if (list case Ok(:final value)) replies[id] = value;
    }
    return Ok(data.copyWith(fullSides: sides, replies: replies));
  }

  // --- Actions -----------------------------------------------------------

  bool isBusy(String key) => state.busy.contains(key);

  /// Exécute [action] une seule fois à la fois pour [key] (double appui sans
  /// effet) ; relit la page après un succès. `null` si une action identique
  /// est déjà en cours.
  Future<Result<T>?> guarded<T>(
    String key,
    Future<Result<T>> Function() action, {
    bool refreshAfter = true,
  }) async {
    if (state.busy.contains(key)) return null;
    state = state.copyWith(busy: {...state.busy, key});
    final result = await action();
    if (!ref.mounted) return result;
    state = state.copyWith(busy: {...state.busy}..remove(key));
    if (refreshAfter) {
      if (result.isOk || _stageEnded(result.failureOrNull)) unawaited(load());
    }
    return result;
  }

  /// Le serveur refuse parce que l'étape ou l'échéance est passée : la page
  /// se rafraîchit sur la nouvelle étape.
  bool _stageEnded(AppFailure? f) =>
      (f is RejectedFailure && f.isConflict) || f is ForbiddenFailure;

  Future<Result<InterestValue>?> voteInterest(InterestValue value) => guarded(
        'interest',
        () => ref.read(debateRepositoryProvider).voteInterest(sujetId, value),
      );

  Future<Result<AvisValue>?> giveAvis(AvisValue value) => guarded(
        'avis',
        () => ref.read(debateRepositoryProvider).giveAvis(sujetId, value),
      );

  Future<Result<ReactionCounts>?> react(Argument a, Reaction r) => guarded(
        'react:${a.id}',
        () => ref.read(debateRepositoryProvider).react(a.id, r),
      );

  /// Charge la liste complète d'un camp (« Voir les N autres »).
  Future<Result<List<Argument>>?> loadSide(Camp side) async {
    final result = await guarded(
      'side:${side.api}',
      () => ref.read(debateRepositoryProvider).arguments(sujetId, side),
      refreshAfter: false,
    );
    if (result case Ok(:final value) when ref.mounted) {
      final data = state.data;
      if (data != null) {
        state = state.copyWith(
          data: data.copyWith(fullSides: {...data.fullSides, side: value}),
        );
      }
    }
    return result;
  }

  /// Déplie les réponses d'une raison d'être.
  Future<Result<List<Reply>>?> loadReplies(String argumentId) async {
    final result = await guarded(
      'replies:$argumentId',
      () => ref.read(debateRepositoryProvider).replies(argumentId),
      refreshAfter: false,
    );
    if (result case Ok(:final value) when ref.mounted) {
      final data = state.data;
      if (data != null) {
        state = state.copyWith(
          data: data.copyWith(replies: {...data.replies, argumentId: value}),
        );
      }
    }
    return result;
  }

  void collapseReplies(String argumentId) {
    final data = state.data;
    if (data == null) return;
    state = state.copyWith(
      data: data.copyWith(replies: {...data.replies}..remove(argumentId)),
    );
  }

  /// Écrit [action] en neutralisant l'écho temps réel de sa propre
  /// publication ; relit la page ensuite.
  Future<Result<T>?> ownWrite<T>(String key, Future<Result<T>> Function() action) async {
    final banner = ref.read(newContributionsProvider.notifier);
    banner.beginOwnWrite(sujetId);
    try {
      return await guarded(key, action);
    } finally {
      banner.endOwnWrite(sujetId);
    }
  }
}
