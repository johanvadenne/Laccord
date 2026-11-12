/// Annonces d'un groupe (côté membre : consulter, confirmer la lecture).
library;

import 'api_enum.dart';
import 'paris_dates.dart';

enum AnnouncementLevel implements ApiEnum {
  information('INFORMATION', 'Annonce', 'Information'),
  important('IMPORTANT', 'Annonce importante', 'Important'),
  urgent('URGENT', 'Annonce urgente', 'Urgent');

  const AnnouncementLevel(this.api, this.announce, this.label);
  @override
  final String api;

  /// « Annonce urgente » : dit en premier, devant le titre.
  final String announce;

  /// Libellé court du badge visuel.
  final String label;
}

enum AnnouncementStatus implements ApiEnum {
  programmee('PROGRAMMEE', 'Programmée'),
  enCours('EN_COURS', 'En cours'),
  archivee('ARCHIVEE', 'Archivée'),
  retiree('RETIREE', 'Retirée');

  const AnnouncementStatus(this.api, this.label);
  @override
  final String api;
  final String label;
}

class Announcement {
  const Announcement({
    required this.id,
    required this.groupId,
    required this.projectId,
    required this.projectName,
    required this.auteurNom,
    required this.titre,
    required this.texte,
    required this.niveau,
    required this.statut,
    required this.epingleeAt,
    required this.publishAt,
    required this.endsAt,
    required this.readConfirmationRequired,
    required this.confirmeParMoi,
    this.isAuthor = false,
  });

  final String id;
  final String groupId;
  final String? projectId;
  final String? projectName;
  final String? auteurNom;
  final String titre;
  final String texte;
  final AnnouncementLevel niveau;
  final AnnouncementStatus statut;
  final DateTime? epingleeAt;
  final DateTime publishAt;
  final DateTime? endsAt;
  final bool readConfirmationRequired;
  final bool confirmeParMoi;

  /// Renseigné par le détail seulement.
  final bool isAuthor;

  /// « Annonce urgente : Coupure d'eau » : le niveau d'abord.
  String get announcedTitle => announceTitle(niveau, titre);

  /// La confirmation « J'ai lu » est attendue de ce membre.
  bool get needsConfirmation =>
      readConfirmationRequired && !isAuthor && statut == AnnouncementStatus.enCours;

  /// À confirmer (liste) : demandée, pas encore faite, annonce en cours.
  bool get toConfirm =>
      readConfirmationRequired && !confirmeParMoi && statut == AnnouncementStatus.enCours;

  Announcement copyWith({bool? confirmeParMoi}) => Announcement(
        id: id,
        groupId: groupId,
        projectId: projectId,
        projectName: projectName,
        auteurNom: auteurNom,
        titre: titre,
        texte: texte,
        niveau: niveau,
        statut: statut,
        epingleeAt: epingleeAt,
        publishAt: publishAt,
        endsAt: endsAt,
        readConfirmationRequired: readConfirmationRequired,
        confirmeParMoi: confirmeParMoi ?? this.confirmeParMoi,
        isAuthor: isAuthor,
      );
}

String announceTitle(AnnouncementLevel level, String titre) =>
    '${level.announce} : $titre';

/// Ligne de dates d'une annonce selon son statut.
String announcementValidityLabel(Announcement a) {
  switch (a.statut) {
    case AnnouncementStatus.programmee:
      return 'Programmée pour le ${formatDateTimeFr(a.publishAt)}';
    case AnnouncementStatus.retiree:
      return 'Retirée';
    case AnnouncementStatus.archivee:
      return a.endsAt == null
          ? 'Archivée'
          : 'Archivée depuis le ${formatDayWithYear(a.endsAt!)}';
    case AnnouncementStatus.enCours:
      return a.endsAt == null
          ? 'Sans date de fin'
          : "Jusqu'au ${formatDayWithYear(a.endsAt!)}";
  }
}

/// Page de résultats d'une liste paginée.
class PagedResult<T> {
  const PagedResult({
    required this.items,
    required this.total,
    required this.limit,
    required this.offset,
  });

  final List<T> items;
  final int total;
  final int limit;
  final int offset;

  bool get hasMore => offset + items.length < total;
}

/// Résultat de « J'ai lu ».
class ReadConfirmation {
  const ReadConfirmation({required this.alreadyConfirmed});

  final bool alreadyConfirmed;
}

/// Sections visibles d'un simple membre (les annonces programmées et retirées
/// ne sont visibles que de leur auteur et des administrateurs).
enum AnnouncementSection implements ApiEnum {
  enCours('EN_COURS', 'En cours'),
  archivees('ARCHIVEES', 'Archives');

  const AnnouncementSection(this.api, this.label);
  @override
  final String api;
  final String label;
}
