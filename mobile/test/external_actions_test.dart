import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/presentation/external_actions.dart';
import 'package:share_plus/share_plus.dart';

/// SEC-1 : le fichier .ics (titre, lieu, groupe) ne reste jamais dans le
/// dossier temporaire.
void main() {
  late Directory root;

  setUp(() async {
    root = await Directory.systemTemp.createTemp('laccord_test_root_');
  });

  tearDown(() async {
    if (await root.exists()) await root.delete(recursive: true);
  });

  PlatformExternalActions actions(
    Future<ShareResultStatus> Function(File file) share, {
    bool deferCleanup = false,
  }) =>
      PlatformExternalActions(
        share: share,
        tempRoot: root,
        deferCleanup: deferCleanup,
      );

  Future<List<FileSystemEntity>> leftovers() => root.list().toList();

  group('shareCalendar', () {
    test('le fichier est écrit pendant le partage puis le dossier est supprimé', () async {
      String? seen;
      final outcome = await actions((file) async {
        seen = await file.readAsString();
        return ShareResultStatus.success;
      }).shareCalendar(fileName: 'Réunion du bureau', content: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n');
      expect(outcome, CalendarShareOutcome.shared);
      expect(seen, startsWith('BEGIN:VCALENDAR'));
      expect(await leftovers(), isEmpty);
    });

    test('le nom du fichier garde les accents lisibles', () async {
      String? name;
      await actions((file) async {
        name = file.uri.pathSegments.last;
        return ShareResultStatus.success;
      }).shareCalendar(fileName: 'Réunion du bureau', content: 'x');
      expect(name, 'reunion-du-bureau.ics');
    });

    test('un échec du partage supprime aussi le dossier et renvoie « indisponible »', () async {
      final outcome = await actions((file) async => throw Exception('pas de feuille de partage'))
          .shareCalendar(fileName: 'Fête', content: 'x');
      expect(outcome, CalendarShareOutcome.unavailable);
      expect(await leftovers(), isEmpty);
    });

    test('un partage ANNULÉ n\'est pas « prêt »', () async {
      final outcome = await actions((file) async => ShareResultStatus.dismissed)
          .shareCalendar(fileName: 'Fête', content: 'x');
      expect(outcome, CalendarShareOutcome.cancelled);
      expect(await leftovers(), isEmpty);
    });

    test('statut indéterminé (Windows, Android) : considéré comme transmis', () async {
      final outcome = await actions((file) async => ShareResultStatus.unavailable)
          .shareCalendar(fileName: 'Fête', content: 'x');
      expect(outcome, CalendarShareOutcome.shared);
    });

    test('sur mobile le nettoyage est différé : le fichier survit au retour du partage', () async {
      await actions((file) async => ShareResultStatus.success, deferCleanup: true)
          .shareCalendar(fileName: 'Fête', content: 'x');
      final dirs = await leftovers();
      expect(dirs, hasLength(1));
      expect(dirs.single.uri.pathSegments.where((s) => s.isNotEmpty).last, startsWith('laccord_ics_'));
    });
  });

  group('cleanupStaleIcsFolders', () {
    test('supprime les dossiers laccord_ics_* de plus d\'une heure, rien d\'autre', () async {
      final old = await Directory('${root.path}${Platform.pathSeparator}laccord_ics_old').create();
      final fresh = await Directory('${root.path}${Platform.pathSeparator}laccord_ics_fresh').create();
      final other = await Directory('${root.path}${Platform.pathSeparator}autre_dossier').create();
      await File('${old.path}${Platform.pathSeparator}e.ics').writeAsString('x');
      final now = DateTime.now();
      // Les dates de modification sont pilotées par l'horloge injectée.
      final removed = await cleanupStaleIcsFolders(
        root: root,
        now: now.add(const Duration(minutes: 90)),
        maxAge: const Duration(hours: 1),
        modifiedOf: (dir) async => dir.path.endsWith('laccord_ics_fresh')
            ? now.add(const Duration(minutes: 70))
            : now.subtract(const Duration(minutes: 5)),
      );
      expect(removed, 1);
      expect(await old.exists(), isFalse);
      expect(await fresh.exists(), isTrue);
      expect(await other.exists(), isTrue);
    });

    test('ne plante pas quand le dossier racine est introuvable', () async {
      final removed = await cleanupStaleIcsFolders(
        root: Directory('${root.path}${Platform.pathSeparator}absent'),
      );
      expect(removed, 0);
    });
  });

  group('safeIcsFileName', () {
    test('translittère les accents au lieu de les perdre', () {
      expect(safeIcsFileName('Réunion'), 'reunion.ics');
      expect(safeIcsFileName('Fête des voisins à l\'église'), 'fete-des-voisins-a-l-eglise.ics');
      expect(safeIcsFileName('Œuvre & Cœur'), 'oeuvre-coeur.ics');
      expect(safeIcsFileName('Noël ç ñ ü'), 'noel-c-n-u.ics');
    });

    test('pas de tiret final après la troncature à 40 caractères', () {
      final name = safeIcsFileName('${'a' * 39} bbbbbbbb');
      expect(name, endsWith('.ics'));
      expect(name.replaceAll('.ics', ''), isNot(endsWith('-')));
      expect(name.length, lessThanOrEqualTo(44));
    });

    test('titre sans caractère exploitable', () {
      expect(safeIcsFileName('***'), 'evenement.ics');
      expect(safeIcsFileName('../../etc/passwd'), 'etc-passwd.ics');
    });
  });
}
