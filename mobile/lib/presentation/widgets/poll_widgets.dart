import 'package:flutter/material.dart';

import '../../core/theme.dart';
import '../../domain/failure.dart';
import '../../domain/paris_dates.dart';
import '../../domain/poll_models.dart';
import 'level_badge.dart' show TagChip;
import 'wrapping_button.dart';

/// Choix d'une réponse (unique : bouton radio ; multiple : case à cocher).
/// L'état « sélectionné » est dit par la sémantique ET montré par une icône,
/// jamais par la couleur seule.
class PollChoiceTile extends StatelessWidget {
  const PollChoiceTile({
    super.key,
    required this.text,
    required this.selected,
    required this.multiple,
    required this.onTap,
  });

  final String text;
  final bool selected;
  final bool multiple;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final icon = multiple
        ? (selected ? Icons.check_box : Icons.check_box_outline_blank)
        : (selected ? Icons.radio_button_checked : Icons.radio_button_unchecked);
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Semantics(
        inMutuallyExclusiveGroup: !multiple,
        checked: selected,
        label: text,
        excludeSemantics: true,
        onTap: onTap,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(6),
          child: Container(
            constraints: const BoxConstraints(minHeight: kMinTarget),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              border: Border.all(
                color: selected ? theme.colorScheme.primary : theme.colorScheme.outline,
                width: selected ? 2.5 : 1.5,
              ),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Row(
              children: [
                Icon(icon, color: selected ? theme.colorScheme.primary : null),
                const SizedBox(width: 12),
                Expanded(child: Text(text, style: theme.textTheme.bodyLarge)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Une date d'un sondage de dates : trois réponses (Oui / Si besoin / Non),
/// chaque cellule annoncée en toutes lettres (« mardi 14 octobre : Oui,
/// sélectionné »).
class PollDateRow extends StatelessWidget {
  const PollDateRow({
    super.key,
    required this.option,
    required this.reference,
    required this.value,
    required this.onChanged,
  });

  final PollOption option;
  final DateTime reference;
  final AnswerValue? value;
  final ValueChanged<AnswerValue> onChanged;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          border: Border.all(color: theme.colorScheme.outline),
          borderRadius: BorderRadius.circular(6),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              option.text(reference: reference),
              style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final v in AnswerValue.values) _cell(context, v),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _cell(BuildContext context, AnswerValue v) {
    final selected = value == v;
    final label = pollCellLabel(option, v, reference: reference);
    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      label: selected ? '$label, sélectionné' : label,
      excludeSemantics: true,
      onTap: () => onChanged(v),
      child: selected
          ? WrappingButton.filled(
              onPressed: () => onChanged(v),
              icon: const Icon(Icons.check),
              label: Text(v.label),
            )
          : OutlinedButton(
              onPressed: () => onChanged(v),
              child: Text(v.label),
            ),
    );
  }
}

/// Résultats d'un sondage : phrase d'abord, puis barres AVEC valeurs
/// textuelles. Quand ils ne sont pas visibles, aucun nombre n'est affiché.
class PollResultsSection extends StatelessWidget {
  const PollResultsSection({
    super.key,
    required this.poll,
    required this.results,
    required this.failure,
    required this.loading,
    required this.now,
    required this.onRetry,
  });

  final Poll poll;
  final PollResults? results;
  final AppFailure? failure;
  final bool loading;
  final DateTime now;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final r = results;
    final children = <Widget>[
      Semantics(
        header: true,
        child: Text('Résultats', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
      ),
      const SizedBox(height: 8),
    ];
    if (failure != null) {
      children
        ..add(
          Semantics(
            liveRegion: true,
            child: Text(failure!.userMessage),
          ),
        )
        ..add(const SizedBox(height: 8))
        ..add(
          WrappingButton.outlined(
            onPressed: onRetry,
            icon: const Icon(Icons.refresh),
            label: const Text('Réessayer'),
          ),
        );
    } else if (r == null) {
      children.add(
        Semantics(
          liveRegion: true,
          child: Text(loading ? 'Chargement des résultats…' : 'Résultats indisponibles.'),
        ),
      );
    } else if (!_showResults(r)) {
      final reason = r.raison ?? HiddenReason.aLaFin;
      children.add(
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.lock_outline, size: 20),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                pollHiddenReasonText(
                  // Un sondage anonyme en cours : jamais de résultat, quoi
                  // que réponde le serveur.
                  poll.anonyme && poll.statut == PollStatus.enCours && r.visible
                      ? HiddenReason.aLaFin
                      : reason,
                  r.seuilAnonymeMin,
                ),
              ),
            ),
          ],
        ),
      );
      if (r.participantCount != null && !(poll.anonyme && poll.statut == PollStatus.enCours)) {
        children
          ..add(const SizedBox(height: 6))
          ..add(Text(pollAnswerTotalText(r.participantCount!)));
      }
    } else {
      children.addAll(_visible(theme, r.view!));
    }
    children
      ..add(const SizedBox(height: 12))
      ..add(
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.lock_outline, size: 18),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                poll.anonyme
                    ? 'Ce sondage est anonyme : les autres membres et les administrateurs ne voient pas qui a répondu quoi, et les résultats n\'apparaissent qu\'à la fin pour qu\'on ne puisse pas le deviner.'
                    : 'Ce sondage est nominatif : les administrateurs et modérateurs voient qui a répondu quoi. Les autres membres ne voient que les résultats d\'ensemble.',
                style: theme.textTheme.bodySmall,
              ),
            ),
          ],
        ),
      );
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: children);
  }

  /// Résultats affichables : visibles pour le serveur, avec un contenu, et
  /// jamais pour un sondage anonyme encore en cours.
  bool _showResults(PollResults r) =>
      r.visible && r.view != null && !(poll.anonyme && poll.statut == PollStatus.enCours);

  String _label(String optionId) => poll.optionById(optionId)?.text(reference: now) ?? 'Réponse';

  List<Widget> _visible(ThemeData theme, PollResultsView view) {
    final widgets = <Widget>[
      Semantics(
        liveRegion: true,
        child: Text(pollAnswerTotalText(view.repondants), style: theme.textTheme.bodyLarge),
      ),
    ];
    if (poll.format == PollFormat.dates) {
      final best = pollBestDateText([for (final id in view.meilleuresOptions) _label(id)]);
      if (best != null) {
        widgets
          ..add(const SizedBox(height: 6))
          ..add(
            Row(
              children: [
                const Icon(Icons.check_circle_outline, size: 18),
                const SizedBox(width: 6),
                Expanded(child: Text(best, style: const TextStyle(fontWeight: FontWeight.w700))),
              ],
            ),
          );
      }
      for (final o in view.options) {
        widgets.add(_dateResult(theme, o, view));
      }
      widgets
        ..add(const SizedBox(height: 6))
        ..add(
          Text(
            'Meilleure date : celle qui a le plus de « Oui », puis le plus de « Si besoin ».',
            style: theme.textTheme.bodySmall,
          ),
        );
    } else {
      if (poll.multiple) {
        widgets
          ..add(const SizedBox(height: 6))
          ..add(
            Text(
              'Chacun pouvait choisir plusieurs réponses : le total des pourcentages peut dépasser 100 %.',
              style: theme.textTheme.bodySmall,
            ),
          );
      }
      final leaders = view.enTete.toSet();
      for (final o in view.options) {
        widgets.add(_bar(theme, o, leaders.contains(o.optionId)));
      }
    }
    return widgets;
  }

  Widget _bar(ThemeData theme, PollOptionResult o, bool leader) {
    final text = pollBarText(_label(o.optionId), o.nombre, o.pourcentage);
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Semantics(
        container: true,
        label: leader ? '$text. En tête' : text,
        excludeSemantics: true,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(_label(o.optionId), style: theme.textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w700)),
            Wrap(
              spacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text('${pluralFr(o.nombre, 'personne', 'personnes')}, ${o.pourcentage} %'),
                if (leader) const TagChip(label: 'En tête'),
              ],
            ),
            const SizedBox(height: 4),
            _track(theme, o.pourcentage / 100),
          ],
        ),
      ),
    );
  }

  Widget _dateResult(ThemeData theme, PollOptionResult o, PollResultsView view) {
    final label = _label(o.optionId);
    final summary = '$label : Oui ${o.nombre} (${o.pourcentage} %), '
        'Si besoin ${o.siBesoin} (${o.pourcentageSiBesoin} %), Non ${o.non}'
        '${o.meilleure ? '. Meilleure date' : ''}';
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Semantics(
        container: true,
        label: summary,
        excludeSemantics: true,
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            border: Border.all(
              color: o.meilleure ? theme.colorScheme.primary : theme.colorScheme.outline,
              width: o.meilleure ? 2.5 : 1,
            ),
            borderRadius: BorderRadius.circular(6),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: theme.textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w700)),
              if (o.meilleure) ...[
                const SizedBox(height: 4),
                const TagChip(label: 'Meilleure date', icon: Icons.check),
              ],
              const SizedBox(height: 6),
              Text('Oui : ${o.nombre} (${o.pourcentage} %)'),
              Text('Si besoin : ${o.siBesoin} (${o.pourcentageSiBesoin} %)'),
              Text('Non : ${o.non}'),
              const SizedBox(height: 6),
              _track(theme, view.repondants == 0 ? 0 : o.nombre / view.repondants),
            ],
          ),
        ),
      ),
    );
  }

  /// Repère visuel : les valeurs sont écrites à côté, la barre est décorative.
  Widget _track(ThemeData theme, double fraction) {
    final clamped = fraction.clamp(0.0, 1.0);
    return ExcludeSemantics(
      child: Container(
        height: 10,
        alignment: Alignment.centerLeft,
        decoration: BoxDecoration(
          color: theme.colorScheme.outlineVariant,
          borderRadius: BorderRadius.circular(5),
        ),
        child: FractionallySizedBox(
          widthFactor: clamped,
          child: Container(
            decoration: BoxDecoration(
              color: theme.colorScheme.primary,
              borderRadius: BorderRadius.circular(5),
            ),
          ),
        ),
      ),
    );
  }
}
