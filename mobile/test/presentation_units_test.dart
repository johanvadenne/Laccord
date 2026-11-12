import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/presentation/announcer.dart';
import 'package:laccord_mobile/presentation/router.dart';
import 'package:laccord_mobile/presentation/session_controller.dart';

void main() {
  group('DebouncedAnnouncer', () {
    test('seule la dernière annonce d\'une rafale est dite', () async {
      final said = <String>[];
      final announcer = DebouncedAnnouncer(
        delay: const Duration(milliseconds: 20),
        sink: said.add,
      );
      announcer
        ..announce('1 notification non lue')
        ..announce('2 notifications non lues')
        ..announce('3 notifications non lues');
      await Future<void>.delayed(const Duration(milliseconds: 60));
      expect(said, ['3 notifications non lues']);
      announcer.dispose();
    });

    test('dispose annule l\'annonce en attente (aucun timer résiduel)', () async {
      final said = <String>[];
      final announcer = DebouncedAnnouncer(
        delay: const Duration(milliseconds: 20),
        sink: said.add,
      )..announce('trop tard');
      announcer.dispose();
      await Future<void>.delayed(const Duration(milliseconds: 60));
      expect(said, isEmpty);
    });
  });

  group('redirectForSession', () {
    test('session inconnue : écran de démarrage', () {
      expect(redirectForSession(SessionStatus.unknown, '/'), '/demarrage');
      expect(redirectForSession(SessionStatus.unknown, '/demarrage'), isNull);
    });

    test('non connecté : tout renvoie à la connexion', () {
      expect(redirectForSession(SessionStatus.unauthenticated, '/notifications'), '/connexion');
      expect(redirectForSession(SessionStatus.unauthenticated, '/connexion'), isNull);
    });

    test('profil à compléter', () {
      expect(redirectForSession(SessionStatus.needsProfile, '/'), '/profil');
      expect(redirectForSession(SessionStatus.needsProfile, '/profil'), isNull);
    });

    test('connecté : les écrans d\'auth renvoient à l\'accueil', () {
      expect(redirectForSession(SessionStatus.authenticated, '/connexion'), '/');
      expect(redirectForSession(SessionStatus.authenticated, '/profil'), '/');
      expect(redirectForSession(SessionStatus.authenticated, '/sujets/s1'), isNull);
    });
  });
}
