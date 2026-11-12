/// Vote final secret (tranche 16). Aucune valeur de vote n'est conservée par
/// ce module : les fonctions convertissent une réponse, rien de plus.
library;

import '../domain/api_enum.dart';
import '../domain/vote_final_models.dart';
import 'contract.dart';
import 'dto_debate.dart' show enumOrNull;
import 'json_read.dart';

final EnumSpec _ownVoteSpec = EnumSpec(apiCodes(FinalVoteValue.values), nullable: true);

final ObjSpec finalVoteReceiptSpec = ObjSpec(
  required: {
    'participantCount': const NumSpec(),
    'ownVote': _ownVoteSpec,
    'activeMemberCount': const NumSpec(),
    'warnLowParticipation': const BoolSpec(),
  },
);

FinalVoteReceipt finalVoteReceiptFromJson(Object? json) {
  finalVoteReceiptSpec.validate(json);
  final m = asObj(json);
  return FinalVoteReceipt(
    participantCount: integer(m, 'participantCount'),
    activeMemberCount: integer(m, 'activeMemberCount'),
    warnLowParticipation: boolean(m, 'warnLowParticipation'),
    ownVote: enumOrNull(FinalVoteValue.values, m['ownVote']),
  );
}

final ObjSpec _commentGroupSpec = ObjSpec(
  required: {
    'count': const NumSpec(),
    'comments': ListSpec(
      const ObjSpec(
        required: {'id': StrSpec(), 'text': StrSpec(), 'masked': BoolSpec()},
      ),
      nullable: true,
    ),
  },
);

final ObjSpec finalVoteStateSpec = ObjSpec(
  required: {
    'revealed': const BoolSpec(),
    'participantCount': const NumSpec(),
    'ownVote': _ownVoteSpec,
    'activeMemberCount': const NumSpec(),
    'warnLowParticipation': const BoolSpec(),
  },
  optional: {
    'verdict': EnumSpec(
      apiCodes(FinalVerdict.values),
      nullable: true,
    ),
    'motifLabel': const StrSpec(nullable: true),
    'tally': const ObjSpec(
      required: {'pour': NumSpec(), 'contre': NumSpec(), 'abstention': NumSpec()},
      nullable: true,
    ),
    'quorumRatio': const NumSpec(nullable: true),
    'participationRatio': const NumSpec(nullable: true),
    'prolonge': const BoolSpec(),
    'evolutionAvis': const ObjSpec(
      required: {'eligible': BoolSpec(), 'qualifiedCount': NumSpec()},
      optional: {
        'avantPourRatio': NumSpec(nullable: true),
        'apresPourRatio': NumSpec(nullable: true),
      },
      nullable: true,
    ),
    'commentsByReponse': ObjSpec(
      required: const {},
      optional: {
        'POUR': _commentGroupSpec,
        'CONTRE': _commentGroupSpec,
        'ABSTENTION': _commentGroupSpec,
      },
      nullable: true,
    ),
  },
);

double? _ratio(Map<String, dynamic> m, String key) {
  final v = m[key];
  return v is num ? v.toDouble() : null;
}

/// `GET /sujets/{id}/vote-final/results` : participation, et le résultat
/// seulement si `revealed`. Un résultat sans `revealed` est ignoré (jamais de
/// résultat partiel affiché).
FinalVoteState finalVoteStateFromJson(Object? json) {
  finalVoteStateSpec.validate(json);
  final m = asObj(json);
  final revealed = boolean(m, 'revealed');
  FinalVoteTally? tally;
  OpinionEvolution? evolution;
  final comments = <FinalVoteValue, FinalVoteCommentGroup>{};
  FinalVerdict? verdict;
  if (revealed) {
    verdict = m['verdict'] == null
        ? null
        : parseEnumOr(FinalVerdict.values, m['verdict'], FinalVerdict.inconnu);
    final t = m['tally'];
    if (t != null) {
      tally = FinalVoteTally(
        pour: integer(asObj(t), 'pour'),
        contre: integer(asObj(t), 'contre'),
        abstention: integer(asObj(t), 'abstention'),
      );
    }
    final e = m['evolutionAvis'];
    if (e != null) {
      evolution = OpinionEvolution(
        eligible: boolean(asObj(e), 'eligible'),
        qualifiedCount: integer(asObj(e), 'qualifiedCount'),
        avantPourRatio: _ratio(asObj(e), 'avantPourRatio'),
        apresPourRatio: _ratio(asObj(e), 'apresPourRatio'),
      );
    }
    final c = m['commentsByReponse'];
    if (c != null) {
      // Ordre de l'API conservé tel quel, jamais retrié.
      for (final value in FinalVoteValue.values) {
        final raw = asObj(c)[value.api];
        if (raw == null) continue;
        final group = asObj(raw);
        final list = group['comments'];
        comments[value] = FinalVoteCommentGroup(
          count: integer(group, 'count'),
          comments: list == null
              ? null
              : [
                  for (final item in asList(list))
                    FinalVoteComment(
                      id: str(asObj(item), 'id'),
                      text: body(asObj(item), 'text'),
                      masked: boolean(asObj(item), 'masked'),
                    ),
                ],
        );
      }
    }
  }
  return FinalVoteState(
    revealed: revealed,
    participantCount: integer(m, 'participantCount'),
    activeMemberCount: integer(m, 'activeMemberCount'),
    warnLowParticipation: boolean(m, 'warnLowParticipation'),
    ownVote: enumOrNull(FinalVoteValue.values, m['ownVote']),
    verdict: verdict,
    motifLabel: revealed ? labelOrNull(m, 'motifLabel') : null,
    tally: tally,
    quorumRatio: revealed ? _ratio(m, 'quorumRatio') : null,
    participationRatio: revealed ? _ratio(m, 'participationRatio') : null,
    prolonge: revealed && boolean(m, 'prolonge'),
    evolution: evolution,
    commentsByReponse: comments,
  );
}
