/// Problèmes à résoudre : signaler un problème, proposer des solutions, les
/// soutenir (« Me convient »), les améliorer.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/access_models.dart' show writeBlockMessage;
import '../../domain/debate_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/paris_dates.dart' show pluralFr;
import '../../domain/result.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/level_badge.dart' show TagChip;
import '../widgets/selectable_chip.dart';
import '../widgets/wrapping_button.dart';
import 'admin_actions.dart';
import 'debate_providers.dart';
import 'debate_widgets.dart';
import 'discussion_sections.dart';
import 'inline_text_form.dart';
import 'submit_flow.dart' show Snapshot;
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';
import 'title_detail_form.dart';

/// « Signaler un problème à résoudre » (titre 200, détail 2000).
class ProblemeFormScreen extends ConsumerWidget {
  const ProblemeFormScreen({super.key, required this.sujetId});

  final String sujetId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final page = ref.watch(sujetPageProvider(sujetId));
    final data = page.data;
    if (page.loading || data == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Signaler un problème')),
        body: page.loading
            ? const LoadingIndicator(label: 'Chargement du sujet')
            : FailurePanel(
                failure: page.failure ?? const NotFoundFailure(),
                onRetry: () => ref.read(sujetPageProvider(sujetId).notifier).load(),
              ),
      );
    }
    final controller = ref.read(sujetPageProvider(sujetId).notifier);
    final repo = ref.read(discussionRepositoryProvider);
    final access = data.access;
    return TitleDetailForm(
      screenTitle: 'Signaler un problème à résoudre',
      titleLabel: 'Le problème',
      titleMax: DebateLimits.problemeTitle,
      titleHint: 'Par exemple : Comment protéger les enfants des piqûres ?',
      detailLabel: 'Détail',
      detailMax: DebateLimits.problemeDetail,
      submitLabel: 'Signaler ce problème',
      announcement: 'Votre problème est signalé.',
      blockedMessage: access.canParticipate
          ? null
          : (writeBlockMessage(access.writeBlock) ??
              "Le débat n'est pas ouvert : il n'est pas possible de participer pour l'instant."),
      send: (title, detail) async {
        final result = await controller.ownWrite(
          'probleme',
          () => repo.reportProbleme(sujetId, title: title, detail: detail),
        );
        return (result ?? const Err(RejectedFailure(code: 'BUSY', message: 'Un envoi est déjà en cours.')))
            .map((p) => p.id);
      },
      exists: (title) async => (await repo.problemes(sujetId)).map(
        (list) => Snapshot(list.where((p) => p.authorUserId == data.userId && p.title.trim() == title.trim()).length),
      ),
      onDone: (_) {
        unawaited(controller.load());
        context.pop();
      },
    );
  }
}

/// Un problème : avis rapide, solutions, soutiens.
class ProblemeScreen extends ConsumerStatefulWidget {
  const ProblemeScreen({super.key, required this.sujetId, required this.problemeId});

  final String sujetId;
  final String problemeId;

  @override
  ConsumerState<ProblemeScreen> createState() => _ProblemeScreenState();
}

