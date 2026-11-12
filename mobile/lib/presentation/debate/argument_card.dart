/// Une raison d'être (Pour ou Contre) : texte, auteur, réactions, réponses,
/// actions de l'auteur et signalement. Tout état est dit en texte (jamais la
/// couleur seule) et dans le libellé sémantique.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/debate_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../providers.dart';
import '../widgets/selectable_chip.dart';
import '../widgets/wrapping_button.dart';
import 'argument_sheets.dart';
import 'debate_widgets.dart';
import 'reply_form.dart';
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';

String reactionSemantics(Reaction r, int count, bool selected) {
  final people = count == 1 ? '1 personne' : '$count personnes';
  return selected ? '${r.label}, sélectionné, $people' : '${r.label}, $people';
}

class ArgumentCard extends ConsumerStatefulWidget {
  const ArgumentCard({
    super.key,
    required this.sujetId,
    required this.argument,
    required this.data,
    this.highlighted = false,
    this.onOpenArgument,
  });

  final String sujetId;
  final Argument argument;
  final SujetData data;

  /// Contribution mise en évidence (lien profond, nouvelle publication).
  final bool highlighted;

  /// Ouvre une autre raison d'être (« Voir la nouvelle version »).
  final void Function(String argumentId)? onOpenArgument;

  @override
  ConsumerState<ArgumentCard> createState() => _ArgumentCardState();
}

class _ArgumentCardState extends ConsumerState<ArgumentCard> {
  bool _expanded = false;
  String? _reactionError;

  SujetPageController get _controller =>
      ref.read(sujetPageProvider(widget.sujetId).notifier);

  Future<void> _react(Reaction r) async {
    setState(() => _reactionError = null);
    final result = await _controller.react(widget.argument, r);
    if (!mounted || result == null) return;
    if (result case Err(:final failure)) {
      setState(() => _reactionError = debateFailureText(failure));
    } else {
      ref.read(announcerProvider).announce('Réaction enregistrée : ${r.label}');
    }
  }

  AppFailure? _repliesFailure;

  Future<void> _loadReplies() async {
    setState(() => _repliesFailure = null);
    final result = await _controller.loadReplies(widget.argument.id);
    if (!mounted || result == null) return;
    if (result case Err(:final failure)) setState(() => _repliesFailure = failure);
  }

  Future<void> _toggleDetail() async {
    final id = widget.argument.id;
    if (_expanded) {
      setState(() {
        _expanded = false;
        _repliesFailure = null;
      });
      _controller.collapseReplies(id);
      return;
    }
    setState(() => _expanded = true);
    if (!widget.data.replies.containsKey(id)) await _loadReplies();
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.argument;
    final data = widget.data;
    final theme = Theme.of(context);
    final author = argumentAuthorLabel(a, data.names);
    final isBusy = ref.watch(
      sujetPageProvider(widget.sujetId).select((s) => s.busy.contains('react:${a.id}')),
    );
    final canWrite = data.access.canParticipate;
    final ownLabel = a.isOwnContribution;
    final withdrawn = a.isWithdrawn;

    final children = <Widget>[];
    if (widget.highlighted) {
      children.add(const Padding(
        padding: EdgeInsets.only(bottom: 6),
        child: Row(children: [
          ExcludeSemantics(child: Icon(Icons.bookmark, size: 18)),
          SizedBox(width: 6),
          Flexible(child: Text('Contribution mise en évidence', style: TextStyle(fontWeight: FontWeight.w700))),
        ]),
      ));
    }
    if (withdrawn) {
      children.add(const Row(children: [
        ExcludeSemantics(child: Icon(Icons.undo, size: 18)),
        SizedBox(width: 6),
        Flexible(child: Text('Retiré par son auteur', style: TextStyle(fontStyle: FontStyle.italic))),
      ]));
    } else if (a.isMasked && a.text == null) {
      children.add(Row(children: [
        const ExcludeSemantics(child: Icon(Icons.visibility_off_outlined, size: 18)),
        const SizedBox(width: 6),
        Flexible(child: Text(a.maskedReason ?? 'Contenu masqué par la modération.')),
      ]));
    } else {
      if (a.isMasked) {
        children.add(NoticeBox(
          icon: Icons.visibility_off_outlined,
          text: '${a.maskedReason ?? 'Contenu masqué.'} Visible ici uniquement '
              'parce que vous êtes administrateur ou modérateur.',
        ));
      }
      children.add(Text(a.text ?? '', style: theme.textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w600)));
      final detail = a.detail;
      if (detail != null && detail.isNotEmpty) {
        children
          ..add(gap8)
          ..add(Text(detail));
      }
    }
    children
      ..add(gap8)
      ..add(Text(
        '— $author${a.estAnonyme ? ' $anonymousContributionMention' : ''}',
        style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
      ));
    if (a.linkedFromArgumentId != null) {
      children.add(const HintText("Précision d'une contribution précédente."));
    }
    final newer = a.precisedByArgumentId;
    if (newer != null) {
      children.add(Row(children: [
        const Flexible(child: Text('Précisé par son auteur · ')),
        Flexible(
          child: LinkRow(
            label: 'Voir la nouvelle version',
            onTap: () => widget.onOpenArgument?.call(newer),
          ),
        ),
      ]));
    }

