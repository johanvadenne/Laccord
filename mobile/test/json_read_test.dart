import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/data/json_read.dart';

/// LOW-6 : une date sans indicateur de fuseau n'est jamais interprétée dans le
/// fuseau de l'appareil (le même instant doit s'afficher pareil partout).
void main() {
  DateTime read(String raw) => dateTime({'d': raw}, 'd');

  test('avec indicateur de fuseau : instant exact', () {
    expect(read('2026-10-15T20:00:00Z'), DateTime.utc(2026, 10, 15, 20));
    expect(read('2026-10-15T22:00:00+02:00'), DateTime.utc(2026, 10, 15, 20));
    expect(read('2026-10-15T20:00:00.123Z'), DateTime.utc(2026, 10, 15, 20, 0, 0, 123));
    expect(read('2026-10-15T20:00:00+0200'), DateTime.utc(2026, 10, 15, 18));
  });

  test('sans indicateur : traitée comme UTC, jamais comme heure locale', () {
    expect(read('2026-10-15T20:00:00'), DateTime.utc(2026, 10, 15, 20));
    expect(read('2026-10-15T20:00:00.5'), DateTime.utc(2026, 10, 15, 20, 0, 0, 500));
    expect(read('2026-10-15'), DateTime.utc(2026, 10, 15));
    expect(read('2026-10-15 20:00:00'), DateTime.utc(2026, 10, 15, 20));
  });

  test('date invalide : FormatException', () {
    expect(() => read('pas une date'), throwsFormatException);
    expect(() => read(''), throwsFormatException);
  });

  test('le résultat est toujours en UTC', () {
    expect(read('2026-10-15T20:00:00').isUtc, isTrue);
    expect(read('2026-10-15T22:00:00+02:00').isUtc, isTrue);
  });
}
