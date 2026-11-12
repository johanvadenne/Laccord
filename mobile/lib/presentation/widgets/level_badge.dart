import 'package:flutter/material.dart';

import '../../domain/announcement_models.dart';

/// Couleurs d'un niveau d'annonce (fond, texte, bordure) : texte >= 4,5:1 sur
/// le fond, bordure >= 3:1 sur la surface (vérifié par `test/contrast_test.dart`).
/// Elles ne portent jamais le sens seules : le niveau est aussi un mot et une
/// icône.
class LevelPalette {
  const LevelPalette(this.background, this.foreground, this.border);

  final Color background;
  final Color foreground;
  final Color border;
}

LevelPalette levelPalette(AnnouncementLevel level, Brightness brightness) {
  final dark = brightness == Brightness.dark;
  switch (level) {
    case AnnouncementLevel.information:
      return dark
          ? const LevelPalette(Color(0xFF1A2635), Color(0xFFC7DAF2), Color(0xFF7FA3CC))
          : const LevelPalette(Color(0xFFEAF0F6), Color(0xFF1F3A5F), Color(0xFF5C7C9E));
    case AnnouncementLevel.important:
      return dark
          ? const LevelPalette(Color(0xFF33260F), Color(0xFFF8D9A6), Color(0xFFD69A3B))
          : const LevelPalette(Color(0xFFFDF0DC), Color(0xFF6B2A0C), Color(0xFFA8650F));
    case AnnouncementLevel.urgent:
      return dark
          ? const LevelPalette(Color(0xFF3A1A1A), Color(0xFFF9C6C2), Color(0xFFE57373))
          : const LevelPalette(Color(0xFFFBE4E2), Color(0xFF7A1818), Color(0xFF8A2D2D));
  }
}

IconData levelIcon(AnnouncementLevel level) => switch (level) {
      AnnouncementLevel.information => Icons.campaign_outlined,
      AnnouncementLevel.important => Icons.warning_amber_rounded,
      AnnouncementLevel.urgent => Icons.error_outline,
    };

/// Badge visuel du niveau : icône + mot. Masqué aux lecteurs d'écran quand
/// le titre annonce déjà le niveau (« Annonce urgente : … »).
class LevelBadge extends StatelessWidget {
  const LevelBadge({super.key, required this.level, this.hiddenFromSemantics = true});

  final AnnouncementLevel level;
  final bool hiddenFromSemantics;

  @override
  Widget build(BuildContext context) {
    final p = levelPalette(level, Theme.of(context).brightness);
    final badge = Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: p.background,
        border: Border.all(color: p.border, width: 1.5),
        borderRadius: BorderRadius.circular(4),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(levelIcon(level), size: 16, color: p.foreground),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              level.label,
              style: TextStyle(
                color: p.foreground,
                fontWeight: FontWeight.w700,
                fontSize: 13,
              ),
            ),
          ),
        ],
      ),
    );
    return hiddenFromSemantics ? ExcludeSemantics(child: badge) : badge;
  }
}

/// Étiquette textuelle (statut, épinglée, à confirmer).
class TagChip extends StatelessWidget {
  const TagChip({super.key, required this.label, this.icon});

  final String label;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        border: Border.all(color: theme.colorScheme.outline),
        borderRadius: BorderRadius.circular(4),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 14, color: theme.colorScheme.onSurface),
            const SizedBox(width: 4),
          ],
          Flexible(
            child: Text(
              label,
              style: theme.textTheme.labelMedium?.copyWith(
                color: theme.colorScheme.onSurface,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
