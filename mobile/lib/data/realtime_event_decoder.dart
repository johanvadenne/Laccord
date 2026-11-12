import 'dart:convert';

import '../domain/models.dart';
import 'sse_parser.dart';

/// Valide une trame SSE et la convertit en événement du domaine.
///
/// Format réel de l'API (`api/src/lib/pgListen.ts`) : événement `notification`
/// de données `{groupId, sujetId, unreadCount}`. `ready` (envoyé à chaque
/// connexion) devient un [ReadyEvent]. `ping`, événements inconnus, JSON invalide ou payload hors contrat sont ignorés (`null`) sans
/// jamais lever d'exception.
RealtimeEvent? decodeRealtimeFrame(SseFrame frame) {
  if (frame.event == 'ready') return const ReadyEvent();
  if (frame.event == 'home') return _decodeHome(frame.data);
  if (frame.event == 'contribution') return _decodeContribution(frame.data);
  if (frame.event != 'notification') return null;
  final Object? json;
  try {
    json = jsonDecode(frame.data);
  } on FormatException {
    return null;
  }
  if (json is! Map<String, dynamic>) return null;
  final count = json['unreadCount'];
  if (count is! int || count < 0) return null;
  final groupId = json['groupId'];
  final sujetId = json['sujetId'];
  if (groupId != null && groupId is! String) return null;
  if (sujetId != null && sujetId is! String) return null;
  return UnreadCountEvent(
    unreadCount: count,
    groupId: groupId as String?,
    sujetId: sujetId as String?,
  );
}

/// `home` : charge utile `{groupId}` (`api/src/lib/pgListen.ts`).
RealtimeEvent? _decodeHome(String data) {
  final Object? json;
  try {
    json = jsonDecode(data);
  } on FormatException {
    return null;
  }
  if (json is! Map<String, dynamic>) return null;
  final groupId = json['groupId'];
  if (groupId is! String || groupId.isEmpty) return null;
  return HomeChangedEvent(groupId: groupId);
}

/// Événement contribution : charge utile {groupId, sujetId} (api/src/lib/pgListen.ts).
RealtimeEvent? _decodeContribution(String data) {
  final Object? json;
  try {
    json = jsonDecode(data);
  } on FormatException {
    return null;
  }
  if (json is! Map<String, dynamic>) return null;
  final groupId = json['groupId'];
  final sujetId = json['sujetId'];
  if (groupId is! String || groupId.isEmpty) return null;
  if (sujetId is! String || sujetId.isEmpty) return null;
  return ContributionEvent(groupId: groupId, sujetId: sujetId);
}
