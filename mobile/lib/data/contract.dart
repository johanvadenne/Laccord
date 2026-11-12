/// Description minimale des réponses de l'API, utilisée de deux façons :
///
/// 1. à l'exécution, chaque réponse est validée contre sa [Spec] avant
///    conversion en modèle du domaine : champ obligatoire manquant, type
///    incorrect ou nullabilité -> [FormatException] (une énumération inconnue
///    est tolérée : voir [strictEnumValidation])
///    (devenue `InvalidResponseFailure` par les dépôts, jamais un crash) ;
///    les champs inconnus de l'API sont ignorés ;
/// 2. à la vérification, `test/openapi_contract_test.dart` compare chaque
///    [Spec] au schéma de `openapi/openapi.json` pour détecter toute dérive.
library;

/// Rejette les valeurs d'énumération hors contrat. Désactivé à l'exécution (une
/// API plus récente ne doit jamais rendre un écran inutilisable : chaque DTO
/// choisit un repli ou écarte l'élément) ; activé par le seul test de dérive
/// `openapi_contract_test`.
bool strictEnumValidation = false;

sealed class Spec {
  const Spec({this.nullable = false});

  /// Accepte `null` (équivalent de `nullable: true` dans OpenAPI).
  final bool nullable;

  /// Lève une [FormatException] si [json] ne respecte pas la spécification.
  void validate(Object? json, [String path = r'$']) {
    if (json == null) {
      if (nullable) return;
      throw FormatException('valeur nulle interdite : $path');
    }
    check(json, path);
  }

  /// Vérifie une valeur non nulle.
  void check(Object json, String path);
}

final class StrSpec extends Spec {
  const StrSpec({super.nullable});

  @override
  void check(Object json, String path) {
    if (json is! String) throw FormatException('texte attendu : $path');
  }
}

final class IntSpec extends Spec {
  const IntSpec({super.nullable});

  @override
  void check(Object json, String path) {
    final ok = json is int || (json is double && json == json.truncateToDouble());
    if (!ok) throw FormatException('entier attendu : $path');
  }
}

/// Nombre quelconque (`type: number` dans OpenAPI).
final class NumSpec extends Spec {
  const NumSpec({super.nullable});

  @override
  void check(Object json, String path) {
    if (json is! num) throw FormatException('nombre attendu : $path');
  }
}

final class BoolSpec extends Spec {
  const BoolSpec({super.nullable});

  @override
  void check(Object json, String path) {
    if (json is! bool) throw FormatException('booléen attendu : $path');
  }
}

final class EnumSpec extends Spec {
  const EnumSpec(this.values, {super.nullable});

  final List<String> values;

  @override
  void check(Object json, String path) {
    if (json is! String) throw FormatException('texte attendu : $path');
    if (strictEnumValidation && !values.contains(json)) {
      throw FormatException('valeur inconnue : $path');
    }
  }
}

final class ListSpec extends Spec {
  const ListSpec(this.item, {super.nullable});

  final Spec item;

  @override
  void check(Object json, String path) {
    if (json is! List<Object?>) throw FormatException('liste attendue : $path');
    for (var i = 0; i < json.length; i++) {
      item.validate(json[i], '$path[$i]');
    }
  }
}

final class ObjSpec extends Spec {
  const ObjSpec({
    required this.required,
    this.optional = const {},
    super.nullable,
  });

  /// Champs toujours présents dans la réponse.
  final Map<String, Spec> required;

  /// Champs parfois absents de la réponse.
  final Map<String, Spec> optional;

  @override
  void check(Object json, String path) {
    if (json is! Map<String, dynamic>) {
      throw FormatException('objet attendu : $path');
    }
    required.forEach((key, spec) {
      if (!json.containsKey(key)) {
        throw FormatException('champ manquant : $path.$key');
      }
      spec.validate(json[key], '$path.$key');
    });
    optional.forEach((key, spec) {
      if (json.containsKey(key)) spec.validate(json[key], '$path.$key');
    });
  }
}

/// Objet JSON dont les clés sont libres (`additionalProperties` d'OpenAPI) :
/// chaque valeur est validée par [value].
final class MapSpec extends Spec {
  const MapSpec(this.value, {super.nullable});

  final Spec value;

  @override
  void check(Object json, String path) {
    if (json is! Map<String, dynamic>) throw FormatException('objet attendu : $path');
    json.forEach((key, v) => value.validate(v, '$path.$key'));
  }
}
