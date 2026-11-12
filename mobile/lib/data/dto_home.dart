/// Accueil, épinglage, adhésion, participants et projets d'un groupe.
library;

import '../domain/api_enum.dart';
import '../domain/group_models.dart';
import '../domain/home_models.dart';
import '../domain/models.dart';
import 'contract.dart';
import 'json_read.dart';

// --- Accueil ---

final ObjSpec homeGroupSpec = ObjSpec(
  required: {
    'groupId': const StrSpec(),
    'name': const StrSpec(),
    'type': const StrSpec(),
    'role': const StrSpec(),
    'status': EnumSpec(apiCodes(HomeStatus.values)),
    'epingle': const BoolSpec(),
    'positionEpingle': const IntSpec(nullable: true),
    'nouveautes': const IntSpec(),
    'actionsAttendues': const IntSpec(),
    'indicateur': ObjSpec(
      required: {
        'type': EnumSpec(apiCodes(IndicatorType.values)),
        'compte': const IntSpec(),
        'affichage': const StrSpec(),
        'texte': const StrSpec(),
      },
    ),
    'ligneInfo': ObjSpec(
      required: {
        'type': EnumSpec(apiCodes(InfoLineType.values)),
        'texte': const StrSpec(),
        'echeance': const StrSpec(nullable: true),
      },
    ),
    'derniereActiviteAt': const StrSpec(nullable: true),
  },
);

final ObjSpec homeSpec = ObjSpec(
  required: {
    'groupes': ListSpec(homeGroupSpec),
    'generatedAt': const StrSpec(),
  },
);

HomeData homeFromJson(Object? json) {
  homeSpec.validate(json);
  final m = asObj(json);
  return HomeData(
    groups: parseItems(listOf(m, 'groupes'), _homeGroup),
    generatedAt: dateTime(m, 'generatedAt'),
  );
}

HomeGroup _homeGroup(Map<String, dynamic> m) {
  final info = asObj(m['ligneInfo']);
  return HomeGroup(
    groupId: str(m, 'groupId'),
    name: label(m, 'name'),
    type: str(m, 'type'),
    role: str(m, 'role'),
    status: parseEnumOr(HomeStatus.values, m['status'], HomeStatus.inconnu),
    epingle: boolean(m, 'epingle'),
    positionEpingle: intOrNull(m, 'positionEpingle'),
    nouveautes: integer(m, 'nouveautes'),
    actionsAttendues: integer(m, 'actionsAttendues'),
    ligneInfo: HomeInfoLine(
      type: parseEnumOr(InfoLineType.values, info['type'], InfoLineType.aucune),
      texte: body(info, 'texte'),
      echeance: dateTimeOrNull(info, 'echeance'),
    ),
    derniereActiviteAt: dateTimeOrNull(m, 'derniereActiviteAt'),
  );
}

// --- Épinglage ---

const ObjSpec pinSpec = ObjSpec(
  required: {'groupId': StrSpec(), 'epingle': BoolSpec()},
);

const ObjSpec pinMoveSpec = ObjSpec(
  required: {'groupId': StrSpec(), 'moved': BoolSpec()},
);

bool pinnedFromJson(Object? json) {
  pinSpec.validate(json);
  return boolean(asObj(json), 'epingle');
}

bool movedFromJson(Object? json) {
  pinMoveSpec.validate(json);
  return boolean(asObj(json), 'moved');
}

// --- Marquer comme lu ---

const ObjSpec markAllSpec = ObjSpec(required: {'count': NumSpec()});

// --- Adhésion ---

final ObjSpec leaveSpec = ObjSpec(
  required: {
    'groupId': const StrSpec(),
    'status': const EnumSpec(['PARTI']),
  },
);

const ObjSpec groupIdOnlySpec = ObjSpec(required: {'groupId': StrSpec()});

const ObjSpec invitationInfoSpec = ObjSpec(
  required: {'groupId': StrSpec(), 'groupName': StrSpec()},
);

const ObjSpec joinSpec = ObjSpec(
  required: {'membershipId': StrSpec(), 'status': StrSpec()},
);

String groupIdFromJson(Object? json) {
  groupIdOnlySpec.validate(json);
  return str(asObj(json), 'groupId');
}

void leaveFromJson(Object? json) => leaveSpec.validate(json);

InvitationInfo invitationInfoFromJson(Object? json) {
  invitationInfoSpec.validate(json);
  final m = asObj(json);
  return InvitationInfo(groupId: str(m, 'groupId'), groupName: label(m, 'groupName'));
}

JoinOutcome joinFromJson(Object? json) {
  joinSpec.validate(json);
  final m = asObj(json);
  return JoinOutcome(
    membershipId: str(m, 'membershipId'),
    status: str(m, 'status'),
  );
}

// --- Participants ---

const ListSpec participantsSpec = ListSpec(
  ObjSpec(
    required: {
      'userId': StrSpec(),
      'name': StrSpec(nullable: true),
      'role': StrSpec(),
    },
  ),
);

List<Participant> participantsFromJson(Object? json) {
  participantsSpec.validate(json);
  return [
    for (final p in asList(json))
      Participant(
        userId: str(asObj(p), 'userId'),
        name: labelOrNull(asObj(p), 'name'),
        role: str(asObj(p), 'role'),
      ),
  ];
}

// --- Projets d'un groupe (liste riche) ---

final ListSpec projectListSpec = ListSpec(
  ObjSpec(
    required: {
      'id': const StrSpec(),
      'groupId': const StrSpec(),
      'name': const StrSpec(),
      'pourquoi': const StrSpec(nullable: true),
      'quoi': const StrSpec(nullable: true),
      'qui': const StrSpec(nullable: true),
      'quand': const StrSpec(nullable: true),
      'status': const EnumSpec(['EN_COURS', 'CLOS']),
      'closedAt': const StrSpec(nullable: true),
      'resume': const ObjSpec(
        required: {
          'enCours': IntSpec(),
          'valides': IntSpec(),
          'refuses': IntSpec(),
        },
      ),
      'actionsAttendues': const IntSpec(),
      'ligneAction': const StrSpec(nullable: true),
    },
    optional: {'createdByUserId': StrSpec()},
  ),
);

List<Project> projectListFromJson(Object? json) {
  projectListSpec.validate(json);
  return [
    for (final raw in asList(json))
      () {
        final m = asObj(raw);
        final resume = asObj(m['resume']);
        return Project(
          id: str(m, 'id'),
          groupId: str(m, 'groupId'),
          name: label(m, 'name'),
          pourquoi: bodyOrNull(m, 'pourquoi'),
          quoi: bodyOrNull(m, 'quoi'),
          qui: bodyOrNull(m, 'qui'),
          quand: bodyOrNull(m, 'quand'),
          createdByUserId: strOrNull(m, 'createdByUserId'),
          closed: str(m, 'status') == 'CLOS',
          closedAt: dateTimeOrNull(m, 'closedAt'),
          resume: ProjectResume(
            enCours: integer(resume, 'enCours'),
            valides: integer(resume, 'valides'),
            refuses: integer(resume, 'refuses'),
          ),
          actionsAttendues: integer(m, 'actionsAttendues'),
          ligneAction: bodyOrNull(m, 'ligneAction'),
        );
      }(),
  ];
}
