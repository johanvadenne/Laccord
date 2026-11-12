import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Stockage de la session. La valeur du cookie est un secret : elle ne doit
/// jamais être journalisée ni affichée.
abstract interface class SessionStorage {
  Future<String?> readCookie();
  Future<void> writeCookie(String value);

  /// Vrai tant que le profil d'un nouvel utilisateur n'est pas complété
  /// (survit à un redémarrage de l'application).
  Future<bool> readProfilePending();
  Future<void> writeProfilePending(bool value);

  /// Efface tout (déconnexion, session expirée).
  Future<void> clear();

  /// Compare-and-clear : n'efface que si le cookie courant est [expected]
  /// (un 401 tardif d'une ancienne session ne doit pas effacer la nouvelle).
  /// Renvoie vrai si la session a été effacée.
  Future<bool> clearIfCookie(String expected);

  /// Compare-and-swap : remplace le cookie par [next] SEULEMENT si le cookie
  /// courant est encore [expected] (rotation du jeton de session par le
  /// serveur ; une reconnexion survenue entre-temps n'est jamais écrasée par
  /// la réponse tardive d'une ancienne requête). Vrai si remplacé.
  Future<bool> replaceCookieIfCurrent(String expected, String next);
}

/// Implémentation sur le coffre sécurisé de la plateforme.
class SecureSessionStorage implements SessionStorage {
  SecureSessionStorage([FlutterSecureStorage? storage])
      : _storage = storage ?? const FlutterSecureStorage();

  static const _cookieKey = 'laccord_session_cookie';
  static const _pendingKey = 'laccord_profile_pending';

  final FlutterSecureStorage _storage;

  @override
  Future<String?> readCookie() async {
    try {
      return await _storage.read(key: _cookieKey);
    } on Exception {
      return null;
    }
  }

  /// Sérialise écritures et compare-and-clear : le cookie lu puis effacé ne
  /// peut pas être remplacé entre les deux par une reconnexion du processus.
  Future<void> _tail = Future<void>.value();

  Future<T> _serialized<T>(Future<T> Function() action) {
    final result = _tail.then((_) => action());
    _tail = result.then((_) {}, onError: (Object _) {});
    return result;
  }

  @override
  Future<void> writeCookie(String value) =>
      _serialized(() => _storage.write(key: _cookieKey, value: value));

  @override
  Future<bool> clearIfCookie(String expected) => _serialized(() async {
        try {
          if (await _storage.read(key: _cookieKey) != expected) return false;
          await _storage.delete(key: _cookieKey);
          await _storage.delete(key: _pendingKey);
          return true;
        } on Exception {
          return false;
        }
      });

  @override
  Future<bool> replaceCookieIfCurrent(String expected, String next) => _serialized(() async {
        try {
          if (await _storage.read(key: _cookieKey) != expected) return false;
          await _storage.write(key: _cookieKey, value: next);
          return true;
        } on Exception {
          return false;
        }
      });

  @override
  Future<bool> readProfilePending() async {
    try {
      return await _storage.read(key: _pendingKey) == '1';
    } on Exception {
      return false;
    }
  }

  @override
  Future<void> writeProfilePending(bool value) => value
      ? _storage.write(key: _pendingKey, value: '1')
      : _storage.delete(key: _pendingKey);

  @override
  Future<void> clear() async {
    try {
      await _storage.delete(key: _cookieKey);
      await _storage.delete(key: _pendingKey);
    } on Exception {
      // Rien de plus à faire : l'état en mémoire est déjà remis à zéro.
    }
  }
}
