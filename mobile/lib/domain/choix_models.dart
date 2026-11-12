/// Choix à faire (tranche 16) : options, avantages et inconvénients, avis
/// rapide, vote (simple ou par approbation), résultats.
///
/// Vote secret : la valeur d'un vote n'est connue que de son auteur
/// (`ownVote`) et n'existe que dans l'état de l'écran.
library;

import 'api_enum.dart';

enum ChoixStatus implements ApiEnum {
  discussion('DISCUSSION', 'Discussion'),
  vote('VOTE', 'Vote en cours'),
  optionRetenue('OPTION_RETENUE', 'Option retenue'),
  nonDetermine('NON_DETERMINE', 'Non déterminé'),
  inconnu(unknownApiCode, 'Statut inconnu');

  const ChoixStatus(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum ChoixItemType implements ApiEnum {
  avantage('AVANTAGE', 'Avantages'),
  inconvenient('INCONVENIENT', 'Inconvénients');

  const ChoixItemType(this.api, this.label);
  @override
  final String api;
  final String label;
}

class Choix {
  const Choix({
    required this.id,
    required this.sujetId,
    required this.authorUserId,
    required this.title,
    required this.status,
    required this.voteDebutAt,
    this.detail,
    this.voteDeadlineAt,
    this.retainedOptionId,
    this.closedAt,
  });

  final String id;
  final String sujetId;
  final String authorUserId;
  final String title;
  final ChoixStatus status;
  final DateTime voteDebutAt;
  final String? detail;
  final DateTime? voteDeadlineAt;
  final String? retainedOptionId;
  final DateTime? closedAt;

  bool get isClosed =>
      status == ChoixStatus.optionRetenue || status == ChoixStatus.nonDetermine;
}

class ChoixOption {
  const ChoixOption({required this.id, required this.label, required this.ordre});

  final String id;
  final String label;
  final int ordre;
}

class ChoixItem {
  const ChoixItem({
    required this.id,
    required this.authorUserId,
    required this.text,
    required this.dAccordCount,
    required this.pasDAccordCount,
    this.ownReaction,
  });

  final String id;
  final String authorUserId;
  final String text;
  final int dAccordCount;
  final int pasDAccordCount;

  /// `D_ACCORD` ou `PAS_D_ACCORD` (code de l'API) ou nul.
  final String? ownReaction;
}

class ChoixSide {
  const ChoixSide({required this.shown, required this.remainingCount, required this.totalCount});

  final List<ChoixItem> shown;
  final int remainingCount;
  final int totalCount;
}

class ChoixOptionBalance {
  const ChoixOptionBalance({required this.avantage, required this.inconvenient});

  final ChoixSide avantage;
  final ChoixSide inconvenient;
}

/// Avis rapide « Vous penchez pour… ». La répartition n'est fournie par l'API
/// qu'après avoir donné le sien.
class ChoixAvis {
  const ChoixAvis({
    required this.hasGiven,
    required this.ownJeNeSaisPas,
    this.ownOptionId,
    this.perOption,
    this.jeNeSaisPas,
  });

  final bool hasGiven;
  final bool ownJeNeSaisPas;
  final String? ownOptionId;
  final Map<String, int>? perOption;
  final int? jeNeSaisPas;
}

/// Le vote de l'utilisateur lui-même.
class ChoixOwnVote {
  const ChoixOwnVote({
    required this.optionIds,
    required this.lesDeuxConvient,
    required this.aucuneConvient,
  });

  final List<String> optionIds;
  final bool lesDeuxConvient;
  final bool aucuneConvient;
}

class ChoixTally {
  const ChoixTally({required this.perOption, required this.aucuneConvient, this.lesDeuxConvient});

  final Map<String, int> perOption;
  final int aucuneConvient;
  final int? lesDeuxConvient;
}

/// Participation et, une fois `revealed`, résultats.
class ChoixResults {
  const ChoixResults({
    required this.participantCount,
    required this.revealed,
    this.ownVote,
    this.tally,
    this.outcomeKind,
    this.outcomeOptionId,
  });

  final int participantCount;
  final bool revealed;
  final ChoixOwnVote? ownVote;
  final ChoixTally? tally;
  final String? outcomeKind;
  final String? outcomeOptionId;
}
