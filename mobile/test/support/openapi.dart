import 'dart:convert';
import 'dart:io';

import 'package:laccord_mobile/data/contract.dart';

/// Accès à `openapi/openapi.json` (source de vérité du contrat de l'API).
class OpenApi {
  OpenApi._(this.doc);

  final Map<String, dynamic> doc;

  static OpenApi? _cached;

  /// Le test s'exécute depuis `mobile/` : le contrat est au dossier parent.
  static OpenApi load() => _cached ??= OpenApi._(
        jsonDecode(File('../openapi/openapi.json').readAsStringSync())
            as Map<String, dynamic>,
      );

  Map<String, dynamic>? _operation(String method, String path) {
    final paths = doc['paths'] as Map<String, dynamic>;
    final item = paths[path] as Map<String, dynamic>?;
    return item?[method.toLowerCase()] as Map<String, dynamic>?;
  }

  /// Schéma JSON de la réponse [status], ou `null` s'il n'est pas décrit.
  Map<String, dynamic>? responseSchema(String method, String path, int status) {
    final op = _operation(method, path);
    final response = (op?['responses'] as Map<String, dynamic>?)?['$status']
        as Map<String, dynamic>?;
    final content = response?['content'] as Map<String, dynamic>?;
    final json = content?['application/json'] as Map<String, dynamic>?;
    return json?['schema'] as Map<String, dynamic>?;
  }

  Map<String, dynamic>? requestSchema(String method, String path) {
    final op = _operation(method, path);
    final body = op?['requestBody'] as Map<String, dynamic>?;
    final content = body?['content'] as Map<String, dynamic>?;
    final json = content?['application/json'] as Map<String, dynamic>?;
    return json?['schema'] as Map<String, dynamic>?;
  }

  /// Paramètres de requête déclarés (nom -> schéma).
  Map<String, Map<String, dynamic>> queryParams(String method, String path) {
    final op = _operation(method, path);
    final params = (op?['parameters'] as List<dynamic>?) ?? const [];
    return {
      for (final p in params.cast<Map<String, dynamic>>())
        if (p['in'] == 'query') p['name'] as String: p['schema'] as Map<String, dynamic>,
    };
  }

  bool hasOperation(String method, String path) => _operation(method, path) != null;

  /// Statuts de réponse décrits pour une opération.
  Iterable<int> statuses(String method, String path) {
    final op = _operation(method, path);
    final responses = op?['responses'] as Map<String, dynamic>? ?? const {};
    return responses.keys.map(int.parse);
  }
}

bool _nullable(Map<String, dynamic> schema) => schema['nullable'] == true;

/// Valide [value] contre un sous-ensemble de JSON Schema (type, nullable,
/// enum, properties, required, items). Renvoie la liste des violations.
List<String> validateAgainstSchema(
  Map<String, dynamic> schema,
  Object? value, [
  String path = r'$',
]) {
  if (value == null) {
    return _nullable(schema) ? const [] : ['$path : null interdit'];
  }
  final errors = <String>[];
  final enumValues = schema['enum'] as List<dynamic>?;
  if (enumValues != null && !enumValues.contains(value)) {
    errors.add('$path : $value hors énumération $enumValues');
  }
  switch (schema['type']) {
    case 'string':
      if (value is! String) errors.add('$path : texte attendu');
    case 'integer':
      if (value is! int) errors.add('$path : entier attendu');
    case 'number':
      if (value is! num) errors.add('$path : nombre attendu');
    case 'boolean':
      if (value is! bool) errors.add('$path : booléen attendu');
    case 'array':
      if (value is! List<dynamic>) {
        errors.add('$path : liste attendue');
      } else {
        final items = schema['items'] as Map<String, dynamic>?;
        if (items != null) {
          for (var i = 0; i < value.length; i++) {
            errors.addAll(validateAgainstSchema(items, value[i], '$path[$i]'));
          }
        }
      }
    case 'object':
      if (value is! Map<String, dynamic>) {
        errors.add('$path : objet attendu');
      } else {
        final props = (schema['properties'] as Map<String, dynamic>?) ?? const {};
        final required = ((schema['required'] as List<dynamic>?) ?? const [])
            .cast<String>();
        for (final key in required) {
          if (!value.containsKey(key)) errors.add('$path.$key : champ requis absent');
        }
        for (final entry in value.entries) {
          final sub = props[entry.key] as Map<String, dynamic>?;
          if (sub != null) {
            errors.addAll(validateAgainstSchema(sub, entry.value, '$path.${entry.key}'));
          } else if (props.isNotEmpty) {
            errors.add('$path.${entry.key} : champ inconnu du contrat');
          } else if (schema['additionalProperties'] is Map<String, dynamic>) {
            errors.addAll(validateAgainstSchema(
              schema['additionalProperties'] as Map<String, dynamic>,
              entry.value,
              '$path.${entry.key}',
            ));
          }
        }
      }
  }
  return errors;
}

/// Variantes d'instances générées depuis un schéma.
enum SampleVariant {
  /// Tous les champs, jamais nuls.
  full,

