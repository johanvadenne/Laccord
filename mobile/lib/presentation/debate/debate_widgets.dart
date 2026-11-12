/// Briques d'interface communes aux écrans du débat (tranche 16).
library;

import 'package:flutter/material.dart';

import '../../core/theme.dart';
import '../../domain/failure.dart';
import '../widgets/wrapping_button.dart';

/// Titre de section (en-tête sémantique, lu dans l'ordre du document).
class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.top = 24});

  final String text;
  final double top;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(top: top, bottom: 8),
      child: Semantics(
        header: true,
        child: Text(
          text,
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
        ),
      ),
    );
  }
}

/// Texte d'aide ou d'état, annoncé poliment quand il change si [live].
class HintText extends StatelessWidget {
  const HintText(this.text, {super.key, this.live = false});

  final String text;
  final bool live;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final child = Text(
      text,
      style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
    );
    return live ? Semantics(liveRegion: true, container: true, child: child) : child;
  }
}

/// Encadré d'information : icône + texte (jamais la couleur seule).
class NoticeBox extends StatelessWidget {
  const NoticeBox({
    super.key,
    required this.text,
    this.icon = Icons.info_outline,
    this.error = false,
    this.live = false,
    this.title,
    this.action,
  });

  final String text;
  final String? title;
  final IconData icon;
  final bool error;
  final bool live;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = error ? theme.colorScheme.error : theme.colorScheme.primary;
    final body = Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      margin: const EdgeInsets.symmetric(vertical: 6),
      decoration: BoxDecoration(
        border: Border.all(color: color, width: 1.5),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(child: Icon(icon, color: color)),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (title != null)
                  Text(title!, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                Text(text),
                if (action != null) ...[const SizedBox(height: 8), action!],
              ],
            ),
          ),
        ],
      ),
    );
    return live ? Semantics(liveRegion: true, container: true, child: body) : body;
  }
}

/// Message d'échec d'une action, annoncé sans déplacer le focus.
class ActionError extends StatelessWidget {
  const ActionError(this.failure, {super.key, this.message});

  final AppFailure failure;
  final String? message;

  @override
  Widget build(BuildContext context) {
    final text = message ?? debateFailureText(failure);
    return NoticeBox(text: text, icon: Icons.error_outline, error: true, live: true);
  }
}

/// Texte d'un échec d'écriture : le message de l'API quand elle explique
/// (étape terminée, auteur seul, restriction…), sinon le message typé.
String debateFailureText(AppFailure failure) => switch (failure) {
      ForbiddenFailure() => failure.writeMessage,
      _ => failure.userMessage,
    };

/// Bouton d'action de la page, texte qui passe à la ligne, cible >= 48 dp.
class ActionButton extends StatelessWidget {
  const ActionButton({
    super.key,
    required this.label,
    required this.icon,
    required this.onPressed,
    this.filled = false,
    this.semanticLabel,
  });

  final String label;
  final IconData icon;
  final VoidCallback? onPressed;
  final bool filled;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final text = Text(label);
    final button = filled
        ? WrappingButton.filled(onPressed: onPressed, icon: Icon(icon), label: text)
        : WrappingButton.outlined(onPressed: onPressed, icon: Icon(icon), label: text);
    return semanticLabel == null ? button : Semantics(label: semanticLabel, button: true, excludeSemantics: true, onTap: onPressed, child: button);
  }
}

/// Séparateur de bloc.
const SizedBox gap8 = SizedBox(height: 8);
const SizedBox gap16 = SizedBox(height: 16);

/// Marge de cible minimale pour des liens de texte.
class LinkRow extends StatelessWidget {
  const LinkRow({super.key, required this.label, required this.onTap, this.icon = Icons.chevron_right});

  final String label;
  final VoidCallback onTap;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      link: true,
      button: true,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: kMinTarget),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.primary,
                    decoration: TextDecoration.underline,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Icon(icon),
            ],
          ),
        ),
      ),
    );
  }
}

/// Case à cocher avec libellé : une seule cible (>= 48 dp) dont la
/// sémantique porte le libellé et l'état « coché ».
class LabeledCheckbox extends StatelessWidget {
  const LabeledCheckbox({
    super.key,
    required this.value,
    required this.label,
    required this.onChanged,
  });

  final bool value;
  final String label;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      checked: value,
      label: label,
      excludeSemantics: true,
      onTap: () => onChanged(!value),
      child: InkWell(
        onTap: () => onChanged(!value),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: kMinTarget),
          child: Row(
            children: [
              ExcludeSemantics(
                child: Checkbox(value: value, onChanged: (v) => onChanged(v ?? false)),
              ),
              Expanded(child: Text(label)),
            ],
          ),
        ),
      ),
    );
  }
}
