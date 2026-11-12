/// Garde des tests contre une API réelle : ils créent des utilisateurs, des
/// groupes et des données, ils ne doivent jamais viser autre chose qu'une API
/// locale de développement.
library;

/// Message d'erreur si [url] n'est pas une adresse locale (`127.0.0.1` ou
/// `localhost`, en http ou https), `null` sinon. Une adresse vide est
/// « non fournie » : le test est simplement ignoré par l'appelant.
String? nonLocalHostError(String url) {
  if (url.isEmpty) return null;
  final uri = Uri.tryParse(url);
  final host = uri?.host.toLowerCase() ?? '';
  final scheme = uri?.scheme ?? '';
  final local = (scheme == 'http' || scheme == 'https') &&
      (host == '127.0.0.1' || host == 'localhost') &&
      (uri?.userInfo.isEmpty ?? false);
  if (local) return null;
  return 'Refusé : ces tests créent des données et ne visent qu\'une API '
      'locale (127.0.0.1 ou localhost). L\'hôte "${host.isEmpty ? url : host}" '
      'n\'est pas local.';
}
