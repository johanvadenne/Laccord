import 'package:laccord_mobile/data/session_storage.dart';

/// Implémentation en mémoire (tests, fakes).
class InMemorySessionStorage implements SessionStorage {
  InMemorySessionStorage({this._cookie, bool profilePending = false})
      : _pending = profilePending;

  String? _cookie;
  bool _pending;

  @override
  Future<String?> readCookie() async => _cookie;

  @override
  Future<void> writeCookie(String value) async => _cookie = value;

  @override
  Future<bool> readProfilePending() async => _pending;

  @override
  Future<void> writeProfilePending(bool value) async => _pending = value;

  @override
  Future<bool> clearIfCookie(String expected) async {
    if (_cookie != expected) return false;
    await clear();
    return true;
  }

  @override
  Future<bool> replaceCookieIfCurrent(String expected, String next) async {
    if (_cookie != expected) return false;
    _cookie = next;
    return true;
  }

  @override
  Future<void> clear() async {
    _cookie = null;
    _pending = false;
  }
}

/// Stockage dont les écritures peuvent échouer (coffre indisponible, disque plein).
class FailingWriteStorage extends InMemorySessionStorage {
  FailingWriteStorage({super.cookie, super.profilePending});

  bool failCookieWrites = false;
  bool failPendingWrites = false;

  @override
  Future<void> writeCookie(String value) async {
    if (failCookieWrites) throw Exception('coffre indisponible');
    await super.writeCookie(value);
  }

  @override
  Future<void> writeProfilePending(bool value) async {
    if (failPendingWrites) throw Exception('coffre indisponible');
    await super.writeProfilePending(value);
  }
}
