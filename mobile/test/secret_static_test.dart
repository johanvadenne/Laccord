import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Secret des votes : garde-fous statiques sur le code de l'application.
void main() {
  final files = [
    for (final e in Directory('lib').listSync(recursive: true))
      if (e is File && e.path.endsWith('.dart')) e,
  ];

  test('aucun print / debugPrint / journal dans le code', () {
    final offenders = <String>[];
    final pattern = RegExp(r'\b(print|debugPrint|debugPrintStack|log)\s*\(|dart:developer');
    for (final f in files) {
      final source = f.readAsStringSync();
      if (pattern.hasMatch(source)) offenders.add(f.path);
    }
    expect(offenders, isEmpty, reason: offenders.join('\n'));
  });

  test('le stockage persistant n\'est utilisé que par la session', () {
    final offenders = <String>[];
    for (final f in files) {
      final source = f.readAsStringSync();
      final storage = source.contains('flutter_secure_storage') ||
          source.contains('shared_preferences') ||
          source.contains('dart:io');
      final allowed = f.path.replaceAll(r'\', '/').endsWith('data/session_storage.dart') ||
          f.path.replaceAll(r'\', '/').endsWith('presentation/external_actions.dart');
      if (storage && !allowed) offenders.add(f.path);
    }
    expect(offenders, isEmpty, reason: offenders.join('\n'));
  });

  test('une valeur de vote n\'entre jamais dans un chemin ni une requête d\'URL', () {
    final source = File('lib/data/http_debate_repositories.dart').readAsStringSync();
    final calls = RegExp(r"_api\.(?:get|post|put|patch)\(\s*'((?:\$\{[^}]*\}|[^'\\]|\\.)*)'");
    for (final m in calls.allMatches(source)) {
      final path = m.group(1)!;
      expect(path.contains('.api'), isFalse, reason: path);
      expect(path.contains('valeur'), isFalse, reason: path);
    }
    // Aucun paramètre de requête n'accompagne un vote (hors filtre de camp).
    expect(source.contains('vote-final\', query'), isFalse);
    expect(source.contains('vote-interet\', query'), isFalse);
  });

  test('les dépôts du débat ne conservent aucune valeur de vote', () {
    final source = File('lib/data/http_debate_repositories.dart').readAsStringSync();
    // Aucun champ d'instance autre que le client HTTP.
    final fields = RegExp(r'^\s+(?:final|late|var)\s+(?!ApiClient)[A-Za-z<>?, ]+\s+_?\w+\s*[;=]', multiLine: true);
    expect(fields.allMatches(source), isEmpty);
  });
}
