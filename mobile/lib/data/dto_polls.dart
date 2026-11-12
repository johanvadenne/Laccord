/// Sondages : liste, détail, réponse, résultats.
library;

import '../domain/announcement_models.dart' show PagedResult;
import '../domain/api_enum.dart';
import '../domain/poll_models.dart';
import 'contract.dart';
import 'json_read.dart';

final ObjSpec _optionSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'position': const IntSpec(),
    'label': const StrSpec(nullable: true),
    'startsAt': const StrSpec(nullable: true),
    'endsAt': const StrSpec(nullable: true),
  },
);

final Map<String, Spec> _pollFields = {
  'id': const StrSpec(),
  'groupId': const StrSpec(),
  'projectId': const StrSpec(nullable: true),
  'projectName': const StrSpec(nullable: true),
  'auteurNom': const StrSpec(nullable: true),
  'question': const StrSpec(),
  'format': EnumSpec(apiCodes(PollFormat.values)),
  'multiple': const BoolSpec(),
  'anonyme': const BoolSpec(),
  'resultatsApresReponse': const BoolSpec(),
  'endsAt': const StrSpec(),
  'closedAt': const StrSpec(nullable: true),
  'statut': EnumSpec(apiCodes(PollStatus.values)),
  'participantCount': const IntSpec(nullable: true),
  'aRepondu': const BoolSpec(),
  'options': ListSpec(_optionSpec),
};

final ObjSpec pollSpec = ObjSpec(required: _pollFields);

/// Détail, ou réponse enregistrée (`monChoix` peut alors être `null`).
final ObjSpec pollDetailSpec = ObjSpec(
  required: {
    ..._pollFields,
    'monChoix': ListSpec(
      ObjSpec(
        required: {
          'optionId': const StrSpec(),
          'valeur': EnumSpec(apiCodes(AnswerValue.values)),
        },
      ),
      nullable: true,
    ),
    'canRespond': const BoolSpec(),
    'seuilAnonymeMin': const IntSpec(),
  },
);

final ObjSpec pollPageSpec = ObjSpec(
  required: {
    'items': ListSpec(pollSpec),
    'total': const IntSpec(),
    'limit': const IntSpec(),
    'offset': const IntSpec(),
  },
);

/// `sondage` vaut `null` quand il n'y en a pas.
final ObjSpec pollHighlightSpec = ObjSpec(
  required: {'sondage': ObjSpec(required: _pollFields, nullable: true)},
);

final ObjSpec pollResultsSpec = ObjSpec(
  required: {
    'visible': const BoolSpec(),
    'raison': EnumSpec(apiCodes(HiddenReason.values), nullable: true),
    'participantCount': const IntSpec(nullable: true),
    'seuilAnonymeMin': const IntSpec(),
    'resultats': ObjSpec(
      required: {
        'repondants': const IntSpec(),
        'options': ListSpec(
          ObjSpec(
            required: {
              'optionId': const StrSpec(),
              'position': const IntSpec(),
              'nombre': const IntSpec(),
              'siBesoin': const IntSpec(),
              'non': const IntSpec(),
              'pourcentage': const IntSpec(),
              'pourcentageSiBesoin': const IntSpec(),
              'meilleure': const BoolSpec(),
            },
          ),
        ),
        'meilleuresOptions': const ListSpec(StrSpec()),
        'enTete': const ListSpec(StrSpec()),
      },
      nullable: true,
    ),
  },
);

Poll _poll(Map<String, dynamic> m, {required bool detail}) {
  final choices = detail && m['monChoix'] != null
      ? [
          for (final c in listOf(m, 'monChoix'))
            PollChoice(
              optionId: str(asObj(c), 'optionId'),
              valeur: parseEnum(AnswerValue.values, asObj(c)['valeur']),
            ),
        ]
      : const <PollChoice>[];
  return Poll(
    id: str(m, 'id'),
    groupId: str(m, 'groupId'),
    projectId: strOrNull(m, 'projectId'),
    projectName: labelOrNull(m, 'projectName'),
    auteurNom: labelOrNull(m, 'auteurNom'),
    question: label(m, 'question'),
    format: parseEnum(PollFormat.values, m['format']),
    multiple: boolean(m, 'multiple'),
    anonyme: boolean(m, 'anonyme'),
    resultatsApresReponse: boolean(m, 'resultatsApresReponse'),
    endsAt: dateTime(m, 'endsAt'),
    closedAt: dateTimeOrNull(m, 'closedAt'),
    statut: parseEnumOr(PollStatus.values, m['statut'], PollStatus.termine),
    participantCount: intOrNull(m, 'participantCount'),
    aRepondu: boolean(m, 'aRepondu'),
    options: [
      for (final o in listOf(m, 'options'))
        PollOption(
          id: str(asObj(o), 'id'),
          position: integer(asObj(o), 'position'),
          label: labelOrNull(asObj(o), 'label'),
          startsAt: dateTimeOrNull(asObj(o), 'startsAt'),
          endsAt: dateTimeOrNull(asObj(o), 'endsAt'),
        ),
    ],
    monChoix: choices,
    canRespond: detail && boolean(m, 'canRespond'),
    seuilAnonymeMin: detail ? integer(m, 'seuilAnonymeMin') : defaultAnonymousMin,
  );
}

PagedResult<Poll> pollPageFromJson(Object? json) {
  pollPageSpec.validate(json);
  final m = asObj(json);
  return PagedResult(
    items: parseItems(listOf(m, 'items'), (p) => _poll(p, detail: false)),
    total: integer(m, 'total'),
    limit: integer(m, 'limit'),
    offset: integer(m, 'offset'),
  );
}

Poll? pollHighlightFromJson(Object? json) {
  pollHighlightSpec.validate(json);
  final p = asObj(json)['sondage'];
  return p == null ? null : _poll(asObj(p), detail: false);
}

Poll pollDetailFromJson(Object? json) {
  pollDetailSpec.validate(json);
  return _poll(asObj(json), detail: true);
}

PollResults pollResultsFromJson(Object? json) {
  pollResultsSpec.validate(json);
  final m = asObj(json);
  final raw = m['resultats'];
  PollResultsView? view;
  if (raw != null) {
    final r = asObj(raw);
    view = PollResultsView(
      repondants: integer(r, 'repondants'),
      options: [
        for (final o in listOf(r, 'options'))
          PollOptionResult(
            optionId: str(asObj(o), 'optionId'),
            position: integer(asObj(o), 'position'),
            nombre: integer(asObj(o), 'nombre'),
            siBesoin: integer(asObj(o), 'siBesoin'),
            non: integer(asObj(o), 'non'),
            pourcentage: integer(asObj(o), 'pourcentage'),
            pourcentageSiBesoin: integer(asObj(o), 'pourcentageSiBesoin'),
            meilleure: boolean(asObj(o), 'meilleure'),
          ),
      ],
      meilleuresOptions: [for (final id in listOf(r, 'meilleuresOptions')) '$id'],
      enTete: [for (final id in listOf(r, 'enTete')) '$id'],
    );
  }
  return PollResults(
    visible: boolean(m, 'visible'),
    raison: m['raison'] == null ? null : parseEnumOr(HiddenReason.values, m['raison'], HiddenReason.aLaFin),
    participantCount: intOrNull(m, 'participantCount'),
    seuilAnonymeMin: integer(m, 'seuilAnonymeMin'),
    view: view,
  );
}
