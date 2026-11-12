import 'package:flutter/material.dart';

import '../../core/theme.dart';
import '../../domain/group_style.dart';
import '../../domain/home_models.dart';

/// Pastille d'initiale d'un groupe (décorative : le nom est dit ailleurs).
class GroupAvatar extends StatelessWidget {
  const GroupAvatar({super.key, required this.groupId, required this.name, this.muted = false});

  final String groupId;
  final String name;
  final bool muted;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final background = muted
        ? theme.colorScheme.outlineVariant
        : Color(groupColorValue(groupId));
    return ExcludeSemantics(
      child: Container(
        width: 44,
        height: 44,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: background, shape: BoxShape.circle),
        child: Text(
          groupInitial(name),
          // Texte de taille fixe : l'initiale reste dans la pastille à 200 %.
          textScaler: TextScaler.noScaling,
          style: TextStyle(
            color: muted ? theme.colorScheme.onSurface : Colors.white,
            fontSize: 20,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
    );
  }
}

/// Couleurs de l'indicateur de l'accueil, par thème (texte >= 4,5:1 sur le
/// fond de la bulle, bulle >= 3:1 sur la surface).
({Color background, Color foreground}) indicatorColors(
  IndicatorType type,
  Brightness brightness,
) {
  final dark = brightness == Brightness.dark;
  if (type == IndicatorType.action) {
    return dark
        ? (background: LaccordColors.darkAction, foreground: LaccordColors.darkBackground)
        : (background: LaccordColors.action, foreground: Colors.white);
  }
  return dark
      ? (background: LaccordColors.darkNovelty, foreground: LaccordColors.darkBackground)
      : (background: LaccordColors.novelty, foreground: Colors.white);
}

/// Indicateur d'un bloc : deux formes distinctes (jamais la couleur seule).
/// Action attendue : pastille « ! » + nombre. Nouveauté : bulle ronde.
class IndicatorBubble extends StatelessWidget {
  const IndicatorBubble({super.key, required this.indicator});

  final HomeIndicator indicator;

  @override
  Widget build(BuildContext context) {
    if (indicator.type == IndicatorType.aucun) return const SizedBox.shrink();
    final colors = indicatorColors(indicator.type, Theme.of(context).brightness);
    final isAction = indicator.type == IndicatorType.action;
    // Le texte accessible est porté par le bloc entier ; la bulle seule est
    // masquée aux lecteurs d'écran pour ne pas répéter l'information.
    return ExcludeSemantics(
      child: Container(
        constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
        padding: const EdgeInsets.symmetric(horizontal: 8),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: colors.background,
          borderRadius: isAction
              ? const BorderRadius.only(
                  topLeft: Radius.circular(16),
                  topRight: Radius.circular(16),
                  bottomRight: Radius.circular(16),
                  bottomLeft: Radius.circular(4),
                )
              : BorderRadius.circular(16),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (isAction)
              Text(
                '! ',
                style: TextStyle(
                  color: colors.foreground,
                  fontWeight: FontWeight.w900,
                  fontSize: 15,
                ),
              ),
            Text(
              indicator.affichage,
              style: TextStyle(
                color: colors.foreground,
                fontWeight: FontWeight.w700,
                fontSize: 14,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Squelette de chargement de l'accueil.
class HomeSkeleton extends StatelessWidget {
  const HomeSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    final color = Theme.of(context).colorScheme.outlineVariant;
    return Semantics(
      container: true,
      liveRegion: true,
      label: 'Chargement des groupes',
      child: ExcludeSemantics(
        child: ListView.builder(
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          itemCount: 4,
          itemBuilder: (context, i) => Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(color: color, shape: BoxShape.circle),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(height: 16, width: 140, color: color),
                      const SizedBox(height: 8),
                      Container(height: 12, color: color),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
