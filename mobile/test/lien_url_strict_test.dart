import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/notification_link.dart';

/// LOW-7 : aucune tolérance sur les espaces autour de `lienUrl`.
void main() {
  test('espaces, NBSP et séparateurs Unicode en tête ou en queue : repli', () {
    for (final raw in [
      ' /groupes/g1',
      '/groupes/g1 ',
      ' /groupes/g1',
      '/groupes/g1 ',
      '/groupes/g1 ',
      ' /groupes/g1',
      '/groupes/g1​',
      '　/groupes/g1',
      '/groupes/g1\u0085',
      '/groupes/ g1',
    ]) {
      expect(parseLienUrl(raw), isA<NotificationCenterTarget>(), reason: raw.codeUnits.toString());
    }
  });

  test('la forme exacte reste suivie', () {
    expect(parseLienUrl('/groupes/g1'), isA<GroupTarget>());
    expect(parseLienUrl('/'), isA<HomeTarget>());
  });
}
