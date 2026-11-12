import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../domain/display_text.dart';
import '../domain/failure.dart';
import '../domain/result.dart';
import 'session_storage.dart';

const String sessionCookieName = 'laccord_session';

final RegExp _sessionCookiePattern =
    RegExp('(?:^|[\\s,;])$sessionCookieName=([^;,\\s]+)');

/// Extrait la valeur du cookie de session d'un en-tête `set-cookie`
/// (éventuellement plusieurs cookies concaténés). Renvoie `null` si absent
/// ou si le cookie est supprimé (valeur vide).
String? extractSessionCookie(String? setCookieHeader) {
  if (setCookieHeader == null) return null;
  // Plusieurs Set-Cookie de session dans une même réponse : c'est le DERNIER qui fait foi.
  final matches = _sessionCookiePattern.allMatches(setCookieHeader);
  final value = matches.isEmpty ? null : matches.last.group(1);
  if (value == null || value.isEmpty) return null;
  return value;
}

/// Client HTTP minimal : ajoute le cookie de session, capture celui que
/// renvoie l'API, convertit statuts et erreurs réseau en [AppFailure].
///
/// Sécurité : ni la valeur du cookie ni le corps des requêtes (code à
/// 6 chiffres) ne sont journalisés.
class ApiClient {
  ApiClient({
    required this.baseUrl,
    required http.Client httpClient,
    required this.storage,
    this.onUnauthorized,
    this.timeout = const Duration(seconds: 15),
    this.requireHttps = false,
  }) : _http = httpClient;

  final String baseUrl;
  final SessionStorage storage;
  final Duration timeout;

  /// Version de production : aucune requête ni aucun cookie hors https.
  final bool requireHttps;

  /// Vrai si la configuration interdit toute communication (http en release).
  bool get isInsecure => requireHttps && Uri.tryParse(baseUrl)?.scheme != 'https';

  /// Appelé sur un 401 (hors routes d'authentification publiques).
  final void Function(String sentCookie)? onUnauthorized;
  final http.Client _http;

  Uri uri(String path, [Map<String, String>? query]) {
    final base = baseUrl.endsWith('/')
        ? baseUrl.substring(0, baseUrl.length - 1)
        : baseUrl;
    return Uri.parse('$base$path').replace(
      queryParameters: (query == null || query.isEmpty) ? null : query,
    );
  }

  /// En-têtes d'authentification : le cookie n'est jamais envoyé hors https
  /// quand [requireHttps] est actif.
  Future<Map<String, String>> authHeaders() async {
    if (isInsecure) return const {};
    final cookie = await storage.readCookie();
    if (cookie == null || cookie.isEmpty) return const {};
    return {'cookie': '$sessionCookieName=$cookie'};
  }

  /// Signale un 401 reçu pour une requête partie avec [sentCookieHeader].
  /// Si la session a changé entre-temps (nouvelle connexion), c'est le 401
  /// tardif d'une ancienne session : il ne doit pas déconnecter la nouvelle.
  /// Une requête partie sans cookie ne déclenche rien. Le cookie ENVOYÉ est
  /// transmis à [onUnauthorized] pour un compare-and-clear au moment d'effacer.
  Future<void> notifyUnauthorized(String? sentCookieHeader) async {
    if (sentCookieHeader == null) return;
    final current = (await authHeaders())['cookie'];
    if (current != sentCookieHeader) return;
    final separator = sentCookieHeader.indexOf('=');
    onUnauthorized?.call(sentCookieHeader.substring(separator + 1));
  }

  Future<Result<Object?>> get(String path, {Map<String, String>? query}) =>
      _send('GET', path, query: query);

  /// GET d'un contenu texte non JSON (ex. fichier `.ics`) : le corps brut est
  /// renvoyé tel quel ; les erreurs restent typées comme pour les autres routes.
  Future<Result<String>> getText(String path, {String accept = 'text/calendar'}) async {
    final raw = await _send('GET', path, accept: accept, text: true);
    return raw.map((value) => value is String ? value : '');
  }

