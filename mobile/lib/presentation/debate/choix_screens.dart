/// Choix à faire : proposer un choix (2 à 4 options), avantages et
/// inconvénients, avis rapide, vote simple ou par approbation, résultats.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/access_models.dart' show writeBlockMessage;
import '../../domain/choix_models.dart';
import '../../domain/debate_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/paris_dates.dart';
import '../../domain/result.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/level_badge.dart' show TagChip;
import '../widgets/selectable_chip.dart';
import '../widgets/wrapping_button.dart';
import 'argument_card.dart' show reactionSemantics;
import 'debate_fields.dart';
import 'debate_providers.dart';
import 'debate_widgets.dart';
import 'discussion_sections.dart';
import 'inline_text_form.dart';
import 'submit_flow.dart';
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';

IconData choixIcon(ChoixStatus s) => switch (s) {
      ChoixStatus.discussion => Icons.forum_outlined,
      ChoixStatus.vote => Icons.how_to_vote_outlined,
      ChoixStatus.optionRetenue => Icons.check_circle_outline,
      ChoixStatus.nonDetermine => Icons.do_not_disturb_alt_outlined,
      ChoixStatus.inconnu => Icons.help_outline,
    };

class ChoixSection extends StatelessWidget {
  const ChoixSection({super.key, required this.sujetId, required this.choix});

  final String sujetId;
  final List<Choix> choix;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionTitle('Choix à faire (${choix.length})'),
        if (choix.isEmpty)
          const HintText('Aucun choix à faire pour l’instant.')
        else
          for (final c in choix)
            DiscussionRow(
              title: c.title,
              status: c.status.label,
              icon: choixIcon(c.status),
              onTap: () => context.push(
                '/sujets/${Uri.encodeComponent(sujetId)}/choix/${Uri.encodeComponent(c.id)}',
              ),
            ),
      ],
    );
  }
}

/// « Proposer un choix à faire » : titre 200, détail 2000, 2 à 4 options de 100.
class ChoixFormScreen extends ConsumerStatefulWidget {
  const ChoixFormScreen({super.key, required this.sujetId});

  final String sujetId;

  @override
  ConsumerState<ChoixFormScreen> createState() => _ChoixFormScreenState();
}

class _ChoixFormScreenState extends ConsumerState<ChoixFormScreen> {
  final _title = TextEditingController();
  final _detail = TextEditingController();
  final _options = List.generate(4, (_) => TextEditingController());
  final _titleFocus = FocusNode();
  final _optionFocus = List.generate(4, (_) => FocusNode());
  final _flow = SubmitFlow();
  String? _titleError;
  String? _optionsError;

  @override
  void dispose() {
    _title.dispose();
    _detail.dispose();
    for (final c in _options) {
      c.dispose();
    }
    _titleFocus.dispose();
    for (final f in _optionFocus) {
      f.dispose();
    }
    _flow.dispose();
    super.dispose();
  }

  List<String> get _filled =>
      [for (final c in _options) if (c.text.trim().isNotEmpty) c.text.trim()];

  Future<void> _submit() async {
    final titleProblem = validateText(
      _title.text,
      label: 'Le choix',
      max: DebateLimits.choixTitle,
    );
    final detailProblem = validateText(
      _detail.text,
      label: 'Détail',
      max: DebateLimits.choixDetail,
      required: false,
    );
    String? optionsProblem;
    for (var i = 0; i < 4 && optionsProblem == null; i++) {
      optionsProblem = validateText(
        _options[i].text,
        label: 'Option ${i + 1}',
        max: DebateLimits.choixOption,
        required: i < 2,
      );
      if (optionsProblem != null) _optionFocus[i].requestFocus();
    }
    if (optionsProblem == null && _filled.length < 2) {
      optionsProblem = 'Il faut au moins 2 options.';
    }
    if (titleProblem != null || detailProblem != null || optionsProblem != null) {
      setState(() {
        _titleError = titleProblem ?? detailProblem;
        _optionsError = optionsProblem;
      });
      if (titleProblem != null) _titleFocus.requestFocus();
      return;
    }
    setState(() {
      _titleError = null;
      _optionsError = null;
    });
    final controller = ref.read(sujetPageProvider(widget.sujetId).notifier);
    final repo = ref.read(choixRepositoryProvider);
    final title = _title.text;
    final detail = _detail.text;
    final options = _filled;
    final result = await _flow.send<Choix>(() async {
      final r = await controller.ownWrite(
        'choix',
        () => repo.create(widget.sujetId, title: title, detail: detail, options: options),
      );
      return r ?? const Err(RejectedFailure(code: 'BUSY', message: 'Un envoi est déjà en cours.'));
    }, baseline: () => _snapshot(title));
    if (!mounted || result == null) return;
    switch (result) {
      case Ok(:final value):
        ref.read(announcerProvider).announce('Votre choix à faire est proposé.');
        context.pushReplacement(
          '/sujets/${Uri.encodeComponent(widget.sujetId)}/choix/${Uri.encodeComponent(value.id)}',
        );
      case Err(:final failure):
        if (failure is RejectedFailure && failure.fieldErrors.isNotEmpty) {
          setState(() => _titleError = failure.fieldErrors.values.first);
          _titleFocus.requestFocus();
        }
    }
  }

