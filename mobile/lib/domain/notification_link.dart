/// Destination interne d'une notification, après validation de `lienUrl`.
sealed class NotificationTarget {
  const NotificationTarget();

  /// Route interne de l'application correspondant à la destination.
  String get location;
}

/// Accueil (ex. demande d'adhésion refusée : `/`).
final class HomeTarget extends NotificationTarget {
  const HomeTarget();

  @override
  String get location => '/';
}

/// Sections d'un sujet atteignables par un lien de notification.
enum SujetSection { compteRendu, voteFinal, realisation }

final class SujetTarget extends NotificationTarget {
  const SujetTarget(this.sujetId, {this.argumentId, this.section});

  final String sujetId;

  /// Raison d'être visée par l'ancre argument-ID.
  final String? argumentId;
  final SujetSection? section;

  @override
  String get location {
    final base = '/sujets/$sujetId';
    return switch (section) {
      SujetSection.compteRendu => '$base/compte-rendu',
      SujetSection.voteFinal => '$base/vote-final',
      SujetSection.realisation => '$base?section=realisation',
      null => argumentId == null ? base : '$base?argument=$argumentId',
    };
  }
}

/// Page du groupe, éventuellement sur l'onglet Participants (demandes
/// d'adhésion).
final class GroupTarget extends NotificationTarget {
  const GroupTarget(this.groupId, {this.participants = false});

  final String groupId;
  final bool participants;

  @override
  String get location =>
      participants ? '/groupes/$groupId?onglet=participants' : '/groupes/$groupId';
}

final class AnnouncementTarget extends NotificationTarget {
  const AnnouncementTarget(this.groupId, this.announcementId);

  final String groupId;
  final String announcementId;

  @override
  String get location => '/groupes/$groupId/annonces/$announcementId';
}

final class EventTarget extends NotificationTarget {
  const EventTarget(this.groupId, this.eventId);

  final String groupId;
  final String eventId;

  @override
  String get location => '/groupes/$groupId/evenements/$eventId';
}

final class PollTarget extends NotificationTarget {
  const PollTarget(this.groupId, this.pollId);

  final String groupId;
  final String pollId;

  @override
  String get location => '/groupes/$groupId/sondages/$pollId';
}

/// Repli : le centre de notifications.
final class NotificationCenterTarget extends NotificationTarget {
  const NotificationCenterTarget();

  @override
  String get location => '/notifications';
}

final RegExp _safeId = RegExp(r'^[A-Za-z0-9_-]{1,64}$');

/// Sous-pages d'un sujet que l'application affiche sur la page du sujet.
const Set<String> _sujetSubPages = {'compte-rendu', 'vote-final', 'realisation'};

/// Interprète `lienUrl` sans jamais faire confiance à sa forme.
///
/// Formes réellement produites par l'API (relevées dans `api/src`) :
/// `/`, `/groupes/<g>`, `/groupes/<g>/membres`, `/groupes/<g>/annonces/<id>`,
/// `/groupes/<g>/evenements/<id>[/invites]`, `/groupes/<g>/sondages/<id>[/invites]`,
/// `/groupes/<g>/sanctions`, `/sujets/<id>[#argument-…|/compte-rendu|/vote-final|/realisation]`
/// et `/taches/<id>`. Seules les formes connues et affichables sont suivies ;
/// tout le reste (hôte externe, schéma étranger, `//hôte`, antislash,
/// identifiant douteux, route inconnue, forme non gérée) renvoie au centre de
/// notifications. Aucune redirection externe n'est jamais produite.
NotificationTarget parseLienUrl(String? lienUrl) {
  const fallback = NotificationCenterTarget();
  if (lienUrl == null) return fallback;
  final raw = lienUrl; // aucune tolérance : ni trim, ni espace insécable
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.contains(r'\')) {
    return fallback;
  }
  if (raw.codeUnits.any((c) => c < 0x20 || c == 0x7f)) return fallback;
  // Chemin lu à la main : `Uri` normaliserait `..` (traversée) et décoderait
  // les `%2F`. Ancre et paramètres sont ignorés, tout encodage est refusé.
  var path = raw;
  String? anchor;
  final hash = path.indexOf('#');
  if (hash >= 0) {
    anchor = path.substring(hash + 1);
    path = path.substring(0, hash);
  }
  final query = path.indexOf('?');
  if (query >= 0) path = path.substring(0, query);
  if (path.contains('%')) return fallback;
  final segments = path.substring(1).split('/');
  // Un slash final est toléré, pas un segment vide au milieu du chemin.
  if (segments.isNotEmpty && segments.last.isEmpty) segments.removeLast();
  if (segments.any((s) => s.isEmpty)) return fallback;
  if (segments.isEmpty) return const HomeTarget();

  switch (segments[0]) {
    case 'sujets':
      if (segments.length < 2 || !_safeId.hasMatch(segments[1])) return fallback;
      if (segments.length == 2) {
        final prefix = 'argument-';
        if (anchor != null && anchor.startsWith(prefix)) {
          final id = anchor.substring(prefix.length);
          if (_safeId.hasMatch(id)) return SujetTarget(segments[1], argumentId: id);
        }
        return SujetTarget(segments[1]);
      }
      if (segments.length == 3 && _sujetSubPages.contains(segments[2])) {
        final section = switch (segments[2]) {
          'compte-rendu' => SujetSection.compteRendu,
          'vote-final' => SujetSection.voteFinal,
          _ => SujetSection.realisation,
        };
        return SujetTarget(segments[1], section: section);
      }
      return fallback;
    case 'groupes':
      if (segments.length < 2 || !_safeId.hasMatch(segments[1])) return fallback;
      final groupId = segments[1];
      if (segments.length == 2) return GroupTarget(groupId);
      final section = segments[2];
      if (segments.length == 3 && (section == 'membres' || section == 'demandes')) {
        return GroupTarget(groupId, participants: true);
      }
      if (segments.length < 4 || !_safeId.hasMatch(segments[3])) return fallback;
      final id = segments[3];
      // `/…/<id>/invites` : réponse d'un invité extérieur, on ouvre l'élément.
      final extra = segments.length == 4 ||
          (segments.length == 5 && segments[4] == 'invites' && section != 'annonces');
      if (!extra) return fallback;
      switch (section) {
        case 'annonces':
          return AnnouncementTarget(groupId, id);
        case 'evenements':
          return EventTarget(groupId, id);
        case 'sondages':
          return PollTarget(groupId, id);
        default:
          return fallback;
      }
    default:
      return fallback;
  }
}
