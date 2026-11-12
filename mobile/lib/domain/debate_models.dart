/// Modèles du débat d'un sujet (tranche 16) : raisons d'être, balance, avis,
/// vote d'intérêt, questions, problèmes et solutions.
///
/// Anonymat : aucun modèle ne porte l'identifiant d'auteur d'une raison d'être
/// (`authorUserId` n'est jamais lu). Seuls `displayAuthorUserId` (fourni par
/// l'API, nul pour les contributions anonymes des autres membres),
/// `pseudonymeNumero` et `isOwnContribution` servent à nommer l'auteur.
library;

import 'api_enum.dart';

/// Mode d'anonymat d'un groupe ou d'un sujet.
enum AnonymatMode implements ApiEnum {
  nominatif('NOMINATIF'),
  anonyme('ANONYME'),
  mixte('MIXTE'),

  /// Mode inconnu de cette version : traité comme nominatif pour l'affichage,
  /// jamais de case « Publier anonymement » ni d'`estAnonyme` envoyé.
  inconnu(unknownApiCode);

  const AnonymatMode(this.api);
  @override
  final String api;
}

enum Camp implements ApiEnum {
  pour('POUR', 'Pour'),
  contre('CONTRE', 'Contre');

  const Camp(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum Reaction implements ApiEnum {
  dAccord('D_ACCORD', "D'accord"),
  pasDAccord('PAS_D_ACCORD', "Pas d'accord");

  const Reaction(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum InterestValue implements ApiEnum {
  oui('OUI', 'Oui'),
  non('NON', 'Non');

  const InterestValue(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum AvisValue implements ApiEnum {
  pour('POUR', 'Pour'),
  contre('CONTRE', 'Contre'),
  sansAvis('SANS_AVIS', 'Sans avis');

  const AvisValue(this.api, this.label);
  @override
  final String api;
  final String label;
}

/// Motifs de signalement d'une contribution (libellés du web).
enum ReportMotif implements ApiEnum {
  insulte('INSULTE', 'Propos insultants'),
  horsSujet('HORS_SUJET', 'Hors sujet'),
  infoFausse('INFO_FAUSSE', 'Information fausse'),
  donneesPerso('DONNEES_PERSO', 'Données personnelles'),
  autre('AUTRE', 'Autre');

  const ReportMotif(this.api, this.label);
  @override
  final String api;
  final String label;
}

/// Nom d'un membre du groupe (route `members/names`). Le nom du groupe est
/// prioritaire et « Ancien membre » est fourni par l'API ; ni `principalName`
/// ni `linkable` ne sont lus : la fiche d'un membre n'existe pas sur mobile.
class MemberName {
  const MemberName({required this.userId, required this.name});

  final String userId;
  final String? name;
}

/// Raison d'être Pour ou Contre.
class Argument {
  const Argument({
    required this.id,
    required this.sujetId,
    required this.orientation,
    required this.createdAt,
    this.text,
    this.detail,
    this.linkedFromArgumentId,
    this.withdrawnAt,
    this.withdrawnTextCleared = false,
    this.dAccordCount = 0,
    this.pasDAccordCount = 0,
    this.replyCount = 0,
    this.locked = false,
    this.precisedByArgumentId,
    this.ownReaction,
    this.estAnonyme = false,
    this.displayAuthorUserId,
    this.pseudonymeNumero,
    this.isOwnContribution = false,
    this.isMasked = false,
    this.maskedReason,
  });

  final String id;
  final String sujetId;
  final Camp orientation;
  final DateTime createdAt;
  final String? text;
  final String? detail;
  final String? linkedFromArgumentId;
  final DateTime? withdrawnAt;
  final bool withdrawnTextCleared;
  final int dAccordCount;
  final int pasDAccordCount;
  final int replyCount;
  final bool locked;
  final String? precisedByArgumentId;
  final Reaction? ownReaction;
  final bool estAnonyme;
  final String? displayAuthorUserId;
  final int? pseudonymeNumero;
  final bool isOwnContribution;
  final bool isMasked;
  final String? maskedReason;

  bool get isWithdrawn => withdrawnTextCleared || withdrawnAt != null;

  Argument copyWith({
    int? dAccordCount,
    int? pasDAccordCount,
    Reaction? ownReaction,
    bool clearReaction = false,
  }) =>
      Argument(
        id: id,
        sujetId: sujetId,
        orientation: orientation,
        createdAt: createdAt,
        text: text,
        detail: detail,
        linkedFromArgumentId: linkedFromArgumentId,
        withdrawnAt: withdrawnAt,
        withdrawnTextCleared: withdrawnTextCleared,
        dAccordCount: dAccordCount ?? this.dAccordCount,
        pasDAccordCount: pasDAccordCount ?? this.pasDAccordCount,
        replyCount: replyCount,
        locked: locked,
        precisedByArgumentId: precisedByArgumentId,
        ownReaction: clearReaction ? null : (ownReaction ?? this.ownReaction),
        estAnonyme: estAnonyme,
        displayAuthorUserId: displayAuthorUserId,
        pseudonymeNumero: pseudonymeNumero,
        isOwnContribution: isOwnContribution,
        isMasked: isMasked,
        maskedReason: maskedReason,
      );
}

/// Réponse (un seul niveau) à une raison d'être, une solution…
class Reply {
  const Reply({
    required this.id,
    required this.authorUserId,
    required this.text,
    required this.createdAt,
  });

  final String id;

  /// Nul pour une réponse anonyme (sujet Anonyme, ou auteur d'une raison
  /// d'être anonyme qui répond à la sienne) : l'API ne donne pas l'identifiant.
  final String? authorUserId;
  final String text;
  final DateTime createdAt;
}

/// Un camp de la balance : les plus soutenues, puis le reste.
class BalanceSide {
  const BalanceSide({
    required this.shown,
    required this.remainingCount,
    required this.totalCount,
  });

  final List<Argument> shown;
  final int remainingCount;
  final int totalCount;
}

class Balance {
  const Balance({required this.pour, required this.contre});

  final BalanceSide pour;
  final BalanceSide contre;
}

/// Compteurs d'une réaction (réponse de `/react`).
class ReactionCounts {
  const ReactionCounts({required this.dAccord, required this.pasDAccord});

  final int dAccord;
  final int pasDAccord;
}

/// Répartition du vote d'intérêt : fournie par l'API seulement quand elle peut
/// être montrée (R-80).
class InterestBreakdown {
  const InterestBreakdown({required this.oui, required this.non});

  final int oui;
  final int non;
}

class InterestSummary {
  const InterestSummary({
    required this.participantCount,
    this.ownVote,
    this.breakdown,
  });

  final int participantCount;

  /// La valeur de l'utilisateur lui-même, jamais celle d'un autre.
  final InterestValue? ownVote;
  final InterestBreakdown? breakdown;
}

class AvisBreakdown {
  const AvisBreakdown({
    required this.pour,
    required this.contre,
    required this.sansAvis,
  });

  final int pour;
  final int contre;
  final int sansAvis;
}

class AvisSummary {
  const AvisSummary({required this.hasGiven, this.ownValeur, this.breakdown});

  final bool hasGiven;
  final AvisValue? ownValeur;
  final AvisBreakdown? breakdown;
}

enum QuestionStatus implements ApiEnum {
  ouverte('OUVERTE', 'En attente de réponse'),
  repondue('REPONDUE', 'Répondue'),
  sansReponse('SANS_REPONSE', 'Sans réponse'),
  inconnu(unknownApiCode, 'Statut inconnu');

  const QuestionStatus(this.api, this.label);
  @override
  final String api;
  final String label;
}

class Question {
  const Question({
    required this.id,
    required this.sujetId,
    required this.authorUserId,
    required this.title,
    required this.status,
    required this.createdAt,
    this.detail,
    this.retainedResponseId,
    this.closedAt,
    this.closureComment,
    this.interestedCount = 0,
    this.ownInterest = false,
  });

  final String id;
  final String sujetId;
  final String authorUserId;
  final String title;
  final QuestionStatus status;
  final DateTime createdAt;
  final String? detail;
  final String? retainedResponseId;
  final DateTime? closedAt;
  final String? closureComment;
  final int interestedCount;
  final bool ownInterest;

  /// Une question close (réponse retenue ou clôturée) est en lecture seule.
  bool get isClosed => closedAt != null || status != QuestionStatus.ouverte;
}

class QuestionResponse {
  const QuestionResponse({
    required this.id,
    required this.questionId,
    required this.authorUserId,
    required this.text,
    required this.createdAt,
    required this.supportCount,
    required this.ownSupport,
  });

  final String id;
  final String questionId;
  final String authorUserId;
  final String text;
  final DateTime createdAt;
  final int supportCount;
  final bool ownSupport;
}

enum ProblemeStatus implements ApiEnum {
  ouvert('OUVERT', 'Ouvert'),
  resolu('RESOLU', 'Résolu'),
  nonResolu('NON_RESOLU', 'Non résolu'),
  inconnu(unknownApiCode, 'Statut inconnu');

  const ProblemeStatus(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum ProblemeAvisValue implements ApiEnum {
  oui('OUI', 'Oui'),
  non('NON', 'Non'),
  jeNeSaisPas('JE_NE_SAIS_PAS', 'Je ne sais pas');

  const ProblemeAvisValue(this.api, this.label);
  @override
  final String api;
  final String label;
}

class Probleme {
  const Probleme({
    required this.id,
    required this.sujetId,
    required this.authorUserId,
    required this.title,
    required this.status,
    required this.createdAt,
    this.detail,
    this.retainedSolutionId,
    this.closedAt,
    this.closureComment,
    this.ownAvis,
  });

  final String id;
  final String sujetId;
  final String authorUserId;
  final String title;
  final ProblemeStatus status;
  final DateTime createdAt;
  final String? detail;
  final String? retainedSolutionId;
  final DateTime? closedAt;
  final String? closureComment;
  final ProblemeAvisValue? ownAvis;

  bool get isClosed => closedAt != null || status != ProblemeStatus.ouvert;
}

class ProblemeAvisBreakdown {
  const ProblemeAvisBreakdown({
    required this.oui,
    required this.non,
    required this.jeNeSaisPas,
  });

  final int oui;
  final int non;
  final int jeNeSaisPas;
}

class ProblemeAvisSummary {
  const ProblemeAvisSummary({
    required this.hasGiven,
    this.ownValeur,
    this.breakdown,
  });

  final bool hasGiven;
  final ProblemeAvisValue? ownValeur;
  final ProblemeAvisBreakdown? breakdown;
}

class Solution {
  const Solution({
    required this.id,
    required this.problemeId,
    required this.authorUserId,
    required this.title,
    required this.createdAt,
    required this.supportCount,
    required this.ownSupport,
    required this.replyCount,
    required this.remainingForRetention,
    this.detail,
    this.parentSolutionId,
    this.improvedByIds = const [],
  });

  final String id;
  final String problemeId;
  final String authorUserId;
  final String title;
  final DateTime createdAt;
  final int supportCount;
  final bool ownSupport;
  final int replyCount;

  /// « encore N pour être retenue ».
  final int remainingForRetention;
  final String? detail;

  /// Solution dont celle-ci est une amélioration (famille de solutions).
  final String? parentSolutionId;

  /// Améliorations proposées de cette solution.
  final List<String> improvedByIds;
}
