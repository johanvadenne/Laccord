import 'announcement_models.dart';
import 'event_models.dart';
import 'group_models.dart';
import 'home_models.dart';
import 'models.dart';
import 'poll_models.dart';
import 'result.dart';

abstract interface class AuthRepository {
  Future<Result<void>> requestCode(String email);
  Future<Result<LoginOutcome>> verifyCode(String email, String code);
  Future<Result<String>> completeProfile(String name);

  /// Déconnexion serveur au mieux ; l'effacement local est fait par l'appelant.
  Future<Result<void>> logout();
}

abstract interface class GroupRepository {
  Future<Result<List<Group>>> listGroups();
  Future<Result<List<Project>>> listProjects(String groupId);
  Future<Result<Project>> getProject(String projectId);
  Future<Result<List<Sujet>>> listSujets(String projectId);
  Future<Result<Sujet>> getSujet(String sujetId);
  Future<Result<List<Participant>>> listParticipants(String groupId);
}

/// Accueil agrégé et actions sur les blocs de groupe.
abstract interface class HomeRepository {
  Future<Result<HomeData>> load();
  Future<Result<bool>> pin(String groupId);
  Future<Result<bool>> unpin(String groupId);

  /// Renvoie `moved` (faux si le groupe est déjà à la borne).
  Future<Result<bool>> move(String groupId, {required bool up});
}

/// Adhésion : rejoindre par invitation, annuler une demande, quitter.
abstract interface class MembershipRepository {
  Future<Result<InvitationInfo>> invitationInfo(String token);
  Future<Result<JoinOutcome>> join(String token);
  Future<Result<void>> cancelRequest(String groupId);
  Future<Result<void>> acknowledgeRefusal(String groupId);
  Future<Result<void>> leave(String groupId);
}

abstract interface class NotificationRepository {
  Future<Result<List<AppNotification>>> list();
  Future<Result<int>> unreadCount();
  Future<Result<AppNotification>> markRead(String notificationId);

  /// « Tout lire », globalement ou pour un seul groupe (nouveautés d'un bloc).
  Future<Result<int>> markAllRead({String? groupId});
}

abstract interface class AnnouncementRepository {
  Future<Result<PagedResult<Announcement>>> list(
    String groupId, {
    AnnouncementSection section = AnnouncementSection.enCours,
    String? projectId,
    AnnouncementLevel? niveau,
    String? query,
    int limit = 20,
    int offset = 0,
  });
  Future<Result<List<Announcement>>> highlights(String groupId);
  Future<Result<Announcement>> get(String announcementId);

  /// « J'ai lu » : idempotent côté serveur.
  Future<Result<ReadConfirmation>> confirmRead(String announcementId);

  /// Enregistre l'ouverture (idempotent, sans effet visible).
  Future<Result<void>> recordView(String announcementId);
}

abstract interface class EventRepository {
  Future<Result<PagedResult<AgendaEvent>>> list(
    String groupId, {
    EventSection section = EventSection.aVenir,
    String? projectId,
    EventCategory? categorie,
    int limit = 20,
    int offset = 0,
  });
  Future<Result<AgendaEvent?>> nextEvent(String groupId);
  Future<Result<AgendaEvent>> get(String eventId);

  /// Idempotent côté serveur (PUT) : la dernière réponse gagne.
  Future<Result<AgendaEvent>> respond(
    String eventId,
    EventResponseKind reponse,
    int personnes,
  );
  Future<Result<EventParticipants>> participants(String eventId);

  /// Contenu du fichier iCalendar de l'événement.
  Future<Result<String>> calendarFile(String eventId);
}

abstract interface class PollRepository {
  Future<Result<PagedResult<Poll>>> list(
    String groupId, {
    PollSection section = PollSection.enCours,
    String? projectId,
    int limit = 20,
    int offset = 0,
  });
  Future<Result<Poll?>> highlight(String groupId);
  Future<Result<Poll>> get(String pollId);

  /// PUT idempotent : modifie la réponse jusqu'à la clôture.
  Future<Result<Poll>> respond(String pollId, List<PollAnswer> answers);
  Future<Result<PollResults>> results(String pollId);
}

abstract interface class PreferencesRepository {
  Future<Result<NotificationPreferences>> load();
  Future<Result<EmailChannel>> setGeneral(EmailChannel channel);
  Future<Result<GroupNotificationMode>> setGroup(
    String groupId,
    GroupNotificationMode mode,
  );
}

abstract interface class RealtimeRepository {
  /// Flux d'événements valides. L'écoute démarre la connexion (avec
  /// reconnexion automatique), l'annulation la ferme.
  Stream<RealtimeEvent> events();
}
