import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../domain/failure.dart';
import '../../domain/poll_models.dart';
import '../../domain/result.dart';
import '../paged_loader.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/level_badge.dart' show TagChip;
import '../widgets/poll_widgets.dart';
import '../widgets/selectable_chip.dart';

/// Ligne de sondage : la mention « Sondage indicatif » précède la question.
class PollTile extends StatelessWidget {
  const PollTile({super.key, required this.poll, required this.now, required this.onTap});

  final Poll poll;
  final DateTime now;
  final VoidCallback onTap;

  bool get _toAnswer => !poll.aRepondu && poll.statut == PollStatus.enCours;

  String get semanticLabel => [
        pollHighlightLine(poll),
        poll.format.label,
        poll.statut.label,
        if (_toAnswer) 'À répondre',
        pollDeadlineText(poll, now),
        if (poll.participantCount != null) pollAnswerTotalText(poll.participantCount!),
      ].join('. ');

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      button: true,
      label: semanticLabel,
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: kMinTarget + 16),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        children: [
                          const TagChip(label: 'Sondage indicatif', icon: Icons.bar_chart),
                          TagChip(label: poll.format.label),
                          TagChip(label: poll.statut.label),
                          if (_toAnswer) const TagChip(label: 'À répondre', icon: Icons.priority_high),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        poll.question,
                        style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        [
                          pollDeadlineText(poll, now),
                          if (poll.participantCount != null) pollAnswerTotalText(poll.participantCount!),
                        ].join(' · '),
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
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

/// Liste des sondages du groupe : en cours, terminés.
class PollsScreen extends ConsumerStatefulWidget {
  const PollsScreen({super.key, required this.groupId});

  final String groupId;

  @override
  ConsumerState<PollsScreen> createState() => _PollsScreenState();
}

class _PollsScreenState extends ConsumerState<PollsScreen> {
  late final PagedLoader<Poll> _loader = PagedLoader<Poll>(idOf: (p) => p.id);
  PollSection _section = PollSection.enCours;

  @override
  void initState() {
    super.initState();
    _apply();
  }

  @override
  void dispose() {
    _loader.dispose();
    super.dispose();
  }

  /// Ouvre un sondage ; au retour (réponse enregistrée) la liste est relue
  /// sans l'effacer.
  Future<void> _openDetail(Poll p) async {
    await context.push<void>(
      '/groupes/${Uri.encodeComponent(widget.groupId)}/sondages/${Uri.encodeComponent(p.id)}',
    );
    if (mounted) unawaited(_loader.refreshSilently());
  }

  void _apply() {
    final repo = ref.read(pollRepositoryProvider);

    final section = _section;
    _loader.reset((offset) => repo.list(widget.groupId, section: section, offset: offset));
  }

  @override
  Widget build(BuildContext context) {
    final now = ref.watch(clockProvider)();
    return Scaffold(
      appBar: AppBar(title: const Text('Sondages'), actions: const [BellButton()]),
      body: SafeArea(
        child: ListenableBuilder(
          listenable: _loader,
          builder: (context, _) => RefreshIndicator(
            onRefresh: _loader.reload,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(bottom: 24),
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      for (final s in PollSection.values)
                        SelectableChip(
                          label: s.label,
                          selected: _section == s,
                          onSelected: () {
                            if (_section == s) return;
                            setState(() => _section = s);
                            _apply();
                          },
                        ),
                    ],
                  ),
                ),
                ..._content(context, now),
              ],
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _content(BuildContext context, DateTime now) {
    final l = _loader;
    if (l.loading) {
      return const [SizedBox(height: 200, child: LoadingIndicator(label: 'Chargement des sondages'))];
    }
    final failure = l.failure;
    if (failure != null) {
      return [SizedBox(height: 260, child: FailurePanel(failure: failure, onRetry: l.reload))];
    }
    if (l.items.isEmpty) {
      return [
        SizedBox(
          height: 300,
          child: EmptyState(
            icon: Icons.bar_chart,
            title: _section == PollSection.enCours ? 'Aucun sondage en cours' : 'Aucun sondage terminé',
            message: _section == PollSection.enCours
                ? 'Les sondages rapides du groupe apparaîtront ici. Un sondage est indicatif : il ne remplace pas un vote.'
                : 'Les sondages terminés et leurs résultats seront conservés ici.',
          ),
        ),
      ];
    }
    return [
      for (final p in l.items) ...[
        PollTile(
          poll: p,
          now: now,
          onTap: () => _openDetail(p),
        ),
        const Divider(),
      ],
      if (l.moreFailure != null)
        Padding(padding: const EdgeInsets.all(16), child: Text(l.moreFailure!.userMessage)),
      if (l.hasMore)
        Padding(
          padding: const EdgeInsets.all(16),
          child: Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton(
              onPressed: l.loadingMore ? null : l.loadMore,
              child: Text(l.loadingMore ? 'Chargement…' : 'Voir plus de sondages'),
            ),
          ),
        ),
    ];
  }
}

/// Détail d'un sondage : anonymat AVANT de répondre, réponse, résultats.
class PollDetailScreen extends ConsumerStatefulWidget {
  const PollDetailScreen({super.key, required this.groupId, required this.pollId});

  final String groupId;
  final String pollId;

  @override
  ConsumerState<PollDetailScreen> createState() => _PollDetailState();
}

class _PollDetailState extends ConsumerState<PollDetailScreen> {
  Poll? _poll;
  AppFailure? _failure;
  bool _loading = true;
  bool _refreshing = false;

  /// Échec transitoire d'une actualisation : le contenu affiché est conservé.
  AppFailure? _refreshFailure;

  /// La sélection a été modifiée par l'utilisateur et pas encore envoyée : un
  /// rechargement ne doit pas la remplacer.
  bool _dirty = false;

  PollResults? _results;
  AppFailure? _resultsFailure;
  bool _resultsLoading = false;

  // Sélection locale (réponse en cours de saisie).
  final Set<String> _chosen = {};
  final Map<String, AnswerValue> _dates = {};

  bool _submitting = false;
  String? _status;
  String? _error;
  /// Numérote chaque lecture ET chaque envoi de réponse : une lecture lente ne
  /// peut jamais écraser une réponse enregistrée entre-temps.
  int _generation = 0;
  int _resultsGeneration = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  void _seed(Poll p) {
    _chosen
      ..clear()
      ..addAll(p.format == PollFormat.choix ? p.monChoix.map((c) => c.optionId) : const <String>[]);
    _dates
      ..clear()
      ..addAll({
        if (p.format == PollFormat.dates) for (final c in p.monChoix) c.optionId: c.valeur,
      });
  }

  Future<void> _load() async {
    final generation = ++_generation;
    setState(() {
      // Une actualisation garde la page (et sa position de défilement).
      _loading = _poll == null;
      _refreshing = _poll != null;
      _failure = null;
      _refreshFailure = null;
    });
    final result = await ref.read(pollRepositoryProvider).get(widget.pollId);
    if (!mounted || generation != _generation) return;
    switch (result) {
      case Ok(:final value):
        if (value.groupId != widget.groupId) {
          setState(() {
            _loading = false;
            _refreshing = false;
            _poll = null;
            _failure = const NotFoundFailure();
          });
          return;
        }
        setState(() {
          _loading = false;
          _refreshing = false;
          _poll = value;
          // Jamais de re-semis d'une sélection en cours de saisie ni pendant
          // l'envoi : la saisie de l'utilisateur prime sur la relecture.
          if (!_dirty && !_submitting) _seed(value);
        });
        await _loadResults();
      case Err(:final failure):
        setState(() {
          _loading = false;
          _refreshing = false;
          if (_poll != null && !clearsDisplayedContent(failure)) {
            _refreshFailure = failure; // erreur transitoire : on garde la page
          } else {
            _poll = null; // 403/404 : plus aucune donnée
            _results = null;
            _failure = failure;
          }
        });
    }
  }

  Future<void> _loadResults() async {
    final generation = ++_resultsGeneration;
    setState(() {
      _resultsLoading = true;
      _resultsFailure = null;
    });
    final result = await ref.read(pollRepositoryProvider).results(widget.pollId);
    if (!mounted || generation != _resultsGeneration) return;
    switch (result) {
      case Ok(:final value):
        setState(() {
          _resultsLoading = false;
          _results = value;
        });
      case Err(:final failure):
        setState(() {
          _resultsLoading = false;
          _results = null; // jamais de résultat périmé après un échec
          _resultsFailure = failure;
        });
    }
  }

  List<PollAnswer>? _buildAnswers(Poll p) {
    if (p.format == PollFormat.choix) {
      if (_chosen.isEmpty) {
        setState(() => _error = 'Choisissez une réponse avant de valider.');
        return null;
      }
      return [
        for (final o in p.options)
          if (_chosen.contains(o.id)) PollAnswer(o.id),
      ];
    }
    final missing = [
      for (var i = 0; i < p.options.length; i++)
        if (!_dates.containsKey(p.options[i].id)) i + 1,
    ];
    if (missing.isNotEmpty) {
      final names = missing.map((n) => 'date $n').toList();
      final list = names.length == 1
          ? names.first
          : '${names.sublist(0, names.length - 1).join(', ')} et ${names.last}';
      setState(() => _error =
          'Répondez Oui, Si besoin ou Non pour chaque date. Il manque votre réponse pour la $list.');
      return null;
    }
    return [for (final o in p.options) PollAnswer(o.id, _dates[o.id])];
  }

  Future<void> _submit() async {
    final p = _poll;
    if (p == null || _submitting || !p.canRespond) return;
    setState(() {
      _error = null;
      _status = null;
    });
    final answers = _buildAnswers(p);
    if (answers == null) return;
    ++_generation; // les lectures en vol deviennent périmées
    setState(() => _submitting = true);
    final result = await ref.read(pollRepositoryProvider).respond(p.id, answers);
    if (!mounted) return;
    ++_generation; // et celles lancées pendant l'envoi aussi
    _refreshing = false; // (leur résultat sera ignoré : plus de barre en attente)
    switch (result) {
      case Ok(:final value):
        setState(() {
          _submitting = false;
          _poll = value;
          _dirty = false;
          _seed(value); // la sélection suit la réponse du serveur
          _status = value.anonyme
              ? 'Réponse enregistrée. Elle reste anonyme et vous pouvez la modifier jusqu\'à la fin du sondage.'
              : 'Réponse enregistrée. Vous pouvez la modifier jusqu\'à la fin du sondage.';
        });
        ref.read(announcerProvider).announce(_status!);
        _loadResults().ignore();
        if (ref.exists(homeProvider)) {
          ref.read(homeProvider.notifier).refreshQuietly().ignore();
        }
      case Err(:final failure):
        if (failure is NotFoundFailure || (failure is ForbiddenFailure && failure.code != 'PROJECT_CLOSED')) {
          setState(() {
            _submitting = false;
            _poll = null;
            _results = null;
            _failure = failure;
          });
          return;
        }
        setState(() {
          _submitting = false;
          _error = failure is RejectedFailure && failure.code == 'POLL_CLOSED'
              ? 'Ce sondage est terminé : on ne peut plus répondre.'
              : failure.userMessage;
        });
        // Sondage terminé entre-temps : on relit pour refléter l'état réel.
        if (failure is RejectedFailure && failure.code == 'POLL_CLOSED') await _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Sondage'),
        actions: [
          IconButton(
            tooltip: 'Actualiser',
            icon: const Icon(Icons.refresh),
            onPressed: _load,
          ),
          const BellButton(),
        ],
      ),
      body: SafeArea(child: _body(context)),
    );
  }

  Widget _body(BuildContext context) {
    if (_loading) return const LoadingIndicator(label: 'Chargement du sondage');
    final p = _poll;
    final failure = _failure;
    if (failure != null || p == null) {
      return FailurePanel(failure: failure ?? const NotFoundFailure(), onRetry: _load);
    }
    final theme = Theme.of(context);
    final now = ref.watch(clockProvider)();
    final mode = pollAnonymityText(p);
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (_refreshing) const RefreshingBar(label: 'Actualisation du sondage'),
          if (_refreshFailure case final failure?)
            RefreshFailureBanner(failure: failure, onRetry: _load),
          Wrap(

            spacing: 6,
            runSpacing: 4,
            children: [
              const TagChip(label: 'Sondage indicatif', icon: Icons.bar_chart),
              TagChip(label: p.format.label),
              TagChip(label: p.statut.label),
            ],
          ),
          const SizedBox(height: 10),
          Semantics(
            header: true,
            child: Text(
              p.question,
              style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            '${pollDeadlineText(p, now)} · '
            '${p.projectName != null ? 'Projet : ${p.projectName}' : 'Tout le groupe'} · '
            'Proposé par ${p.auteurNom ?? 'un administrateur'}',
            style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
          const SizedBox(height: 16),
          // Le mode d'anonymat est annoncé AVANT de répondre.
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              border: Border.all(color: theme.colorScheme.outline, width: 1.5),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Semantics(
                  header: true,
                  child: Row(
                    children: [
                      Icon(p.anonyme ? Icons.lock_outline : Icons.visibility_outlined, size: 20),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          mode.title,
                          style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 6),
                Text(mode.detail),
                if (!p.anonyme) ...[
                  const SizedBox(height: 6),
                  Text(pollVisibilityText(p)),
                ],
                const SizedBox(height: 6),
                Text(
                  'Un sondage est indicatif : il prend la température du groupe, il ne remplace pas un vote.',
                  style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          Semantics(
            header: true,
            child: Text('Votre réponse', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
          ),
          const SizedBox(height: 8),
          if (p.canRespond) ..._form(theme, p, now) else ..._closed(theme, p),
          Semantics(
            liveRegion: true,
            child: Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(_status ?? '', style: theme.textTheme.bodyMedium),
            ),
          ),
          if (_error != null)
            Semantics(
              liveRegion: true,
              child: Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
              ),
            ),
          const SizedBox(height: 24),
          PollResultsSection(
            poll: p,
            results: _results,
            failure: _resultsFailure,
            loading: _resultsLoading,
            now: now,
            onRetry: _loadResults,
          ),
        ],
      ),
    );
  }

  List<Widget> _closed(ThemeData theme, Poll p) => [
        const Text('Ce sondage est terminé : on ne peut plus répondre.'),
        if (p.aRepondu) const Text('Vous aviez répondu.'),
      ];

  List<Widget> _form(ThemeData theme, Poll p, DateTime now) {
    final children = <Widget>[];
    if (p.format == PollFormat.choix) {
      children.add(
        Text(
          p.multiple ? 'Choisissez une ou plusieurs réponses' : 'Choisissez une réponse',
          style: theme.textTheme.titleSmall,
        ),
      );
      for (final o in p.options) {
        final selected = _chosen.contains(o.id);
        children.add(
          PollChoiceTile(
            text: o.text(reference: now),
            selected: selected,
            multiple: p.multiple,
            onTap: () => setState(() {
              _error = null;
              _dirty = true;
              if (p.multiple) {
                selected ? _chosen.remove(o.id) : _chosen.add(o.id);
              } else {
                _chosen
                  ..clear()
                  ..add(o.id);
              }
            }),
          ),
        );
      }
    } else {
      children.add(
        Text('Votre disponibilité pour chaque date', style: theme.textTheme.titleSmall),
      );
      for (final o in p.options) {
        children.add(
          PollDateRow(
            option: o,
            reference: now,
            value: _dates[o.id],
            onChanged: (v) => setState(() {
              _error = null;
              _dirty = true;
              _dates[o.id] = v;
            }),
          ),
        );
      }
    }
    children
      ..add(const SizedBox(height: 12))
      ..add(
        Align(
          alignment: Alignment.centerLeft,
          child: FilledButton(
            onPressed: _submitting ? null : _submit,
            child: Text(
              _submitting
                  ? 'Envoi…'
                  : p.aRepondu
                      ? 'Modifier ma réponse'
                      : 'Répondre',
            ),
          ),
        ),
      );
    if (p.aRepondu) {
      children.add(
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(
            "Vous avez déjà répondu : vous pouvez changer votre réponse jusqu'à la fin du sondage.",
            style: theme.textTheme.bodyMedium,
          ),
        ),
      );
    }
    return children;
  }
}
