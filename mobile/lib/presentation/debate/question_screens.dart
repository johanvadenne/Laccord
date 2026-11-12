/// Questions d'un sujet : poser une question, voir une question, y répondre.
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

/// « Poser une question » (titre 300, détail 2000).
class QuestionFormScreen extends ConsumerWidget {
  const QuestionFormScreen({super.key, required this.sujetId});

  final String sujetId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final page = ref.watch(sujetPageProvider(sujetId));
    final data = page.data;
    if (page.loading || data == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Poser une question')),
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
      screenTitle: 'Poser une question',
      titleLabel: 'Votre question',
      titleMax: DebateLimits.questionTitle,
      titleHint: 'Par exemple : Où sera installée la zone ?',
      detailLabel: 'Détail',
      detailMax: DebateLimits.questionDetail,
      submitLabel: 'Poser la question',
      announcement: 'Votre question est publiée.',
      blockedMessage: access.canParticipate
          ? null
          : (writeBlockMessage(access.writeBlock) ??
              "Le débat n'est pas ouvert : il n'est pas possible de participer pour l'instant."),
      send: (title, detail) async {
        final result = await controller.ownWrite(
          'ask',
          () => repo.askQuestion(sujetId, title: title, detail: detail),
        );
        return (result ?? const Err(RejectedFailure(code: 'BUSY', message: 'Un envoi est déjà en cours.')))
            .map((q) => q.id);
      },
      exists: (title) async => (await repo.questions(sujetId)).map(
        (list) => Snapshot(list.where((q) => q.authorUserId == data.userId && q.title.trim() == title.trim()).length),
      ),
      onDone: (_) {
        unawaited(controller.load());
        context.pop();
      },
    );
  }
}

/// Une question : détail, réponses, « Cette réponse m'aide », retenir.
class QuestionScreen extends ConsumerStatefulWidget {
  const QuestionScreen({super.key, required this.sujetId, required this.questionId});

  final String sujetId;
  final String questionId;

  @override
  ConsumerState<QuestionScreen> createState() => _QuestionScreenState();
}

