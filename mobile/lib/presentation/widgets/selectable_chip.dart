import 'package:flutter/material.dart';

import '../../core/theme.dart';

/// Puce de sélection (section, onglet) : cible d'au moins 48 dp de haut, état
/// « sélectionné » dit par la sémantique ET montré par une coche et une
/// bordure épaisse (jamais la couleur seule).
class SelectableChip extends StatelessWidget {
  const SelectableChip({
    super.key,
    required this.label,
    required this.selected,
    required this.onSelected,
    this.semanticLabel,
  });

  final String label;
  final bool selected;

  /// `null` : action indisponible (désactivée, annoncée comme telle).
  final VoidCallback? onSelected;

  /// Libellé lu par le lecteur d'écran, si différent du texte affiché.
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final enabled = onSelected != null;
    return Semantics(
      button: true,
      enabled: enabled,
      selected: selected,
      label: semanticLabel ?? label,
      excludeSemantics: true,
      onTap: onSelected,
      child: InkWell(
        onTap: onSelected,
        borderRadius: BorderRadius.circular(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            minHeight: kMinTarget,
            minWidth: kMinTarget,
          ),
          child: Opacity(
            opacity: enabled ? 1 : 0.6,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: selected ? scheme.primaryContainer : null,
                border: Border.all(
                  color: selected ? scheme.primary : scheme.outline,
                  width: selected ? 2.5 : 1.5,
                ),
                borderRadius: BorderRadius.circular(24),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (selected) ...[
                    Icon(Icons.check, size: 18, color: scheme.primary),
                    const SizedBox(width: 6),
                  ],
                  Flexible(
                    child: Text(
                      label,
                      style: theme.textTheme.labelLarge?.copyWith(
                        fontWeight: selected
                            ? FontWeight.w700
                            : FontWeight.w500,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
