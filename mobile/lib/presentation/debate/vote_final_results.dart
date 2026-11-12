/// Résultat du vote final, affiché à la clôture seulement (`revealed`).
///
/// Verdict en clair d'abord, répartition en valeurs textuelles (les barres
/// ne sont jamais seules), commentaires regroupés par réponse dans l'ordre
/// fourni par l'API, jamais retriés ni rattachés à un votant.
library;

import 'package:flutter/material.dart';

import '../../domain/vote_final_models.dart';
import 'debate_widgets.dart';

int _pct(int n, int total) => total > 0 ? (n * 100 / total).round() : 0;

String _votes(int n) => '$n personne${n < 2 ? '' : 's'}';

/// « Validé · 68 % pour · 112 votants ».
String verdictSummary(FinalVoteState s) {
  final tally = s.tally;
  final parts = <String>[(s.verdict ?? FinalVerdict.inconnu).label];
  if (tally != null) {
    parts
      ..add('${_pct(tally.pour, tally.total)} % pour')
      ..add('${tally.total} ${tally.total < 2 ? 'votant' : 'votants'}');
  }
  return parts.join(' · ');
}

class VoteFinalResultView extends StatelessWidget {
  const VoteFinalResultView({super.key, required this.state, this.onMask});

  final FinalVoteState state;

  /// Réservé aux administrateurs : masque un commentaire (motif obligatoire).
  final Future<void> Function(FinalVoteComment comment)? onMask;

  @override
  Widget build(BuildContext context) {
    final tally = state.tally;
    final verdict = state.verdict ?? FinalVerdict.inconnu;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionTitle('Résultat : ${verdictSummary(state)}'),
        Row(
          children: [
            ExcludeSemantics(
              child: Icon(
                verdict == FinalVerdict.valide ? Icons.check_circle_outline : Icons.cancel_outlined,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(child: Text(state.motifLabel ?? verdict.label)),
          ],
        ),
        if (state.prolonge)
          const HintText('Ce vote a fait l’objet d’une prolongation après une égalité exacte.'),
        if (tally != null) ...[
          const SectionTitle('Résultat détaillé'),
          HintText(
            'Participation : ${((state.participationRatio ?? 0) * 100).round()} % '
            '(seuil ${((state.quorumRatio ?? 0.2) * 100).round()} %), ${tally.total} '
            '${tally.total < 2 ? 'vote exprimé ou abstention' : 'votes exprimés ou abstentions'} '
            'sur ${state.activeMemberCount} membres actifs.',
          ),
          gap8,
          _Bar(label: 'Pour', n: tally.pour, total: tally.total, icon: Icons.thumb_up_outlined),
          _Bar(label: 'Contre', n: tally.contre, total: tally.total, icon: Icons.thumb_down_outlined),
          _Bar(label: 'Abstention', n: tally.abstention, total: tally.total, icon: Icons.remove_circle_outline),
        ],
        const SectionTitle('Évolution des avis'),
        if (state.evolution?.eligible ?? false)
          Text(
            'Avis initial favorable au Pour : ${((state.evolution!.avantPourRatio ?? 0) * 100).round()} % · '
            'Vote final favorable au Pour : ${((state.evolution!.apresPourRatio ?? 0) * 100).round()} % '
            '(${state.evolution!.qualifiedCount} personnes ayant donné un avis initial et voté).',
          )
        else
          const HintText(
            'Pas assez de personnes ayant à la fois donné un avis initial et voté (minimum 5) '
            'pour afficher cette évolution.',
          ),
        const SectionTitle('Commentaires'),
        const HintText(
          'Les commentaires sont anonymes et dans un ordre sans signification : '
          'ils ne sont jamais rattachés à un votant.',
        ),
        for (final value in FinalVoteValue.values)
          if (state.commentsByReponse[value] case final group?) _Comments(value: value, group: group, onMask: onMask),
        gap16,
        const NoticeBox(
          icon: Icons.groups_outlined,
          text: 'Votre vote est secret : il n’est pas rappelé après la clôture. '
              'Une position minoritaire reste légitime : chaque avis exprimé a compté dans la décision.',
        ),
      ],
    );
  }
}

class _Bar extends StatelessWidget {
  const _Bar({required this.label, required this.n, required this.total, required this.icon});

  final String label;
  final int n;
  final int total;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final pct = _pct(n, total);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Semantics(
        container: true,
        label: '$label : ${_votes(n)}, $pct %',
        excludeSemantics: true,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, size: 18),
                const SizedBox(width: 6),
                Expanded(child: Text('$label — ${_votes(n)} ($pct %)')),
              ],
            ),
            const SizedBox(height: 4),
            ClipRRect(
              borderRadius: BorderRadius.circular(2),
              child: LinearProgressIndicator(
                value: total == 0 ? 0 : n / total,
                minHeight: 10,
                color: theme.colorScheme.primary,
                backgroundColor: theme.colorScheme.outlineVariant,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Comments extends StatelessWidget {
  const _Comments({required this.value, required this.group, this.onMask});

  final FinalVoteValue value;
  final FinalVoteCommentGroup group;
  final Future<void> Function(FinalVoteComment comment)? onMask;

  @override
  Widget build(BuildContext context) {
    final list = group.comments;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionTitle('${value.label} (${group.count})', top: 12),
        if (list == null)
          const HintText('Moins de 5 votants dans ce groupe : les commentaires ne sont pas affichés individuellement.')
        else if (list.isEmpty)
          const HintText('Aucun commentaire.')
        else
          for (final c in list)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (c.masked) ...[
                    const ExcludeSemantics(child: Icon(Icons.visibility_off_outlined, size: 18)),
                    const SizedBox(width: 6),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          c.masked ? 'Commentaire masqué : ${c.text}' : c.text,
                          style: c.masked ? const TextStyle(fontStyle: FontStyle.italic) : null,
                        ),
                        if (onMask != null && !c.masked)
                          ActionButton(
                            label: 'Masquer ce commentaire',
                            icon: Icons.visibility_off_outlined,
                            onPressed: () => onMask!(c),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
      ],
    );
  }
}