class _QuestionScreenState extends ConsumerState<QuestionScreen> {
  Question? _question;
  List<QuestionResponse> _responses = const [];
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
    final had = _question != null;
    setState(() {
      _loading = !had;
      _failure = null;
      _refreshFailure = null;
    });
    final repo = ref.read(discussionRepositoryProvider);
    final q = await repo.question(widget.questionId);
    final r = await repo.questionResponses(widget.questionId);
    if (!mounted || generation != _generation) return;
    final failure = q.failureOrNull ?? r.failureOrNull;
    // Une question d'un autre sujet n'est jamais affichée ici.
    final mismatched = q is Ok<Question> && q.value.sujetId != widget.sujetId;
    if (failure != null || mismatched) {
      final f = failure ?? const NotFoundFailure();
      setState(() {
        _loading = false;
        if (had && !SujetPageController.clearsContent(f)) {
          _refreshFailure = f;
        } else {
          _question = null;
          _responses = const [];
          _failure = f;
        }
      });
      return;
    }
    setState(() {
      _loading = false;
      _question = (q as Ok<Question>).value;
      _responses = (r as Ok<List<QuestionResponse>>).value;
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

  Future<void> _retain(QuestionResponse r) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Retenir cette réponse ?'),
        content: const Text(
          'La question sera marquée comme répondue et passera en lecture seule. '
          'Cette action est définitive.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('Annuler')),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('Retenir')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    await _run(
      'retain',
      () => ref.read(discussionRepositoryProvider).retainResponse(widget.questionId, r.id),
      'Réponse retenue. La question est désormais en lecture seule.',
    );
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<int>(debateResyncProvider, (_, _) => unawaited(_load()));
    final page = ref.watch(sujetPageProvider(widget.sujetId));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Question'),
        actions: [
          IconButton(tooltip: 'Actualiser', icon: const Icon(Icons.refresh), onPressed: _load),
          const BellButton(),
        ],
      ),
      body: SafeArea(child: _body(context, page)),
    );
  }

  Widget _body(BuildContext context, SujetPageState page) {
    if (_loading || page.loading) return const LoadingIndicator(label: 'Chargement de la question');
    final q = _question;
    final data = page.data;
    if (q == null || data == null) {
      final f = _failure ?? page.failure ?? const NotFoundFailure();
      if (f is NotFoundFailure || f is ForbiddenFailure) {
        return const EmptyState(
          icon: Icons.lock_outline,
          title: 'Question introuvable',
          message: "Cette question est introuvable ou vous n'y avez pas accès.",
        );
      }
      return FailurePanel(failure: f, onRetry: _load);
    }
    final theme = Theme.of(context);
    final canWrite = data.access.canParticipate && !q.isClosed;
    final isAuthor = q.authorUserId == data.userId;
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
          TagChip(label: q.status.label, icon: questionIcon(q.status)),
          gap8,
          Semantics(
            header: true,
            child: Text(q.title, style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
          ),
          if (q.detail != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(q.detail!)),
          HintText('Posée par ${memberAuthorLabel(q.authorUserId, data.userId, data.names)}'),
          if (q.isClosed)
            NoticeBox(
              icon: Icons.lock_outline,
              live: true,
              title: q.status == QuestionStatus.repondue ? 'Répondue.' : 'Clôturée sans réponse retenue.',
              text: 'Cette question est désormais en lecture seule.'
                  '${q.closureComment == null ? '' : ' ${q.closureComment}'}',
            )
          else if (canWrite) ...[
            gap8,
            SelectableChip(
              label: q.interestedCount > 0
                  ? 'Je me pose aussi la question (${q.interestedCount})'
                  : 'Je me pose aussi la question',
              selected: q.ownInterest,
              semanticLabel: q.ownInterest
                  ? 'Je me pose aussi la question, sélectionné, '
                      '${pluralFr(q.interestedCount, 'personne', 'personnes')}'
                  : 'Je me pose aussi la question, '
                      '${pluralFr(q.interestedCount, 'personne', 'personnes')}',
              onSelected: _busy.contains('interest')
                  ? null
                  : () => _run(
                        'interest',
                        () => ref.read(discussionRepositoryProvider).interestInQuestion(q.id),
                        'Votre intérêt est enregistré.',
                      ),
            ),
          ] else if (!data.access.canWrite)
            HintText(writeBlockMessage(data.access.writeBlock) ?? ''),
          if (q.interestedCount > 0 && !canWrite)
            HintText(pluralFr(q.interestedCount, 'personne intéressée', 'personnes intéressées')),
          if (_actionFailure != null) ActionError(_actionFailure!),
          SectionTitle('Réponses (${_responses.length})'),
          if (_responses.isEmpty)
            const HintText("Aucune réponse pour l'instant.")
          else
            for (final r in _responses) _responseCard(context, q, r, data, canWrite, isAuthor),
          if (canWrite && data.access.isAdminOrModo)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: ActionButton(
                label: 'Clôturer manuellement',
                icon: Icons.lock_outline,
                onPressed: () => _close(q, data),
              ),
            ),
          if (canWrite) ...[
            const SectionTitle('Répondre à cette question'),
            InlineTextForm(
              label: 'Votre réponse',
              max: DebateLimits.questionResponse,
              submitLabel: 'Envoyer la réponse',
              announcement: 'Votre réponse est publiée.',
              send: (text) async {
                final repo = ref.read(discussionRepositoryProvider);
                final result = await repo.answerQuestion(q.id, text);
                return result;
              },
              exists: (text) async => (await ref.read(discussionRepositoryProvider).questionResponses(q.id)).map(
                (list) => Snapshot(
                  list.where((r) => r.authorUserId == data.userId && r.text.trim() == text.trim()).length,
                ),
              ),
              onPublished: _load,
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _close(Question q, SujetData data) async {
    final done = await showCloseSheet(
      context,
      title: 'Clôturer cette question',
      itemsLabel: 'Réponse à retenir',
      outcomes: const [
        CloseOutcome('Sans réponse'),
        CloseOutcome('Répondue', needsItem: true),
      ],
      items: [
        for (final r in _responses)
          (
            id: r.id,
            label: '${r.text.length > 60 ? '${r.text.substring(0, 59)}…' : r.text} — '
                '${memberAuthorLabel(r.authorUserId, data.userId, data.names)}',
          ),
      ],
      send: (outcome, itemId, comment) => ref.read(adminRepositoryProvider).closeQuestion(
            q.id,
            outcome: outcome == 0 ? QuestionStatus.sansReponse : QuestionStatus.repondue,
            retainedResponseId: itemId,
            comment: comment,
          ),
    );
    if (done && mounted) {
      ref.read(announcerProvider).announce('Question clôturée.');
      await _load();
    }
  }

  Widget _responseCard(
    BuildContext context,
    Question q,
    QuestionResponse r,
    SujetData data,
    bool canWrite,
    bool isAuthor,
  ) {
    final retained = q.retainedResponseId == r.id;
    final theme = Theme.of(context);
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        border: Border.all(color: retained ? theme.colorScheme.primary : theme.colorScheme.outline, width: retained ? 3 : 1.5),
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
                Flexible(child: Text('Réponse retenue par l’auteur', style: TextStyle(fontWeight: FontWeight.w700))),
              ]),
            ),
          Text(r.text),
          HintText('— ${memberAuthorLabel(r.authorUserId, data.userId, data.names)}'),
          HintText('Cette réponse m’aide · ${r.supportCount}'),
          if (canWrite)
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                SelectableChip(
                  label: 'Cette réponse m’aide',
                  selected: r.ownSupport,
                  semanticLabel: r.ownSupport
                      ? 'Cette réponse m’aide, sélectionné, ${pluralFr(r.supportCount, 'personne', 'personnes')}'
                      : 'Cette réponse m’aide, ${pluralFr(r.supportCount, 'personne', 'personnes')}',
                  onSelected: _busy.contains('support:${r.id}')
                      ? null
                      : () => _run(
                            'support:${r.id}',
                            () => ref.read(discussionRepositoryProvider).supportResponse(r.id),
                            'Votre soutien est enregistré.',
                          ),
                ),
                if (isAuthor)
                  WrappingButton.outlined(
                    onPressed: () => _retain(r),
                    icon: const Icon(Icons.check),
                    label: const Text('Retenir cette réponse'),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}
