/// Conversion JSON -> modèles du domaine, conforme à `openapi/openapi.json`.
/// Toute violation du contrat lève une [FormatException] interceptée par les
/// dépôts (-> `InvalidResponseFailure`).
library;

import '../domain/api_enum.dart';
import '../domain/debate_models.dart';
import '../domain/display_text.dart';
import '../domain/models.dart';
import 'json_read.dart' show parseApiDate;

String _label(Map<String, dynamic> m, String key) => sanitizeLabel(_str(m, key));

String? _bodyOrNull(Map<String, dynamic> m, String key) =>
    sanitizeBodyOrNull(_strOrNull(m, key));


Map<String, dynamic> _obj(Object? v) {
  if (v is Map<String, dynamic>) return v;
  throw const FormatException('objet attendu');
}

List<Object?> _list(Object? v) {
  if (v is List<Object?>) return v;
  throw const FormatException('liste attendue');
}

String _str(Map<String, dynamic> m, String key) {
  final v = m[key];
  if (v is String) return v;
  throw FormatException('champ texte attendu : $key');
}

String? _strOrNull(Map<String, dynamic> m, String key) {
  final v = m[key];
  if (v == null) return null;
  if (v is String) return v;
  throw FormatException('champ texte attendu : $key');
}

DateTime _date(Map<String, dynamic> m, String key) {
  final parsed = parseApiDate(_str(m, key));
  if (parsed == null) throw FormatException('date invalide : $key');
  return parsed;
}

DateTime? _dateOrNull(Map<String, dynamic> m, String key) {
  final raw = _strOrNull(m, key);
  return raw == null ? null : parseApiDate(raw);
}


/// Mode d'anonymat facultatif : absent ou nul : hérité du groupe, inconnu :
/// [AnonymatMode.inconnu] (jamais de crash).
AnonymatMode? anonymatModeOrNull(Map<String, dynamic> m, String key) {
  final raw = m[key];
  if (raw == null) return null;
  return parseEnumOr(AnonymatMode.values, raw, AnonymatMode.inconnu);
}

Group groupFromJson(Object? json) {
  final m = _obj(json);
  return Group(
    id: _str(m, 'id'),
    name: _label(m, 'name'),
    type: _str(m, 'type'),
    role: _str(m, 'role'),
    status: _str(m, 'status'),
    anonymatMode: anonymatModeOrNull(m, 'anonymatMode'),
  );
}

List<Group> groupsFromJson(Object? json) =>
    _list(json).map(groupFromJson).toList(growable: false);

Project projectFromJson(Object? json) {
  final m = _obj(json);
  return Project(
    id: _str(m, 'id'),
    groupId: _str(m, 'groupId'),
    name: _label(m, 'name'),
    pourquoi: _bodyOrNull(m, 'pourquoi'),
    quoi: _bodyOrNull(m, 'quoi'),
    qui: _bodyOrNull(m, 'qui'),
    quand: _bodyOrNull(m, 'quand'),
    closed: m['status'] == 'CLOS',
    closedAt: _dateOrNull(m, 'closedAt'),
    createdByUserId: _strOrNull(m, 'createdByUserId'),
  );
}

List<Project> projectsFromJson(Object? json) =>
    _list(json).map(projectFromJson).toList(growable: false);

Sujet sujetFromJson(Object? json) {
  final m = _obj(json);
  final status = _str(m, 'status');
  final deadline = switch (status) {
    'VOTE_INTERET' => _dateOrNull(m, 'voteInteretDeadlineAt'),
    'DEBAT' => _dateOrNull(m, 'debatDeadlineAt'),
    'RELECTURE' => _dateOrNull(m, 'relectureDeadline'),
    'VOTE_FINAL' =>
      _dateOrNull(m, 'voteFinalProlongeAt') ?? _dateOrNull(m, 'voteFinalDeadline'),
    _ => null,
  };
  return Sujet(
    id: _str(m, 'id'),
    projectId: _str(m, 'projectId'),
    groupId: _str(m, 'groupId'),
    title: _label(m, 'title'),
    description: _bodyOrNull(m, 'description') ?? '',
    status: status,
    deadline: deadline,
    refusMotif: _bodyOrNull(m, 'refusMotif'),
    authorUserId: _strOrNull(m, 'authorUserId'),
    anonymatMode: anonymatModeOrNull(m, 'anonymatMode'),
    projectClosedAt: _dateOrNull(m, 'projectClosedAt'),
    voteInteretDeadlineAt: _dateOrNull(m, 'voteInteretDeadlineAt'),
    debatDeadlineAt: _dateOrNull(m, 'debatDeadlineAt'),
    relectureDeadline: _dateOrNull(m, 'relectureDeadline'),
    voteFinalDeadline: _dateOrNull(m, 'voteFinalDeadline'),
    voteFinalProlongeAt: _dateOrNull(m, 'voteFinalProlongeAt'),
  );
}

List<Sujet> sujetsFromJson(Object? json) =>
    _list(json).map(sujetFromJson).toList(growable: false);

AppNotification notificationFromJson(Object? json) {
  final m = _obj(json);
  final grouped = m['groupedCount'];
  final important = m['important'];
  return AppNotification(
    id: _str(m, 'id'),
    groupId: _str(m, 'groupId'),
    sujetId: _strOrNull(m, 'sujetId'),
    type: _str(m, 'type'),
    titre: _label(m, 'titre'),
    lienUrl: _str(m, 'lienUrl'),
    important: important is bool ? important : false,
    groupedCount: grouped is num && grouped >= 1 ? grouped.toInt() : 1,
    createdAt: _date(m, 'createdAt'),
    luAt: _dateOrNull(m, 'luAt'),
  );
}

/// `GET /notifications` renvoie `[{day, notifications: [...]}]` ; la liste est
/// aplatie (le regroupement par jour est refait côté client avec l'horloge
/// injectée, pour un libellé relatif cohérent).
List<AppNotification> notificationsFromJson(Object? json) => [
      for (final day in _list(json))
        for (final n in _list(_obj(day)['notifications']))
          notificationFromJson(n),
    ];

int unreadCountFromJson(Object? json) {
  final v = _obj(json)['unreadCount'];
  if (v is int && v >= 0) return v;
  throw const FormatException('unreadCount invalide');
}

int markAllCountFromJson(Object? json) {
  final v = _obj(json)['count'];
  if (v is int && v >= 0) return v;
  throw const FormatException('count invalide');
}

bool isNewUserFromJson(Object? json) {
  final v = _obj(json)['isNewUser'];
  if (v is bool) return v;
  throw const FormatException('isNewUser invalide');
}

String profileNameFromJson(Object? json) => _label(_obj(json), 'name');
