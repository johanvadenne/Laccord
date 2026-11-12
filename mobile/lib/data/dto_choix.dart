/// Choix à faire, conformes à `openapi/openapi.json`.
library;

import '../domain/api_enum.dart';
import '../domain/choix_models.dart';
import 'contract.dart';
import 'json_read.dart';

final ObjSpec choixSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'sujetId': const StrSpec(),
    'authorUserId': const StrSpec(),
    'title': const StrSpec(),
    'detail': const StrSpec(nullable: true),
    'status': EnumSpec(apiCodes(ChoixStatus.values)),
    'voteDebutAt': const StrSpec(),
    'voteDeadlineAt': const StrSpec(nullable: true),
    'retainedOptionId': const StrSpec(nullable: true),
    'closedAt': const StrSpec(nullable: true),
  },
);

final ListSpec choixListSpec = ListSpec(choixSpec);

Choix _choix(Map<String, dynamic> m) => Choix(
      id: str(m, 'id'),
      sujetId: str(m, 'sujetId'),
      authorUserId: str(m, 'authorUserId'),
      title: label(m, 'title'),
      detail: bodyOrNull(m, 'detail'),
      status: parseEnumOr(ChoixStatus.values, m['status'], ChoixStatus.inconnu),
      voteDebutAt: dateTime(m, 'voteDebutAt'),
      voteDeadlineAt: dateTimeOrNull(m, 'voteDeadlineAt'),
      retainedOptionId: strOrNull(m, 'retainedOptionId'),
      closedAt: dateTimeOrNull(m, 'closedAt'),
    );

Choix choixFromJson(Object? json) {
  choixSpec.validate(json);
  return _choix(asObj(json));
}

List<Choix> choixListFromJson(Object? json) {
  choixListSpec.validate(json);
  return parseItems(asList(json), _choix);
}

/// Réponse de création : le choix et ses options.
final ObjSpec choixCreatedSpec = ObjSpec(
  required: {'choix': choixSpec, 'options': choixOptionListSpec},
);

Choix choixCreatedFromJson(Object? json) {
  choixCreatedSpec.validate(json);
  return _choix(asObj(asObj(json)['choix']));
}

const ObjSpec choixOptionSpec = ObjSpec(
  required: {'id': StrSpec(), 'label': StrSpec(), 'ordre': NumSpec()},
);

const ListSpec choixOptionListSpec = ListSpec(choixOptionSpec);

ChoixOption _option(Map<String, dynamic> m) => ChoixOption(
      id: str(m, 'id'),
      label: label(m, 'label'),
      ordre: integer(m, 'ordre'),
    );

ChoixOption choixOptionFromJson(Object? json) {
  choixOptionSpec.validate(json);
  return _option(asObj(json));
}

List<ChoixOption> choixOptionListFromJson(Object? json) {
  choixOptionListSpec.validate(json);
  return [
    for (final o in asList(json)) _option(asObj(o)),
  ]..sort((a, b) => a.ordre.compareTo(b.ordre));
}

final ObjSpec choixItemSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'choixOptionId': const StrSpec(),
    'authorUserId': const StrSpec(),
    'type': EnumSpec(apiCodes(ChoixItemType.values)),
    'text': const StrSpec(),
    'dAccordCount': const NumSpec(),
    'pasDAccordCount': const NumSpec(),
    'ownReaction': const EnumSpec(['D_ACCORD', 'PAS_D_ACCORD'], nullable: true),
  },
);

ChoixItem _item(Map<String, dynamic> m) => ChoixItem(
      id: str(m, 'id'),
      authorUserId: str(m, 'authorUserId'),
      text: body(m, 'text'),
      dAccordCount: integer(m, 'dAccordCount'),
      pasDAccordCount: integer(m, 'pasDAccordCount'),
      ownReaction: strOrNull(m, 'ownReaction'),
    );

/// Création d'un avantage ou d'un inconvénient (201).
ChoixItem choixItemFromJson(Object? json) {
  choixItemSpec.validate(json);
  return _item(asObj(json));
}

final ObjSpec _sideSpec = ObjSpec(
  required: {
    'shown': ListSpec(choixItemSpec),
    'remainingCount': const NumSpec(),
    'totalCount': const NumSpec(),
  },
);

final MapSpec choixBalanceSpec = MapSpec(
  ObjSpec(required: {'avantage': _sideSpec, 'inconvenient': _sideSpec}),
);

