/// Heure légale de l'Europe/Paris, sans dépendance de fuseaux horaires.
///
/// L'API date tout en UTC (ISO 8601) ; l'affichage se fait toujours à Paris,
/// quel que soit le fuseau de l'appareil. Règle européenne : heure d'été du
/// dernier dimanche de mars (01:00 UTC) au dernier dimanche d'octobre
/// (01:00 UTC). Aucune fonction ici n'appelle `DateTime.now()`.
library;

int _lastSundayOf(int year, int month) {
  // Jour 0 du mois suivant = dernier jour de [month].
  final last = DateTime.utc(year, month + 1, 0);
  return last.day - (last.weekday % 7);
}

/// Vrai si [instant] tombe pendant l'heure d'été à Paris (UTC+2).
bool isParisSummerTime(DateTime instant) {
  final u = instant.toUtc();
  final start = DateTime.utc(u.year, 3, _lastSundayOf(u.year, 3), 1);
  final end = DateTime.utc(u.year, 10, _lastSundayOf(u.year, 10), 1);
  return !u.isBefore(start) && u.isBefore(end);
}

/// Décalage de Paris par rapport à UTC pour [instant] (1 h l'hiver, 2 h l'été).
Duration parisOffset(DateTime instant) =>
    Duration(hours: isParisSummerTime(instant) ? 2 : 1);

/// Date et heure « murales » à Paris pour un instant donné.
class ParisWall {
  const ParisWall._(this._wall);

  /// Lecture d'un instant (UTC ou local) à l'heure de Paris.
  factory ParisWall.of(DateTime instant) =>
      ParisWall._(instant.toUtc().add(parisOffset(instant)));

  // Les champs d'un DateTime UTC servent de conteneur à l'heure murale.
  final DateTime _wall;

  int get year => _wall.year;
  int get month => _wall.month;
  int get day => _wall.day;
  int get hour => _wall.hour;
  int get minute => _wall.minute;

  /// 1 = lundi … 7 = dimanche.
  int get weekday => _wall.weekday;

  /// Numéro du jour civil (jours écoulés depuis 1970-01-01 à Paris) : permet
  /// de comparer des jours sans se soucier des journées de 23 h ou 25 h.
  int get dayNumber =>
      DateTime.utc(_wall.year, _wall.month, _wall.day).millisecondsSinceEpoch ~/
      Duration.millisecondsPerDay;

  /// `2026-11-15`.
  String get dayKey =>
      '${_pad4(year)}-${_pad2(month)}-${_pad2(day)}';

  /// `2026-11`.
  String get monthKey => '${_pad4(year)}-${_pad2(month)}';
}

String _pad2(int n) => n.toString().padLeft(2, '0');
String _pad4(int n) => n.toString().padLeft(4, '0');

/// Instant UTC correspondant à une heure murale de Paris. Une heure qui
/// n'existe pas (saut de mars) est décalée d'une heure vers l'avant ; une
/// heure ambiguë (retour d'octobre) prend la première occurrence.
DateTime parisWallToUtc(int year, int month, int day, int hour, int minute) {
  final naive = DateTime.utc(year, month, day, hour, minute);
  // Première tentative avec l'heure d'été, puis avec l'heure d'hiver.
  final summer = naive.subtract(const Duration(hours: 2));
  if (isParisSummerTime(summer) &&
      ParisWall.of(summer).hour == hour) {
    return summer;
  }
  final winter = naive.subtract(const Duration(hours: 1));
  if (!isParisSummerTime(winter)) return winter;
  // Heure inexistante (ex. 02:30 le jour du passage à l'heure d'été) : elle
  // devient 03:30, soit l'instant calculé avec le décalage d'hiver.
  return winter;
}
