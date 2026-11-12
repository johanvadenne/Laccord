/// Conversion JSON -> modèles du débat (raisons d'être, balance, avis, vote
/// d'intérêt, identité, noms), conforme à `openapi/openapi.json`. Les
/// spécifications ([Spec]) sont confrontées au contrat par
/// `test/openapi_contract_test.dart`.
///
/// Anonymat : `authorUserId` d'une raison d'être n'est jamais lu.
library;

import '../domain/access_models.dart';
import '../domain/api_enum.dart';
import '../domain/debate_models.dart';
import '../domain/models.dart';
import 'contract.dart';
import 'dto.dart' as base;
import 'json_read.dart';

// --- Énumérations (codes de l'API) ---

final List<String> sujetStatusCodes = const [
  'EN_ATTENTE_VALIDATION',
  'PROPOSE',
  'VOTE_INTERET',
  'DEBAT',
  'RELECTURE',
  'VOTE_FINAL',
  'VALIDE',
  'REFUSE_AU_VOTE',
  'REALISATION',
  'TERMINE',
  'PAS_RETENU',
  'REFUSE',
];

final EnumSpec _anonymatSpec = EnumSpec(apiCodes(AnonymatMode.values));
final EnumSpec _roleSpec = EnumSpec(apiCodes(GroupRole.values));
final EnumSpec _membershipStatusSpec = EnumSpec(apiCodes(MembershipStatus.values));

/// Énumération facultative (nulle ou inconnue : `null`) : jamais de crash.
T? enumOrNull<T extends ApiEnum>(List<T> values, Object? raw) {
  if (raw == null) return null;
  for (final v in values) {
    if (v.api == raw) return v;
  }
  return null;
}

// --- Identité courante (GET /me) ---

final ObjSpec meSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'memberships': ListSpec(
      ObjSpec(
        required: {
          'groupId': const StrSpec(),
          'role': _roleSpec,
          'status': _membershipStatusSpec,
        },
      ),
    ),
  },
  optional: {
    'suppression': const ObjSpec(
      required: {'requestedAt': StrSpec(), 'scheduledFor': StrSpec()},
      nullable: true,
    ),
  },
);

Me meFromJson(Object? json) {
  meSpec.validate(json);
  final m = asObj(json);
  return Me(
    id: str(m, 'id'),
    memberships: [
      for (final raw in listOf(m, 'memberships'))
        MembershipInfo(
          groupId: str(asObj(raw), 'groupId'),
          role: parseEnumOr(GroupRole.values, asObj(raw)['role'], GroupRole.inconnu),
          status: parseEnumOr(
            MembershipStatus.values,
            asObj(raw)['status'],
            MembershipStatus.inconnu,
          ),
        ),
    ],
    deletionRequested: m['suppression'] != null,
  );
}

// --- Groupes, projets et sujets (contrat) ---

final ObjSpec groupSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'name': const StrSpec(),
    'type': const StrSpec(),
    'role': _roleSpec,
    'status': _membershipStatusSpec,
  },
  optional: {'anonymatMode': _anonymatSpec},
);

final ListSpec groupListSpec = ListSpec(groupSpec);

List<Group> groupListFromJson(Object? json) {
  groupListSpec.validate(json);
  return base.groupsFromJson(json);
}

const ObjSpec projectDetailSpec = ObjSpec(
  required: {
    'id': StrSpec(),
    'groupId': StrSpec(),
    'name': StrSpec(),
    'pourquoi': StrSpec(nullable: true),
    'quoi': StrSpec(nullable: true),
    'qui': StrSpec(nullable: true),
    'quand': StrSpec(nullable: true),
    'createdByUserId': StrSpec(),
    'status': EnumSpec(['EN_COURS', 'CLOS']),
    'closedAt': StrSpec(nullable: true),
  },
);

Project projectDetailFromJson(Object? json) {
  projectDetailSpec.validate(json);
  return base.projectFromJson(json);
}

final ObjSpec sujetSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'projectId': const StrSpec(),
    'groupId': const StrSpec(),
    'title': const StrSpec(),
    'description': const StrSpec(),
    'authorUserId': const StrSpec(),
    'status': EnumSpec(sujetStatusCodes),
  },
  optional: {
    'voteInteretDeadlineAt': const StrSpec(nullable: true),
    'debatDeadlineAt': const StrSpec(nullable: true),
    'refusMotif': const StrSpec(nullable: true),
    'relectureDeadline': const StrSpec(nullable: true),
    'voteFinalDeadline': const StrSpec(nullable: true),
    'voteFinalProlongeAt': const StrSpec(nullable: true),
    'anonymatMode': EnumSpec(apiCodes(AnonymatMode.values), nullable: true),
    'projectClosedAt': const StrSpec(nullable: true),
  },
);

final ListSpec sujetListSpec = ListSpec(sujetSpec);

