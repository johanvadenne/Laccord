import '../domain/failure.dart';
import '../domain/group_models.dart';
import '../domain/models.dart';
import '../domain/repositories.dart';
import '../domain/result.dart';
import 'api_client.dart';
import 'dto.dart';
import 'dto_debate.dart' show groupListFromJson, projectDetailFromJson, sujetDetailFromJson, sujetListFromJson;
import 'dto_home.dart';

/// Applique [parse] au corps d'une réponse réussie ; une violation du contrat
/// devient un [InvalidResponseFailure] (jamais une exception).
Result<T> parsed<T>(Result<Object?> raw, T Function(Object? json) parse) {
  switch (raw) {
    case Err<Object?>(:final failure):
      return Err(failure);
    case Ok<Object?>(:final value):
      try {
        return Ok(parse(value));
      } on FormatException {
        return const Err(InvalidResponseFailure());
      } on TypeError {
        return const Err(InvalidResponseFailure());
      }
  }
}

/// Segment de chemin sûr : séparateurs, `?` et `#` encodés ; `.` et `..` (non
/// encodés par `encodeComponent`) ne remontent jamais dans l'arborescence.
String pathId(String raw) {
  final encoded = Uri.encodeComponent(raw);
  return encoded == '.' || encoded == '..' ? encoded.replaceAll('.', '%2E') : encoded;
}

class HttpAuthRepository implements AuthRepository {
  HttpAuthRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<void>> requestCode(String email) async {
    final raw = await _api.post(
      '/auth/request-code',
      body: {'email': email},
      publicRoute: true,
    );
    return raw.map((_) {});
  }

  @override
  Future<Result<LoginOutcome>> verifyCode(String email, String code) async {
    final raw = await _api.post(
      '/auth/verify-code',
      body: {'email': email, 'code': code},
      publicRoute: true,
      acceptsSession: true,
    );
    return parsed(raw, (j) => LoginOutcome(isNewUser: isNewUserFromJson(j)));
  }

  @override
  Future<Result<String>> completeProfile(String name) async {
    final raw = await _api.post('/auth/complete-profile', body: {'name': name});
    return parsed(raw, profileNameFromJson);
  }

  @override
  Future<Result<void>> logout() async {
    final raw = await _api.post('/auth/logout', publicRoute: true);
    return raw.map((_) {});
  }
}

class HttpGroupRepository implements GroupRepository {
  HttpGroupRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<List<Group>>> listGroups() async =>
      parsed(await _api.get('/groups'), groupListFromJson);

  @override
  Future<Result<List<Project>>> listProjects(String groupId) async =>
      parsed(await _api.get('/groups/${pathId(groupId)}/projects'), projectListFromJson);

  @override
  Future<Result<List<Participant>>> listParticipants(String groupId) async =>
      parsed(
        await _api.get('/groups/${pathId(groupId)}/participants'),
        participantsFromJson,
      );

  @override
  Future<Result<Project>> getProject(String projectId) async =>
      parsed(await _api.get('/projects/${pathId(projectId)}'), projectDetailFromJson);

  @override
  Future<Result<List<Sujet>>> listSujets(String projectId) async =>
      parsed(await _api.get('/projects/${pathId(projectId)}/sujets'), sujetListFromJson);

  @override
  Future<Result<Sujet>> getSujet(String sujetId) async =>
      parsed(await _api.get('/sujets/${pathId(sujetId)}'), sujetDetailFromJson);
}

class HttpNotificationRepository implements NotificationRepository {
  HttpNotificationRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<List<AppNotification>>> list() async =>
      parsed(await _api.get('/notifications'), notificationsFromJson);

  @override
  Future<Result<int>> unreadCount() async =>
      parsed(await _api.get('/notifications/unread-count'), unreadCountFromJson);

  @override
  Future<Result<AppNotification>> markRead(String notificationId) async =>
      parsed(
        await _api.post('/notifications/${pathId(notificationId)}/lue'),
        notificationFromJson,
      );

  @override
  Future<Result<int>> markAllRead({String? groupId}) async => parsed(
        await _api.post(
          '/notifications/tout-lire',
          query: groupId == null ? null : {'groupId': groupId},
        ),
        markAllCountFromJson,
      );
}
