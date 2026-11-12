/// Points d'accord et compte rendu (lecture), conformes à `openapi/openapi.json`.
library;

import '../domain/api_enum.dart';
import '../domain/debate_models.dart';
import '../domain/display_text.dart';
import '../domain/review_models.dart';
import 'contract.dart';
import 'dto_debate.dart' show enumOrNull;
import 'json_read.dart';

// --- Points d'accord ---

const ObjSpec _ratioSpec = ObjSpec(required: {'dAccord': NumSpec(), 'pasDAccord': NumSpec()});

final ObjSpec pointAccordSpec = ObjSpec(
  required: {
    'argumentId': const StrSpec(),
    'argumentOrientation': EnumSpec(apiCodes(Camp.values)),
    'argumentText': const StrSpec(),
    'statut': EnumSpec(apiCodes(PointAccordStatus.values)),
    'pour': _ratioSpec,
    'contre': _ratioSpec,
  },
);

PointAccord _point(Map<String, dynamic> m) {
  final pour = asObj(m['pour']);
  final contre = asObj(m['contre']);
  return PointAccord(
    argumentId: str(m, 'argumentId'),
    camp: parseEnum(Camp.values, m['argumentOrientation']),
    text: body(m, 'argumentText'),
    status: parseEnumOr(PointAccordStatus.values, m['statut'], PointAccordStatus.inconnu),
    pourAgree: integer(pour, 'dAccord'),
    pourTotal: integer(pour, 'dAccord') + integer(pour, 'pasDAccord'),
    contreAgree: integer(contre, 'dAccord'),
    contreTotal: integer(contre, 'dAccord') + integer(contre, 'pasDAccord'),
  );
}

/// Un point d'accord seul (réponse de la validation).
PointAccord pointAccordFromJson(Object? json) {
  pointAccordSpec.validate(json);
  return _point(asObj(json));
}

final ObjSpec pointsAccordSpec = ObjSpec(
  required: {'top': ListSpec(pointAccordSpec), 'othersCount': const NumSpec()},
);

PointsAccord pointsAccordFromJson(Object? json) {
  pointsAccordSpec.validate(json);
  final m = asObj(json);
  return PointsAccord(
    top: parseItems(listOf(m, 'top'), _point),
    othersCount: integer(m, 'othersCount'),
  );
}

final ListSpec pointsAccordListSpec = ListSpec(pointAccordSpec);

List<PointAccord> pointsAccordListFromJson(Object? json) {
  pointsAccordListSpec.validate(json);
  return parseItems(asList(json), _point);
}

// --- Compte rendu ---

const ObjSpec _sectionSpec = ObjSpec(
  required: {
    'titre': StrSpec(),
    'lignes': ListSpec(ObjSpec(required: {'cle': StrSpec(), 'texte': StrSpec()})),
  },
);

const List<String> _sectionKeys = [
  'leSujet',
  'voteInteret',
  'participation',
  'pointsAccord',
  'argumentsPour',
  'argumentsContre',
  'pointsDesaccord',
  'positionsMinoritaires',
  'questionsReponses',
  'problemesSolutions',
  'choixTranches',
  'propositionVote',
];

final ObjSpec _contentSpec = ObjSpec(
  required: {
    'enBref': const ListSpec(StrSpec()),
    'sections': ObjSpec(
      required: const {},
      optional: {for (final k in _sectionKeys) k: _sectionSpec},
    ),
  },
  optional: {
    'resultatVote': const ObjSpec(
      required: {
        'verdict': StrSpec(),
        'motifLabel': StrSpec(),
        'pour': NumSpec(),
        'contre': NumSpec(),
        'abstention': NumSpec(),
      },
      nullable: true,
    ),
  },
);

final ObjSpec compteRenduSpec = ObjSpec(
  required: {
    'id': const StrSpec(),
    'statut': EnumSpec(apiCodes(CompteRenduStatus.values)),
    'contenuActuel': _contentSpec,
  },
  optional: {
    'relectureDeadline': const StrSpec(nullable: true),
  },
);

final ObjSpec compteRenduViewSpec = ObjSpec(
  required: {
    'compteRendu': compteRenduSpec,
    'notes': ListSpec(
      ObjSpec(
        required: {
          'id': const StrSpec(),
          'type': EnumSpec(apiCodes(CompteRenduNoteType.values)),
          'text': const StrSpec(),
          'authorUserId': const StrSpec(),
        },
      ),
    ),
  },
);

CompteRendu compteRenduFromJson(Object? json) {
  compteRenduViewSpec.validate(json);
  final view = asObj(json);
  final cr = asObj(view['compteRendu']);
  final content = asObj(cr['contenuActuel']);
  final sections = asObj(content['sections']);
  final vote = content['resultatVote'];
  return CompteRendu(
    id: str(cr, 'id'),
    status: parseEnumOr(CompteRenduStatus.values, cr['statut'], CompteRenduStatus.inconnu),
    enBref: [for (final l in listOf(content, 'enBref')) sanitizeBodyText(l! as String)],
    // Ordre des clés du JSON conservé : c'est l'ordre de l'API.
    sections: [
      for (final entry in sections.entries)
        if (entry.value != null)
          CompteRenduSection(
            cle: entry.key,
            titre: label(asObj(entry.value), 'titre'),
            lignes: [
              for (final line in listOf(asObj(entry.value), 'lignes'))
                CompteRenduLine(
                  cle: str(asObj(line), 'cle'),
                  texte: body(asObj(line), 'texte'),
                ),
            ],
          ),
    ],
    notes: [
      for (final raw in listOf(view, 'notes'))
        if (enumOrNull(CompteRenduNoteType.values, asObj(raw)['type']) case final type?)
          CompteRenduNote(
            id: str(asObj(raw), 'id'),
            type: type,
            text: body(asObj(raw), 'text'),
            authorUserId: str(asObj(raw), 'authorUserId'),
          ),
    ],
    resultat: vote == null
        ? null
        : CompteRenduVote(
            verdict: str(asObj(vote), 'verdict'),
            motifLabel: label(asObj(vote), 'motifLabel'),
            pour: integer(asObj(vote), 'pour'),
            contre: integer(asObj(vote), 'contre'),
            abstention: integer(asObj(vote), 'abstention'),
          ),
    relectureDeadline: _lenientDate(cr, 'relectureDeadline'),
  );
}

/// Texte court d'une liste « En bref » passé par `sanitizeDisplay`.
String sanitizeBodyText(String raw) => sanitizeBodyOrNull(raw) ?? '';

/// Date facultative : une valeur illisible est ignorée (jamais un crash).
DateTime? _lenientDate(Map<String, dynamic> m, String key) {
  final raw = strOrNull(m, key);
  return raw == null ? null : parseApiDate(raw);
}
