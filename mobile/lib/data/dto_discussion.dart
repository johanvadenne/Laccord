/// Questions, problèmes et solutions (tranche 16), conformes à
/// `openapi/openapi.json`. Ces contributions sont nominatives pour tous les
/// modes d'anonymat (comportement actuel de l'API, reproduit à l'identique).
library;

import '../domain/api_enum.dart';
import '../domain/debate_models.dart';
import 'contract.dart';
import 'dto_debate.dart' show enumOrNull;
import 'json_read.dart';

// --- Questions ---

final ObjSpec questionSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'sujetId': const StrSpec(),
    'authorUserId': const StrSpec(),
    'title': const StrSpec(),
    'detail': const StrSpec(nullable: true),
    'status': EnumSpec(apiCodes(QuestionStatus.values)),
    'retainedResponseId': const StrSpec(nullable: true),
    'closedAt': const StrSpec(nullable: true),
    'closureComment': const StrSpec(nullable: true),
    'createdAt': const StrSpec(),
  },
  optional: {
    'interestedCount': const NumSpec(),
    'ownInterest': const BoolSpec(),
  },
);

final ListSpec questionListSpec = ListSpec(questionSpec);

Question _question(Map<String, dynamic> m) => Question(
      id: str(m, 'id'),
      sujetId: str(m, 'sujetId'),
      authorUserId: str(m, 'authorUserId'),
      title: label(m, 'title'),
      detail: bodyOrNull(m, 'detail'),
      status: parseEnumOr(QuestionStatus.values, m['status'], QuestionStatus.inconnu),
      retainedResponseId: strOrNull(m, 'retainedResponseId'),
      closedAt: dateTimeOrNull(m, 'closedAt'),
      closureComment: bodyOrNull(m, 'closureComment'),
      createdAt: dateTime(m, 'createdAt'),
      interestedCount: m['interestedCount'] == null ? 0 : integer(m, 'interestedCount'),
      ownInterest: boolean(m, 'ownInterest'),
    );

Question questionFromJson(Object? json) {
  questionSpec.validate(json);
  return _question(asObj(json));
}

List<Question> questionListFromJson(Object? json) {
  questionListSpec.validate(json);
  return parseItems(asList(json), _question);
}

final ListSpec questionResponseListSpec = ListSpec(
  ObjSpec(
    required: {
      'id': const StrSpec(),
      'questionId': const StrSpec(),
      'authorUserId': const StrSpec(),
      'text': const StrSpec(),
      'createdAt': const StrSpec(),
      'supportCount': const NumSpec(),
      'ownSupport': const BoolSpec(),
    },
  ),
);

List<QuestionResponse> questionResponseListFromJson(Object? json) {
  questionResponseListSpec.validate(json);
  return [
    for (final raw in asList(json))
      QuestionResponse(
        id: str(asObj(raw), 'id'),
        questionId: str(asObj(raw), 'questionId'),
        authorUserId: str(asObj(raw), 'authorUserId'),
        text: body(asObj(raw), 'text'),
        createdAt: dateTime(asObj(raw), 'createdAt'),
        supportCount: integer(asObj(raw), 'supportCount'),
        ownSupport: boolean(asObj(raw), 'ownSupport'),
      ),
  ];
}

const ObjSpec interestedCountSpec = ObjSpec(required: {'interestedCount': NumSpec()});

int interestedCountFromJson(Object? json) {
  interestedCountSpec.validate(json);
  return integer(asObj(json), 'interestedCount');
}

const ObjSpec supportCountSpec = ObjSpec(required: {'supportCount': NumSpec()});

int supportCountFromJson(Object? json) {
  supportCountSpec.validate(json);
  return integer(asObj(json), 'supportCount');
}

// --- Problèmes ---

final ObjSpec problemeSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'sujetId': const StrSpec(),
    'authorUserId': const StrSpec(),
    'title': const StrSpec(),
    'detail': const StrSpec(nullable: true),
    'status': EnumSpec(apiCodes(ProblemeStatus.values)),
    'retainedSolutionId': const StrSpec(nullable: true),
    'closedAt': const StrSpec(nullable: true),
    'closureComment': const StrSpec(nullable: true),
    'createdAt': const StrSpec(),
  },
  optional: {
    'ownAvis': EnumSpec(apiCodes(ProblemeAvisValue.values), nullable: true),
  },
);

