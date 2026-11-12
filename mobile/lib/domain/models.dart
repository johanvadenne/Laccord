/// Modèles du domaine (indépendants du transport).
library;

import 'debate_models.dart' show AnonymatMode;

class Group {
  const Group({
    required this.id,
    required this.name,
    required this.type,
    required this.role,
    required this.status,
    this.anonymatMode,
  });

  final String id;
  final String name;
  final String type;
  final String role;
  final String status;

  /// Mode d'anonymat du groupe (absent : Nominatif).
  final AnonymatMode? anonymatMode;

  bool get isActive => status == 'ACTIF';
}

/// Résumé des sujets d'un projet (carte de l'onglet Projets).
class ProjectResume {
  const ProjectResume({
    required this.enCours,
    required this.valides,
    required this.refuses,
  });

  final int enCours;
  final int valides;
  final int refuses;
}

class Project {
  const Project({
    required this.id,
    required this.groupId,
    required this.name,
    this.pourquoi,
    this.quoi,
    this.qui,
    this.quand,
    this.closed = false,
    this.closedAt,
    this.resume,
    this.actionsAttendues = 0,
    this.ligneAction,
    this.createdByUserId,
  });

  final String id;
  final String groupId;
  final String name;

  /// Sert seulement à reconnaître sa propre création (vérification après un
  /// échec réseau) ; jamais affiché.
  final String? createdByUserId;
  final String? pourquoi;
  final String? quoi;
  final String? qui;
  final String? quand;

  /// Projet clos : consultable en lecture seule.
  final bool closed;
  final DateTime? closedAt;
  final ProjectResume? resume;
  final int actionsAttendues;
  final String? ligneAction;
}

class Sujet {
  const Sujet({
    required this.id,
    required this.projectId,
    required this.groupId,
    required this.title,
    required this.description,
    required this.status,
    this.deadline,
    this.refusMotif,
    this.authorUserId,
    this.anonymatMode,
    this.projectClosedAt,
    this.voteInteretDeadlineAt,
    this.debatDeadlineAt,
    this.relectureDeadline,
    this.voteFinalDeadline,
    this.voteFinalProlongeAt,
  });

  final String id;
  final String projectId;
  final String groupId;
  final String title;
  final String description;

  /// Code de statut de l'API (ex. `DEBAT`).
  final String status;

  /// Prochaine échéance connue pour l'étape en cours, si elle existe.
  final DateTime? deadline;
  final String? refusMotif;

  /// Auteur de la proposition : sert à reconnaître la sienne, jamais affiché.
  final String? authorUserId;

  /// Mode d'anonymat propre au sujet (sinon celui du groupe).
  final AnonymatMode? anonymatMode;

  /// Renseigné quand le projet est clos (lecture seule).
  final DateTime? projectClosedAt;
  final DateTime? voteInteretDeadlineAt;
  final DateTime? debatDeadlineAt;
  final DateTime? relectureDeadline;
  final DateTime? voteFinalDeadline;
  final DateTime? voteFinalProlongeAt;
}

class AppNotification {
  const AppNotification({
    required this.id,
    required this.groupId,
    required this.sujetId,
    required this.type,
    required this.titre,
    required this.lienUrl,
    required this.important,
    required this.groupedCount,
    required this.createdAt,
    required this.luAt,
  });

  final String id;
  final String groupId;
  final String? sujetId;
  final String type;
  final String titre;
  final String lienUrl;
  final bool important;
  final int groupedCount;
  final DateTime createdAt;
  final DateTime? luAt;

  bool get isUnread => luAt == null;

  AppNotification copyWith({DateTime? luAt}) => AppNotification(
        id: id,
        groupId: groupId,
        sujetId: sujetId,
        type: type,
        titre: titre,
        lienUrl: lienUrl,
        important: important,
        groupedCount: groupedCount,
        createdAt: createdAt,
        luAt: luAt ?? this.luAt,
      );
}

/// Notifications d'un même jour calendaire (fuseau local), déjà libellées.
class NotificationDayGroup {
  const NotificationDayGroup({
    required this.day,
    required this.label,
    required this.notifications,
  });

  /// Date calendaire locale (heure 00:00).
  final DateTime day;
  final String label;
  final List<AppNotification> notifications;
}

class LoginOutcome {
  const LoginOutcome({required this.isNewUser});

  final bool isNewUser;
}

/// Événement temps réel validé.
sealed class RealtimeEvent {
  const RealtimeEvent();
}

/// Le serveur envoie `ready` à chaque (re)connexion du flux : les événements
/// survenus pendant une coupure ne sont jamais rejoués, il faut donc relire
/// l'état par REST.
final class ReadyEvent extends RealtimeEvent {
  const ReadyEvent();
}

final class UnreadCountEvent extends RealtimeEvent {
  const UnreadCountEvent({
    required this.unreadCount,
    this.groupId,
    this.sujetId,
  });

  final int unreadCount;
  final String? groupId;
  final String? sujetId;
}

/// Une action attendue ou une information de l'accueil a changé pour un
/// groupe (vote ouvert, désignation, demande d'adhésion, clôture…). Aucune
/// notification n'est créée : l'accueil relit simplement ses données.
final class HomeChangedEvent extends RealtimeEvent {
  const HomeChangedEvent({required this.groupId});

  final String groupId;
}

/// Une raison d'être a été publiée sur un sujet du groupe (R-683) : la page
/// du sujet concerné propose de l'afficher, sans jamais l'insérer d'office.
final class ContributionEvent extends RealtimeEvent {
  const ContributionEvent({required this.groupId, required this.sujetId});

  final String groupId;
  final String sujetId;
}
