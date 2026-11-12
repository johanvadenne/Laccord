/// Énumération dont chaque valeur porte le code exact utilisé par l'API
/// (`openapi/openapi.json`). Les spécifications de contrat en dérivent leurs
/// listes de valeurs, ce qui évite toute divergence silencieuse.
abstract interface class ApiEnum {
  String get api;
}

/// Code porté par la valeur `inconnu` d'une énumération d'affichage : il ne
/// correspond à aucun code de l'API et n'entre pas dans les contrats.
const String unknownApiCode = '';

/// Valeur d'énumération inconnue d'une énumération qui pilote une ACTION
/// (réponse d'événement, valeur de réponse d'un sondage, format) : l'élément
/// ne peut pas être affiché sans risque d'erreur, il est écarté.
class UnknownEnumException extends FormatException {
  const UnknownEnumException(super.message);
}

/// Convertit un code de l'API ; un code inconnu lève [UnknownEnumException]
/// (à réserver aux énumérations qui pilotent une action).
T parseEnum<T extends ApiEnum>(List<T> values, Object? raw) {
  for (final value in values) {
    if (value.api == raw) return value;
  }
  throw UnknownEnumException('valeur inconnue : $raw');
}

/// Convertit un code d'affichage : un code que l'application ne connaît pas
/// (version plus récente de l'API) donne [fallback], l'élément s'affiche en
/// version dégradée au lieu de rendre l'écran inutilisable.
T parseEnumOr<T extends ApiEnum>(List<T> values, Object? raw, T fallback) {
  for (final value in values) {
    if (value.api == raw) return value;
  }
  return fallback;
}

/// Codes de l'API d'une énumération (pour les spécifications de contrat) ;
/// la valeur de repli `inconnu` n'en fait pas partie.
List<String> apiCodes<T extends ApiEnum>(List<T> values) =>
    [for (final v in values) if (v.api != unknownApiCode) v.api];
