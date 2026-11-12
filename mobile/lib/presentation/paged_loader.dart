import 'package:flutter/foundation.dart';

import '../domain/announcement_models.dart' show PagedResult;
import '../domain/failure.dart';
import '../domain/result.dart';

typedef PageFetch<T> = Future<Result<PagedResult<T>>> Function(int offset);

/// Liste paginée avec filtres : charge la première page, puis « Voir plus ».
///
/// Chaque changement de filtre ([reset]) ou rechargement incrémente une
/// génération : la réponse d'une requête périmée n'écrit jamais l'état (pas de
/// mélange de pages de filtres différents, pas de doublon en cas de double
/// appui sur « Voir plus »).
class PagedLoader<T> extends ChangeNotifier {
  PagedLoader({required this.idOf});

  /// Identifiant d'un élément (déduplication si les données bougent entre
  /// deux pages).
  final String Function(T item) idOf;

  PageFetch<T>? _fetch;
  int _generation = 0;
  bool _disposed = false;

  List<T> items = const [];
  int total = 0;

  /// Première page en cours de chargement (liste vide à l'écran).
  bool loading = false;
  bool loadingMore = false;

  /// Échec de la première page (aucun élément à montrer).
  AppFailure? failure;

  /// Échec d'une page suivante (la liste déjà chargée reste affichée).
  AppFailure? moreFailure;

  bool get hasMore => items.length < total;
  bool get isLoaded => !loading && failure == null && _fetch != null;

  /// Repart de zéro avec un nouveau jeu de filtres.
  Future<void> reset(PageFetch<T> fetch) {
    _fetch = fetch;
    return reload();
  }

  /// Recharge la première page avec les filtres courants.
  Future<void> reload() async {
    final fetch = _fetch;
    if (fetch == null) return;
    final generation = ++_generation;
    loading = true;
    loadingMore = false;
    failure = null;
    moreFailure = null;
    items = const [];
    total = 0;
    _notify();
    final result = await fetch(0);
    if (_disposed || generation != _generation) return;
    loading = false;
    switch (result) {
      case Ok(:final value):
        items = value.items;
        total = value.total;
      case Err(:final failure):
        this.failure = failure;
    }
    _notify();
  }

  /// Relecture silencieuse (retour d'un écran de détail) : la liste reste
  /// affichée, avec sa position de défilement, jusqu'à l'arrivée des données
  /// fraîches. Les pages déjà chargées sont relues ; au moindre échec la liste
  /// affichée est conservée telle quelle.
  Future<void> refreshSilently() async {
    final fetch = _fetch;
    if (fetch == null || loading) return;
    final generation = ++_generation;
    loadingMore = false; // un « Voir plus » en vol devient périmé
    final wanted = items.length;
    final collected = <T>[];
    final ids = <String>{};
    var freshTotal = total;
    do {
      final result = await fetch(collected.length);
      if (_disposed || generation != _generation) return;
      if (result is! Ok<PagedResult<T>>) return;
      final page = result.value;
      freshTotal = page.total;
      if (page.items.isEmpty) break;
      for (final item in page.items) {
        if (ids.add(idOf(item))) collected.add(item);
      }
    } while (collected.length < wanted && collected.length < freshTotal);
    items = collected;
    total = freshTotal;
    failure = null;
    moreFailure = null;
    _notify();
  }

  /// Page suivante ; sans effet pendant un chargement (double appui).

  Future<void> loadMore() async {
    final fetch = _fetch;
    if (fetch == null || loading || loadingMore || !hasMore) return;
    final generation = _generation;
    loadingMore = true;
    moreFailure = null;
    _notify();
    final result = await fetch(items.length);
    if (_disposed || generation != _generation) return;
    loadingMore = false;
    switch (result) {
      case Ok(:final value):
        final known = {for (final item in items) idOf(item)};
        items = [
          ...items,
          for (final item in value.items)
            if (!known.contains(idOf(item))) item,
        ];
        total = value.total;
      case Err(:final failure):
        moreFailure = failure;
    }
    _notify();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
