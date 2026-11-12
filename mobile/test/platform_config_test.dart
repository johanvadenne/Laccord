import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Garde-fous sur la configuration native (relue comme du texte).
void main() {
  test('Android : sauvegarde automatique désactivée (cookie de session)', () {
    final manifest = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
    expect(manifest, contains('android:allowBackup="false"'));
  });

  test('Android : http en clair jamais autorisé dans le manifeste principal', () {
    final main = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
    expect(main, isNot(contains('usesCleartextTraffic')));
    final profile = File('android/app/src/profile/AndroidManifest.xml').readAsStringSync();
    expect(profile, isNot(contains('usesCleartextTraffic="true"')));
  });

  test('iOS : aucune désactivation globale d\'ATS', () {
    final plist = File('ios/Runner/Info.plist').readAsStringSync();
    expect(plist, isNot(contains('NSAllowsArbitraryLoads')));
  });
}
