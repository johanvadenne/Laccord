/// Vote final secret (tranche 16). La valeur du vote de l'utilisateur n'existe
/// que dans l'état de l'écran de vote (libéré à la sortie) : elle n'est
/// jamais écrite sur le disque, dans un journal ni dans une URL.
library;

import 'api_enum.dart';

enum FinalVoteValue implements ApiEnum {
  pour('POUR', 'Pour'),
  contre('CONTRE', 'Contre'),
  abstention('ABSTENTION', 'Abstention');

  const FinalVoteValue(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum FinalVerdict implements ApiEnum {
  valide('VALIDE', 'Validé'),
  refuseAuVote('REFUSE_AU_VOTE', 'Refusé au vote'),
  inconnu(unknownApiCode, 'Résultat');

  const FinalVerdict(this.api, this.label);
  @override
  final String api;
  final String label;
}

class FinalVoteTally {
  const FinalVoteTally({
    required this.pour,
    required this.contre,
    required this.abstention,
  });

  final int pour;
  final int contre;
  final int abstention;

  int get total => pour + contre + abstention;
}

class FinalVoteComment {
  const FinalVoteComment({required this.id, required this.text, required this.masked});

  final String id;
  final String text;
  final bool masked;
}

/// Commentaires d'une réponse. `comments == null` : trop peu de votants dans
/// ce groupe, l'API ne les détaille pas.
class FinalVoteCommentGroup {
  const FinalVoteCommentGroup({required this.count, required this.comments});

  final int count;
  final List<FinalVoteComment>? comments;
}

class OpinionEvolution {
  const OpinionEvolution({
    required this.eligible,
    required this.qualifiedCount,
    this.avantPourRatio,
    this.apresPourRatio,
  });

  final bool eligible;
  final int qualifiedCount;
  final double? avantPourRatio;
  final double? apresPourRatio;
}

/// Participation et, à la clôture seulement (`revealed`), résultat.
class FinalVoteState {
  const FinalVoteState({
    required this.revealed,
    required this.participantCount,
    required this.activeMemberCount,
    required this.warnLowParticipation,
    this.ownVote,
    this.verdict,
    this.motifLabel,
    this.tally,
    this.quorumRatio,
    this.participationRatio,
    this.prolonge = false,
    this.evolution,
    this.commentsByReponse = const {},
  });

  final bool revealed;
  final int participantCount;
  final int activeMemberCount;
  final bool warnLowParticipation;

  /// La valeur de l'utilisateur lui-même.
  final FinalVoteValue? ownVote;
  final FinalVerdict? verdict;
  final String? motifLabel;
  final FinalVoteTally? tally;
  final double? quorumRatio;
  final double? participationRatio;
  final bool prolonge;
  final OpinionEvolution? evolution;

  /// Dans l'ordre fourni par l'API pour chaque réponse (jamais retrié).
  final Map<FinalVoteValue, FinalVoteCommentGroup> commentsByReponse;
}

/// Confirmation d'un vote (`POST /vote-final`) : participation, jamais le résultat.
class FinalVoteReceipt {
  const FinalVoteReceipt({
    required this.participantCount,
    required this.activeMemberCount,
    required this.warnLowParticipation,
    this.ownVote,
  });

  final int participantCount;
  final int activeMemberCount;
  final bool warnLowParticipation;
  final FinalVoteValue? ownVote;
}
