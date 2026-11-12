/// Lecture typée d'objets JSON déjà validés par une `Spec` (voir
/// `contract.dart`). Toute anomalie restante lève une [FormatException].
library;

import '../domain/api_enum.dart';
import '../domain/display_text.dart';

Map<String, dynamic> asObj(Object? v) {
  if (v is Map<String, dynamic>) return v;
  throw const FormatException('objet attendu');
}

List<Object?> asList(Object? v) {
  if (v is List<Object?>) return v;
  throw const FormatException('liste attendue');
}

String str(Map<String, dynamic> m, String key) {
  final v = m[key];
  if (v is String) return v;
  throw FormatException('texte attendu : $key');
}

String? strOrNull(Map<String, dynamic> m, String key) {
  final v = m[key];
  if (v == null) return null;
  if (v is String) return v;
  throw FormatException('texte attendu : $key');
}

int integer(Map<String, dynamic> m, String key) {
  final v = m[key];
  if (v is int) return v;
  if (v is double && v == v.truncateToDouble()) return v.toInt();
  throw FormatException('entier attendu : $key');
}

int? intOrNull(Map<String, dynamic> m, String key) =>
    m[key] == null ? null : integer(m, key);

bool boolean(Map<String, dynamic> m, String key, {bool fallback = false}) {
  final v = m[key];
  if (v == null) return fallback;
  if (v is bool) return v;
  throw FormatException('booléen attendu : $key');
}

/// Date de l'API en UTC. Une date sans indicateur de fuseau (`Z`, `+02:00`)
/// est traitée comme UTC : jamais interprétée dans le fuseau de l'appareil
/// (le même instant doit s'afficher pareil sur tous les téléphones). `null`
/// si le texte n'est pas une date.
DateTime? parseApiDate(String raw) {
  final text = raw.trim();
  final hasZone = RegExp(r'(Z|z|[+-]\d{2}(:?\d{2})?)$').hasMatch(
    // Le tiret d'une date seule (2026-10-15) n'est pas un fuseau.
    text.contains(RegExp(r'[T ]')) ? text : '${text}T',
  );
  final withZone = hasZone ? text : (text.contains(RegExp(r'[T ]')) ? '${text}Z' : '${text}T00:00:00Z');
  return DateTime.tryParse(withZone)?.toUtc();
}

DateTime dateTime(Map<String, dynamic> m, String key) {
  final parsed = parseApiDate(str(m, key));
  if (parsed == null) throw FormatException('date invalide : $key');
  return parsed;
}


DateTime? dateTimeOrNull(Map<String, dynamic> m, String key) =>
    m[key] == null ? null : dateTime(m, key);

List<Object?> listOf(Map<String, dynamic> m, String key) => asList(m[key]);

/// Convertit chaque élément d'une liste ; un élément dont une énumération qui
/// pilote une action est inconnue ([UnknownEnumException]) est écarté sans
/// casser la liste. Toute autre anomalie reste une violation du contrat.
List<T> parseItems<T>(List<Object?> raw, T Function(Map<String, dynamic>) parse) {
  final items = <T>[];
  for (final r in raw) {
    try {
      items.add(parse(asObj(r)));
    } on UnknownEnumException {
      continue;
    }
  }
  return items;
}

// Texte libre du serveur : affiché tel quel, sans caractères bidirectionnels
// ni invisibles, longueur bornée (voir `domain/display_text.dart`).

/// Titre ou nom obligatoire : « (sans titre) » s'il ne reste rien de visible.
String label(Map<String, dynamic> m, String key) => sanitizeLabel(str(m, key));

/// Libellé facultatif (lieu, auteur) : `null` s'il ne reste rien de visible.
String? labelOrNull(Map<String, dynamic> m, String key) =>
    sanitizeOptional(strOrNull(m, key));

/// Texte long obligatoire (annonce, ligne d'information).
String body(Map<String, dynamic> m, String key) => sanitizeBody(str(m, key));

/// Texte long facultatif (description, motif).
String? bodyOrNull(Map<String, dynamic> m, String key) =>
    sanitizeBodyOrNull(strOrNull(m, key));
