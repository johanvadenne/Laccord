/// Extraction du code d'une invitation collé par l'utilisateur.
///
/// Sur mobile, le « scanner un QR code » est remplacé par la saisie d'un lien
/// ou d'un code d'invitation. On accepte un lien complet
/// (`https://…/rejoindre/<code>`), un chemin (`/rejoindre/<code>`) ou le code
/// seul ; tout le reste renvoie `null`. Seul le code est repris : l'hôte du
/// lien n'est jamais contacté (le code est envoyé à notre propre API).
library;

final RegExp _tokenPattern = RegExp(r'^[A-Za-z0-9_-]{8,128}$');

String? extractInvitationToken(String input) {
  final value = input.trim();
  if (value.isEmpty) return null;
  var candidate = value;
  if (value.contains('/')) {
    var path = value;
    final scheme = RegExp(r'^[A-Za-z][A-Za-z0-9+.-]*://[^/]*').firstMatch(path);
    if (scheme != null) path = path.substring(scheme.end);
    final cut = path.indexOf(RegExp(r'[?#]'));
    if (cut >= 0) path = path.substring(0, cut);
    final segments = path.split('/').where((s) => s.isNotEmpty).toList();
    if (segments.length < 2) return null;
    if (segments[segments.length - 2] != 'rejoindre') return null;
    if (segments.last == segments[segments.length - 2]) return null;
    candidate = segments.last;
  }
  return _tokenPattern.hasMatch(candidate) ? candidate : null;
}
