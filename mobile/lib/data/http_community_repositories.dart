/// Dépôts HTTP de la vie quotidienne du groupe : accueil, adhésion, annonces,
/// événements, sondages, préférences de notification.
library;

import '../domain/announcement_models.dart';
import '../domain/event_models.dart';
import '../domain/group_models.dart';
import '../domain/home_models.dart';
import '../domain/poll_models.dart';
import '../domain/repositories.dart';
import '../domain/result.dart';
import 'api_client.dart';
import 'dto_announcements.dart';
import 'dto_events.dart';
import 'dto_home.dart';
import 'dto_polls.dart';
import 'dto_preferences.dart';
import 'http_repositories.dart' show parsed, pathId;

/// Longueur maximale d'une recherche transmise à l'API.
const int kMaxSearchLength = 100;

/// Paramètres de requête sans valeur vide.
Map<String, String> _query(Map<String, String?> raw) => {
      for (final e in raw.entries)
        if (e.value != null && e.value!.isNotEmpty) e.key: e.value!,
    };

/// Recherche nettoyée (bornée) : `null` si vide.
String? cleanQuery(String? raw) {
  final value = (raw ?? '').trim();
  if (value.isEmpty) return null;
  return value.length > kMaxSearchLength
      ? value.substring(0, kMaxSearchLength)
      : value;
}

class HttpHomeRepository implements HomeRepository {
  HttpHomeRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<HomeData>> load() async =>
      parsed(await _api.get('/accueil'), homeFromJson);

  @override
  Future<Result<bool>> pin(String groupId) async =>
      parsed(await _api.post('/groups/${pathId(groupId)}/epingle'), pinnedFromJson);

  @override
  Future<Result<bool>> unpin(String groupId) async => parsed(
        await _api.post('/groups/${pathId(groupId)}/desepingle'),
        pinnedFromJson,
      );

  @override
  Future<Result<bool>> move(String groupId, {required bool up}) async => parsed(
        await _api.post(
          '/groups/${pathId(groupId)}/epingle/${up ? 'monter' : 'descendre'}',
        ),
        movedFromJson,
      );
}

class HttpMembershipRepository implements MembershipRepository {
  HttpMembershipRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<InvitationInfo>> invitationInfo(String token) async =>
      parsed(await _api.get('/invitations/${pathId(token)}'), invitationInfoFromJson);

  @override
  Future<Result<JoinOutcome>> join(String token) async =>
      parsed(await _api.post('/invitations/${pathId(token)}/join'), joinFromJson);

  @override
  Future<Result<void>> cancelRequest(String groupId) async => parsed(
        await _api.post('/groups/${pathId(groupId)}/demande/annuler'),
        (j) => groupIdFromJson(j),
      ).map((_) {});

  @override
  Future<Result<void>> acknowledgeRefusal(String groupId) async => parsed(
        await _api.post('/groups/${pathId(groupId)}/demande/refus-vu'),
        (j) => groupIdFromJson(j),
      ).map((_) {});

  @override
  Future<Result<void>> leave(String groupId) async => parsed(
        await _api.post('/groups/${pathId(groupId)}/quitter'),
        leaveFromJson,
      );
}

class HttpAnnouncementRepository implements AnnouncementRepository {
  HttpAnnouncementRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<PagedResult<Announcement>>> list(
    String groupId, {
    AnnouncementSection section = AnnouncementSection.enCours,
    String? projectId,
    AnnouncementLevel? niveau,
    String? query,
    int limit = 20,
    int offset = 0,
  }) async =>
      parsed(
        await _api.get(
          '/groups/${pathId(groupId)}/annonces',
          query: _query({
            'section': section.api,
            'projectId': projectId,
            'niveau': niveau?.api,
            'q': cleanQuery(query),
            'limit': '$limit',
            'offset': '$offset',
          }),
        ),
        announcementPageFromJson,
      );

  @override
  Future<Result<List<Announcement>>> highlights(String groupId) async => parsed(
        await _api.get('/groups/${pathId(groupId)}/a-la-une'),
        highlightsFromJson,
      );

  @override
  Future<Result<Announcement>> get(String announcementId) async => parsed(
        await _api.get('/annonces/${pathId(announcementId)}'),
        announcementFromJson,
      );

  @override
  Future<Result<ReadConfirmation>> confirmRead(String announcementId) async =>
      parsed(
        await _api.post('/annonces/${pathId(announcementId)}/lue'),
        readConfirmationFromJson,
      );

