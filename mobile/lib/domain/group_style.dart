/// Identité visuelle d'un groupe : initiale et couleur stables (même
/// identifiant, même couleur, d'un écran et d'une session à l'autre).
library;

/// Fonds des initiales : chacun porte du texte blanc à 4,5:1 au moins
/// (vérifié par `test/contrast_test.dart`).
const List<int> groupColorValues = [
  0xFF0F5E63, // bleu-vert profond (primaire de la charte)
  0xFF1D4ED8, // bleu
  0xFF6B21A8, // violet
  0xFF9A3412, // terre cuite
  0xFF166534, // vert forêt
  0xFFA21CAF, // prune
  0xFF475569, // ardoise
  0xFF854D0E, // brun
];

int _fnv1a(String value) {
  var h = 2166136261;
  for (final unit in value.codeUnits) {
    h ^= unit;
    h = (h * 16777619) & 0xFFFFFFFF;
  }
  return h;
}

/// Couleur (valeur ARGB) stable pour un identifiant de groupe.
int groupColorValue(String key) =>
    groupColorValues[_fnv1a(key) % groupColorValues.length];

/// Initiale affichée dans la pastille : première lettre ou chiffre du nom.
String groupInitial(String name) {
  final match = RegExp(r'[\p{L}\p{N}]', unicode: true).firstMatch(name.trim());
  return match == null ? '?' : match.group(0)!.toUpperCase();
}
