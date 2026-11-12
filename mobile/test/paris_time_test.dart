import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/core/paris_time.dart';
import 'package:laccord_mobile/domain/paris_dates.dart';

void main() {
  group('heure de Paris (fuseau, heure d\'été)', () {
    test('hiver UTC+1, été UTC+2', () {
      expect(parisOffset(DateTime.utc(2026, 1, 15, 12)), const Duration(hours: 1));
      expect(parisOffset(DateTime.utc(2026, 7, 15, 12)), const Duration(hours: 2));
    });

    test('passage à l\'heure d\'été : dimanche 29 mars 2026 à 01:00 UTC', () {
      expect(isParisSummerTime(DateTime.utc(2026, 3, 29, 0, 59)), isFalse);
      expect(isParisSummerTime(DateTime.utc(2026, 3, 29, 1, 0)), isTrue);
      final before = ParisWall.of(DateTime.utc(2026, 3, 29, 0, 59));
      expect((before.hour, before.minute), (1, 59));
      final after = ParisWall.of(DateTime.utc(2026, 3, 29, 1, 0));
      expect((after.hour, after.minute), (3, 0)); // 02:xx n'existe pas
    });

    test('retour à l\'heure d\'hiver : dimanche 25 octobre 2026 à 01:00 UTC', () {
      expect(isParisSummerTime(DateTime.utc(2026, 10, 25, 0, 59)), isTrue);
      expect(isParisSummerTime(DateTime.utc(2026, 10, 25, 1, 0)), isFalse);
      final before = ParisWall.of(DateTime.utc(2026, 10, 25, 0, 30));
      expect((before.hour, before.minute), (2, 30));
      final after = ParisWall.of(DateTime.utc(2026, 10, 25, 1, 30));
      expect((after.hour, after.minute), (2, 30)); // 02:30 revient une 2e fois
    });

    test('l\'appareil n\'influe pas : un instant local est lu à Paris', () {
      final local = DateTime.utc(2026, 11, 15, 11, 0).toLocal();
      expect(formatEventHour(local), '12 h');
    });

    test('minuit Paris en été est la veille à 22:00 UTC (jour civil)', () {
      final w = ParisWall.of(DateTime.utc(2026, 7, 14, 22, 30));
      expect(w.dayKey, '2026-07-15');
      expect(w.hour, 0);
    });

    test('journées de 23 h et 25 h : les numéros de jour restent consécutifs', () {
      final d1 = ParisWall.of(DateTime.utc(2026, 3, 28, 12)).dayNumber;
      final d2 = ParisWall.of(DateTime.utc(2026, 3, 29, 12)).dayNumber;
      final d3 = ParisWall.of(DateTime.utc(2026, 3, 30, 12)).dayNumber;
      expect([d2 - d1, d3 - d2], [1, 1]);
      expect(
        calendarDaysBetween(
          DateTime.utc(2026, 10, 24, 12),
          DateTime.utc(2026, 10, 26, 12),
        ),
        2,
      );
    });

    test('heure murale -> UTC : été, hiver, inexistante, ambiguë', () {
      expect(parisWallToUtc(2026, 7, 1, 10, 0), DateTime.utc(2026, 7, 1, 8));
      expect(parisWallToUtc(2026, 12, 1, 10, 0), DateTime.utc(2026, 12, 1, 9));
      // 02:30 le 29 mars 2026 n'existe pas : devient 03:30 (01:30 UTC).
      expect(parisWallToUtc(2026, 3, 29, 2, 30), DateTime.utc(2026, 3, 29, 1, 30));
      // 02:30 le 25 octobre 2026 existe deux fois : première occurrence.
      expect(parisWallToUtc(2026, 10, 25, 2, 30), DateTime.utc(2026, 10, 25, 0, 30));
    });
  });

  group('libellés de dates', () {
    final ref = DateTime.utc(2026, 10, 15, 10);

    test('jour, heure, jour court, date avec heure', () {
      final d = DateTime.utc(2026, 11, 15, 11, 30); // 12 h 30 à Paris
      expect(formatEventDay(d, reference: ref), 'dimanche 15 novembre');
      expect(formatEventHour(d), '12 h 30');
      expect(formatEventHour(DateTime.utc(2026, 11, 15, 11)), '12 h');
      expect(formatShortDay(d), '15 nov.');
      expect(formatDateTimeFr(DateTime.utc(2026, 10, 18, 8)), '18 octobre 2026 à 10 h 00');
      expect(formatEventDay(DateTime.utc(2027, 1, 1, 12), reference: ref), contains('2027'));
      expect(formatEventDay(DateTime.utc(2026, 12, 1, 12), reference: ref), 'mardi 1er décembre');
    });

    test('événement sur une journée, sur deux jours, à cheval sur deux mois', () {
      final start = DateTime.utc(2026, 11, 15, 11);
      expect(
        formatEventWhen(start, DateTime.utc(2026, 11, 15, 14), reference: ref),
        'dimanche 15 novembre, de 12 h à 15 h',
      );
      expect(
        formatEventWhen(start, null, reference: ref),
        'dimanche 15 novembre, 12 h',
      );
      expect(
        formatEventWhen(
          DateTime.utc(2026, 10, 31, 21),
          DateTime.utc(2026, 11, 1, 10),
          reference: ref,
        ),
        'du samedi 31 octobre, 22 h au dimanche 1er novembre, 11 h',
      );
    });

    test('un événement à 23 h 30 UTC l\'été tombe le lendemain à Paris', () {
      final d = DateTime.utc(2026, 7, 14, 22, 30);
      expect(formatEventDay(d, reference: ref), 'mercredi 15 juillet');
      expect(monthKeyOf(DateTime.utc(2026, 10, 31, 23, 30)), '2026-11');
    });

    test('regroupement par mois civil à Paris, ordre conservé', () {
      final items = [
        DateTime.utc(2026, 10, 30, 10),
        DateTime.utc(2026, 10, 31, 23, 30), // 1er novembre à Paris
        DateTime.utc(2026, 11, 20, 10),
        DateTime.utc(2027, 1, 5, 10),
      ];
      final groups = groupByMonth<DateTime>(items, (d) => d);
      expect(groups.map((g) => g.label), ['octobre 2026', 'novembre 2026', 'janvier 2027']);
      expect(groups[1].items.length, 2);
      expect(monthLabel('2026-13'), '2026-13');
    });

    test('accord au pluriel', () {
      expect(pluralFr(0, 'place', 'places'), '0 place');
      expect(pluralFr(1, 'place', 'places'), '1 place');
      expect(pluralFr(2, 'place', 'places'), '2 places');
    });
  });
}