  @override
  Future<Result<void>> recordView(String announcementId) async => parsed(
        await _api.post('/annonces/${pathId(announcementId)}/vue'),
        viewRecordedFromJson,
      );
}

class HttpEventRepository implements EventRepository {
  HttpEventRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<PagedResult<AgendaEvent>>> list(
    String groupId, {
    EventSection section = EventSection.aVenir,
    String? projectId,
    EventCategory? categorie,
    int limit = 20,
    int offset = 0,
  }) async =>
      parsed(
        await _api.get(
          '/groups/${pathId(groupId)}/evenements',
          query: _query({
            'section': section.api,
            'projectId': projectId,
            'categorie': categorie?.api,
            'limit': '$limit',
            'offset': '$offset',
          }),
        ),
        eventPageFromJson,
      );

  @override
  Future<Result<AgendaEvent?>> nextEvent(String groupId) async => parsed(
        await _api.get('/groups/${pathId(groupId)}/prochain-evenement'),
        nextEventFromJson,
      );

  @override
  Future<Result<AgendaEvent>> get(String eventId) async => parsed(
        await _api.get('/agenda/evenements/${pathId(eventId)}'),
        eventDetailFromJson,
      );

  @override
  Future<Result<AgendaEvent>> respond(
    String eventId,
    EventResponseKind reponse,
    int personnes,
  ) async =>
      parsed(
        await _api.put(
          '/agenda/evenements/${pathId(eventId)}/reponse',
          body: {'reponse': reponse.api, 'personnes': personnes},
        ),
        eventDetailFromJson,
      );

  @override
  Future<Result<EventParticipants>> participants(String eventId) async => parsed(
        await _api.get('/agenda/evenements/${pathId(eventId)}/participants'),
        eventParticipantsFromJson,
      );

  @override
  Future<Result<String>> calendarFile(String eventId) =>
      _api.getText('/agenda/evenements/${pathId(eventId)}/calendrier.ics');
}

class HttpPollRepository implements PollRepository {
  HttpPollRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<PagedResult<Poll>>> list(
    String groupId, {
    PollSection section = PollSection.enCours,
    String? projectId,
    int limit = 20,
    int offset = 0,
  }) async =>
      parsed(
        await _api.get(
          '/groups/${pathId(groupId)}/sondages',
          query: _query({
            'section': section.api,
            'projectId': projectId,
            'limit': '$limit',
            'offset': '$offset',
          }),
        ),
        pollPageFromJson,
      );

  @override
  Future<Result<Poll?>> highlight(String groupId) async => parsed(
        await _api.get('/groups/${pathId(groupId)}/sondage-a-la-une'),
        pollHighlightFromJson,
      );

  @override
  Future<Result<Poll>> get(String pollId) async =>
      parsed(await _api.get('/sondages/${pathId(pollId)}'), pollDetailFromJson);

  @override
  Future<Result<Poll>> respond(String pollId, List<PollAnswer> answers) async =>
      parsed(
        await _api.put(
          '/sondages/${pathId(pollId)}/reponse',
          body: {
            'reponses': [
              for (final a in answers)
                {
                  'optionId': a.optionId,
                  if (a.valeur != null) 'valeur': a.valeur!.api,
                },
            ],
          },
        ),
        pollDetailFromJson,
      );

  @override
  Future<Result<PollResults>> results(String pollId) async => parsed(
        await _api.get('/sondages/${pathId(pollId)}/resultats'),
        pollResultsFromJson,
      );
}

class HttpPreferencesRepository implements PreferencesRepository {
  HttpPreferencesRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<NotificationPreferences>> load() async =>
      parsed(await _api.get('/notifications/preferences'), preferencesFromJson);

  @override
  Future<Result<EmailChannel>> setGeneral(EmailChannel channel) async => parsed(
        await _api.post(
          '/notifications/preferences',
          body: {'canalEmail': channel.api},
        ),
        generalPreferenceFromJson,
      );

  @override
  Future<Result<GroupNotificationMode>> setGroup(
    String groupId,
    GroupNotificationMode mode,
  ) async =>
      parsed(
        await _api.post(
          '/groups/${pathId(groupId)}/notifications/preference',
          body: {'mode': mode.api},
        ),
        groupPreferenceFromJson,
      );
}