Sujet sujetDetailFromJson(Object? json) {
  sujetSpec.validate(json);
  return base.sujetFromJson(json);
}

List<Sujet> sujetListFromJson(Object? json) {
  sujetListSpec.validate(json);
  return base.sujetsFromJson(json);
}

// --- Noms des membres ---

final ListSpec memberNamesSpec = ListSpec(
  ObjSpec(
    required: {'userId': const StrSpec(), 'name': const StrSpec(nullable: true)},
  ),
);

List<MemberName> memberNamesFromJson(Object? json) {
  memberNamesSpec.validate(json);
  return [
    for (final raw in asList(json))
      MemberName(
        userId: str(asObj(raw), 'userId'),
        name: labelOrNull(asObj(raw), 'name'),
      ),
  ];
}

// --- Raisons d'être ---

final ObjSpec argumentSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'sujetId': const StrSpec(),
    'orientation': EnumSpec(apiCodes(Camp.values)),
    'text': const StrSpec(nullable: true),
    'detail': const StrSpec(nullable: true),
    'linkedFromArgumentId': const StrSpec(nullable: true),
    'withdrawnAt': const StrSpec(nullable: true),
    'withdrawnTextCleared': const BoolSpec(),
    'createdAt': const StrSpec(),
    'dAccordCount': const NumSpec(),
    'pasDAccordCount': const NumSpec(),
    'replyCount': const NumSpec(),
    'locked': const BoolSpec(),
    'precisedByArgumentId': const StrSpec(nullable: true),
    'ownReaction': EnumSpec(apiCodes(Reaction.values), nullable: true),
    'estAnonyme': const BoolSpec(),
    'displayAuthorUserId': const StrSpec(nullable: true),
    'pseudonymeNumero': const NumSpec(nullable: true),
    'isOwnContribution': const BoolSpec(),
    'isMasked': const BoolSpec(),
    'maskedReason': const StrSpec(nullable: true),
  },
);

final ListSpec argumentListSpec = ListSpec(argumentSpec);

Argument _argument(Map<String, dynamic> m) => Argument(
      id: str(m, 'id'),
      sujetId: str(m, 'sujetId'),
      orientation: parseEnum(Camp.values, m['orientation']),
      text: bodyOrNull(m, 'text'),
      detail: bodyOrNull(m, 'detail'),
      linkedFromArgumentId: strOrNull(m, 'linkedFromArgumentId'),
      withdrawnAt: dateTimeOrNull(m, 'withdrawnAt'),
      withdrawnTextCleared: boolean(m, 'withdrawnTextCleared'),
      createdAt: dateTime(m, 'createdAt'),
      dAccordCount: integer(m, 'dAccordCount'),
      pasDAccordCount: integer(m, 'pasDAccordCount'),
      replyCount: integer(m, 'replyCount'),
      locked: boolean(m, 'locked'),
      precisedByArgumentId: strOrNull(m, 'precisedByArgumentId'),
      ownReaction: enumOrNull(Reaction.values, m['ownReaction']),
      estAnonyme: boolean(m, 'estAnonyme'),
      displayAuthorUserId: strOrNull(m, 'displayAuthorUserId'),
      pseudonymeNumero: intOrNull(m, 'pseudonymeNumero'),
      isOwnContribution: boolean(m, 'isOwnContribution'),
      isMasked: boolean(m, 'isMasked'),
      maskedReason: bodyOrNull(m, 'maskedReason'),
    );

Argument argumentFromJson(Object? json) {
  argumentSpec.validate(json);
  return _argument(asObj(json));
}

List<Argument> argumentListFromJson(Object? json) {
  argumentListSpec.validate(json);
  return parseItems(asList(json), _argument);
}

final ObjSpec _balanceSideSpec = ObjSpec(
  required: {
    'shown': argumentListSpec,
    'remainingCount': const NumSpec(),
    'totalCount': const NumSpec(),
  },
);

final ObjSpec balanceSpec = ObjSpec(
  required: {'pour': _balanceSideSpec, 'contre': _balanceSideSpec},
);

BalanceSide _side(Object? raw) {
  final m = asObj(raw);
  return BalanceSide(
    shown: parseItems(listOf(m, 'shown'), _argument),
    remainingCount: integer(m, 'remainingCount'),
    totalCount: integer(m, 'totalCount'),
  );
}

Balance balanceFromJson(Object? json) {
  balanceSpec.validate(json);
  final m = asObj(json);
  return Balance(pour: _side(m['pour']), contre: _side(m['contre']));
}

const ObjSpec reactionCountsSpec = ObjSpec(
  required: {'dAccord': NumSpec(), 'pasDAccord': NumSpec()},
);

ReactionCounts reactionCountsFromJson(Object? json) {
  reactionCountsSpec.validate(json);
  final m = asObj(json);
  return ReactionCounts(
    dAccord: integer(m, 'dAccord'),
    pasDAccord: integer(m, 'pasDAccord'),
  );
}