class _ProblemeScreenState extends ConsumerState<ProblemeScreen> {
  Probleme? _probleme;
  ProblemeAvisSummary? _avis;
  List<Solution> _solutions = const [];
  final Map<String, List<Reply>> _replies = {};
  final Set<String> _expanded = {};
  AppFailure? _failure;
  AppFailure? _refreshFailure;
  AppFailure? _actionFailure;
  DateTime? _loadedAt;
  bool _loading = true;
  int _generation = 0;
  final Set<String> _busy = {};

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    _generation++;
    super.dispose();
  }

  Future<void> _load() async {
    final generation = ++_generation;
    final had = _probleme != null;
    setState(() {
      _loading = !had;
      _failure = null;
      _refreshFailure = null;
    });
    final repo = ref.read(discussionRepositoryProvider);
    final p = await repo.probleme(widget.problemeId);
    final avis = await repo.problemeAvis(widget.problemeId);
    final solutions = await repo.solutions(widget.problemeId);
    final replies = <String, List<Reply>>{};
    for (final id in _expanded) {
      final r = await repo.solutionReplies(id);
      if (r case Ok(:final value)) replies[id] = value;
    }
    if (!mounted || generation != _generation) return;
    final failure = p.failureOrNull ?? avis.failureOrNull ?? solutions.failureOrNull;
    final mismatched = p is Ok<Probleme> && p.value.sujetId != widget.sujetId;
    if (failure != null || mismatched) {
      final f = failure ?? const NotFoundFailure();
      setState(() {
        _loading = false;
        if (had && !SujetPageController.clearsContent(f)) {
          _refreshFailure = f;
        } else {
          _probleme = null;
          _solutions = const [];
          _avis = null;
          _failure = f;
        }
      });
      return;
    }
    setState(() {
      _loading = false;
      _probleme = (p as Ok<Probleme>).value;
      _avis = (avis as Ok<ProblemeAvisSummary>).value;
      _solutions = (solutions as Ok<List<Solution>>).value;
      _replies
        ..clear()
        ..addAll(replies);
      _loadedAt = ref.read(clockProvider)();
    });
  }

  Future<void> _run(String key, Future<Result<Object?>> Function() action, String announce) async {
    if (_busy.contains(key)) return;
    setState(() {
      _busy.add(key);
      _actionFailure = null;
    });
    final result = await action();
    if (!mounted) return;
    setState(() => _busy.remove(key));
    switch (result) {
      case Ok():
        ref.read(announcerProvider).announce(announce);
        await _load();
      case Err(:final failure):
        setState(() => _actionFailure = failure);
        if (failure is RejectedFailure || failure is ForbiddenFailure) unawaited(_load());
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<int>(debateResyncProvider, (_, _) => unawaited(_load()));
    final page = ref.watch(sujetPageProvider(widget.sujetId));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Problème à résoudre'),
        actions: [
          IconButton(tooltip: 'Actualiser', icon: const Icon(Icons.refresh), onPressed: _load),
          const BellButton(),
        ],
      ),
      body: SafeArea(child: _body(context, page)),
    );
  }

  Widget _body(BuildContext context, SujetPageState page) {
    if (_loading || page.loading) return const LoadingIndicator(label: 'Chargement du problème');
    final p = _probleme;
    final data = page.data;
    if (p == null || data == null) {
      final f = _failure ?? page.failure ?? const NotFoundFailure();
      if (f is NotFoundFailure || f is ForbiddenFailure) {
        return const EmptyState(
          icon: Icons.lock_outline,
          title: 'Problème introuvable',
          message: "Ce problème est introuvable ou vous n'y avez pas accès.",
        );
      }
      return FailurePanel(failure: f, onRetry: _load);
    }
    final theme = Theme.of(context);
    final open = !p.isClosed;
    final canWrite = data.access.canParticipate && open;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (_refreshFailure case final f?)
            NoticeBox(
              icon: Icons.wifi_off,
              error: true,
              live: true,
              title: 'Actualisation impossible',
              text: f is NetworkFailure && _loadedAt != null
                  ? 'Connexion perdue : informations chargées à ${parisClock(_loadedAt!)}.'
                  : f.userMessage,
              action: WrappingButton.outlined(
                onPressed: _load,
                icon: const Icon(Icons.refresh),
                label: const Text('Réessayer'),
              ),
            ),
          TagChip(label: p.status.label, icon: problemeIcon(p.status)),
          gap8,
          Semantics(
            header: true,
            child: Text(p.title, style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
          ),
          if (p.detail != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(p.detail!)),
          HintText('Signalé par ${memberAuthorLabel(p.authorUserId, data.userId, data.names)}'),
          if (p.isClosed)
            NoticeBox(
              icon: Icons.lock_outline,
              live: true,
              title: p.status == ProblemeStatus.resolu ? 'Résolu.' : 'Non résolu.',
              text: 'Ce problème est désormais en lecture seule.'
                  '${p.closureComment == null ? '' : ' ${p.closureComment}'}',
            ),
          if (!data.access.canWrite) HintText(writeBlockMessage(data.access.writeBlock) ?? ''),
          if (open) _avisSection(context, data, canWrite),
          if (_actionFailure != null) ActionError(_actionFailure!),
          SectionTitle('Solutions (${_solutions.length})'),
          if (_solutions.isEmpty)
            const HintText("Aucune solution proposée pour l'instant.")
          else
            for (final s in _solutions) _solutionCard(context, p, s, data, canWrite),
          if (canWrite && data.access.isAdminOrModo)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: ActionButton(
                label: 'Clôturer manuellement',
                icon: Icons.lock_outline,
                onPressed: () => _close(p, data),
              ),
            ),
          if (canWrite) ...[
            gap8,
            ActionButton(
              label: 'Proposer une solution',
              icon: Icons.lightbulb_outline,
              filled: true,
              onPressed: () => _propose(data),
            ),
          ],
        ],
      ),
    );
  }

  Widget _avisSection(BuildContext context, SujetData data, bool canWrite) {
    final avis = _avis;
    final own = avis?.ownValeur;
    final b = avis?.breakdown;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Est-ce un vrai problème selon vous ?'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final v in ProblemeAvisValue.values)
              SelectableChip(
                label: v.label,
                selected: own == v,
                semanticLabel: own == v ? '${v.label}, sélectionné' : v.label,
                onSelected: (!canWrite || _busy.contains('avis'))
                    ? null
                    : () => _run(
                          'avis',
                          () => ref.read(discussionRepositoryProvider).giveProblemeAvis(widget.problemeId, v),
                          'Votre avis est enregistré : ${v.label}.',
                        ),
              ),
          ],
        ),
        gap8,
        if (avis != null && avis.hasGiven && b != null)
          HintText(
            'Répartition : ${b.oui} Oui · ${b.non} Non · ${b.jeNeSaisPas} Je ne sais pas.',
            live: true,
          )
        else
          const HintText('Donnez votre avis pour voir la répartition des avis du groupe.'),
      ],
    );
  }

  Future<void> _close(Probleme p, SujetData data) async {
    final done = await showCloseSheet(
      context,
      title: 'Clôturer ce problème',
      itemsLabel: 'Solution à retenir',
      outcomes: const [
        CloseOutcome('Non résolu'),
        CloseOutcome('Résolu', needsItem: true),
      ],
      items: [
        for (final s in _solutions)
          (
            id: s.id,
            label: '${s.title} — ${memberAuthorLabel(s.authorUserId, data.userId, data.names)}',
          ),
      ],
      send: (outcome, itemId, comment) => ref.read(adminRepositoryProvider).closeProbleme(
            p.id,
            outcome: outcome == 0 ? ProblemeStatus.nonResolu : ProblemeStatus.resolu,
            retainedSolutionId: itemId,
            comment: comment,
          ),
    );
    if (done && mounted) {
      ref.read(announcerProvider).announce('Problème clôturé.');
      await _load();
    }
  }

  Future<void> _propose(SujetData data) async {
    final created = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => _SolutionFormPage(
          sujetId: widget.sujetId,
          problemeId: widget.problemeId,
          userId: data.userId,
          parentSolution: null,
        ),
      ),
    );
    if (created == true && mounted) await _load();
  }

  Future<void> _improve(SujetData data, Solution s) async {
    final created = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => _SolutionFormPage(
          sujetId: widget.sujetId,
          problemeId: widget.problemeId,
          userId: data.userId,
          parentSolution: s,
        ),
      ),
    );
    if (created == true && mounted) await _load();
  }

  Future<void> _toggle(Solution s) async {
    if (_expanded.contains(s.id)) {
      setState(() {
        _expanded.remove(s.id);
        _replies.remove(s.id);
      });
      return;
    }
    setState(() => _expanded.add(s.id));
    final r = await ref.read(discussionRepositoryProvider).solutionReplies(s.id);
    if (!mounted) return;
    if (r case Ok(:final value)) setState(() => _replies[s.id] = value);
  }

  Widget _solutionCard(BuildContext context, Probleme p, Solution s, SujetData data, bool canWrite) {
    final theme = Theme.of(context);
    final retained = p.retainedSolutionId == s.id;
    final byId = {for (final x in _solutions) x.id: x};
    final open = _expanded.contains(s.id);
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        border: Border.all(
          color: retained ? theme.colorScheme.primary : theme.colorScheme.outline,
          width: retained ? 3 : 1.5,
        ),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (retained)
            const Padding(
              padding: EdgeInsets.only(bottom: 6),
              child: Row(children: [
                ExcludeSemantics(child: Icon(Icons.check_circle, size: 18)),
                SizedBox(width: 6),
                Flexible(child: Text('Solution retenue', style: TextStyle(fontWeight: FontWeight.w700))),
              ]),
            ),
          Text(s.title, style: theme.textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w600)),
          if (s.detail != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(s.detail!)),
          HintText('— ${memberAuthorLabel(s.authorUserId, data.userId, data.names)}'),
          if (s.parentSolutionId != null) const HintText("Amélioration d'une solution précédente."),
          if (s.improvedByIds.isNotEmpty)
            HintText(
              'Amélioration${s.improvedByIds.length == 1 ? '' : 's'} proposée'
              '${s.improvedByIds.length == 1 ? '' : 's'} : '
              '${s.improvedByIds.map((id) => byId[id]?.title ?? "voir l'amélioration").join(', ')}',
            ),
          if (canWrite) ...[
            gap8,
            SelectableChip(
              label: 'Me convient (${s.supportCount})',
              selected: s.ownSupport,
              semanticLabel: s.ownSupport
                  ? 'Me convient, sélectionné, ${pluralFr(s.supportCount, 'personne', 'personnes')}'
                  : 'Me convient, ${pluralFr(s.supportCount, 'personne', 'personnes')}',
              onSelected: _busy.contains('support:${s.id}')
                  ? null
                  : () => _run(
                        'support:${s.id}',
                        () => ref.read(discussionRepositoryProvider).supportSolution(s.id),
                        'Votre soutien est enregistré.',
                      ),
            ),
            if (s.remainingForRetention > 0 && !retained)
              HintText(
                'Encore ${s.remainingForRetention} soutien${s.remainingForRetention == 1 ? '' : 's'} pour la retenir.',
              ),
          ] else
            HintText('Me convient : ${s.supportCount}'),
          WrappingButton.text(
            onPressed: () => _toggle(s),
            icon: Icon(open ? Icons.expand_less : Icons.expand_more),
            label: Text(
              open
                  ? 'Masquer le détail'
                  : 'Voir le détail (${s.replyCount} réponse${s.replyCount < 2 ? '' : 's'})',
            ),
          ),
          if (open) ...[
            const SectionTitle('Réponses', top: 4),
            if (_replies[s.id] == null)
              const HintText('Chargement des réponses…', live: true)
            else if (_replies[s.id]!.isEmpty)
              const HintText('Aucune réponse pour le moment.')
            else
              for (final r in _replies[s.id]!)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(r.text),
                      HintText('— ${memberAuthorLabel(r.authorUserId, data.userId, data.names)}'),
                    ],
                  ),
                ),
            if (canWrite) ...[
              InlineTextForm(
                label: 'Répondre',
                max: DebateLimits.reply,
                submitLabel: 'Envoyer la réponse',
                announcement: 'Votre réponse est publiée.',
                send: (text) => ref.read(discussionRepositoryProvider).replyToSolution(s.id, text),
                exists: (text) async => (await ref.read(discussionRepositoryProvider).solutionReplies(s.id)).map(
                  (list) => Snapshot(
                    list.where((r) => r.authorUserId == data.userId && r.text.trim() == text.trim()).length,
                  ),
                ),
                onPublished: _load,
              ),
              ActionButton(
                label: 'Proposer une amélioration',
                icon: Icons.auto_fix_high,
                onPressed: () => _improve(data, s),
              ),
            ],
          ],
        ],
      ),
    );
  }
}

