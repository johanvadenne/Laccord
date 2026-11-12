import 'models.dart';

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

DateTime _dayOf(DateTime d) {
  final local = d.toLocal();
  return DateTime(local.year, local.month, local.day);
}

/// « mardi 14 octobre 2026 ».
String formatLongDate(DateTime date) {
  final d = date.toLocal();
  return '${_jours[d.weekday - 1]} ${d.day == 1 ? '1er' : d.day} '
      '${_mois[d.month - 1]} ${d.year}';
}

/// « 14 h 05 ».
String formatTime(DateTime date) {
  final d = date.toLocal();
  return '${d.hour} h ${d.minute.toString().padLeft(2, '0')}';
}

/// Libellé de jour relatif à [now] (horloge injectée par l'appelant).
String dayLabel(DateTime day, DateTime now) {
  final today = _dayOf(now);
  final target = _dayOf(day);
  final diff = DateTime(today.year, today.month, today.day)
      .difference(DateTime(target.year, target.month, target.day))
      .inDays;
  if (diff == 0) return "Aujourd'hui";
  if (diff == 1) return 'Hier';
  return formatLongDate(target);
}

/// Regroupe par jour calendaire local, du plus récent au plus ancien ;
/// à l'intérieur d'un jour, le plus récent d'abord. [now] vient de l'horloge
/// injectée : cette fonction n'appelle jamais `DateTime.now()`.
List<NotificationDayGroup> groupNotificationsByDay(
  List<AppNotification> notifications,
  DateTime now,
) {
  final byDay = <DateTime, List<AppNotification>>{};
  for (final n in notifications) {
    byDay.putIfAbsent(_dayOf(n.createdAt), () => []).add(n);
  }
  final days = byDay.keys.toList()..sort((a, b) => b.compareTo(a));
  return [
    for (final day in days)
      NotificationDayGroup(
        day: day,
        label: dayLabel(day, now),
        notifications: (byDay[day]!
              ..sort((a, b) => b.createdAt.compareTo(a.createdAt)))
            .toList(growable: false),
      ),
  ];
}

/// « 3 notifications non lues » (valeur réelle, jamais plafonnée).
String unreadCountLabel(int? count) {
  if (count == null) return 'Notifications';
  if (count <= 0) return 'Notifications, aucune non lue';
  if (count == 1) return '1 notification non lue';
  return '$count notifications non lues';
}

/// Plafond d'affichage visuel uniquement : « 99+ ».
String unreadBadgeText(int count) => count > 99 ? '99+' : '$count';