  Future<Result<Object?>> put(String path, {Object? body}) =>
      _send('PUT', path, body: body);

  /// PATCH JSON : mêmes garanties que [post] (cookie, rotation, 401 tardif,
  /// erreurs typées).
  Future<Result<Object?>> patch(String path, {Object? body}) =>
      _send('PATCH', path, body: body);

  Future<Result<Object?>> post(
    String path, {
    Object? body,
    Map<String, String>? query,
    bool publicRoute = false,
    bool acceptsSession = false,
  }) =>
      _send(
        'POST',
        path,
        body: body,
        query: query,
        publicRoute: publicRoute,
        acceptsSession: acceptsSession,
      );

  Future<Result<Object?>> _send(
    String method,
    String path, {
    Object? body,
    Map<String, String>? query,
    bool publicRoute = false,
    bool acceptsSession = false,
    String accept = 'application/json',
    bool text = false,
  }) async {
    if (isInsecure) return const Err(ConfigurationFailure());
    final request = http.Request(method, uri(path, query))
      ..followRedirects = false;
    request.headers['accept'] = accept;
    final auth = await authHeaders();
    request.headers.addAll(auth);
    if (body != null) {
      request.headers['content-type'] = 'application/json';
      request.body = jsonEncode(body);
    }
    final http.Response response;
    try {
      response = await http.Response.fromStream(
        await _http.send(request).timeout(timeout),
      ).timeout(timeout);
    } on Exception {
      return const Err(NetworkFailure());
    }

    final status = response.statusCode;
    // Le cookie de session n'est accepté que d'une réponse 2xx de la route de
    // connexion (jamais d'une erreur, d'une redirection ni d'une autre route).
    final cookie = acceptsSession && status >= 200 && status < 300
        ? extractSessionCookie(response.headers['set-cookie'])
        : null;
    if (cookie != null) {
      try {
        await storage.writeCookie(cookie);
      } on Exception {
        return const Err(StorageFailure());
      }
    } else if (!acceptsSession && !publicRoute && status >= 200 && status < 300) {
      // ROTATION du jeton de session (tranche 14) : le serveur renouvelle le
      // cookie d'une session ouverte (toutes les 24 h). Il n'est accepté que
      // d'une réponse 2xx à une requête PARTIE AVEC un cookie, et ne remplace
      // que ce cookie-là (compare-and-swap) ; une suppression (valeur vide)
      // est ignorée : la déconnexion locale est faite par le contrôleur.
      final sent = auth['cookie'];
      final rotated = extractSessionCookie(response.headers['set-cookie']);
      if (sent != null && rotated != null) {
        final sentValue = sent.substring(sent.indexOf('=') + 1);
        if (rotated != sentValue) {
          try {
            await storage.replaceCookieIfCurrent(sentValue, rotated);
          } on Exception {
            // L'ancien jeton reste valable 10 minutes côté serveur ; au pire
            // une reconnexion sera demandée, jamais une session corrompue.
          }
        }
      }
    }

    final success = status >= 200 && status < 300;
    if (text && success) return Ok(utf8.decode(response.bodyBytes, allowMalformed: true));

    Object? decoded;
    if (response.body.isNotEmpty) {
      try {
        decoded = jsonDecode(utf8.decode(response.bodyBytes));
      } on FormatException {
        decoded = null;
      }
    }

    if (success) {
      if (decoded == null && response.body.isNotEmpty) {
        return const Err(InvalidResponseFailure());
      }
      return Ok(decoded);
    }
    if (status >= 300 && status < 400) return const Err(RedirectFailure());
    switch (status) {
      case 401:
        if (!publicRoute) await notifyUnauthorized(auth['cookie']);
        return const Err(UnauthenticatedFailure());
      case 403:
        return Err(ForbiddenFailure(
          code: _errorCode(decoded),
          apiMessage: _errorMessage(decoded),
        ));
      case 404:
        return const Err(NotFoundFailure());
      case 400:
      case 409:
        return Err(_rejection(decoded));
      case 429:
        return Err(RateLimitedFailure(
          message: _errorMessage(decoded),
          retryAfterSeconds: _retryAfter(response.headers['retry-after']),
        ));
      case 503:
        return Err(UnavailableFailure(
          code: _errorCode(decoded),
          retryAfterSeconds: _retryAfter(response.headers['retry-after']),
        ));
      default:
        return const Err(ServerFailure());
    }
  }

