/// Page d'un sujet, adaptée à son étape (tranche 16).
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/access_models.dart';
import '../../domain/debate_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../../domain/review_models.dart';
import '../../domain/sujet_status.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/wrapping_button.dart';
import 'admin_actions.dart';
import 'balance_section.dart';
import 'choix_screens.dart';
import 'debate_providers.dart';
import 'debate_widgets.dart';
import 'discussion_sections.dart';
import 'interest_sections.dart';
import 'review_screens.dart';
import 'stage_sections.dart';
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';

class SujetScreen extends ConsumerStatefulWidget {
  const SujetScreen({super.key, required this.sujetId, this.argumentId, this.section});

  final String sujetId;

  /// Lien profond `#argument-<id>` : défile jusqu'à la raison d'être.
  final String? argumentId;

  /// Lien profond vers une section (`realisation`).
  final String? section;

  @override
  ConsumerState<SujetScreen> createState() => _SujetScreenState();
}

class _SujetScreenState extends ConsumerState<SujetScreen> {
  final Map<String, GlobalKey> _cardKeys = {};
  final GlobalKey _realisationKey = GlobalKey();
  String? _highlight;
  Timer? _highlightTimer;
  bool _deepHandled = false;
  bool _deepMissing = false;

  @override
  void dispose() {
    _highlightTimer?.cancel();
    super.dispose();
  }

  SujetPageController get _controller => ref.read(sujetPageProvider(widget.sujetId).notifier);

  void _setHighlight(String id, {bool scroll = true}) {
    _highlightTimer?.cancel();
    setState(() => _highlight = id);
    if (scroll) _scrollTo(_cardKeys[id]);
    _highlightTimer = Timer(const Duration(seconds: 6), () {
      if (mounted) setState(() => _highlight = null);
    });
  }

