/// Échecs typés d'un appel. Chaque cas porte un message français affichable :
/// l'interface n'affiche jamais de trace ni de message technique brut.
sealed class AppFailure {
  const AppFailure();

  String get userMessage;
}

/// 401 : session absente ou expirée.
final class UnauthenticatedFailure extends AppFailure {
  const UnauthenticatedFailure();

  @override
  String get userMessage => 'Votre session a expiré. Reconnectez-vous.';
}

/// 403 : accès refusé. Aucune donnée résiduelle ne doit être affichée.
///
/// Seuls les refus dont le message de l'API est sûr et utile sont repris tels
/// quels (projet clos, résultats masqués) ; tout autre 403 reste neutre.
final class ForbiddenFailure extends AppFailure {
  const ForbiddenFailure({this.code, this.apiMessage});

  final String? code;
  final String? apiMessage;

  /// Codes dont le message de l'API explique un refus attendu.
  static const Set<String> explainedCodes = {
    'PROJECT_CLOSED',
    'RESULTS_HIDDEN',
    'RESTRICTED',
  };

  /// La suppression du compte est en cours (tranche 15) : la session est
  /// restreinte, seule l'annulation reste possible.
  bool get isDeletionPending => code == 'ACCOUNT_DELETION_PENDING';

  bool get isProjectClosed => code == 'PROJECT_CLOSED';

  /// Restriction de participation prononcée par la modération.
  bool get isRestricted => code == 'RESTRICTED';

  @override
  String get userMessage {
    if (isDeletionPending) {
      return 'Votre suppression de compte est en cours : vous pouvez seulement '
          "l'annuler.";
    }
    final message = apiMessage;
    if (explainedCodes.contains(code) && message != null && message.isNotEmpty) {
      return message;
    }
    return "Vous n'avez pas accès à cet élément.";
  }

  /// Message d'un refus d'ÉCRITURE : l'API explique pourquoi (« Seul l'auteur
  /// peut modifier cette contribution », « Seul un membre actif… »). Jamais
  /// utilisé pour une lecture, où un 403 reste neutre (aucune donnée résiduelle).
  String get writeMessage {
    final message = apiMessage;
    if (!isDeletionPending && message != null && message.isNotEmpty) return message;
    return userMessage;
  }
}

/// 404 : élément introuvable (ou masqué).
final class NotFoundFailure extends AppFailure {
  const NotFoundFailure();

  @override
  String get userMessage =>
      "Cet élément n'existe pas ou n'est plus disponible.";
}

/// Réseau indisponible, délai dépassé.
final class NetworkFailure extends AppFailure {
  const NetworkFailure();

  @override
  String get userMessage =>
      'Connexion impossible. Vérifiez votre accès à internet puis réessayez.';
}

/// 400 / 429 : refus métier, message fourni par l'API (en français).
final class RejectedFailure extends AppFailure {
  const RejectedFailure({
    required this.code,
    required this.message,
    this.fieldErrors = const {},
  });

  final String code;
  final String message;

  /// Messages par champ d'une validation refusée (clé = chemin du champ).
  final Map<String, String> fieldErrors;

  /// Vrai pour un refus métier (étape terminée, doublon…), faux pour une validation de champs.
  bool get isConflict => code != 'VALIDATION' && code != 'INVALID_INPUT';

  @override
  String get userMessage => message;
}

/// 5xx ou statut inattendu.
final class ServerFailure extends AppFailure {
  const ServerFailure();

  @override
  String get userMessage =>
      'Le service rencontre un problème. Réessayez dans quelques instants.';
}

/// Réponse 2xx dont le corps ne respecte pas le contrat.
final class InvalidResponseFailure extends AppFailure {
  const InvalidResponseFailure();

  @override
  String get userMessage =>
      'La réponse du service est inattendue. Réessayez dans quelques instants.';
}

/// Configuration refusée avant tout envoi (ex. http en version de production).
final class ConfigurationFailure extends AppFailure {
  const ConfigurationFailure();

  @override
  String get userMessage =>
      "L'application est mal configurée : l'adresse du service doit utiliser https.";
}

/// Redirection (3xx) : jamais suivie, car elle pourrait emporter le cookie de
/// session vers un autre hôte.
final class RedirectFailure extends AppFailure {
  const RedirectFailure();

  @override
  String get userMessage =>
      "Le service a répondu par une redirection non autorisée. Vérifiez l'adresse configurée.";
}

/// Le stockage sécurisé de l'appareil refuse ou perd la session.
final class StorageFailure extends AppFailure {
  const StorageFailure();

  @override
  String get userMessage => "Impossible d'enregistrer la session sur cet appareil.";
}

/// 429 : trop de requêtes. Message de l'API si présent, délai conseillé
/// (en-tête `Retry-After`) si fourni.
final class RateLimitedFailure extends AppFailure {
  const RateLimitedFailure({this.message, this.retryAfterSeconds});

  final String? message;
  final int? retryAfterSeconds;

  @override
  String get userMessage {
    final m = message;
    if (m != null && m.isNotEmpty) return m;
    return "Trop d'actions en peu de temps. Réessayez dans un instant.";
  }
}

/// 503 : service momentanément indisponible. `SEALING_PENDING` : sondage
/// anonyme terminé dont les réponses ne sont pas encore mises sous scellé.
final class UnavailableFailure extends AppFailure {
  const UnavailableFailure({this.code, this.retryAfterSeconds});

  final String? code;
  final int? retryAfterSeconds;

  bool get isSealingPending => code == 'SEALING_PENDING';

  @override
  String get userMessage {
    if (isSealingPending) {
      return 'Les réponses de ce sondage anonyme sont en cours de mise sous '
          'scellé : les résultats seront disponibles dans un instant. '
          '${_retryText(retryAfterSeconds)}';
    }
    return 'Le service est momentanément indisponible. '
        '${_retryText(retryAfterSeconds)}';
  }
}

String _retryText(int? seconds) {
  if (seconds == null) return 'Réessayez dans quelques instants.';
  if (seconds < 60) {
    return seconds <= 1
        ? 'Réessayez dans environ 1 seconde.'
        : 'Réessayez dans environ $seconds secondes.';
  }
  final minutes = (seconds / 60).round();
  return minutes <= 1
      ? 'Réessayez dans environ 1 minute.'
      : 'Réessayez dans environ $minutes minutes.';
}
