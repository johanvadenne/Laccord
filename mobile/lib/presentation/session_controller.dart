import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/session_storage.dart';
import '../domain/failure.dart';
import '../domain/result.dart';
import 'providers.dart';

enum SessionStatus { unknown, unauthenticated, needsProfile, authenticated }

class SessionState {
  const SessionState(this.status, {this.notice});

  final SessionStatus status;

  /// Message à afficher sur l'écran de connexion (ex. session expirée).
  final String? notice;
}

/// État de session : source unique pour la redirection de `go_router`.
class SessionController extends Notifier<SessionState> {
  @override
  SessionState build() {
    Future<void>.microtask(_bootstrap);
    return const SessionState(SessionStatus.unknown);
  }

  SessionStorage get _storage => ref.read(sessionStorageProvider);

  Future<void> _bootstrap() async {
    final cookie = await _storage.readCookie();
    if (!ref.mounted) return;
    if (cookie == null || cookie.isEmpty) {
      state = const SessionState(SessionStatus.unauthenticated);
      return;
    }
    final pending = await _storage.readProfilePending();
    if (!ref.mounted) return;
    state = SessionState(
      pending ? SessionStatus.needsProfile : SessionStatus.authenticated,
    );
  }

  Future<Result<void>> requestCode(String email) =>
      ref.read(authRepositoryProvider).requestCode(email);

  Future<Result<void>> verifyCode(String email, String code) async {
    final result = await ref.read(authRepositoryProvider).verifyCode(email, code);
    if (!ref.mounted) return const Ok(null);
    switch (result) {
      case Err(:final failure):
        return Err(failure);
      case Ok(:final value):
        final saved = await _persistLogin(pending: value.isNewUser);
        if (!ref.mounted) return const Ok(null);
        if (!saved) {
          await _clearQuietly();
          return const Err(StorageFailure());
        }
        state = SessionState(
          value.isNewUser
              ? SessionStatus.needsProfile
              : SessionStatus.authenticated,
        );
        return const Ok(null);
    }
  }

  /// Enregistre le drapeau « profil à compléter » et vérifie que le cookie de
  /// session est bien présent dans le coffre. Faux au moindre doute.
  Future<bool> _persistLogin({required bool pending}) async {
    try {
      await _storage.writeProfilePending(pending);
      final cookie = await _storage.readCookie();
      return cookie != null && cookie.isNotEmpty;
    } on Exception {
      return false;
    }
  }

  Future<void> _clearQuietly() async {
    try {
      await _storage.clear();
    } on Exception {
      // Rien de plus à faire : l'état en mémoire reste « déconnecté ».
    }
  }

  Future<Result<void>> completeProfile(String name) async {
    final result = await ref.read(authRepositoryProvider).completeProfile(name);
    if (!ref.mounted) return const Ok(null);
    switch (result) {
      case Err(:final failure):
        return Err(failure);
      case Ok():
        try {
          await _storage.writeProfilePending(false);
        } on Exception {
          return const Err(StorageFailure());
        }
        if (!ref.mounted) return const Ok(null);
        state = const SessionState(SessionStatus.authenticated);
        return const Ok(null);
    }
  }

  /// Efface le bandeau « session expirée » (l'utilisateur a repris la main).
  void clearNotice() {
    if (state.notice == null) return;
    state = SessionState(state.status);
  }

  /// Déconnexion : appel serveur au mieux, puis effacement local garanti.
  Future<void> logout() async {
    await ref.read(authRepositoryProvider).logout();
    await _storage.clear();
    if (!ref.mounted) return;
    state = const SessionState(SessionStatus.unauthenticated);
  }

  /// 401 reçu pour une requête partie avec [sentCookie] : on efface la session
  /// sans attendre le réseau, mais seulement si le cookie courant est encore
  /// celui-là (compare-and-clear). Une reconnexion survenue pendant le vol du
  /// 401 n'est jamais déconnectée.
  Future<void> expire(String sentCookie) async {
    if (state.status == SessionStatus.unauthenticated) return;
    final cleared = await _storage.clearIfCookie(sentCookie);
    if (!cleared || !ref.mounted) return;
    state = SessionState(
      SessionStatus.unauthenticated,
      notice: const UnauthenticatedFailure().userMessage,
    );
  }
}