    if (!withdrawn) {
      final selected = a.ownReaction == Reaction.dAccord;
      children
        ..add(gap8)
        ..add(Wrap(
          spacing: 8,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            SelectableChip(
              label: "D'accord (${a.dAccordCount})",
              selected: selected,
              semanticLabel: reactionSemantics(Reaction.dAccord, a.dAccordCount, selected),
              onSelected: (!canWrite || ownLabel || isBusy) ? null : () => _react(Reaction.dAccord),
            ),
            WrappingButton.text(
              onPressed: _toggleDetail,
              icon: Icon(_expanded ? Icons.expand_less : Icons.expand_more),
              label: Text(
                _expanded
                    ? 'Masquer le détail'
                    : 'Voir le détail (${a.replyCount} réponse${a.replyCount < 2 ? '' : 's'})',
              ),
            ),
          ],
        ));
      if (ownLabel) {
        children.add(const HintText('Vous ne pouvez pas réagir à votre propre contribution.'));
      }
      if (_reactionError != null) {
        children.add(NoticeBox(text: _reactionError!, icon: Icons.error_outline, error: true, live: true));
      }
      if (_expanded) children.add(_detail(context));
      children.add(_actions(context));
    }

    return Semantics(
      container: true,
      child: Container(
        width: double.infinity,
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          border: Border.all(
            color: widget.highlighted ? theme.colorScheme.primary : theme.colorScheme.outline,
            width: widget.highlighted ? 3 : 1.5,
          ),
          borderRadius: BorderRadius.circular(6),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: children),
      ),
    );
  }

  Widget _detail(BuildContext context) {
    final a = widget.argument;
    final data = widget.data;
    final replies = data.replies[a.id];
    final canWrite = data.access.canParticipate;
    final selected = a.ownReaction == Reaction.pasDAccord;
    final isBusy = ref.watch(
      sujetPageProvider(widget.sujetId).select((s) => s.busy.contains('react:${a.id}')),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        gap8,
        SelectableChip(
          label: "Pas d'accord (${a.pasDAccordCount})",
          selected: selected,
          semanticLabel: reactionSemantics(Reaction.pasDAccord, a.pasDAccordCount, selected),
          onSelected: (!canWrite || a.isOwnContribution || isBusy)
              ? null
              : () => _react(Reaction.pasDAccord),
        ),
        const SectionTitle('Réponses', top: 12),
        if (replies == null && _repliesFailure != null)
          NoticeBox(
            icon: Icons.error_outline,
            error: true,
            live: true,
            title: 'Réponses indisponibles',
            text: debateFailureText(_repliesFailure!),
            action: ActionButton(
              label: 'Réessayer',
              icon: Icons.refresh,
              onPressed: _loadReplies,
            ),
          )
        else if (replies == null)
          const HintText('Chargement des réponses…', live: true)
        else if (replies.isEmpty)
          const HintText('Aucune réponse pour le moment.')
        else
          for (final r in replies)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(r.text),
                  Text(
                    '— ${memberAuthorLabel(r.authorUserId, data.userId, data.names)}',
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                        ),
                  ),
                ],
              ),
            ),
        if (canWrite)
          ReplyForm(
            sujetId: widget.sujetId,
            argument: a,
            data: data,
          ),
      ],
    );
  }

  Widget _actions(BuildContext context) {
    final a = widget.argument;
    final data = widget.data;
    final canWrite = data.access.canParticipate;
    final buttons = <Widget>[];
    if (a.isOwnContribution && canWrite) {
      if (!a.locked) {
        buttons.add(WrappingButton.text(
          onPressed: () => showEditSheet(context, sujetId: widget.sujetId, argument: a),
          icon: const Icon(Icons.edit_outlined),
          label: const Text('Modifier'),
        ));
      } else {
        buttons.add(WrappingButton.text(
          onPressed: () => showPreciseSheet(context, sujetId: widget.sujetId, argument: a),
          icon: const Icon(Icons.add_comment_outlined),
          label: const Text('Préciser'),
        ));
      }
      buttons.add(WrappingButton.text(
        onPressed: () => confirmWithdraw(context, sujetId: widget.sujetId, argument: a),
        icon: const Icon(Icons.delete_outline),
        label: const Text('Retirer'),
      ));
    } else if (!a.isOwnContribution && data.access.isActive) {
      buttons.add(WrappingButton.text(
        onPressed: () => showReportSheet(context, sujetId: widget.sujetId, argument: a),
        icon: const Icon(Icons.flag_outlined),
        label: const Text('Signaler'),
      ));
    }
    if (a.isOwnContribution && a.locked && canWrite) {
      buttons.add(const HintText(
        'Cette contribution a reçu une réaction ou une réponse : elle ne peut plus '
        'être modifiée directement, mais vous pouvez la préciser.',
      ));
    }
    if (buttons.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Wrap(spacing: 8, runSpacing: 4, children: buttons),
    );
  }
}