  String? _errorCode(Object? decoded) {
    if (decoded is Map<String, dynamic>) {
      final code = decoded['error'];
      if (code is String && code.isNotEmpty) return code;
    }
    return null;
  }

  String? _errorMessage(Object? decoded) {
    if (decoded is Map<String, dynamic>) {
      final message = decoded['message'];
      if (message is String) {
        final clean = sanitizeDisplay(message, maxLength: 300).trim();
        if (clean.isNotEmpty) return clean;
      }
    }
    return null;
  }

  /// `Retry-After` en secondes (une date HTTP ou une valeur absurde est
  /// ignorée) : borné à une heure.
  int? _retryAfter(String? header) {
    final seconds = int.tryParse(header?.trim() ?? '');
    if (seconds == null || seconds < 0 || seconds > 3600) return null;
    return seconds;
  }

  AppFailure _rejection(Object? decoded) {
    if (decoded is Map<String, dynamic>) {
      final message = decoded['message'];
      final code = decoded['error'];
      final clean = message is String ? sanitizeDisplay(message, maxLength: 300).trim() : '';
      if (clean.isNotEmpty) {
        return RejectedFailure(
          code: code is String ? code : 'REJECTED',
          message: clean,
          fieldErrors: _fieldErrors(decoded['fields']),
        );
      }

    }
    final detail = _validationDetail(decoded);
    return RejectedFailure(
      code: 'VALIDATION',
      message: detail == null
          ? _genericRejection
          : 'Vérifiez les informations saisies : $detail',
    );
  }

  /// Champs refusés d'une validation (INVALID_INPUT) : chemin et message.
  Map<String, String> _fieldErrors(Object? raw) {
    if (raw is! List<Object?>) return const {};
    final out = <String, String>{};
    for (final item in raw) {
      if (item is! Map<String, dynamic>) continue;
      final path = item['path'];
      final message = item['message'];
      if (path is! String || message is! String) continue;
      final clean = sanitizeDisplay(message, maxLength: 160).trim();
      if (clean.isEmpty) continue;
      out.putIfAbsent(path, () => clean);
      if (out.length == 8) break;
    }
    return out;
  }

  static const _genericRejection =
      "La demande n'a pas pu être traitée. Vérifiez les informations saisies.";

  /// Messages de champs d'une erreur de validation (forme zod de l'API :
  /// `{success:false, error:{issues:[{message, path}]}}`). Jamais de trace
  /// brute : uniquement les textes `message`, dédoublonnés, bornés.
  String? _validationDetail(Object? decoded) {
    if (decoded is! Map<String, dynamic>) return null;
    final error = decoded['error'];
    if (error is! Map<String, dynamic>) return null;
    final issues = error['issues'];
    if (issues is! List<Object?>) return null;
    final messages = <String>[];
    for (final issue in issues) {
      if (issue is! Map<String, dynamic>) continue;
      final message = issue['message'];
      if (message is! String) continue;
      final text = message.trim();
      if (text.isEmpty) continue;
      final bounded = text.length > 160 ? '${text.substring(0, 160)}…' : text;
      if (!messages.contains(bounded)) messages.add(bounded);
      if (messages.length == 3) break;
    }
    return messages.isEmpty ? null : messages.join(' ');
  }
}