final ListSpec problemeListSpec = ListSpec(problemeSpec);

Probleme _probleme(Map<String, dynamic> m) => Probleme(
      id: str(m, 'id'),
      sujetId: str(m, 'sujetId'),
      authorUserId: str(m, 'authorUserId'),
      title: label(m, 'title'),
      detail: bodyOrNull(m, 'detail'),
      status: parseEnumOr(ProblemeStatus.values, m['status'], ProblemeStatus.inconnu),
      retainedSolutionId: strOrNull(m, 'retainedSolutionId'),
      closedAt: dateTimeOrNull(m, 'closedAt'),
      closureComment: bodyOrNull(m, 'closureComment'),
      createdAt: dateTime(m, 'createdAt'),
      ownAvis: enumOrNull(ProblemeAvisValue.values, m['ownAvis']),
    );

Probleme problemeFromJson(Object? json) {
  problemeSpec.validate(json);
  return _probleme(asObj(json));
}

List<Probleme> problemeListFromJson(Object? json) {
  problemeListSpec.validate(json);
  return parseItems(asList(json), _probleme);
}

final ObjSpec problemeAvisSpec = ObjSpec(
  required: {'hasGiven': const BoolSpec()},
  optional: {
    'ownValeur': EnumSpec(apiCodes(ProblemeAvisValue.values), nullable: true),
    'breakdown': const ObjSpec(
      required: {'oui': NumSpec(), 'non': NumSpec(), 'jeNeSaisPas': NumSpec()},
      nullable: true,
    ),
  },
);

ProblemeAvisSummary problemeAvisFromJson(Object? json) {
  problemeAvisSpec.validate(json);
  final m = asObj(json);
  final b = m['breakdown'];
  return ProblemeAvisSummary(
    hasGiven: boolean(m, 'hasGiven'),
    ownValeur: enumOrNull(ProblemeAvisValue.values, m['ownValeur']),
    breakdown: b == null
        ? null
        : ProblemeAvisBreakdown(
            oui: integer(asObj(b), 'oui'),
            non: integer(asObj(b), 'non'),
            jeNeSaisPas: integer(asObj(b), 'jeNeSaisPas'),
          ),
  );
}

// --- Solutions ---

final ObjSpec solutionSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'problemeId': const StrSpec(),
    'authorUserId': const StrSpec(),
    'title': const StrSpec(),
    'detail': const StrSpec(nullable: true),
    'parentSolutionId': const StrSpec(nullable: true),
    'createdAt': const StrSpec(),
    'supportCount': const NumSpec(),
    'ownSupport': const BoolSpec(),
    'replyCount': const NumSpec(),
    'remainingForRetention': const NumSpec(),
    'improvedByIds': const ListSpec(StrSpec()),
  },
);

final ListSpec solutionListSpec = ListSpec(solutionSpec);

Solution _solution(Map<String, dynamic> m) => Solution(
      id: str(m, 'id'),
      problemeId: str(m, 'problemeId'),
      authorUserId: str(m, 'authorUserId'),
      title: label(m, 'title'),
      detail: bodyOrNull(m, 'detail'),
      parentSolutionId: strOrNull(m, 'parentSolutionId'),
      createdAt: dateTime(m, 'createdAt'),
      supportCount: integer(m, 'supportCount'),
      ownSupport: boolean(m, 'ownSupport'),
      replyCount: integer(m, 'replyCount'),
      remainingForRetention: integer(m, 'remainingForRetention'),
      improvedByIds: [for (final id in listOf(m, 'improvedByIds')) id! as String],
    );

Solution solutionFromJson(Object? json) {
  solutionSpec.validate(json);
  return _solution(asObj(json));
}

List<Solution> solutionListFromJson(Object? json) {
  solutionListSpec.validate(json);
  return parseItems(asList(json), _solution);
}