  void _scrollTo(GlobalKey? key) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final context = key?.currentContext;
      if (context != null && context.mounted) {
        Scrollable.ensureVisible(context, duration: const Duration(milliseconds: 250), alignment: 0.1);
      }
    });
  }

  Future<void> _resolveDeepLink() async {
    final id = widget.argumentId;
    if (id == null) return;
    var data = ref.read(sujetPageProvider(widget.sujetId)).data;
    if (data == null) return;
    if (data.findArgument(id) == null && data.sujet.status == 'DEBAT') {
      // Pas dans les trois affichées : « voir les autres » est chargé.
      await _controller.loadSide(Camp.pour);
      await _controller.loadSide(Camp.contre);
      if (!mounted) return;
      data = ref.read(sujetPageProvider(widget.sujetId)).data;
    }
    if (data?.findArgument(id) == null) {
      setState(() => _deepMissing = true);
      ref.read(announcerProvider).announce("Cette contribution n'est plus affichée sur cette page.");
      return;
    }
    // Le cadre existe après la reconstruction qui suit le chargement.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _setHighlight(id);
    });
  }

  Future<void> _participate(SujetData data) async {
    await showParticipateSheet(
      context,
      withChoix: true,
      onChoose: (path) => _openForm('/sujets/${Uri.encodeComponent(widget.sujetId)}/$path'),
    );
  }

  /// Une nouvelle contribution publiée depuis un formulaire : retour sur la
  /// page, mise en évidence quelques secondes sans déplacer le focus.
  Future<void> _openForm(String path) async {
    final createdId = await context.push<String>(path);
    if (!mounted || createdId == null) return;
    // Relecture de la page, puis, si la nouvelle contribution n'est pas parmi
    // les trois affichées de son camp, chargement de « voir les autres » pour
    // qu'elle apparaisse réellement.
    await _controller.load();
    if (!mounted) return;
    var data = ref.read(sujetPageProvider(widget.sujetId)).data;
    if (data != null && data.findArgument(createdId) == null && data.sujet.status == 'DEBAT') {
      await _controller.loadSide(Camp.pour);
      await _controller.loadSide(Camp.contre);
      if (!mounted) return;
      data = ref.read(sujetPageProvider(widget.sujetId)).data;
    }
    if (data?.findArgument(createdId) != null) {
      // Mise en évidence quelques secondes, sans déplacer le focus.
      _setHighlight(createdId, scroll: false);
    }
  }

  void _showNew() {
    ref.read(newContributionsProvider.notifier).clear(widget.sujetId);
    unawaited(_controller.load());
  }

  @override
  Widget build(BuildContext context) {
    // Garde le flux temps réel ouvert tant que la page est affichée.
    ref.watch(realtimeSyncProvider);
    ref.listen<int>(debateResyncProvider, (_, _) => unawaited(_controller.load()));
    final state = ref.watch(sujetPageProvider(widget.sujetId));
    final data = state.data;
    if (data != null && !_deepHandled && (widget.argumentId != null)) {
      _deepHandled = true;
      WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(_resolveDeepLink()));
    } else if (data != null && !_deepHandled && widget.section == 'realisation') {
      _deepHandled = true;
      _scrollTo(_realisationKey);
    }
    final canParticipate = data?.access.canParticipate ?? false;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Sujet'),
        actions: [
          IconButton(
            tooltip: 'Actualiser',
            icon: const Icon(Icons.refresh),
            onPressed: () => _controller.load(),
          ),
          const BellButton(),
        ],
      ),
      floatingActionButton: canParticipate
          ? FloatingActionButton.extended(
              onPressed: () => _participate(data!),
              icon: const Icon(Icons.add_comment_outlined),
              label: const Text('Participer'),
              tooltip: 'Participer au débat',
            )
          : null,
      body: SafeArea(child: _body(context, state)),
    );
  }

  Widget _body(BuildContext context, SujetPageState state) {
    if (state.loading) return const LoadingIndicator(label: 'Chargement du sujet');
    final data = state.data;
    if (data == null) {
      final failure = state.failure ?? const NotFoundFailure();
      if (failure is NotFoundFailure || (failure is ForbiddenFailure && !failure.isDeletionPending)) {
        return EmptyState(
          icon: Icons.lock_outline,
          title: 'Sujet introuvable',
          message: "Ce sujet est introuvable, ou vous n'y avez pas accès (les propositions en "
              'attente de validation ne sont visibles que par leur auteur, les '
              'administrateurs et les modérateurs).',
          action: WrappingButton.outlined(
            onPressed: () => context.go('/'),
            icon: const Icon(Icons.home_outlined),
            label: const Text("Retour à l'accueil"),
          ),
        );
      }
      return FailurePanel(failure: failure, onRetry: () => _controller.load());
    }
    return RefreshIndicator(
      onRefresh: () => _controller.load(),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 96),
        children: _content(context, state, data),
      ),
    );
  }

  List<Widget> _content(BuildContext context, SujetPageState state, SujetData data) {
    final theme = Theme.of(context);
    final s = data.sujet;
    final info = sujetStageInfo(s.status);
    final negative = info.step == null;
    final accent = negative ? theme.colorScheme.error : theme.colorScheme.primary;
    final now = ref.watch(clockProvider)();
    final deadline = stageDeadlineText(s, now);
    final newCount = ref.watch(newContributionsProvider.select((m) => m[widget.sujetId] ?? 0));
    final access = data.access;
    final pending = s.status == 'EN_ATTENTE_VALIDATION' && !access.canSeePending;

    return [
      if (state.refreshing) const RefreshingBar(label: 'Actualisation du sujet'),
      if (state.refreshFailure case final f?) _staleBanner(f, state),
      Semantics(
        header: true,
        child: Text(
          s.title,
          style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
        ),
      ),
      gap16,
      Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          border: Border.all(color: accent, width: 1.5),
          borderRadius: BorderRadius.circular(6),
        ),
        child: Semantics(
          container: true,
          label: 'Statut : ${info.stageText}. ${info.explanation}'
              '${deadline == null ? '' : ' $deadline.'}',
          excludeSemantics: true,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(negative ? Icons.cancel_outlined : Icons.flag_outlined, color: accent),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      info.stageText,
                      style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 4),
                    Text(info.explanation),
                    if (deadline != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text('Échéance : $deadline'),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
      if (newCount > 0 && s.status == 'DEBAT') _newBanner(newCount),
      if (!pending) ...[
        const SectionTitle('Description'),
        Text(
          s.description.isEmpty ? 'Aucune description.' : s.description,
          style: theme.textTheme.bodyLarge,
        ),
      ],
      if (!access.isActive)
        NoticeBox(
          icon: Icons.lock_outline,
          live: true,
          text: writeBlockMessage(access.writeBlock) ?? '',
        )
      else if (access.projectClosed)
        const NoticeBox(icon: Icons.lock_outline, live: true, text: projectClosedMessage)
      else if (access.writeBlock == ParticipationBlock.deletionPending)
        NoticeBox(
          icon: Icons.lock_outline,
          live: true,
          text: writeBlockMessage(access.writeBlock) ?? '',
        ),
      if (data.namesFailed)
        const HintText(
          'Les noms des membres sont indisponibles pour le moment : les auteurs apparaissent '
          'comme « Un membre du groupe ».',
        ),
      if (access.isActive || access.isAuthor) ..._stage(context, data),
      if (_deepMissing)
        const NoticeBox(
          icon: Icons.search_off,
          live: true,
          text: "Cette contribution n'est plus affichée sur cette page.",
        ),
    ];
  }

  List<Widget> _stage(BuildContext context, SujetData data) {
    final s = data.sujet;
    if (s.status != 'DEBAT') {
      return [
        StageSection(sujetId: widget.sujetId, data: data, sectionKey: _realisationKey),
        AdminSection(sujetId: widget.sujetId, data: data),
      ];
    }
    return [
      AvisSection(sujetId: widget.sujetId, data: data),
      if (data.pointsAccord case final points?)
        PointsAccordSection(
          sujetId: widget.sujetId,
          points: points,
          onOpen: (id) => _openArgument(data, id),
          onValidate: data.access.isAdminOrModo && data.access.canWrite ? _validatePoint : null,
        ),
      if (data.interest?.breakdown case final b?)
        HintText("Vote d'intérêt : ${b.oui} Oui · ${b.non} Non."),
      BalanceSection(
        sujetId: widget.sujetId,
        data: data,
        cardKeys: _cardKeys,
        highlightedId: _highlight,
        onOpenArgument: (id) => _openArgument(data, id),
      ),
      QuestionsSection(sujetId: widget.sujetId, questions: data.questions ?? const []),
      ProblemesSection(sujetId: widget.sujetId, problemes: data.problemes ?? const []),
      if (data.choix case final choix?) ChoixSection(sujetId: widget.sujetId, choix: choix),
      if (!data.access.canParticipate)
        const HintText('Vous pouvez lire le débat mais pas y participer.'),
      AdminSection(sujetId: widget.sujetId, data: data),
    ];
  }

  Future<void> _validatePoint(PointAccord point) async {
    final ok = await confirmAction(
      context,
      title: 'Valider ce point d’accord ?',
      text: 'Le point d’accord sera marqué comme validé par l’administration.',
      confirmLabel: 'Valider',
    );
    if (!ok || !mounted) return;
    final result = await ref.read(adminRepositoryProvider).validatePointAccord(point.argumentId);
    if (!mounted) return;
    switch (result) {
      case Ok():
        ref.read(announcerProvider).announce('Point d’accord validé.');
        await _controller.load();
      case Err(:final failure):
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(debateFailureText(failure))));
    }
  }

  Future<void> _openArgument(SujetData data, String id) async {
    if (data.findArgument(id) == null) {
      await _controller.loadSide(Camp.pour);
      await _controller.loadSide(Camp.contre);
    }
    if (!mounted) return;
    _setHighlight(id);
  }

  Widget _staleBanner(AppFailure failure, SujetPageState state) {
    final at = state.loadedAt;
    final lost = failure is NetworkFailure;
    final text = lost && at != null
        ? 'Connexion perdue : informations chargées à ${parisClock(at)}.'
        : '${failure.userMessage} Ce que vous voyez date de la dernière lecture réussie.';
    return NoticeBox(
      icon: Icons.wifi_off,
      error: true,
      live: true,
      title: 'Actualisation impossible',
      text: text,
      action: WrappingButton.outlined(
        onPressed: () => _controller.load(),
        icon: const Icon(Icons.refresh),
        label: const Text('Réessayer'),
      ),
    );
  }

  Widget _newBanner(int count) {
    final label = count == 1 ? '1 nouvelle contribution' : '$count nouvelles contributions';
    return NoticeBox(
      icon: Icons.notifications_active_outlined,
      live: true,
      text: '$label · Afficher pour les voir.',
      action: WrappingButton.outlined(
        onPressed: _showNew,
        icon: const Icon(Icons.visibility_outlined),
        label: const Text('Afficher'),
      ),
    );
  }
}
