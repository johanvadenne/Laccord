/// Listes des questions et des problèmes d'un sujet, et feuille « Participer ».
library;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../domain/debate_models.dart';
import '../../domain/paris_dates.dart' show pluralFr;
import '../widgets/level_badge.dart' show TagChip;
import 'debate_widgets.dart';

/// Ligne cliquable d'une liste (titre, état en texte et icône).
class DiscussionRow extends StatelessWidget {
  const DiscussionRow({
    super.key,
    required this.title,
    required this.status,
    required this.icon,
    required this.onTap,
    this.extra,
  });

  final String title;
  final String status;
  final IconData icon;
  final String? extra;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      button: true,
      label: '$title. $status${extra == null ? '' : '. $extra'}',
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: kMinTarget),
          child: Container(
            width: double.infinity,
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              border: Border.all(color: theme.colorScheme.outline, width: 1.5),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: theme.textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w600)),
                      const SizedBox(height: 4),
                      TagChip(label: status, icon: icon),
                      if (extra != null) HintText(extra!),
                    ],
                  ),
                ),
                const Icon(Icons.chevron_right),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

IconData questionIcon(QuestionStatus s) => switch (s) {
      QuestionStatus.ouverte => Icons.help_outline,
      QuestionStatus.repondue => Icons.check_circle_outline,
      QuestionStatus.sansReponse => Icons.do_not_disturb_alt_outlined,
      QuestionStatus.inconnu => Icons.help_outline,
    };

IconData problemeIcon(ProblemeStatus s) => switch (s) {
      ProblemeStatus.ouvert => Icons.report_problem_outlined,
      ProblemeStatus.resolu => Icons.check_circle_outline,
      ProblemeStatus.nonResolu => Icons.do_not_disturb_alt_outlined,
      ProblemeStatus.inconnu => Icons.help_outline,
    };

class QuestionsSection extends StatelessWidget {
  const QuestionsSection({super.key, required this.sujetId, required this.questions});

  final String sujetId;
  final List<Question> questions;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionTitle('Questions (${questions.length})'),
        if (questions.isEmpty)
          const HintText('Aucune question posée pour l’instant.')
        else
          for (final q in questions)
            DiscussionRow(
              title: q.title,
              status: q.status.label,
              icon: questionIcon(q.status),
              extra: q.interestedCount > 0
                  ? pluralFr(q.interestedCount, 'personne intéressée', 'personnes intéressées')
                  : null,
              onTap: () => context.push(
                '/sujets/${Uri.encodeComponent(sujetId)}/questions/${Uri.encodeComponent(q.id)}',
              ),
            ),
      ],
    );
  }
}

class ProblemesSection extends StatelessWidget {
  const ProblemesSection({super.key, required this.sujetId, required this.problemes});

  final String sujetId;
  final List<Probleme> problemes;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionTitle('Problèmes à résoudre (${problemes.length})'),
        if (problemes.isEmpty)
          const HintText('Aucun problème signalé pour l’instant.')
        else
          for (final p in problemes)
            DiscussionRow(
              title: p.title,
              status: p.status.label,
              icon: problemeIcon(p.status),
              onTap: () => context.push(
                '/sujets/${Uri.encodeComponent(sujetId)}/problemes/${Uri.encodeComponent(p.id)}',
              ),
            ),
      ],
    );
  }
}

/// Feuille « Que voulez-vous faire ? » (vocabulaire R-670).
Future<void> showParticipateSheet(
  BuildContext context, {
  required void Function(String path) onChoose,
  bool withChoix = false,
}) {
  return showModalBottomSheet<void>(
    context: context,
    useSafeArea: true,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (sheet) {
      Widget item(String label, IconData icon, String path) => ListTile(
            minTileHeight: 56,
            leading: ExcludeSemantics(child: Icon(icon)),
            title: Text(label),
            onTap: () {
              Navigator.of(sheet).pop();
              onChoose(path);
            },
          );
      return SingleChildScrollView(
        padding: const EdgeInsets.only(bottom: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: SectionTitle('Que voulez-vous faire ?', top: 0),
            ),
            item('Donner une raison d’être pour', Icons.thumb_up_outlined, 'raison/pour'),
            item('Donner une raison d’être contre', Icons.thumb_down_outlined, 'raison/contre'),
            item('Poser une question', Icons.help_outline, 'question-nouvelle'),
            item('Signaler un problème à résoudre', Icons.report_problem_outlined, 'probleme-nouveau'),
            if (withChoix) item('Proposer un choix à faire', Icons.alt_route, 'choix-nouveau'),
          ],
        ),
      );
    },
  );
}