/// Page « Proposer une solution » / « Proposer une amélioration ».
class _SolutionFormPage extends ConsumerWidget {
  const _SolutionFormPage({
    required this.sujetId,
    required this.problemeId,
    required this.userId,
    required this.parentSolution,
  });

  final String sujetId;
  final String problemeId;
  final String userId;
  final Solution? parentSolution;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final repo = ref.read(discussionRepositoryProvider);
    final improving = parentSolution != null;
    return TitleDetailForm(
      screenTitle: improving ? 'Proposer une amélioration' : 'Proposer une solution',
      intro: improving ? 'Amélioration de : ${parentSolution!.title}' : null,
      titleLabel: improving ? 'Votre amélioration' : 'Votre solution',
      titleMax: DebateLimits.solutionTitle,
      titleHint: improving ? null : 'Par exemple : Installer un grillage',
      detailLabel: 'Détail',
      detailMax: DebateLimits.solutionDetail,
      submitLabel: improving ? 'Publier l’amélioration' : 'Proposer cette solution',
      announcement: improving ? 'Votre amélioration est publiée.' : 'Votre solution est publiée.',
      send: (title, detail) async {
        final result = improving
            ? await repo.improveSolution(parentSolution!.id, title: title, detail: detail)
            : await repo.proposeSolution(problemeId, title: title, detail: detail);
        return result.map((s) => s.id);
      },
      exists: (title) async => (await repo.solutions(problemeId)).map(
        (list) => Snapshot(
          list
              .where(
                (s) =>
                    s.authorUserId == userId &&
                    s.title.trim() == title.trim() &&
                    (!improving || s.parentSolutionId == parentSolution!.id),
              )
              .length,
        ),
      ),
      onDone: (_) => Navigator.of(context).pop(true),
    );
  }
}
