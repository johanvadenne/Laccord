/// URL de base de l'API, injectée à la compilation :
/// `--dart-define=API_BASE_URL=https://api.exemple.fr`.
///
/// Sans valeur : repli sur [kDebugApiBaseUrl] en debug uniquement ; en release
/// l'application refuse de démarrer (voir [apiBaseUrlError]).
const String kApiBaseUrl = String.fromEnvironment('API_BASE_URL');

/// Défaut de développement, jamais utilisé en release.
const String kDebugApiBaseUrl = 'http://localhost:3001';

/// Valeur effective : défaut local seulement hors release.
String resolveApiBaseUrl(String raw, {required bool release}) {
  final value = raw.trim();
  if (value.isEmpty && !release) return kDebugApiBaseUrl;
  return value;
}

/// Message d'erreur de configuration (français), ou `null` si l'URL est
/// acceptable. En release : https obligatoire et hôte non vide. L'URL fournie
/// n'est jamais recopiée dans le message (elle pourrait contenir des
/// identifiants).
String? apiBaseUrlError(String raw, {required bool release}) {
  final value = raw.trim();
  if (value.isEmpty) {
    return "L'adresse du service n'est pas configurée : compilez avec "
        '--dart-define=API_BASE_URL=https://votre-service.';
  }
  final uri = Uri.tryParse(value);
  if (uri == null || !uri.hasScheme || uri.host.isEmpty) {
    return "API_BASE_URL n'est pas une adresse valide (schéma et hôte requis).";
  }
  if (uri.userInfo.isNotEmpty) {
    return "API_BASE_URL ne doit pas contenir d'identifiants.";
  }
  final scheme = uri.scheme;
  if (scheme != 'https' && !(scheme == 'http' && !release)) {
    return release
        ? 'En version de production, API_BASE_URL doit utiliser https.'
        : 'API_BASE_URL doit utiliser http ou https.';
  }
  return null;
}

/// Horloge injectable : seule source de `DateTime.now()` de l'application.
typedef Clock = DateTime Function();

DateTime systemClock() => DateTime.now();

/// La cible web n'est pas supportée : le navigateur interdit l'en-tête
/// `Cookie` et la session par cookie inter-origine exigerait `withCredentials`
/// et un CORS avec identifiants côté API. Elle ne sert qu'à prouver la
/// compilation ; l'application affiche un message explicite plutôt que de
/// fonctionner à moitié.
String? unsupportedPlatformError({required bool web}) => web
    ? "L'application web n'est pas supportée. Utilisez l'application Android, "
        'iOS ou Windows.'
    : null;