  Future<Result<Snapshot>> _snapshot(String raw) async {
    final me = ref.read(sujetPageProvider(widget.sujetId)).data?.userId;
    final title = raw.trim();
    final list = await ref.read(choixRepositoryProvider).list(widget.sujetId);
    return list.map(
      (all) => Snapshot(all.where((c) => c.authorUserId == me && c.title.trim() == title).length),
    );
  }

  Future<void> _verify() async {
    final title = _title.text;
    final found = await _flow.verify(() => _snapshot(title));
    if (!mounted || !found) return;
    ref.read(announcerProvider).announce('Votre choix à faire est bien proposé.');
    await ref.read(sujetPageProvider(widget.sujetId).notifier).load();
    if (mounted) context.pop();
  }

  @override
  Widget build(BuildContext context) {
    final page = ref.watch(sujetPageProvider(widget.sujetId));
    final data = page.data;
    String? blocked;
    if (data != null && !data.access.canParticipate) {
      blocked = writeBlockMessage(data.access.writeBlock) ??
          "Le débat n'est pas ouvert : il n'est pas possible de participer pour l'instant.";
    }
    return Scaffold(
      appBar: AppBar(title: const Text('Proposer un choix à faire'), actions: const [BellButton()]),
      body: SafeArea(
        child: page.loading
            ? const LoadingIndicator(label: 'Chargement du sujet')
            : ListView(
                padding: const EdgeInsets.all(20),
                children: [
                  if (blocked != null)
                    NoticeBox(
                      live: true,
                      icon: Icons.lock_outline,
                      text: '$blocked Votre brouillon est conservé ci-dessous.',
                    ),
                  Semantics(
                    header: true,
                    child: Text(
                      'Proposer un choix à faire',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                  DebateTextField(
                    controller: _title,
                    focusNode: _titleFocus,
                    label: 'Le choix à faire',
                    max: DebateLimits.choixTitle,
                    hint: 'Par exemple : Près du lac ou près de l’école ?',
                    errorText: _titleError,
                  ),
                  DebateTextField(
                    controller: _detail,
                    label: 'Détail',
                    max: DebateLimits.choixDetail,
                    required: false,
                    minLines: 2,
                    maxLines: 5,
                  ),
                  const SectionTitle('Options (2 à 4)'),
                  for (var i = 0; i < 4; i++)
                    DebateTextField(
                      controller: _options[i],
                      focusNode: _optionFocus[i],
                      label: 'Option ${i + 1}',
                      max: DebateLimits.choixOption,
                      required: i < 2,
                    ),
                  if (_optionsError != null)
                    NoticeBox(text: _optionsError!, icon: Icons.error_outline, error: true, live: true),
                  SubmitStatus(flow: _flow, onVerify: _verify, onResend: _submit),
                  gap8,
                  SubmitButton(
                    flow: _flow,
                    label: 'Proposer ce choix à faire',
                    enabled: blocked == null,
                    onPressed: _submit,
                  ),
                ],
              ),
      ),
    );
  }
}

/// Un choix à faire.
class ChoixScreen extends ConsumerStatefulWidget {
  const ChoixScreen({super.key, required this.sujetId, required this.choixId});

  final String sujetId;
  final String choixId;

  @override
  ConsumerState<ChoixScreen> createState() => _ChoixScreenState();
}

class _ChoixScreenState extends ConsumerState<ChoixScreen> {
  Choix? _choix;
  List<ChoixOption> _options = const [];
  Map<String, ChoixOptionBalance> _balance = const {};
  ChoixAvis? _avis;
  ChoixResults? _results;
  AppFailure? _failure;
  AppFailure? _refreshFailure;
  AppFailure? _actionFailure;
  DateTime? _loadedAt;
  bool _loading = true;
  int _generation = 0;
  final Set<String> _busy = {};

  // Brouillon du vote : en mémoire, le temps de l'écran seulement.
  String? _simpleChoice;
  final Set<String> _approved = {};
  bool _aucune = false;
  bool _voteTouched = false;
  String? _voteMessage;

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
    final had = _choix != null;
    setState(() {
      _loading = !had;
      _failure = null;
      _refreshFailure = null;
    });
    final repo = ref.read(choixRepositoryProvider);
    final c = await repo.get(widget.choixId);
    final o = await repo.options(widget.choixId);
    final b = await repo.balance(widget.choixId);
    final a = await repo.avis(widget.choixId);
    final r = await repo.results(widget.choixId);
    if (!mounted || generation != _generation) return;
    final failure =
        c.failureOrNull ?? o.failureOrNull ?? b.failureOrNull ?? a.failureOrNull ?? r.failureOrNull;
    final mismatched = c is Ok<Choix> && c.value.sujetId != widget.sujetId;
    if (failure != null || mismatched) {
      final f = failure ?? const NotFoundFailure();
      setState(() {
        _loading = false;
        if (had && !SujetPageController.clearsContent(f)) {
          _refreshFailure = f;
        } else {
          _choix = null;
          _failure = f;
        }
      });
      return;
    }
    setState(() {
      _loading = false;
      _choix = (c as Ok<Choix>).value;
      _options = (o as Ok<List<ChoixOption>>).value;
      _balance = (b as Ok<Map<String, ChoixOptionBalance>>).value;
      _avis = (a as Ok<ChoixAvis>).value;
      _results = (r as Ok<ChoixResults>).value;
      _loadedAt = ref.read(clockProvider)();
      if (!_voteTouched) _seedVote(_results!.ownVote);
    });
  }

  void _seedVote(ChoixOwnVote? own) {
    _approved.clear();
    _aucune = false;
    _simpleChoice = null;
    if (own == null) return;
    if (own.lesDeuxConvient) {
      _simpleChoice = 'LES_DEUX';
    } else if (own.aucuneConvient) {
      _simpleChoice = 'AUCUNE';
      _aucune = true;
    } else if (own.optionIds.isNotEmpty) {
      _simpleChoice = own.optionIds.first;
    }
    _approved.addAll(own.optionIds);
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

  Future<void> _castSimple() async {
    final choice = _simpleChoice;
    if (choice == null) return;
    await _cast(
      optionIds: (choice == 'LES_DEUX' || choice == 'AUCUNE') ? const [] : [choice],
      lesDeux: choice == 'LES_DEUX',
      aucune: choice == 'AUCUNE',
    );
  }

  Future<void> _castApproval() async {
    await _cast(optionIds: _approved.toList(), lesDeux: false, aucune: _aucune);
  }

  Future<void> _cast({
    required List<String> optionIds,
    required bool lesDeux,
    required bool aucune,
  }) async {
    if (_busy.contains('vote')) return;
    setState(() {
      _busy.add('vote');
      _actionFailure = null;
      _voteMessage = null;
    });
    ++_generation; // une lecture en vol ne doit jamais écraser le vote enregistré
    final result = await ref.read(choixRepositoryProvider).vote(
          widget.choixId,
          optionIds: optionIds,
          lesDeuxConvient: lesDeux,
          aucuneConvient: aucune,
        );
    if (!mounted) return;
    ++_generation; // et celles lancées pendant l'envoi non plus
    switch (result) {
      case Ok(:final value):
        setState(() {
          _busy.remove('vote');
          _voteTouched = false;
          _results = value;
          _seedVote(value.ownVote);
          _voteMessage = 'Votre vote est enregistré. Vous pouvez le modifier jusqu’à l’échéance.';
        });
        ref.read(announcerProvider).announce(_voteMessage!);
      case Err(:final failure):
        setState(() {
          _busy.remove('vote');
          _actionFailure = failure;
        });
        if (failure is RejectedFailure || failure is ForbiddenFailure) unawaited(_load());
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<int>(debateResyncProvider, (_, _) => unawaited(_load()));
    final page = ref.watch(sujetPageProvider(widget.sujetId));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Choix à faire'),
        actions: [
          IconButton(tooltip: 'Actualiser', icon: const Icon(Icons.refresh), onPressed: _load),
          const BellButton(),
        ],
      ),
      body: SafeArea(child: _body(context, page)),
    );
  }

  Widget _body(BuildContext context, SujetPageState page) {
    if (_loading || page.loading) return const LoadingIndicator(label: 'Chargement du choix');
    final c = _choix;
    final data = page.data;
    if (c == null || data == null) {
      final f = _failure ?? page.failure ?? const NotFoundFailure();
      if (f is NotFoundFailure || f is ForbiddenFailure) {
        return const EmptyState(
          icon: Icons.lock_outline,
          title: 'Choix introuvable',
          message: "Ce choix à faire est introuvable ou vous n'y avez pas accès.",
        );
      }
      return FailurePanel(failure: f, onRetry: _load);
    }
    final theme = Theme.of(context);
    final canWrite = data.access.canParticipate && !c.isClosed;
    final canManage = canWrite && (c.authorUserId == data.userId || data.access.isAdminOrModo);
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
            ),
          TagChip(label: c.status.label, icon: choixIcon(c.status)),
          gap8,
          Semantics(
            header: true,
            child: Text(c.title, style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
          ),
          if (c.detail != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(c.detail!)),
          HintText('Proposé par ${memberAuthorLabel(c.authorUserId, data.userId, data.names)}'),
          ..._statusNotice(c),
          if (!data.access.canWrite) HintText(writeBlockMessage(data.access.writeBlock) ?? ''),
          if (_actionFailure != null) ActionError(_actionFailure!),
          SectionTitle('Options (${_options.length})'),
          for (final o in _options) _optionBlock(context, c, o, data, canWrite),
          if (canManage && c.status == ChoixStatus.discussion && _options.length < 4) ...[
            InlineTextForm(
              label: 'Ajouter une option',
              max: DebateLimits.choixOption,
              submitLabel: 'Ajouter cette option',
              announcement: 'Option ajoutée.',
              minLines: 1,
              send: (text) => ref.read(choixRepositoryProvider).addOption(c.id, text),
              // Une option n'a pas d'auteur : un libellé identique est ambigu.
              exists: (text) async => (await ref.read(choixRepositoryProvider).options(c.id)).map(
                (list) => Snapshot(0, list.where((o) => o.label.trim() == text.trim()).length),
              ),
              onPublished: _load,
            ),
          ],
          if (!c.isClosed) _avisSection(context, canWrite),
          if (c.status == ChoixStatus.vote) _voteSection(context, canWrite),
          if (c.isClosed) _resultsSection(context, c),
        ],
      ),
    );
  }

  List<Widget> _statusNotice(Choix c) {
    switch (c.status) {
      case ChoixStatus.discussion:
        return [HintText('Le vote doit démarrer le ${formatDateTimeFr(c.voteDebutAt)}.')];
      case ChoixStatus.vote:
        return [
          HintText(
            'Vote en cours${c.voteDeadlineAt == null ? '' : ', jusqu’au ${formatDateTimeFr(c.voteDeadlineAt!)}'}. '
            'Les résultats restent cachés jusqu’à la clôture ; seule la participation est visible.',
          ),
        ];
      case ChoixStatus.optionRetenue:
      case ChoixStatus.nonDetermine:
        return [
          NoticeBox(
            icon: Icons.lock_outline,
            live: true,
            title: c.status == ChoixStatus.optionRetenue ? 'Option retenue.' : 'Non déterminé (égalité).',
            text: 'Ce choix à faire est désormais en lecture seule.',
          ),
        ];
      case ChoixStatus.inconnu:
        return const [HintText("Ce statut n'est pas connu de cette version de l'application.")];
    }
  }

  Widget _optionBlock(BuildContext context, Choix c, ChoixOption o, SujetData data, bool canWrite) {
    final theme = Theme.of(context);
    final balance = _balance[o.id];
    final retained = c.retainedOptionId == o.id;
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
            const Row(children: [
              ExcludeSemantics(child: Icon(Icons.check_circle, size: 18)),
              SizedBox(width: 6),
              Flexible(child: Text('Option retenue', style: TextStyle(fontWeight: FontWeight.w700))),
            ]),
          Semantics(
            header: true,
            child: Text(o.label, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
          ),
          if (!c.isClosed && balance != null) ...[
            for (final type in ChoixItemType.values)
              _itemsOf(context, o, type, type == ChoixItemType.avantage ? balance.avantage : balance.inconvenient, data, canWrite, c),
          ],
        ],
      ),
    );
  }

  Widget _itemsOf(
    BuildContext context,
    ChoixOption o,
    ChoixItemType type,
    ChoixSide side,
    SujetData data,
    bool canWrite,
    Choix c,
  ) {
    final noun = type == ChoixItemType.avantage ? 'avantage' : 'inconvénient';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionTitle('${type.label} (${side.totalCount})', top: 12),
        if (side.totalCount == 0)
          HintText('Aucun $noun pour l’instant.')
        else
          for (final i in side.shown)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(i.text),
                  HintText('— ${memberAuthorLabel(i.authorUserId, data.userId, data.names)}'),
                  if (canWrite && i.authorUserId != data.userId)
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (final r in Reaction.values)
                          SelectableChip(
                            label: '${r.label} (${r == Reaction.dAccord ? i.dAccordCount : i.pasDAccordCount})',
                            selected: i.ownReaction == r.api,
                            semanticLabel: reactionSemantics(
                              r,
                              r == Reaction.dAccord ? i.dAccordCount : i.pasDAccordCount,
                              i.ownReaction == r.api,
                            ),
                            onSelected: _busy.contains('react:${i.id}')
                                ? null
                                : () => _run(
                                      'react:${i.id}',
                                      () => ref.read(choixRepositoryProvider).reactItem(i.id, r),
                                      'Réaction enregistrée : ${r.label}',
                                    ),
                          ),
                      ],
                    )
                  else
                    HintText("D'accord ${i.dAccordCount} · Pas d'accord ${i.pasDAccordCount}"),
                ],
              ),
            ),
        if (side.remainingCount > 0)
          HintText('${side.remainingCount} autres $noun${side.remainingCount < 2 ? '' : 's'} non affichés.'),
        if (canWrite && c.status == ChoixStatus.discussion)
          InlineTextForm(
            label: 'Ajouter un $noun',
            max: DebateLimits.choixItem,
            submitLabel: 'Ajouter cet $noun',
            announcement: '${type == ChoixItemType.avantage ? 'Avantage' : 'Inconvénient'} ajouté.',
            minLines: 1,
            send: (text) => ref.read(choixRepositoryProvider).addItem(o.id, type, text),
            exists: (text) async => (await ref.read(choixRepositoryProvider).balance(c.id)).map((m) {
              final s = type == ChoixItemType.avantage ? m[o.id]?.avantage : m[o.id]?.inconvenient;
              return Snapshot(
                (s?.shown ?? const <ChoixItem>[])
                    .where((i) => i.authorUserId == data.userId && i.text.trim() == text.trim())
                    .length,
              );
            }),
            onPublished: _load,
          ),
      ],
    );
  }

  Widget _avisSection(BuildContext context, bool canWrite) {
    final avis = _avis;
    Widget chip(String label, bool selected, VoidCallback onTap) => SelectableChip(
          label: label,
          selected: selected,
          semanticLabel: selected ? '$label, sélectionné' : label,
          onSelected: (!canWrite || _busy.contains('avis')) ? null : onTap,
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Pour l’instant, vous penchez pour…'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final o in _options)
              chip(
                o.label,
                avis?.ownOptionId == o.id,
                () => _run(
                  'avis',
                  () => ref.read(choixRepositoryProvider).giveAvis(widget.choixId, optionId: o.id, jeNeSaisPas: false),
                  'Votre avis est enregistré : ${o.label}.',
                ),
              ),
            chip(
              'Je ne sais pas',
              avis?.ownJeNeSaisPas ?? false,
              () => _run(
                'avis',
                () => ref.read(choixRepositoryProvider).giveAvis(widget.choixId, jeNeSaisPas: true),
                'Votre avis est enregistré : je ne sais pas.',
              ),
            ),
          ],
        ),
        gap8,
        if (avis != null && avis.hasGiven && avis.perOption != null)
          HintText(
            [
              for (final o in _options) '${o.label} : ${avis.perOption![o.id] ?? 0}',
              'Je ne sais pas : ${avis.jeNeSaisPas ?? 0}',
            ].join(' · '),
            live: true,
          )
        else
          const HintText('Donnez votre avis pour voir la répartition du groupe.'),
      ],
    );
  }

  Widget _voteSection(BuildContext context, bool canWrite) {
    final results = _results;
    final simple = _options.length <= 2;
    final people = results?.participantCount ?? 0;
    final sending = _busy.contains('vote');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Votez'),
        HintText(
          '${pluralFr(people, 'personne a', 'personnes ont')} déjà voté. '
          'Votre vote reste modifiable jusqu’à l’échéance.',
        ),
        if (!canWrite)
          const HintText('Vous pouvez consulter ce vote mais pas y participer.')
        else if (simple) ...[
          const HintText('Votre choix (obligatoire)'),
          gap8,
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final o in _options) _voteChip(o.label, o.id),
              _voteChip('Les deux me conviennent', 'LES_DEUX'),
              _voteChip('Aucune ne me convient', 'AUCUNE'),
            ],
          ),
          gap8,
          WrappingButton.filled(
            onPressed: (_simpleChoice == null || sending) ? null : _castSimple,
            icon: const Icon(Icons.how_to_vote_outlined),
            label: Text(sending ? 'Envoi…' : 'Enregistrer mon vote'),
          ),
        ] else ...[
          const HintText('Cochez une ou plusieurs options, ou « Aucune ne me convient ».'),
          for (final o in _options)
            LabeledCheckbox(
              value: _approved.contains(o.id),
              label: o.label,
              onChanged: (v) => setState(() {
                _voteTouched = true;
                if (v) {
                  _approved.add(o.id);
                  _aucune = false;
                } else {
                  _approved.remove(o.id);
                }
              }),
            ),
          LabeledCheckbox(
            value: _aucune,
            label: 'Aucune ne me convient',
            onChanged: (v) => setState(() {
              _voteTouched = true;
              _aucune = v;
              if (v) _approved.clear();
            }),
          ),
          gap8,
          WrappingButton.filled(
            onPressed: ((_approved.isEmpty && !_aucune) || sending) ? null : _castApproval,
            icon: const Icon(Icons.how_to_vote_outlined),
            label: Text(sending ? 'Envoi…' : 'Enregistrer mon vote'),
          ),
        ],
        if (_voteMessage != null) NoticeBox(icon: Icons.check_circle_outline, live: true, text: _voteMessage!),
      ],
    );
  }

  Widget _voteChip(String label, String value) => SelectableChip(
        label: label,
        selected: _simpleChoice == value,
        semanticLabel: _simpleChoice == value ? '$label, sélectionné' : label,
        onSelected: () => setState(() {
          _voteTouched = true;
          _simpleChoice = value;
        }),
      );

  Widget _resultsSection(BuildContext context, Choix c) {
    final r = _results;
    final tally = r?.tally;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Résultats'),
        HintText('${r?.participantCount ?? 0} participant${(r?.participantCount ?? 0) < 2 ? '' : 's'} au vote.'),
        if (r != null && r.revealed && tally != null) ...[
          for (final o in _options)
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Text(
                '${o.label}${c.retainedOptionId == o.id ? ' (option retenue)' : ''} : '
                '${tally.perOption[o.id] ?? 0} voix',
              ),
            ),
          if (tally.lesDeuxConvient != null) Text('Les deux conviennent : ${tally.lesDeuxConvient}'),
          Text('Aucune ne convient : ${tally.aucuneConvient}'),
        ] else
          const HintText('Les résultats ne sont pas disponibles.'),
        if (c.status == ChoixStatus.nonDetermine)
          const HintText('Égalité entre options : aucune n’a été retenue.'),
      ],
    );
  }
}
