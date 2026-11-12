/// Sondages indicatifs (côté membre : répondre, voir les résultats).
library;

import 'api_enum.dart';
import 'paris_dates.dart';

/// Seuil d'anonymat par défaut (valeur de l'API, repli si absent).
const int defaultAnonymousMin = 3;

enum PollFormat implements ApiEnum {
  choix('CHOIX', 'Question à choix'),
  dates('DATES', 'Sondage de dates');

  const PollFormat(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum PollStatus implements ApiEnum {
  enCours('EN_COURS', 'En cours'),
  termine('TERMINE', 'Terminé');

  const PollStatus(this.api, this.label);
  @override
  final String api;
  final String label;
}

/// Réponse pour une date : un MOT, jamais la couleur seule.
enum AnswerValue implements ApiEnum {
  oui('OUI', 'Oui'),
  siBesoin('SI_BESOIN', 'Si besoin'),
  non('NON', 'Non');

  const AnswerValue(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum HiddenReason implements ApiEnum {
  repondreDAbord('REPONDRE_D_ABORD'),
  aLaFin('A_LA_FIN'),
  seuil('SEUIL'),
  scellement('SCELLEMENT');

  const HiddenReason(this.api);
  @override
  final String api;
}

class PollOption {
  const PollOption({
    required this.id,
    required this.position,
    required this.label,
    required this.startsAt,
    required this.endsAt,
  });

  final String id;
  final int position;
  final String? label;
  final DateTime? startsAt;
  final DateTime? endsAt;

  /// Texte d'une réponse possible : le libellé, ou la date en toutes lettres.
  String text({DateTime? reference}) {
    final l = label;
    if (l != null) return l;
    final s = startsAt;
    if (s == null) return 'Date';
    return formatEventWhen(s, endsAt, reference: reference);
  }
}

class PollChoice {
  const PollChoice({required this.optionId, required this.valeur});

  final String optionId;
  final AnswerValue valeur;
}

class Poll {
  const Poll({
    required this.id,
    required this.groupId,
    required this.projectId,
    required this.projectName,
    required this.auteurNom,
    required this.question,
    required this.format,
    required this.multiple,
    required this.anonyme,
    required this.resultatsApresReponse,
    required this.endsAt,
    required this.closedAt,
    required this.statut,
    required this.participantCount,
    required this.aRepondu,
    required this.options,
    this.monChoix = const [],
    this.canRespond = false,
    this.seuilAnonymeMin = defaultAnonymousMin,
  });

  final String id;
  final String groupId;
  final String? projectId;
  final String? projectName;
  final String? auteurNom;
  final String question;
  final PollFormat format;
  final bool multiple;
  final bool anonyme;
  final bool resultatsApresReponse;
  final DateTime endsAt;
  final DateTime? closedAt;
  final PollStatus statut;
  final int? participantCount;
  final bool aRepondu;
  final List<PollOption> options;

  // Renseignés par le détail seulement.
  final List<PollChoice> monChoix;
  final bool canRespond;
  final int seuilAnonymeMin;

  bool get isFinished => statut == PollStatus.termine;

  PollOption? optionById(String id) {
    for (final o in options) {
      if (o.id == id) return o;
    }
    return null;
  }
}

class PollOptionResult {
  const PollOptionResult({
    required this.optionId,
    required this.position,
    required this.nombre,
    required this.siBesoin,
    required this.non,
    required this.pourcentage,
    required this.pourcentageSiBesoin,
    required this.meilleure,
  });

  final String optionId;
  final int position;
  final int nombre;
  final int siBesoin;
  final int non;
  final int pourcentage;
  final int pourcentageSiBesoin;
  final bool meilleure;
}

class PollResultsView {
  const PollResultsView({
    required this.repondants,
    required this.options,
    required this.meilleuresOptions,
    required this.enTete,
  });

  final int repondants;
  final List<PollOptionResult> options;
  final List<String> meilleuresOptions;
  final List<String> enTete;
}

class PollResults {
  const PollResults({
    required this.visible,
    required this.raison,
    required this.participantCount,
    required this.seuilAnonymeMin,
    required this.view,
  });

  final bool visible;
  final HiddenReason? raison;
  final int? participantCount;
  final int seuilAnonymeMin;

  /// Absent tant que la visibilité ne l'autorise pas : aucun total n'est
  /// alors envoyé par l'API.
  final PollResultsView? view;
}

// --- Textes (alignés sur web/src/lib/polls.ts) ---

/// « Se termine dans 2 jours », « Terminé le … », « Clôturé le … ».
String pollDeadlineText(Poll p, DateTime now) {
  if (p.statut == PollStatus.termine) {
    final closed = p.closedAt;
    if (closed != null && closed.isBefore(p.endsAt)) {
      return 'Clôturé le ${formatDayWithYear(closed)}';
    }
    return 'Terminé le ${formatDayWithYear(p.endsAt)}';
  }
  final days = calendarDaysBetween(now, p.endsAt);
  if (days <= 0) return "Se termine aujourd'hui à ${formatEventHour(p.endsAt)}";
  if (days == 1) return 'Se termine demain à ${formatEventHour(p.endsAt)}';
  if (days <= 7) return 'Se termine dans $days jours';
  return 'Se termine le ${formatDayWithYear(p.endsAt)}';
}

/// Mode d'anonymat, affiché AVANT de répondre.
({String title, String detail}) pollAnonymityText(Poll p) {
  if (p.anonyme) {
    return (
      title: 'Sondage anonyme',
      detail:
          'Votre choix est chiffré par le serveur tant que le sondage court : les autres membres, les administrateurs du groupe et quiconque lit la base de données sans la clé du serveur ne peuvent pas savoir qui a répondu quoi. Les résultats s\'affichent à la fin du sondage, à partir de ${p.seuilAnonymeMin} répondants. Vous pouvez modifier votre réponse jusqu\'à la fin.',
    );
  }
  return (
    title: 'Réponses nominatives',
    detail:
        'Les administrateurs et modérateurs voient qui a répondu quoi. Les autres membres ne voient que les résultats d\'ensemble. Vous pouvez modifier votre réponse jusqu\'à la fin.',
  );
}

String pollVisibilityText(Poll p) =>
    !p.anonyme && p.resultatsApresReponse
        ? 'Les résultats sont visibles dès que vous avez répondu.'
        : 'Les résultats sont visibles à la fin du sondage.';

String pollHiddenReasonText(HiddenReason reason, int anonMin) {
  switch (reason) {
    case HiddenReason.repondreDAbord:
      return 'Répondez au sondage pour voir les résultats.';
    case HiddenReason.aLaFin:
      return 'Les résultats seront visibles à la fin du sondage.';
    case HiddenReason.scellement:
      return 'Le sondage vient de se terminer : les réponses sont en cours de mise sous scellé. Réessayez dans un instant.';
    case HiddenReason.seuil:
      return "Pas assez de réponses pour protéger l'anonymat : les résultats d'un sondage anonyme ne s'affichent qu'à partir de $anonMin répondants.";
  }
}

/// « Années 80 : 3 personnes, 60 % ».
String pollBarText(String label, int nombre, int pourcentage) =>
    '$label : ${pluralFr(nombre, 'personne', 'personnes')}, $pourcentage %';

String pollAnswerTotalText(int n) {
  if (n <= 0) return "Personne n'a répondu pour le moment.";
  return n == 1 ? '1 personne a répondu.' : '$n personnes ont répondu.';
}

/// Meilleure(s) date(s) en TEXTE.
String? pollBestDateText(List<String> labels) {
  if (labels.isEmpty) return null;
  if (labels.length == 1) return 'Meilleure date : ${labels.first}';
  return 'Meilleures dates (égalité) : ${labels.join(' ; ')}';
}

/// Ligne « À la une » : la mention « Sondage indicatif » précède la question.
String pollHighlightLine(Poll p) => 'Sondage indicatif : ${p.question}';

/// Nom accessible d'une cellule : « mardi 14 octobre, 18 h : Oui ».
String pollCellLabel(PollOption option, AnswerValue value, {DateTime? reference}) =>
    '${option.text(reference: reference)} : ${value.label}';

enum PollSection implements ApiEnum {
  enCours('EN_COURS', 'En cours'),
  termines('TERMINES', 'Terminés');

  const PollSection(this.api, this.label);
  @override
  final String api;
  final String label;
}

/// Une réponse envoyée : l'option choisie (et la valeur pour une date).
class PollAnswer {
  const PollAnswer(this.optionId, [this.valeur]);

  final String optionId;
  final AnswerValue? valeur;
}
