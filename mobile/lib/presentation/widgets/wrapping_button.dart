import 'package:flutter/material.dart';

import '../../core/theme.dart';

/// Bouton avec icône dont le libellé peut passer à la ligne : à 200 % de
/// taille de police, un libellé long ne déborde jamais du bouton ni de
/// l'écran. Cible >= 48 dp.
class WrappingButton extends StatelessWidget {
  const WrappingButton.filled({
    super.key,
    required this.onPressed,
    required this.icon,
    required this.label,
  }) : _kind = _Kind.filled;

  const WrappingButton.outlined({
    super.key,
    required this.onPressed,
    required this.icon,
    required this.label,
  }) : _kind = _Kind.outlined;

  const WrappingButton.text({
    super.key,
    required this.onPressed,
    required this.icon,
    required this.label,
  }) : _kind = _Kind.text;

  final VoidCallback? onPressed;
  final Widget icon;
  final Widget label;
  final _Kind _kind;

  @override
  Widget build(BuildContext context) {
    final child = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        icon,
        const SizedBox(width: 8),
        Flexible(child: label),
      ],
    );
    final button = switch (_kind) {
      _Kind.filled => FilledButton(onPressed: onPressed, child: child),
      _Kind.outlined => OutlinedButton(onPressed: onPressed, child: child),
      _Kind.text => TextButton(onPressed: onPressed, child: child),
    };
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: kMinTarget),
      child: button,
    );
  }
}

enum _Kind { filled, outlined, text }