  /// Champs nullables à `null`, champs facultatifs présents.
  nulls,

  /// Seulement les champs requis, nullables à `null`.
  minimal,
}

final RegExp _dateName = RegExp(r'(At|Avant)$|^echeance$|^day$');

/// Instance valide pour [schema] (dates ISO selon le nom du champ).
Object? sampleFor(
  Map<String, dynamic> schema,
  SampleVariant variant, {
  String name = '',
}) {
  if (_nullable(schema) && variant != SampleVariant.full) return null;
  final enumValues = schema['enum'] as List<dynamic>?;
  if (enumValues != null) {
    return enumValues.first;
  }
  switch (schema['type']) {
    case 'string':
      return _dateName.hasMatch(name) ? '2026-10-24T08:30:00.000Z' : 'valeur';
    case 'integer':
      return 3;
    case 'number':
      return 3;
    case 'boolean':
      return true;
    case 'array':
      final items = schema['items'] as Map<String, dynamic>?;
      if (items == null) return <Object?>[];
      return [sampleFor(items, variant, name: name)];
    case 'object':
      final props = (schema['properties'] as Map<String, dynamic>?) ?? const {};
      final required = ((schema['required'] as List<dynamic>?) ?? const [])
          .cast<String>()
          .toSet();
      final out = <String, Object?>{};
      final extra = schema['additionalProperties'];
      if (props.isEmpty && extra is Map<String, dynamic>) {
        return {'cle': sampleFor(extra, variant, name: name)};
      }
      props.forEach((key, sub) {
        if (variant == SampleVariant.minimal && !required.contains(key)) return;
        out[key] = sampleFor(sub as Map<String, dynamic>, variant, name: key);
      });
      return out;
  }
  return null;
}

String? _schemaType(Map<String, dynamic> schema) => schema['type'] as String?;

/// Compare une [Spec] au schéma OpenAPI : la spécification ne doit jamais être
/// plus stricte que l'API (sinon une réponse valide serait refusée), les
/// énumérations doivent être identiques et chaque champ doit exister.
List<String> compareSpecToSchema(
  Spec spec,
  Map<String, dynamic> schema, [
  String path = r'$',
]) {
  final errors = <String>[];
  if (_nullable(schema) && !spec.nullable) {
    errors.add("$path : l'API peut renvoyer null, la spécification l'interdit");
  }
  final type = _schemaType(schema);
  switch (spec) {
    case StrSpec():
      if (type != 'string') errors.add('$path : type texte attendu, API=$type');
    case IntSpec():
      if (type != 'integer') errors.add('$path : type entier attendu, API=$type');
    case NumSpec():
      if (type != 'number' && type != 'integer') {
        errors.add('$path : type nombre attendu, API=$type');
      }
    case BoolSpec():
      if (type != 'boolean') errors.add('$path : type booléen attendu, API=$type');
    case EnumSpec(:final values):
      final api = ((schema['enum'] as List<dynamic>?) ?? const []).cast<String>();
      if (type != 'string' || api.isEmpty) {
        errors.add("$path : énumération attendue, l'API n'en décrit pas");
      } else {
        final a = {...values};
        final b = {...api};
        if (a.length != b.length || !a.containsAll(b)) {
          errors.add('$path : énumération $values différente de $api');
        }
      }
    case ListSpec(:final item):
      final items = schema['items'] as Map<String, dynamic>?;
      if (type != 'array' || items == null) {
        errors.add('$path : liste attendue, API=$type');
      } else {
        errors.addAll(compareSpecToSchema(item, items, '$path[]'));
      }
    case MapSpec(:final value):
      final extra = schema['additionalProperties'];
      if (type != 'object' || extra is! Map<String, dynamic>) {
        errors.add('$path : objet à clés libres attendu, API=$type');
      } else {
        errors.addAll(compareSpecToSchema(value, extra, '$path{}'));
      }
    case ObjSpec(:final required, :final optional):
      final props = schema['properties'] as Map<String, dynamic>?;
      if (type != 'object' || props == null) {
        errors.add('$path : objet attendu, API=$type');
        break;
      }
      final apiRequired = ((schema['required'] as List<dynamic>?) ?? const [])
          .cast<String>()
          .toSet();
      required.forEach((key, sub) {
        final apiProp = props[key] as Map<String, dynamic>?;
        if (apiProp == null) {
          errors.add("$path.$key : champ absent du contrat de l'API");
          return;
        }
        if (!apiRequired.contains(key)) {
          errors.add("$path.$key : exigé par la spécification mais facultatif pour l'API");
        }
        errors.addAll(compareSpecToSchema(sub, apiProp, '$path.$key'));
      });
      optional.forEach((key, sub) {
        final apiProp = props[key] as Map<String, dynamic>?;
        if (apiProp == null) {
          errors.add("$path.$key : champ absent du contrat de l'API");
          return;
        }
        errors.addAll(compareSpecToSchema(sub, apiProp, '$path.$key'));
      });
  }
  return errors;
}
