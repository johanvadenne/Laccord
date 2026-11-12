/// Participants, invitations et préférences de notification.
library;

import 'api_enum.dart';
import 'models.dart';
import 'paris_dates.dart';

class Participant {
  const Participant({
    required this.userId,
    required this.name,
    required this.role,
  });

  final String userId;
  final String? name;
  final String role;
}

/// Informations publiques d'un groupe, à partir d'un lien d'invitation.
class InvitationInfo {
  const InvitationInfo({required this.groupId, required this.groupName});

  final String groupId;
  final String groupName;
}

class JoinOutcome {
  const JoinOutcome({required this.membershipId, required this.status});

  final String membershipId;
  final String status;
}

enum EmailChannel implements ApiEnum {
  toutes('TOUTES', 'Toutes'),
  importantes('IMPORTANTES', 'Importantes seulement'),
  aucune('AUCUNE', 'Aucune');

  const EmailChannel(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum GroupNotificationMode implements ApiEnum {
  defaut('DEFAUT', 'Suivre la préférence générale'),
  importantes('IMPORTANTES', 'Importantes seulement (pour ce groupe)'),
  aucune('AUCUNE', 'Aucune (pour ce groupe)');

  const GroupNotificationMode(this.api, this.label);
  @override
  final String api;
  final String label;
}

class NotificationPreferences {
  const NotificationPreferences({required this.general, required this.groups});

  final EmailChannel general;

  /// Surcharge par groupe (absent = suivre la préférence générale).
  final Map<String, GroupNotificationMode> groups;

  GroupNotificationMode modeFor(String groupId) =>
      groups[groupId] ?? GroupNotificationMode.defaut;

  NotificationPreferences withGeneral(EmailChannel value) =>
      NotificationPreferences(general: value, groups: groups);

  NotificationPreferences withGroup(String groupId, GroupNotificationMode mode) =>
      NotificationPreferences(general: general, groups: {...groups, groupId: mode});
}

/// Résumé d'un projet en texte : « 3 sujets validés, 1 refusé ».
String describeProjectResume(ProjectResume? resume, {bool closed = false}) {
  if (resume == null) return 'Aucun sujet pour l\'instant';
  final parts = <String>[];
  if (resume.enCours > 0) {
    parts.add(closed
        ? pluralFr(resume.enCours, 'sujet non terminé', 'sujets non terminés')
        : pluralFr(resume.enCours, 'sujet en cours', 'sujets en cours'));
  }
  if (resume.valides > 0) {
    parts.add(pluralFr(resume.valides, 'sujet validé', 'sujets validés'));
  }
  if (resume.refuses > 0) {
    parts.add(pluralFr(resume.refuses, 'refusé', 'refusés'));
  }
  return parts.isEmpty ? "Aucun sujet pour l'instant" : parts.join(', ');
}
