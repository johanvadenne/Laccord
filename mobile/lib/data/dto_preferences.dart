/// Préférences de notification par e-mail.
library;

import '../domain/api_enum.dart';
import '../domain/group_models.dart';
import 'contract.dart';
import 'json_read.dart';

final ObjSpec preferencesSpec = ObjSpec(
  required: {
    'general': EnumSpec(apiCodes(EmailChannel.values)),
    'groups': ListSpec(
      ObjSpec(
        required: {
          'groupId': const StrSpec(),
          'mode': EnumSpec(apiCodes(GroupNotificationMode.values)),
        },
      ),
    ),
  },
);

final ObjSpec generalPreferenceSpec = ObjSpec(
  required: {'canalEmail': EnumSpec(apiCodes(EmailChannel.values))},
);

final ObjSpec groupPreferenceSpec = ObjSpec(
  required: {
    'groupId': const StrSpec(),
    'mode': EnumSpec(apiCodes(GroupNotificationMode.values)),
  },
);

NotificationPreferences preferencesFromJson(Object? json) {
  preferencesSpec.validate(json);
  final m = asObj(json);
  return NotificationPreferences(
    general: parseEnumOr(EmailChannel.values, m['general'], EmailChannel.toutes),
    groups: {
      for (final g in listOf(m, 'groups'))
        str(asObj(g), 'groupId'): parseEnumOr(
          GroupNotificationMode.values,
          asObj(g)['mode'],
          GroupNotificationMode.defaut,
        ),
    },
  );
}

EmailChannel generalPreferenceFromJson(Object? json) {
  generalPreferenceSpec.validate(json);
  return parseEnum(EmailChannel.values, asObj(json)['canalEmail']);
}

GroupNotificationMode groupPreferenceFromJson(Object? json) {
  groupPreferenceSpec.validate(json);
  return parseEnum(GroupNotificationMode.values, asObj(json)['mode']);
}
