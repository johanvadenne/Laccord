import 'dart:io';

import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/config.dart' show systemClock;

/// Résultat du transfert d'un fichier de calendrier au système.
enum CalendarShareOutcome {
  /// La feuille de partage du système a été ouverte.
  shared,

  /// La feuille de partage a été fermée sans rien choisir.
  cancelled,


  /// Aucun moyen de transmettre le fichier sur cet appareil.
  unavailable,
}

/// Actions qui sortent de l'application (navigateur, calendrier). Derrière une
/// interface pour que les tests n'ouvrent jamais rien pour de vrai.
abstract interface class ExternalActions {
  /// Ouvre une adresse https dans le navigateur. Faux si l'adresse n'est pas
  /// sûre ou si rien ne peut l'ouvrir.
  Future<bool> openWebLink(String url);

  /// Transmet un fichier `.ics` au calendrier du téléphone (feuille de
  /// partage / ouverture du système).
  Future<CalendarShareOutcome> shareCalendar({
    required String fileName,
    required String content,
  });
}

/// Adresse web externe acceptée : https avec un hôte, sans identifiants.
Uri? safeExternalUri(String raw) {
  final uri = Uri.tryParse(raw.trim());
  if (uri == null) return null;
  if (uri.scheme != 'https' || uri.host.isEmpty || uri.userInfo.isNotEmpty) {
    return null;
  }
  return uri;
}

/// Nom de fichier sûr (pas de séparateur, pas de caractère exotique). Les
/// lettres accentuées sont translittérées (« Réunion » -> `reunion`), pas
/// perdues.
String safeIcsFileName(String title) {
  final cleaned = _transliterate(title.toLowerCase())
      .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
      .replaceAll(RegExp(r'^-+|-+$'), '');
  var base = cleaned.isEmpty ? 'evenement' : cleaned;
  if (base.length > 40) {
    // Pas de tiret final après la troncature.
    base = base.substring(0, 40).replaceAll(RegExp(r'-+$'), '');
  }
  return '$base.ics';
}

const Map<String, String> _accents = {
  'à': 'a', 'â': 'a', 'ä': 'a', 'á': 'a', 'ã': 'a', 'å': 'a',
  'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
  'î': 'i', 'ï': 'i', 'í': 'i', 'ì': 'i',
  'ô': 'o', 'ö': 'o', 'ó': 'o', 'ò': 'o', 'õ': 'o',
  'ù': 'u', 'û': 'u', 'ü': 'u', 'ú': 'u',
  'ç': 'c', 'ñ': 'n', 'ÿ': 'y', 'œ': 'oe', 'æ': 'ae', 'ß': 'ss',
};

String _transliterate(String text) {
  final out = StringBuffer();
  for (final rune in text.runes) {
    final char = String.fromCharCode(rune);
    out.write(_accents[char] ?? char);
  }
  return out.toString();
}

/// Préfixe des dossiers temporaires qui contiennent un fichier `.ics`.
const String icsFolderPrefix = 'laccord_ics_';

/// Supprime les dossiers `laccord_ics_*` plus vieux que [maxAge] (par défaut
/// une heure). Sur Android et iOS le dossier ne peut pas être supprimé au
/// retour du partage (l'application de destination lit le fichier plus tard) :
/// ce nettoyage, lancé au démarrage, évite qu'un titre ou un lieu y reste.
/// Renvoie le nombre de dossiers supprimés ; ne lève jamais.
Future<int> cleanupStaleIcsFolders({
  Directory? root,
  DateTime? now,
  Duration maxAge = const Duration(hours: 1),
  Future<DateTime> Function(Directory dir)? modifiedOf,
}) async {
  var removed = 0;
  try {
    final base = root ?? Directory.systemTemp;
    if (!await base.exists()) return 0;
    final reference = now ?? systemClock();
    await for (final entry in base.list(followLinks: false)) {
      if (entry is! Directory) continue;
      final name = entry.uri.pathSegments.where((s) => s.isNotEmpty).last;
      if (!name.startsWith(icsFolderPrefix)) continue;
      try {
        final modified = modifiedOf != null
            ? await modifiedOf(entry)
            : (await entry.stat()).modified;
        if (reference.difference(modified) > maxAge) {
          await entry.delete(recursive: true);
          removed++;
        }
      } on Exception {
        continue; // un dossier illisible ne bloque pas les autres
      }
    }
  } on Exception {
    return removed;
  }
  return removed;
}

class PlatformExternalActions implements ExternalActions {
  PlatformExternalActions({
    Future<ShareResultStatus> Function(File file)? share,
    this._tempRoot,
    bool? deferCleanup,
  })  : _share = share ?? _sharePlus,
        _deferCleanup
 = deferCleanup ?? (Platform.isAndroid || Platform.isIOS);

  final Future<ShareResultStatus> Function(File file) _share;
  final Directory? _tempRoot;

  /// Mobile : le dossier est nettoyé au démarrage suivant, pas au retour du
  /// partage (le destinataire peut lire le fichier après).
  final bool _deferCleanup;

  static Future<ShareResultStatus> _sharePlus(File file) async {
    final result = await SharePlus.instance.share(
      ShareParams(
        files: [XFile(file.path, mimeType: 'text/calendar')],
        subject: 'Événement Laccord',
      ),
    );
    return result.status;
  }

  @override
  Future<bool> openWebLink(String url) async {
    final uri = safeExternalUri(url);
    if (uri == null) return false;
    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } on Exception {
      return false;
    }
  }

  @override
  Future<CalendarShareOutcome> shareCalendar({
    required String fileName,
    required String content,
  }) async {
    Directory? dir;
    try {
      // Dossier temporaire dédié, supprimé après le partage (voir
      // [cleanupStaleIcsFolders] pour le nettoyage différé sur mobile).
      dir = await (_tempRoot ?? Directory.systemTemp).createTemp(icsFolderPrefix);
      final file = File('${dir.path}${Platform.pathSeparator}${safeIcsFileName(fileName)}');
      await file.writeAsString(content, flush: true);
      final status = await _share(file);
      // Rien ne dit que le fichier est « prêt » si l'utilisateur a fermé la
      // feuille de partage. Statut indéterminé : on suppose la transmission.
      return status == ShareResultStatus.dismissed
          ? CalendarShareOutcome.cancelled
          : CalendarShareOutcome.shared;
    } on Exception {
      return CalendarShareOutcome.unavailable;
    } finally {
      if (dir != null && !_deferCleanup) {
        try {
          await dir.delete(recursive: true);
        } on Exception {
          // Rattrapé par le nettoyage du prochain démarrage.
        }
      }
    }
  }
}
