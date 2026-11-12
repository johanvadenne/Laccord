import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/data/http_repositories.dart' show pathId;

/// SEC-3 : un identifiant n'entre jamais dans un chemin d'API sans `pathId`
/// (encodage des séparateurs, `?`, `#`, `..`). Test statique des dépôts.
void main() {
  final files = [
    File('lib/data/http_repositories.dart'),
    File('lib/data/http_community_repositories.dart'),
    File('lib/data/http_debate_repositories.dart'),
  ];

  /// Premier littéral de chaîne qui suit chaque appel `_api.xxx(`.
  Iterable<String> pathLiterals(String source) sync* {
    final call = RegExp(r"_api\.(?:get|post|put|patch|getText)\(\s*'((?:\$\{[^}]*\}|[^'\\]|\\.)*)'");
    for (final m in call.allMatches(source)) {
      yield m.group(1)!;
    }
  }

  test('les dépôts appellent bien l\'API avec des littéraux de chemin', () {
    final all = [for (final f in files) ...pathLiterals(f.readAsStringSync())];
    expect(all.length, greaterThan(40));
  });

  test('chaque interpolation d\'un chemin passe par pathId', () {
    final offenders = <String>[];
    for (final file in files) {
      for (final path in pathLiterals(file.readAsStringSync())) {
        // $nu : interpolation d'un identifiant sans accolades.
        if (RegExp(r'\$[A-Za-z_]').hasMatch(path)) offenders.add('${file.path}: $path');
        for (final m in RegExp(r'\$\{([^}]*)\}').allMatches(path)) {
          final expr = m.group(1)!.trim();
          final isPathId = RegExp(r'^pathId\(\w+\)$').hasMatch(expr);
          // Alternative entre deux littéraux constants (monter / descendre).
          final isConstantChoice = RegExp(r"^\w+ \? '[a-z-]+' : '[a-z-]+'$").hasMatch(expr);
          if (!isPathId && !isConstantChoice) offenders.add('${file.path}: $path -> $expr');
        }
      }
    }
    expect(offenders, isEmpty, reason: offenders.join('\n'));
  });

  group('pathId', () {
    test('encode séparateurs, ? et #', () {
      expect(pathId('a/b'), 'a%2Fb');
      expect(pathId('a?b#c'), 'a%3Fb%23c');
      expect(pathId('é'), '%C3%A9');
    });

    test('. et .. ne remontent jamais dans l\'arborescence', () {
      expect(pathId('..'), isNot('..'));
      expect(pathId('.'), isNot('.'));
      expect(pathId('..'), contains('%2E'));
    });
  });
}
