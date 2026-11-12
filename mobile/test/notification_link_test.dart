import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/notification_link.dart';

void main() {
  group('formes de lienUrl produites par l\'API', () {
    test('accueil', () {
      final t = parseLienUrl('/');
      expect(t, isA<HomeTarget>());
      expect(t.location, '/');
    });

    test('page du groupe, membres et demandes d\'adhésion', () {
      expect(parseLienUrl('/groupes/g1').location, '/groupes/g1');
      expect(parseLienUrl('/groupes/g1/membres'), isA<GroupTarget>());
      expect(parseLienUrl('/groupes/g1/membres').location, '/groupes/g1?onglet=participants');
      expect(parseLienUrl('/groupes/g-1/demandes').location, '/groupes/g-1?onglet=participants');
    });

    test('annonce, événement, sondage', () {
      final a = parseLienUrl('/groupes/g1/annonces/a1');
      expect(a, isA<AnnouncementTarget>());
      expect(a.location, '/groupes/g1/annonces/a1');
      final e = parseLienUrl('/groupes/g1/evenements/e1');
      expect(e, isA<EventTarget>());
      expect(e.location, '/groupes/g1/evenements/e1');
      final p = parseLienUrl('/groupes/g1/sondages/p1');
      expect(p, isA<PollTarget>());
      expect(p.location, '/groupes/g1/sondages/p1');
    });

    test('réponse d\'un invité extérieur : on ouvre l\'élément', () {
      expect(parseLienUrl('/groupes/g1/evenements/e1/invites'), isA<EventTarget>());
      expect(parseLienUrl('/groupes/g1/sondages/p1/invites'), isA<PollTarget>());
    });

    test('sujets et leurs sous-pages, ancres et paramètres ignorés', () {
      final expected = {
        '/sujets/s1': '/sujets/s1',
        '/sujets/s1#argument-a9': '/sujets/s1?argument=a9',
        '/sujets/s1/compte-rendu': '/sujets/s1/compte-rendu',
        '/sujets/s1/vote-final': '/sujets/s1/vote-final',
        '/sujets/s1/realisation': '/sujets/s1?section=realisation',
        '/sujets/s1?x=1': '/sujets/s1',
        '/sujets/s1?x=1#argument-a9': '/sujets/s1?argument=a9',
        '/sujets/s1#autre': '/sujets/s1',
        '/sujets/s1#argument-': '/sujets/s1',
        '/sujets/s1#argument-a/b': '/sujets/s1',
      };
      for (final entry in expected.entries) {
        final t = parseLienUrl(entry.key);
        expect(t, isA<SujetTarget>(), reason: entry.key);
        expect(t.location, entry.value, reason: entry.key);
      }
    });

    test('formes internes que le mobile ne sait pas afficher : centre de notifications', () {
      for (final link in const ['/groupes/g1/sanctions', '/taches/t1']) {
        expect(parseLienUrl(link), isA<NotificationCenterTarget>(), reason: link);
      }
    });

    test('un slash final est toléré', () {
      expect(parseLienUrl('/groupes/g1/annonces/a1/'), isA<AnnouncementTarget>());
    });
  });

  group('liens douteux : repli sur le centre, aucune redirection externe', () {
    final hostile = [
      'https://evil.example/groupes/g1',
      'http://evil.example/sujets/s1',
      '//evil.example/groupes/g1/annonces/a1',
      '///evil.example',
      '/\\evil.example',
      '\\\\evil.example\\x',
      'javascript:alert(1)',
      'data:text/html,<script>1</script>',
      'mailto:x@y.fr',
      'file:///etc/passwd',
      'groupes/g1',
      '/groupes/../../etc/passwd',
      '/groupes/g1/annonces/..',
      '/groupes/g1/annonces/%2e%2e',
      '/groupes/g1/annonces/a1/extra',
      '/groupes/g1/evenements/e1/inconnu',
      '/groupes/g1/inconnu/e1',
      '/groupes/g%2F1/annonces/a1',
      '/groupes/g1/annonces/a b',
      '/groupes/g1/annonces/a1\u0000',
      '/groupes/g1/annonces/a1\n/evil',
      '/sujets/s1/inconnu',
      '/sujets/../x',
      '/sujets/s1/../../x',
      '/groupes//annonces/a1',
      '/groupes/${'a' * 65}/annonces/a1',
      '/inconnu',
      '',
      '   ',
    ];

    for (final link in hostile) {
      test(link.isEmpty ? '(chaîne vide)' : link.replaceAll('\n', r'\n').replaceAll('\u0000', r'\0'), () {
        expect(parseLienUrl(link), isA<NotificationCenterTarget>());
      });
    }

    test('null', () {
      expect(parseLienUrl(null), isA<NotificationCenterTarget>());
    });

    test('une destination retournée est toujours une route interne', () {
      for (final link in const [
        '/',
        '/groupes/g1',
        '/groupes/g1/annonces/a1',
        '/sujets/s1',
        'https://evil.example',
      ]) {
        final location = parseLienUrl(link).location;
        expect(location.startsWith('/'), isTrue);
        expect(location.startsWith('//'), isFalse);
        expect(Uri.parse(location).hasAuthority, isFalse);
      }
    });
  });

  // Relevé exhaustif dans le code de l'API (lecture seule) : chaque forme de
  // `lienUrl` réellement produite doit être connue de ce test. Une nouvelle
  // forme côté API fait échouer le test jusqu'à ce qu'elle soit traitée.
  group('relevé des formes dans api/src', () {
    final apiSrc = Directory('../api/src');

    final known = <String, Type>{
      '/groupes/{id}/annonces/{id}': AnnouncementTarget,
      '/sujets/{id}#argument-{id}': SujetTarget,
      '/sujets/{id}/compte-rendu': SujetTarget,
      '/sujets/{id}/vote-final': SujetTarget,
      '/groupes/{id}/evenements/{id}': EventTarget,
      '/groupes/{id}/sondages/{id}': PollTarget,
      '/groupes/{id}/evenements/{id}/invites': EventTarget,
      '/groupes/{id}/sondages/{id}/invites': PollTarget,
      '/groupes/{id}/membres': GroupTarget,
      '/groupes/{id}': GroupTarget,
      '/': HomeTarget,
      '/groupes/{id}/sanctions': NotificationCenterTarget,
      '/sujets/{id}/realisation': SujetTarget,
      '/taches/{id}': NotificationCenterTarget,
    };

    Set<String> collectForms() {
      final forms = <String>{};
      final literal = RegExp(r'''lienUrl:\s*(?:`([^`]*)`|"([^"]*)")''');
      final returned = RegExp(r'''return\s+`(/[^`]*)`;''');
      for (final entity in apiSrc.listSync(recursive: true)) {
        if (entity is! File || !entity.path.endsWith('.ts')) continue;
        if (entity.path.contains('.test.') || entity.path.contains('__tests__')) continue;
        final text = entity.readAsStringSync();
        for (final m in literal.allMatches(text)) {
          forms.add(_normalize(m.group(1) ?? m.group(2)!));
        }
        // eventLink / pollLink : formes construites par des fonctions dédiées.
        if (entity.path.endsWith('eventNotifier.ts') || entity.path.endsWith('pollNotifier.ts')) {
          for (final m in returned.allMatches(text)) {
            forms.add(_normalize(m.group(1)!));
          }
        }
      }
      return forms;
    }

    test('toutes les formes réellement produites sont connues et classées', () {
      if (!apiSrc.existsSync()) {
        markTestSkipped('api/src absent');
        return;
      }
      final found = <String>{
        for (final f in collectForms())
          // `lienUrl: link` / `lienUrl,` sont des variables, pas des formes.
          if (f.startsWith('/'))
            if (f.contains('{kind}')) ...[
              f.replaceAll('{kind}', 'evenements'),
              f.replaceAll('{kind}', 'sondages'),
            ] else
              f,
      };
      expect(found, isNotEmpty);
      expect(
        found.difference(known.keys.toSet()),
        isEmpty,
        reason: "forme de lienUrl produite par l'API mais inconnue de ce test",
      );
      for (final form in found) {
        final sample = form.replaceAll('{id}', 'id1');
        final target = parseLienUrl(sample);
        expect(target.runtimeType, known[form], reason: form);
      }
    });
  });
}

/// Remplace chaque `${...}` par `{id}`.
String _normalize(String template) => template
    .replaceAll(RegExp(r'\$\{[^}]*\?\s*"[^"]*"\s*:\s*"[^"]*"\}'), '{kind}')
    .replaceAll(RegExp(r'\$\{[^}]*\}'), '{id}');