ChoixSide _side(Object? raw) {
  final m = asObj(raw);
  return ChoixSide(
    shown: parseItems(listOf(m, 'shown'), _item),
    remainingCount: integer(m, 'remainingCount'),
    totalCount: integer(m, 'totalCount'),
  );
}

/// Par identifiant d'option.
Map<String, ChoixOptionBalance> choixBalanceFromJson(Object? json) {
  choixBalanceSpec.validate(json);
  return {
    for (final e in asObj(json).entries)
      e.key: ChoixOptionBalance(
        avantage: _side(asObj(e.value)['avantage']),
        inconvenient: _side(asObj(e.value)['inconvenient']),
      ),
  };
}

const ObjSpec reactionResultSpec = ObjSpec(
  required: {'dAccord': NumSpec(), 'pasDAccord': NumSpec()},
);

const MapSpec _countsSpec = MapSpec(NumSpec());

final ObjSpec choixAvisSpec = ObjSpec(
  required: {
    'hasGiven': const BoolSpec(),
    'ownOptionId': const StrSpec(nullable: true),
    'ownJeNeSaisPas': const BoolSpec(),
  },
  optional: {
    'breakdown': const ObjSpec(
      required: {'perOption': _countsSpec, 'jeNeSaisPas': NumSpec()},
      nullable: true,
    ),
  },
);

Map<String, int> _counts(Object? raw) => {
      for (final e in asObj(raw).entries)
        e.key: (e.value! as num).toInt(),
    };

ChoixAvis choixAvisFromJson(Object? json) {
  choixAvisSpec.validate(json);
  final m = asObj(json);
  final b = m['breakdown'];
  return ChoixAvis(
    hasGiven: boolean(m, 'hasGiven'),
    ownJeNeSaisPas: boolean(m, 'ownJeNeSaisPas'),
    ownOptionId: strOrNull(m, 'ownOptionId'),
    perOption: b == null ? null : _counts(asObj(b)['perOption']),
    jeNeSaisPas: b == null ? null : integer(asObj(b), 'jeNeSaisPas'),
  );
}

/// Réponse de `POST /choix/{id}/avis-rapide`.
final ObjSpec choixAvisPostSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'optionId': const StrSpec(nullable: true),
    'jeNeSaisPas': const BoolSpec(),
  },
);

bool choixAvisPostFromJson(Object? json) {
  choixAvisPostSpec.validate(json);
  return true;
}

final ObjSpec choixResultsSpec = ObjSpec(
  required: {
    'participantCount': const NumSpec(),
    'ownVote': const ObjSpec(
      required: {
        'optionIds': ListSpec(StrSpec()),
        'lesDeuxConvient': BoolSpec(),
        'aucuneConvient': BoolSpec(),
      },
      nullable: true,
    ),
    'revealed': const BoolSpec(),
    'tally': const ObjSpec(
      required: {'perOption': _countsSpec, 'aucuneConvient': NumSpec()},
      optional: {'lesDeuxConvient': NumSpec()},
      nullable: true,
    ),
    'outcome': const ObjSpec(
      required: {'kind': EnumSpec(['OPTION_RETENUE', 'NON_DETERMINE'])},
      optional: {'optionId': StrSpec()},
      nullable: true,
    ),
  },
);

/// Participation, et résultats seulement quand `revealed` (jamais de
/// répartition avant : un `tally` reçu trop tôt est ignoré).
ChoixResults choixResultsFromJson(Object? json) {
  choixResultsSpec.validate(json);
  final m = asObj(json);
  final revealed = boolean(m, 'revealed');
  final own = m['ownVote'];
  final tally = m['tally'];
  final outcome = m['outcome'];
  return ChoixResults(
    participantCount: integer(m, 'participantCount'),
    revealed: revealed,
    ownVote: own == null
        ? null
        : ChoixOwnVote(
            optionIds: [for (final id in listOf(asObj(own), 'optionIds')) id! as String],
            lesDeuxConvient: boolean(asObj(own), 'lesDeuxConvient'),
            aucuneConvient: boolean(asObj(own), 'aucuneConvient'),
          ),
    tally: (!revealed || tally == null)
        ? null
        : ChoixTally(
            perOption: _counts(asObj(tally)['perOption']),
            aucuneConvient: integer(asObj(tally), 'aucuneConvient'),
            lesDeuxConvient: intOrNull(asObj(tally), 'lesDeuxConvient'),
          ),
    outcomeKind: (!revealed || outcome == null) ? null : str(asObj(outcome), 'kind'),
    outcomeOptionId: (!revealed || outcome == null) ? null : strOrNull(asObj(outcome), 'optionId'),
  );
}
