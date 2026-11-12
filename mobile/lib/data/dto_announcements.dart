/// Annonces : liste, détail, « À la une », confirmation de lecture.
library;

import '../domain/announcement_models.dart';
import '../domain/api_enum.dart';
import 'contract.dart';
import 'json_read.dart';

final Map<String, Spec> _announcementFields = {
  'id': const StrSpec(),
  'groupId': const StrSpec(),
  'projectId': const StrSpec(nullable: true),
  'projectName': const StrSpec(nullable: true),
  'auteurNom': const StrSpec(nullable: true),
  'titre': const StrSpec(),
  'texte': const StrSpec(),
  'niveau': EnumSpec(apiCodes(AnnouncementLevel.values)),
  'statut': EnumSpec(apiCodes(AnnouncementStatus.values)),
  'epingleeAt': const StrSpec(nullable: true),
  'publishAt': const StrSpec(),
  'endsAt': const StrSpec(nullable: true),
  'readConfirmationRequired': const BoolSpec(),
  'confirmeParMoi': const BoolSpec(),
};

/// Annonce telle que renvoyée par les listes et « À la une ».
final ObjSpec announcementSpec = ObjSpec(required: _announcementFields);

/// Détail : mêmes champs et indicateurs de droits.
final ObjSpec announcementDetailSpec = ObjSpec(
  required: {
    ..._announcementFields,
    'isAuthor': const BoolSpec(),
  },
);

final ObjSpec announcementPageSpec = ObjSpec(
  required: {
    'items': ListSpec(announcementSpec),
    'total': const IntSpec(),
    'limit': const IntSpec(),
    'offset': const IntSpec(),
  },
);

final ObjSpec highlightsSpec = ObjSpec(
  required: {'annonces': ListSpec(announcementSpec)},
);

final ObjSpec readConfirmationSpec = ObjSpec(
  required: {
    'confirmed': const BoolSpec(),
    'alreadyConfirmed': const BoolSpec(),
  },
);

final ObjSpec viewRecordedSpec = ObjSpec(required: {'recorded': const BoolSpec()});

Announcement _announcement(Map<String, dynamic> m) => Announcement(
      id: str(m, 'id'),
      groupId: str(m, 'groupId'),
      projectId: strOrNull(m, 'projectId'),
      projectName: labelOrNull(m, 'projectName'),
      auteurNom: labelOrNull(m, 'auteurNom'),
      titre: label(m, 'titre'),
      texte: body(m, 'texte'),
      niveau: parseEnumOr(AnnouncementLevel.values, m['niveau'], AnnouncementLevel.information),
      statut: parseEnumOr(AnnouncementStatus.values, m['statut'], AnnouncementStatus.enCours),
      epingleeAt: dateTimeOrNull(m, 'epingleeAt'),
      publishAt: dateTime(m, 'publishAt'),
      endsAt: dateTimeOrNull(m, 'endsAt'),
      readConfirmationRequired: boolean(m, 'readConfirmationRequired'),
      confirmeParMoi: boolean(m, 'confirmeParMoi'),
      isAuthor: boolean(m, 'isAuthor'),
    );

PagedResult<Announcement> announcementPageFromJson(Object? json) {
  announcementPageSpec.validate(json);
  final m = asObj(json);
  return PagedResult(
    items: parseItems(listOf(m, 'items'), _announcement),
    total: integer(m, 'total'),
    limit: integer(m, 'limit'),
    offset: integer(m, 'offset'),
  );
}

List<Announcement> highlightsFromJson(Object? json) {
  highlightsSpec.validate(json);
  return parseItems(listOf(asObj(json), 'annonces'), _announcement);
}

Announcement announcementFromJson(Object? json) {
  announcementDetailSpec.validate(json);
  return _announcement(asObj(json));
}

ReadConfirmation readConfirmationFromJson(Object? json) {
  readConfirmationSpec.validate(json);
  final m = asObj(json);
  if (m['confirmed'] != true) {
    throw const FormatException('confirmation de lecture non confirmée');
  }
  return ReadConfirmation(alreadyConfirmed: boolean(m, 'alreadyConfirmed'));
}

void viewRecordedFromJson(Object? json) => viewRecordedSpec.validate(json);
