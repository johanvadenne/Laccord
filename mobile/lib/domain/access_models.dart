/// Identité courante et droits sur un sujet (tranche 16). Fonctions pures,
/// sans horloge ni réseau : testées seules.
library;

import 'api_enum.dart';
import 'debate_models.dart';
import 'models.dart';

enum GroupRole implements ApiEnum {
  administrateur('ADMINISTRATEUR', 'Administrateur'),
  moderateur('MODERATEUR', 'Modérateur'),
  membre('MEMBRE', 'Membre'),
  inconnu(unknownApiCode, 'Membre');

  const GroupRole(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum MembershipStatus implements ApiEnum {
  invite('INVITE'),
  enAttente('EN_ATTENTE'),
  actif('ACTIF'),
  suspendu('SUSPENDU'),
  parti('PARTI'),
  inconnu(unknownApiCode);

  const MembershipStatus(this.api);
  @override
  final String api;
}

class MembershipInfo {
  const MembershipInfo({required this.groupId, required this.role, required this.status});

  final String groupId;
  final GroupRole role;
  final MembershipStatus status;

  bool get isActive => status == MembershipStatus.actif;
}

/// Utilisateur courant (`GET /me`). L'identifiant ne sert qu'à reconnaître
/// « Vous » dans les réponses : il n'est jamais affiché ni journalisé.
class Me {
  const Me({
    required this.id,
    required this.memberships,
    this.deletionRequested = false,
  });

  final String id;
  final List<MembershipInfo> memberships;

  /// Une suppression de compte est en cours (session restreinte).
  final bool deletionRequested;

  MembershipInfo? membershipOf(String groupId) {
    for (final m in memberships) {
      if (m.groupId == groupId) return m;
    }
    return null;
  }
}

/// Message affiché partout où un projet clos empêche d'écrire.
const String projectClosedMessage =
    'Ce projet est clos : vous pouvez tout lire, plus rien ne peut être ajouté.';

/// Mode d'anonymat effectif : celui du sujet, à défaut celui du groupe, à
/// défaut Nominatif.
///
/// Le mode n'est JAMAIS supposé : si le sujet n'a pas le sien et que celui du
/// groupe n'a pas pu être lu ([groupKnown] faux), le résultat est
/// [AnonymatMode.inconnu] ; un mode illisible venant de l'API l'est aussi.
AnonymatMode effectiveAnonymat(
  AnonymatMode? sujetMode,
  AnonymatMode? groupMode, {
  bool groupKnown = true,
}) {
  if (sujetMode != null) return sujetMode;
  if (!groupKnown) return AnonymatMode.inconnu;
  return groupMode ?? AnonymatMode.nominatif;
}

/// Pourquoi on ne peut pas écrire.
enum ParticipationBlock {
  none,
  notActive,
  projectClosed,
  deletionPending,
}

/// Droits de l'utilisateur sur un sujet.
class SujetAccess {
  const SujetAccess({
    required this.sujet,
    required this.userId,
    required this.membership,
    required this.anonymat,
    this.deletionPending = false,
  });

  final Sujet sujet;
  final String userId;
  final MembershipInfo? membership;
  final AnonymatMode anonymat;
  final bool deletionPending;

  bool get isActive => membership?.isActive ?? false;

  /// Le mode d'anonymat est connu avec certitude : sans cela, aucune
  /// contribution Pour / Contre ne part (elle pourrait être nominative alors
  /// que la personne attend l'anonymat).
  bool get anonymatKnown => anonymat != AnonymatMode.inconnu;
  bool get isAdmin => isActive && membership?.role == GroupRole.administrateur;
  bool get isAdminOrModo =>
      isActive &&
      (membership?.role == GroupRole.administrateur ||
          membership?.role == GroupRole.moderateur);
  bool get isAuthor => sujet.authorUserId != null && sujet.authorUserId == userId;

  /// Projet clos : tout est en lecture seule.
  bool get projectClosed => sujet.projectClosedAt != null;

  /// Une proposition en attente n'est visible que de son auteur et de
  /// l'administration du groupe.
  bool get canSeePending => isAuthor || isAdminOrModo;

  /// Pourquoi l'écriture est impossible, ou [ParticipationBlock.none].
  ParticipationBlock get writeBlock {
    if (deletionPending) return ParticipationBlock.deletionPending;
    if (!isActive) return ParticipationBlock.notActive;
    if (projectClosed) return ParticipationBlock.projectClosed;
    return ParticipationBlock.none;
  }

  bool get canWrite => writeBlock == ParticipationBlock.none;

  /// Participer au débat (raison d'être, question, problème, choix).
  bool get canParticipate => canWrite && sujet.status == 'DEBAT';

  bool get canVoteInterest => canWrite && sujet.status == 'VOTE_INTERET';

  bool get canVoteFinal => canWrite && sujet.status == 'VOTE_FINAL';
}

/// Texte expliquant pourquoi l'écriture est impossible.
String? writeBlockMessage(ParticipationBlock block) => switch (block) {
      ParticipationBlock.none => null,
      ParticipationBlock.notActive =>
        'Seul un membre actif du groupe peut participer à ce sujet.',
      ParticipationBlock.projectClosed => projectClosedMessage,
      ParticipationBlock.deletionPending =>
        "Votre suppression de compte est en cours : vous pouvez seulement l'annuler.",
    };
