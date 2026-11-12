/// État de la page d'un sujet (tranche 16). Tout vit en mémoire le temps de
/// l'écran : rien du débat n'est écrit sur le disque.
library;

import '../../domain/access_models.dart';
import '../../domain/choix_models.dart';
import '../../domain/debate_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/models.dart';
import '../../domain/review_models.dart';

/// Données chargées d'un sujet.
class SujetData {
  const SujetData({
    required this.sujet,
    required this.me,
    required this.access,
    required this.names,
    required this.namesFailed,
    this.interest,
    this.avis,
    this.balance,
    this.fullSides = const {},
    this.replies = const {},
    this.questions,
    this.problemes,
    this.pointsAccord,
    this.choix,
  });

  final Sujet sujet;
  final Me me;
  final SujetAccess access;
  final MemberNames names;

  /// Les noms n'ont pas pu être chargés : « Un membre du groupe » partout.
  final bool namesFailed;
  final InterestSummary? interest;
  final AvisSummary? avis;
  final Balance? balance;

  /// Liste complète d'un camp, chargée par « Voir les N autres ».
  final Map<Camp, List<Argument>> fullSides;

  /// Réponses chargées par raison d'être dépliée.
  final Map<String, List<Reply>> replies;
  final List<Question>? questions;
  final List<Probleme>? problemes;

  /// Jusqu'à trois points d'accord ; absent ou vide : bloc masqué (R-642).
  final PointsAccord? pointsAccord;

  /// Choix à faire du sujet (accessoire : absent si la lecture a échoué).
  final List<Choix>? choix;

  String get userId => me.id;

  /// Raisons d'être affichées pour un camp.
  List<Argument> argumentsOf(Camp side) {
    final full = fullSides[side];
    if (full != null) return full;
    final b = balance;
    if (b == null) return const [];
    return (side == Camp.pour ? b.pour : b.contre).shown;
  }

  BalanceSide? sideOf(Camp side) {
    final b = balance;
    if (b == null) return null;
    return side == Camp.pour ? b.pour : b.contre;
  }

  Argument? findArgument(String id) {
    for (final side in Camp.values) {
      for (final a in argumentsOf(side)) {
        if (a.id == id) return a;
      }
    }
    return null;
  }

  SujetData copyWith({
    Sujet? sujet,
    InterestSummary? interest,
    AvisSummary? avis,
    Balance? balance,
    Map<Camp, List<Argument>>? fullSides,
    Map<String, List<Reply>>? replies,
    List<Question>? questions,
    List<Probleme>? problemes,
    PointsAccord? pointsAccord,
    List<Choix>? choix,
  }) =>
      SujetData(
        sujet: sujet ?? this.sujet,
        me: me,
        access: access,
        names: names,
        namesFailed: namesFailed,
        interest: interest ?? this.interest,
        avis: avis ?? this.avis,
        balance: balance ?? this.balance,
        fullSides: fullSides ?? this.fullSides,
        replies: replies ?? this.replies,
        questions: questions ?? this.questions,
        problemes: problemes ?? this.problemes,
        pointsAccord: pointsAccord ?? this.pointsAccord,
        choix: choix ?? this.choix,
      );
}

class SujetPageState {
  const SujetPageState({
    this.data,
    this.loading = true,
    this.refreshing = false,
    this.failure,
    this.refreshFailure,
    this.loadedAt,
    this.busy = const {},
  });

  final SujetData? data;
  final bool loading;
  final bool refreshing;

  /// Échec du premier chargement (rien à afficher).
  final AppFailure? failure;

  /// Échec d'une actualisation : le contenu déjà affiché reste.
  final AppFailure? refreshFailure;
  final DateTime? loadedAt;

  /// Actions en cours (« react:id », « interest »…) : boutons désactivés.
  final Set<String> busy;

  SujetPageState copyWith({
    SujetData? data,
    bool clearData = false,
    bool? loading,
    bool? refreshing,
    AppFailure? failure,
    bool clearFailure = false,
    AppFailure? refreshFailure,
    bool clearRefreshFailure = false,
    DateTime? loadedAt,
    Set<String>? busy,
  }) =>
      SujetPageState(
        data: clearData ? null : (data ?? this.data),
        loading: loading ?? this.loading,
        refreshing: refreshing ?? this.refreshing,
        failure: clearFailure ? null : (failure ?? this.failure),
        refreshFailure: clearRefreshFailure ? null : (refreshFailure ?? this.refreshFailure),
        loadedAt: loadedAt ?? this.loadedAt,
        busy: busy ?? this.busy,
      );
}
