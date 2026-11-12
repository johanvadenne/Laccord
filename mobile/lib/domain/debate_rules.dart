/// Règles pures du débat (tranche 16) : noms d'auteurs (miroir exact du web),
/// échéances d'étape, limites de saisie. Aucune horloge ni réseau ici.
library;

import '../core/paris_time.dart';
import 'debate_models.dart';
import 'models.dart';
import 'paris_dates.dart';

// --- Noms d'auteurs (web : argumentAuthorLabel / authorLabel de la page sujet) ---

/// Nom d'un membre par identifiant (le nom peut être nul : « Ancien membre »
/// est alors fourni par l'API, ou le membre est introuvable).
typedef MemberNames = Map<String, String?>;

MemberNames memberNamesMap(Iterable<MemberName> names) => {
      for (final n in names) n.userId: n.name,
    };

const String unknownMemberLabel = 'Un membre du groupe';
const String anonymousMemberLabel = 'Membre anonyme';
const String ownLabel = 'Vous';

/// Auteur d'une raison d'être. L'anonymat n'est jamais contourné : aucune
/// déduction d'identité, seul le numéro de pseudonyme fourni par l'API est utilisé.
///
/// - sa propre contribution : « Vous » (ou « Vous (Membre N) » si anonyme) ;
/// - `displayAuthorUserId` non vide : nom résolu, à défaut « Un membre du groupe » ;
/// - sinon « Membre N » si un numéro est fourni, sinon « Membre anonyme ».
String argumentAuthorLabel(Argument argument, MemberNames names) {
  final number = argument.pseudonymeNumero;
  if (argument.isOwnContribution) {
    return argument.estAnonyme && number != null ? 'Vous (Membre $number)' : ownLabel;
  }
  final id = argument.displayAuthorUserId;
  if (id != null && id.isNotEmpty) return names[id] ?? unknownMemberLabel;
  return number != null ? 'Membre $number' : anonymousMemberLabel;
}

/// Mention ajoutée après le nom d'une contribution anonyme.
const String anonymousContributionMention = '(contribution anonyme)';

/// Auteur d'une réponse à une raison d'être, d'une réponse à une solution,
/// d'une question, d'un problème, d'un choix… : nominatif pour tous les modes
/// (comportement actuel de l'API, reproduit à l'identique). `null` : l'API
/// n'a pas fourni l'identifiant (réponse anonyme).
String memberAuthorLabel(String? authorUserId, String? currentUserId, MemberNames names) {
  if (authorUserId == null) return anonymousMemberLabel;
  if (currentUserId != null && authorUserId == currentUserId) return ownLabel;
  return names[authorUserId] ?? unknownMemberLabel;
}

// --- Échéance de l'étape en cours ---

/// Échéance de l'étape en cours, si elle existe. Le vote final prolongé prend
/// la date de prolongation.
DateTime? stageDeadline(Sujet sujet) => switch (sujet.status) {
      'VOTE_INTERET' => sujet.voteInteretDeadlineAt,
      'DEBAT' => sujet.debatDeadlineAt,
      'RELECTURE' => sujet.relectureDeadline,
      'VOTE_FINAL' => sujet.voteFinalProlongeAt ?? sujet.voteFinalDeadline,
      _ => null,
    };

/// « Se termine demain à 18 h », « Se termine dans 3 jours », échéance
/// dépassée… Toujours à l'heure de Paris ; [now] vient de l'horloge injectée.
String? stageDeadlineText(Sujet sujet, DateTime now) {
  final end = stageDeadline(sujet);
  if (end == null) return null;
  final prolonged = sujet.status == 'VOTE_FINAL' && sujet.voteFinalProlongeAt != null;
  final suffix = prolonged ? ' (échéance prolongée)' : '';
  if (!end.isAfter(now)) {
    return 'Échéance dépassée depuis le ${formatDateTimeFr(end)}$suffix';
  }
  final days = calendarDaysBetween(now, end);
  final hour = formatEventHour(end);
  final String when;
  if (days <= 0) {
    when = "Se termine aujourd'hui à $hour";
  } else if (days == 1) {
    when = 'Se termine demain à $hour';
  } else if (days <= 7) {
    when = 'Se termine dans $days jours, ${formatEventDay(end)} à $hour';
  } else {
    when = 'Se termine le ${formatDayWithYear(end)} à $hour';
  }
  return '$when$suffix';
}

/// Date complète de l'échéance (« 18 octobre 2026 à 18 h 00 ») pour le récapitulatif.
String formatDeadlineFull(DateTime end) => formatDateTimeFr(end);

// --- Limites de saisie (alignées sur openapi.json, vérifiées par test) ---

abstract final class DebateLimits {
  static const int argumentText = 200;
  static const int argumentDetail = 2000;
  static const int reply = 300;
  static const int reportComment = 1000;
  static const int questionTitle = 300;
  static const int questionDetail = 2000;
  static const int questionResponse = 2000;
  static const int problemeTitle = 200;
  static const int problemeDetail = 2000;
  static const int solutionTitle = 200;
  static const int solutionDetail = 2000;
  static const int voteComment = 1000;
  static const int sujetTitle = 200;
  static const int sujetDescription = 5000;
  static const int projectNameMin = 2;
  static const int projectName = 120;
  static const int projectField = 2000;
  static const int choixTitle = 200;
  static const int choixDetail = 2000;
  static const int choixOption = 100;
  static const int choixItem = 200;
  static const int refusMotif = 2000;
  static const int maskMotif = 500;
  static const int closeComment = 2000;
  static const int reviewReportComment = 1000;
}

/// Erreur de saisie d'un champ texte, ou `null`. La validation locale n'est
/// qu'un confort : le serveur fait foi et ses messages sont relayés.
String? validateText(
  String raw, {
  required String label,
  required int max,
  int min = 1,
  bool required = true,
}) {
  // Le serveur (zod `.trim().max(n)`, puis revérification dans les services)
  // compte en unités UTF-16, comme `String.length` : le client ne compte JAMAIS
  // autrement (un emoji vaut 2), pour ne jamais dépasser la limite du serveur.
  final length = raw.trim().length;
  if (length == 0 && !required) return null;
  if (length == 0) return '$label : saisissez un texte (obligatoire).';
  if (length < min) return '$label : au moins $min caractères.';
  if (raw.length > max) {
    return '$label : $max caractères au maximum (${raw.length} saisis).';
  }
  return null;
}

/// Compteur de caractères lu à voix haute avec modération.
String counterText(int length, int max) => '$length sur $max caractères';

/// Seuils auxquels le compteur est annoncé au lecteur d'écran (pas à chaque touche).
bool shouldAnnounceCounter(int length, int max) =>
    length == max || length == (max * 0.9).floor() || length == (max * 0.5).floor();

/// Heure murale de Paris (« 14:32 ») pour « informations chargées à 14:32 ».
String parisClock(DateTime instant) {
  final w = ParisWall.of(instant);
  return '${w.hour.toString().padLeft(2, '0')}:${w.minute.toString().padLeft(2, '0')}';
}
