import 'package:flutter/material.dart';

import '../../core/theme.dart';
import '../../domain/home_models.dart';
import 'home_widgets.dart';

/// Actions du menu d'un bloc de groupe (sans appui long : un bouton « ⋯ »
/// toujours visible, accessible au clavier et au lecteur d'écran).
enum GroupMenuAction {
  markRead,
  pin,
  unpin,
  moveUp,
  moveDown,
  notificationSettings,
  cancelRequest,
}

/// Texte lu pour un bloc : nom, épinglage, ligne d'information, indicateur.
String homeGroupSemanticLabel(HomeGroup g) {
  final parts = <String>[
    g.name,
    if (g.epingle) 'épinglé',
    g.ligneInfo.texte,
    if (g.indicateur.texte.isNotEmpty) g.indicateur.texte,
  ];
  return parts.join('. ');
}

/// Bloc d'un groupe sur l'accueil.
class HomeGroupTile extends StatelessWidget {
  const HomeGroupTile({
    super.key,
    required this.group,
    required this.pinnedCount,
    required this.onOpen,
    required this.onAction,
    required this.onAcknowledge,
    this.busy = false,
  });

  final HomeGroup group;

  /// Nombre de groupes épinglés (pour masquer « Descendre » sur le dernier).
  final int pinnedCount;
  final VoidCallback onOpen;
  final void Function(GroupMenuAction action) onAction;
  final VoidCallback onAcknowledge;
  final bool busy;

  bool get _canMoveUp => group.epingle && (group.positionEpingle ?? 0) > 0;
  bool get _canMoveDown =>
      group.epingle && (group.positionEpingle ?? 0) < pinnedCount - 1;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final openable = group.isOpenable;
    final main = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: kMinTarget + 16),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Row(
          children: [
            GroupAvatar(
              groupId: group.groupId,
              name: group.name,
              muted: !openable,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    group.name,
                    style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                  ),
                  if (group.epingle)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.push_pin, size: 14, color: theme.colorScheme.onSurfaceVariant),
                          const SizedBox(width: 4),
                          Flexible(
                            child: Text(
                              'Épinglé',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  const SizedBox(height: 2),
                  Text(
                    group.ligneInfo.texte,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                      fontWeight: group.ligneInfo.type == InfoLineType.action
                          ? FontWeight.w600
                          : FontWeight.w400,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            IndicatorBubble(indicator: group.indicateur),
            if (openable) const Icon(Icons.chevron_right),
          ],
        ),
      ),
    );

    final body = Semantics(
      button: openable,
      enabled: openable,
      label: homeGroupSemanticLabel(group),
      excludeSemantics: true,
      onTap: openable ? onOpen : null,
      child: openable ? InkWell(onTap: onOpen, child: main) : main,
    );

    if (group.status == HomeStatus.refuse) {
      // Le bouton est sous le bloc (et non à sa droite) : à 200 % de taille de
      // police, un libellé long ne doit pas écraser le texte du bloc.
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          body,
          Padding(
            padding: const EdgeInsets.only(left: 72, right: 8, bottom: 4),
            child: TextButton(
              onPressed: busy ? null : onAcknowledge,
              child: Semantics(
                label: "J'ai compris (retirer « ${group.name} » de la liste)",
                excludeSemantics: true,
                child: const Text("J'ai compris"),
              ),
            ),
          ),
        ],
      );
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(child: body),
        _trailing(context),
      ],
    );
  }

  Widget _trailing(BuildContext context) {
    switch (group.status) {
      case HomeStatus.refuse:
        return const SizedBox.shrink(); // géré sous le bloc
      case HomeStatus.inconnu:
        return const SizedBox(width: 8); // statut inconnu : aucune action proposée
      case HomeStatus.suspendu:
        // Un membre suspendu ne peut ni marquer lu, ni épingler, ni régler ses
        // notifications (l'API répondrait 403) : aucun menu.
        return const SizedBox(width: 8);
      case HomeStatus.enAttente:
        return _menu(
          const [
            _MenuEntry(GroupMenuAction.cancelRequest, "Annuler ma demande d'adhésion"),
          ],
        );
      case HomeStatus.actif:
        return _menu([
          _MenuEntry(
            GroupMenuAction.markRead,
            group.nouveautes == 0
                ? (group.actionsAttendues > 0
                    ? 'Marquer comme lu (les actions restent affichées jusqu\'à ce qu\'elles soient faites)'
                    : 'Marquer comme lu (aucune nouveauté à effacer)')
                : (group.actionsAttendues > 0
                    ? 'Marquer comme lu (les actions restent affichées)'
                    : 'Marquer comme lu'),
            enabled: group.nouveautes > 0,
          ),
          if (group.epingle)
            const _MenuEntry(GroupMenuAction.unpin, 'Désépingler')
          else
            const _MenuEntry(GroupMenuAction.pin, 'Épingler en haut'),
          if (_canMoveUp) const _MenuEntry(GroupMenuAction.moveUp, 'Monter'),
          if (_canMoveDown) const _MenuEntry(GroupMenuAction.moveDown, 'Descendre'),
          const _MenuEntry(
            GroupMenuAction.notificationSettings,
            'Paramètres de notification',
          ),
        ]);
    }
  }

  Widget _menu(List<_MenuEntry> entries) {
    return PopupMenuButton<GroupMenuAction>(
      tooltip: 'Actions pour ${group.name}',
      enabled: !busy,
      icon: const Icon(Icons.more_vert),
      constraints: const BoxConstraints(minWidth: 240, maxWidth: 360),
      onSelected: onAction,
      itemBuilder: (context) => [
        for (final e in entries)
          PopupMenuItem<GroupMenuAction>(
            value: e.action,
            enabled: e.enabled,
            height: kMinTarget,
            child: Text(e.label),
          ),
      ],
    );
  }
}

class _MenuEntry {
  const _MenuEntry(this.action, this.label, {this.enabled = true});

  final GroupMenuAction action;
  final String label;
  final bool enabled;
}
