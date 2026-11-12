/// Écran d'accueil agrégé (`GET /accueil`).
library;

import 'api_enum.dart';

enum HomeStatus implements ApiEnum {
  actif('ACTIF'),
  suspendu('SUSPENDU'),
  enAttente('EN_ATTENTE'),
  refuse('REFUSE'),
  /// Statut introduit par une version plus récente de l'API : le bloc reste
  /// affiché, sans ouvrir de page.
  inconnu(unknownApiCode);

  const HomeStatus(this.api);
  @override
  final String api;
}

enum IndicatorType implements ApiEnum {
  action('ACTION'),
  nouveaute('NOUVEAUTE'),
  aucun('AUCUN');

  const IndicatorType(this.api);
  @override
  final String api;
}

enum InfoLineType implements ApiEnum {
  action('ACTION'),
  evenement('EVENEMENT'),
  aucune('AUCUNE'),
  attente('ATTENTE'),
  refus('REFUS'),
  suspension('SUSPENSION');

  const InfoLineType(this.api);
  @override
  final String api;
}

class HomeIndicator {
  const HomeIndicator({
    required this.type,
    required this.compte,
    required this.affichage,
    required this.texte,
  });

  final IndicatorType type;
  final int compte;

  /// Texte de la bulle, plafonné : « 99+ ».
  final String affichage;

  /// Équivalent texte, qui porte le nombre exact (jamais la couleur seule).
  final String texte;
}

/// Plafond visuel d'une bulle : « 99+ » au-delà de 99.
String bubbleText(int count) => count > 99 ? '99+' : '$count';

/// Priorité des actions attendues sur les nouveautés (R-230) : un groupe qui
/// a des actions n'affiche que l'indicateur d'action.
HomeIndicator buildHomeIndicator(int actions, int nouveautes) {
  if (actions > 0) {
    return HomeIndicator(
      type: IndicatorType.action,
      compte: actions,
      affichage: bubbleText(actions),
      texte: actions == 1 ? '1 action attendue' : '$actions actions attendues',
    );
  }
  if (nouveautes > 0) {
    return HomeIndicator(
      type: IndicatorType.nouveaute,
      compte: nouveautes,
      affichage: bubbleText(nouveautes),
      texte: nouveautes == 1 ? '1 nouveauté' : '$nouveautes nouveautés',
    );
  }
  return const HomeIndicator(
    type: IndicatorType.aucun,
    compte: 0,
    affichage: '',
    texte: '',
  );
}

class HomeInfoLine {
  const HomeInfoLine({required this.type, required this.texte, this.echeance});

  final InfoLineType type;
  final String texte;
  final DateTime? echeance;
}

class HomeGroup {
  const HomeGroup({
    required this.groupId,
    required this.name,
    required this.type,
    required this.role,
    required this.status,
    required this.epingle,
    required this.positionEpingle,
    required this.nouveautes,
    required this.actionsAttendues,
    required this.ligneInfo,
    required this.derniereActiviteAt,
  });

  final String groupId;
  final String name;
  final String type;
  final String role;
  final HomeStatus status;
  final bool epingle;
  final int? positionEpingle;
  final int nouveautes;
  final int actionsAttendues;
  final HomeInfoLine ligneInfo;
  final DateTime? derniereActiviteAt;

  /// Indicateur affiché, dérivé des compteurs (priorité actions, « 99+ »).
  HomeIndicator get indicateur => buildHomeIndicator(actionsAttendues, nouveautes);

  /// Le bloc ouvre la page du groupe (actif ou suspendu), jamais une demande
  /// en attente ou refusée (l'API répondrait 403).
  bool get isOpenable => status == HomeStatus.actif || status == HomeStatus.suspendu;

  /// Égalité de ce que l'utilisateur voit (hors date d'activité, invisible).
  bool sameVisibleContent(HomeGroup other) =>
      groupId == other.groupId &&
      name == other.name &&
      role == other.role &&
      status == other.status &&
      epingle == other.epingle &&
      positionEpingle == other.positionEpingle &&
      nouveautes == other.nouveautes &&
      actionsAttendues == other.actionsAttendues &&
      ligneInfo.type == other.ligneInfo.type &&
      ligneInfo.texte == other.ligneInfo.texte &&
      ligneInfo.echeance == other.ligneInfo.echeance;
}

class HomeData {
  const HomeData({required this.groups, required this.generatedAt});

  final List<HomeGroup> groups;
  final DateTime generatedAt;
}

/// Résultat de la fusion d'une mise à jour temps réel dans l'écran affiché.
class HomeMerge {
  const HomeMerge({required this.items, required this.orderChanged});

  /// Blocs affichés : ordre actuel conservé, contenu frais.
  final List<HomeGroup> items;

  /// L'ordre (ou la liste) diffère des données fraîches : à appliquer au
  /// retour sur l'écran (R-222), jamais sous le doigt de l'utilisateur.
  final bool orderChanged;
}

HomeMerge mergeHomeUpdate(List<HomeGroup> current, List<HomeGroup> fresh) {
  final freshById = {for (final g in fresh) g.groupId: g};
  // Un groupe absent des données fraîches (quitté depuis un autre appareil,
  // demande refusée puis retirée) est une SUPPRESSION : retiré tout de suite,
  // ce n'est pas un réordonnancement. Seuls les ajouts et les changements
  // d'ordre attendent le retour sur l'écran (R-222).
  final items = [
    for (final g in current)
      ?freshById[g.groupId],
  ];
  final keptIds = [for (final g in items) g.groupId];
  final freshIds = [for (final g in fresh) g.groupId];
  var same = keptIds.length == freshIds.length;
  if (same) {
    for (var i = 0; i < keptIds.length; i++) {
      if (keptIds[i] != freshIds[i]) {
        same = false;
        break;
      }
    }
  }
  return HomeMerge(items: items, orderChanged: !same);
}

/// Faut-il annoncer « liste mise à jour » ? Seulement si ce qui est visible
/// a changé.
bool hasMeaningfulHomeChange(List<HomeGroup> before, List<HomeGroup> after) {
  if (before.length != after.length) return true;
  for (var i = 0; i < before.length; i++) {
    if (!before[i].sameVisibleContent(after[i])) return true;
  }
  return false;
}
