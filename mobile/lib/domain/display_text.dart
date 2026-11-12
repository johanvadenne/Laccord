/// Texte libre venu du serveur (titres, lieux, descriptions, noms), affiché tel
/// quel mais sans les caractères qui permettent de maquiller un libellé :
/// contrôles bidirectionnels (U+202A-202E, U+2066-2069), invisibles
/// (U+200B-200F) et BOM (U+FEFF). La longueur affichée est bornée.
library;

/// Longueur maximale (en caractères) d'un titre, d'un nom ou d'un lieu.
const int maxLabelLength = 300;

/// Longueur maximale (en caractères) d'un texte long (annonce, description).
const int maxBodyLength = 20000;

/// Libellé affiché quand il ne reste rien de visible.
const String untitledLabel = '(sans titre)';

bool _isHidden(int rune) =>
    (rune >= 0x202A && rune <= 0x202E) ||
    (rune >= 0x2066 && rune <= 0x2069) ||
    (rune >= 0x200B && rune <= 0x200F) ||
    rune == 0xFEFF;

/// Retire les caractères invisibles et bidirectionnels, puis borne à
/// [maxLength] caractères (au point de code, jamais au milieu d'un emoji) en
/// terminant par « … ».
String sanitizeDisplay(String raw, {int maxLength = maxBodyLength}) {
  final runes = [
    for (final r in raw.runes)
      if (!_isHidden(r)) r,
  ];
  if (runes.length <= maxLength) return String.fromCharCodes(runes);
  return '${String.fromCharCodes(runes.take(maxLength - 1))}…';
}

/// Libellé court obligatoire (titre, nom) : « (sans titre) » s'il ne reste
/// rien de visible.
String sanitizeLabel(String raw) {
  final clean = sanitizeDisplay(raw, maxLength: maxLabelLength);
  return clean.trim().isEmpty ? untitledLabel : clean;
}

/// Libellé court facultatif (lieu, nom d'auteur) : `null` s'il ne reste rien
/// de visible.
String? sanitizeOptional(String? raw) {
  if (raw == null) return null;
  final clean = sanitizeDisplay(raw, maxLength: maxLabelLength).trim();
  return clean.isEmpty ? null : clean;
}

/// Texte long (annonce, description, motif).
String sanitizeBody(String raw) => sanitizeDisplay(raw);

/// Texte long facultatif : `null` s'il ne reste rien de visible.
String? sanitizeBodyOrNull(String? raw) {
  if (raw == null) return null;
  final clean = sanitizeDisplay(raw);
  return clean.trim().isEmpty ? null : clean;
}