final ListSpec replyListSpec = ListSpec(
  ObjSpec(
    required: {
      'id': const StrSpec(),
      'authorUserId': const StrSpec(nullable: true),
      'text': const StrSpec(),
      'createdAt': const StrSpec(),
    },
  ),
);

/// Réponses à une raison d'être (`authorUserId` nul = réponse anonyme).
List<Reply> replyListFromJson(Object? json) {
  replyListSpec.validate(json);
  return _replies(json);
}

List<Reply> _replies(Object? json) => [
      for (final raw in asList(json))
        Reply(
          id: str(asObj(raw), 'id'),
          authorUserId: strOrNull(asObj(raw), 'authorUserId'),
          text: body(asObj(raw), 'text'),
          createdAt: dateTime(asObj(raw), 'createdAt'),
        ),
    ];

/// Réponses à une solution : l'auteur est toujours fourni (nominatif).
final ListSpec solutionReplyListSpec = ListSpec(
  ObjSpec(
    required: {
      'id': const StrSpec(),
      'authorUserId': const StrSpec(),
      'text': const StrSpec(),
      'createdAt': const StrSpec(),
    },
  ),
);

List<Reply> solutionReplyListFromJson(Object? json) {
  solutionReplyListSpec.validate(json);
  return _replies(json);
}

const ObjSpec createdIdSpec = ObjSpec(required: {'id': StrSpec()});

String createdIdFromJson(Object? json) {
  createdIdSpec.validate(json);
  return str(asObj(json), 'id');
}

const ObjSpec withdrawSpec = ObjSpec(required: {'deleted': BoolSpec()});

/// `true` : la contribution a été supprimée (aucune réaction, aucune réponse) ;
/// `false` : son texte a été effacé mais elle reste visible comme retirée.
bool withdrawDeletedFromJson(Object? json) {
  withdrawSpec.validate(json);
  return boolean(asObj(json), 'deleted');
}

const ObjSpec reportSpec = ObjSpec(
  required: {
    'signalement': ObjSpec(required: {'id': StrSpec()}),
    'autoMasked': BoolSpec(),
  },
);

/// Signalement enregistré : `true` si la contribution a été masquée d'office.
bool reportAutoMaskedFromJson(Object? json) {
  reportSpec.validate(json);
  return boolean(asObj(json), 'autoMasked');
}

// --- Vote d'intérêt et avis général ---

final ObjSpec interestSpec = ObjSpec(
  required: {
    'participantCount': const NumSpec(),
    'ownVote': EnumSpec(apiCodes(InterestValue.values), nullable: true),
  },
  optional: {
    'breakdown': const ObjSpec(
      required: {'oui': NumSpec(), 'non': NumSpec()},
      nullable: true,
    ),
  },
);

InterestSummary interestFromJson(Object? json) {
  interestSpec.validate(json);
  final m = asObj(json);
  final b = m['breakdown'];
  return InterestSummary(
    participantCount: integer(m, 'participantCount'),
    ownVote: enumOrNull(InterestValue.values, m['ownVote']),
    breakdown: b == null
        ? null
        : InterestBreakdown(oui: integer(asObj(b), 'oui'), non: integer(asObj(b), 'non')),
  );
}

final ObjSpec interestVoteSpec = ObjSpec(
  required: {'valeur': EnumSpec(apiCodes(InterestValue.values))},
);

/// Réponse de `POST /vote-interet` : la valeur enregistrée (celle du serveur).
InterestValue interestVoteFromJson(Object? json) {
  interestVoteSpec.validate(json);
  return parseEnum(InterestValue.values, asObj(json)['valeur']);
}

final ObjSpec avisSpec = ObjSpec(
  required: {
    'hasGiven': const BoolSpec(),
    'ownValeur': EnumSpec(apiCodes(AvisValue.values), nullable: true),
  },
  optional: {
    'breakdown': const ObjSpec(
      required: {'pour': NumSpec(), 'contre': NumSpec(), 'sansAvis': NumSpec()},
      nullable: true,
    ),
  },
);

AvisSummary avisFromJson(Object? json) {
  avisSpec.validate(json);
  final m = asObj(json);
  final b = m['breakdown'];
  return AvisSummary(
    hasGiven: boolean(m, 'hasGiven'),
    ownValeur: enumOrNull(AvisValue.values, m['ownValeur']),
    breakdown: b == null
        ? null
        : AvisBreakdown(
            pour: integer(asObj(b), 'pour'),
            contre: integer(asObj(b), 'contre'),
            sansAvis: integer(asObj(b), 'sansAvis'),
          ),
  );
}

final ObjSpec avisVoteSpec = ObjSpec(
  required: {'valeur': EnumSpec(apiCodes(AvisValue.values))},
);

AvisValue avisVoteFromJson(Object? json) {
  avisVoteSpec.validate(json);
  return parseEnum(AvisValue.values, asObj(json)['valeur']);
}
