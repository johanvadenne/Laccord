/// Libellés de dates en français, toujours à l'heure de Paris (module commun
/// aux annonces, événements et sondages). Textes alignés sur ceux du web
/// (`web/src/lib/events.ts`, `announcements.ts`, `polls.ts`).
library;

import '../core/paris_time.dart';

const List<String> _jours = [
  'lundi',
  'mardi',
  'mercredi',
  'jeudi',
  'vendredi',
  'samedi',
  'dimanche',
];

const List<String> _mois = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

const List<String> _moisCourts = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

String _dayNumber(int d) => d == 1 ? '1er' : '$d';

/// « dimanche 15 novembre » (avec l'année si ce n'est pas celle de
/// [reference]).
String formatEventDay(DateTime instant, {DateTime? reference}) {
  final w = ParisWall.of(instant);
  final base = '${_jours[w.weekday - 1]} ${_dayNumber(w.day)} ${_mois[w.month - 1]}';
  if (reference != null && ParisWall.of(reference).year != w.year) {
    return '$base ${w.year}';
  }
  return base;
}

/// « 12 h » ou « 9 h 30 ».
String formatEventHour(DateTime instant) {
  final w = ParisWall.of(instant);
  return w.minute == 0
      ? '${w.hour} h'
      : '${w.hour} h ${w.minute.toString().padLeft(2, '0')}';
}

/// « 15 nov. ».
String formatShortDay(DateTime instant) {
  final w = ParisWall.of(instant);
  return '${_dayNumber(w.day)} ${_moisCourts[w.month - 1]}';
}

/// « 18 octobre 2026 ».
String formatDayWithYear(DateTime instant) {
  final w = ParisWall.of(instant);
  return '${_dayNumber(w.day)} ${_mois[w.month - 1]} ${w.year}';
}

/// « 18 octobre 2026 à 10 h 00 ».
String formatDateTimeFr(DateTime instant) {
  final w = ParisWall.of(instant);
  final hh = w.hour.toString().padLeft(2, '0');
  final mm = w.minute.toString().padLeft(2, '0');
  return '${formatDayWithYear(instant)} à $hh h $mm';
}

/// « dimanche 15 novembre, 12 h » ; sur une journée « de 12 h à 15 h » ;
/// sur plusieurs jours « du … au … ». Texte pur, lisible sans mise en forme.
String formatEventWhen(DateTime start, DateTime? end, {DateTime? reference}) {
  final day = formatEventDay(start, reference: reference);
  if (end == null) return '$day, ${formatEventHour(start)}';
  if (ParisWall.of(start).dayKey == ParisWall.of(end).dayKey) {
    return '$day, de ${formatEventHour(start)} à ${formatEventHour(end)}';
  }
  return 'du $day, ${formatEventHour(start)} au '
      '${formatEventDay(end, reference: reference)}, ${formatEventHour(end)}';
}

/// `2026-11` (clé de regroupement par mois civil à Paris).
String monthKeyOf(DateTime instant) => ParisWall.of(instant).monthKey;

/// « novembre 2026 » depuis une clé `2026-11`.
String monthLabel(String key) {
  final m = RegExp(r'^(\d{4})-(0[1-9]|1[0-2])$').firstMatch(key);
  if (m == null) return key;
  return '${_mois[int.parse(m.group(2)!) - 1]} ${m.group(1)}';
}

/// Mois de l'année pour un libellé de groupe : « novembre 2026 ».
String monthLabelOf(DateTime instant) => monthLabel(monthKeyOf(instant));

/// Groupe d'éléments d'un même mois civil.
class MonthGroup<T> {
  const MonthGroup(this.key, this.label, this.items);

  final String key;
  final String label;
  final List<T> items;
}

/// Regroupe par mois civil (Paris) en conservant l'ordre d'entrée.
List<MonthGroup<T>> groupByMonth<T>(
  Iterable<T> items,
  DateTime Function(T item) startsAt,
) {
  final groups = <MonthGroup<T>>[];
  final byKey = <String, MonthGroup<T>>{};
  for (final item in items) {
    final key = monthKeyOf(startsAt(item));
    var group = byKey[key];
    if (group == null) {
      group = MonthGroup<T>(key, monthLabel(key), <T>[]);
      byKey[key] = group;
      groups.add(group);
    }
    group.items.add(item);
  }
  return groups;
}

/// Nombre de jours civils (Paris) de [from] à [to] (négatif si [to] précède).
int calendarDaysBetween(DateTime from, DateTime to) =>
    ParisWall.of(to).dayNumber - ParisWall.of(from).dayNumber;

/// Accord français : zéro et un au singulier.
String pluralFr(int count, String one, String many) =>
    '$count ${count < 2 ? one : many}';
