import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../domain/announcement_models.dart';
import '../../domain/failure.dart';
import '../../domain/paris_dates.dart';
import '../../domain/result.dart';
import '../paged_loader.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/filter_dropdown.dart';
import '../widgets/level_badge.dart';
import '../widgets/selectable_chip.dart';
import '../widgets/wrapping_button.dart';

/// Ligne d'annonce : le niveau est dit EN PREMIER (« Annonce urgente : titre »).
class AnnouncementTile extends StatelessWidget {
  const AnnouncementTile({
    super.key,
    required this.announcement,
    required this.onTap,
    this.showProject = true,
    this.showExcerpt = false,
  });

  final Announcement announcement;
  final VoidCallback onTap;
  final bool showProject;
  final bool showExcerpt;

  /// Texte lu : niveau, titre, puis étiquettes et dates.
  String get semanticLabel {
    final a = announcement;
    final parts = <String>[
      a.announcedTitle,
      if (a.epingleeAt != null) 'Épinglée',
      if (a.statut != AnnouncementStatus.enCours) a.statut.label,
      if (a.toConfirm) 'À confirmer',
      announcementValidityLabel(a),
      if (showProject && a.projectName != null) 'Projet : ${a.projectName}',
    ];
    return parts.join('. ');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final a = announcement;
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
                        spacing: 8,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          LevelBadge(level: a.niveau),
                          if (a.epingleeAt != null)
                            const TagChip(label: 'Épinglée', icon: Icons.push_pin),
                          if (a.statut != AnnouncementStatus.enCours)
                            TagChip(label: a.statut.label),
                          if (a.toConfirm)
                            const TagChip(label: 'À confirmer', icon: Icons.priority_high),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        a.titre,
                        style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      if (showExcerpt) ...[
                        const SizedBox(height: 4),
                        Text(a.texte, maxLines: 3, overflow: TextOverflow.ellipsis),
                      ],
                      const SizedBox(height: 4),
                      Text(
                        '${announcementValidityLabel(a)}'
                        '${showProject && a.projectName != null ? ' · Projet : ${a.projectName}' : ''}',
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

/// « Toutes les annonces » : en cours, puis archives ; filtres niveau et
/// projet, recherche par mot-clé.
class AnnouncementsScreen extends ConsumerStatefulWidget {
  const AnnouncementsScreen({super.key, required this.groupId});

  final String groupId;

  @override
  ConsumerState<AnnouncementsScreen> createState() => _AnnouncementsScreenState();
}

class _AnnouncementsScreenState extends ConsumerState<AnnouncementsScreen> {
  final _search = TextEditingController();
  late final PagedLoader<Announcement> _loader =
      PagedLoader<Announcement>(idOf: (a) => a.id);
  AnnouncementSection _section = AnnouncementSection.enCours;
  AnnouncementLevel? _level;
  String? _projectId;
  String _query = '';

  @override
  void initState() {
    super.initState();
    _apply();
  }

  @override
  void dispose() {
    _loader.dispose();
    _search.dispose();
    super.dispose();
  }

  /// Ouvre une annonce ; au retour (J'ai lu, par exemple) la liste est
  /// relue sans l'effacer.
  Future<void> _openDetail(Announcement a) async {
    await context.push<void>(
      '/groupes/${Uri.encodeComponent(widget.groupId)}/annonces/${Uri.encodeComponent(a.id)}',
    );
    if (mounted) unawaited(_loader.refreshSilently());
  }

  void _apply() {
    final repo = ref.read(announcementRepositoryProvider);

    final section = _section;
    final level = _level;
    final project = _projectId;
    final query = _query;
    _loader.reset(
      (offset) => repo.list(
        widget.groupId,
        section: section,
        niveau: level,
        projectId: project,
        query: query,
        offset: offset,
      ),
    );
  }

  bool get _filtered => _level != null || _projectId != null || _query.isNotEmpty;

  void _clearFilters() {
    _search.clear();
    setState(() {
      _level = null;
      _projectId = null;
      _query = '';
    });
    _apply();
  }

  void _submitSearch() {
    final cleaned = _search.text.trim();
    if (cleaned == _query) return;
    setState(() => _query = cleaned);
    _apply();
  }

  @override
  Widget build(BuildContext context) {
    final projectResult = ref.watch(projectsProvider(widget.groupId)).asData?.value;
    final projectList = switch (projectResult) {
      Ok(:final value) => value,
      _ => null,
    };
    return Scaffold(
      appBar: AppBar(title: const Text('Annonces'), actions: const [BellButton()]),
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
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      for (final s in AnnouncementSection.values)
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
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                  child: TextField(
                    controller: _search,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (_) => _submitSearch(),
                    decoration: InputDecoration(
                      labelText: 'Rechercher une annonce',
                      suffixIcon: IconButton(
                        tooltip: 'Lancer la recherche',
                        icon: const Icon(Icons.search),
                        onPressed: _submitSearch,
                      ),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                  child: FilterDropdown<AnnouncementLevel>(
                    label: 'Niveau',
                    value: _level,
                    options: [
                      (null, 'Tous les niveaux'),
                      for (final l in AnnouncementLevel.values) (l, l.label),
                    ],
                    onChanged: (v) {
                      setState(() => _level = v);
                      _apply();
                    },
                  ),
                ),
                if (projectList != null && projectList.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: FilterDropdown<String>(
                      label: 'Projet',
                      value: _projectId,
                      options: [
                        (null, 'Tous les projets'),
                        for (final p in projectList) (p.id, p.name),
                      ],
                      onChanged: (v) {
                        setState(() => _projectId = v);
                        _apply();
                      },
                    ),
                  ),
                const SizedBox(height: 8),
                ..._content(context),
              ],
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _content(BuildContext context) {
    final l = _loader;
    if (l.loading) {
      return const [SizedBox(height: 200, child: LoadingIndicator(label: 'Chargement des annonces'))];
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
            icon: Icons.campaign_outlined,
            title: _filtered
                ? 'Aucune annonce ne correspond'
                : _section == AnnouncementSection.enCours
                    ? 'Aucune annonce en cours'
                    : 'Aucune annonce archivée',
            message: _filtered
                ? 'Essayez d\'autres mots ou retirez un filtre.'
                : _section == AnnouncementSection.enCours
                    ? 'Les annonces publiées dans ce groupe apparaîtront ici.'
                    : 'Les annonces terminées sont conservées ici.',
            action: _filtered
                ? OutlinedButton(
                    onPressed: _clearFilters,
                    child: const Text('Retirer les filtres'),
                  )
                : null,
          ),
        ),
      ];
    }
    return [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
        child: Semantics(
          liveRegion: true,
          child: Text(
            pluralFr(l.total, 'annonce', 'annonces'),
            style: Theme.of(context).textTheme.bodyMedium,
          ),
        ),
      ),
      for (final a in l.items) ...[
        AnnouncementTile(
          announcement: a,
          onTap: () => _openDetail(a),
        ),
        const Divider(),
      ],
      if (l.moreFailure != null)
        Padding(
          padding: const EdgeInsets.all(16),
          child: Text(l.moreFailure!.userMessage),
        ),
      if (l.hasMore)
        Padding(
          padding: const EdgeInsets.all(16),
          child: Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton(
              onPressed: l.loadingMore ? null : l.loadMore,
              child: Text(l.loadingMore ? 'Chargement…' : 'Voir plus d\'annonces'),
            ),
          ),
        ),
    ];
  }
}

/// Détail d'une annonce : niveau annoncé en premier, « J'ai lu » idempotent.
class AnnouncementDetailScreen extends ConsumerStatefulWidget {
  const AnnouncementDetailScreen({
    super.key,
    required this.groupId,
    required this.announcementId,
  });

  final String groupId;
  final String announcementId;

  @override
  ConsumerState<AnnouncementDetailScreen> createState() => _AnnouncementDetailState();
}

class _AnnouncementDetailState extends ConsumerState<AnnouncementDetailScreen> {
  Announcement? _announcement;
  AppFailure? _failure;
  bool _loading = true;
  bool _refreshing = false;

  /// Échec transitoire d'une actualisation : le contenu affiché est conservé.
  AppFailure? _refreshFailure;
  bool _sending = false;

  /// Numérote chaque lecture ET chaque confirmation : une lecture lente ne
  /// peut jamais écraser un état plus récent (« J'ai lu » enregistré).
  int _generation = 0;
  String? _readStatus;
  String? _readError;
  bool _viewRecorded = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final generation = ++_generation;
    setState(() {
      // Une actualisation garde la page (et sa position de défilement).
      _loading = _announcement == null;
      _refreshing = _announcement != null;
      _failure = null;
      _refreshFailure = null;
    });
    final result = await ref.read(announcementRepositoryProvider).get(widget.announcementId);
    if (!mounted || generation != _generation) return;
    switch (result) {
      case Ok(:final value):
        // Une annonce d'un autre groupe ne s'ouvre pas sous cette adresse.
        if (value.groupId != widget.groupId) {
          setState(() {
            _loading = false;
            _refreshing = false;
            _announcement = null;
            _failure = const NotFoundFailure();
          });
          return;
        }
        setState(() {
          _loading = false;
          _refreshing = false;
          _announcement = value;
        });
        _recordView(value);
      case Err(:final failure):
        setState(() {
          _loading = false;
          _refreshing = false;
          if (_announcement != null && !clearsDisplayedContent(failure)) {
            _refreshFailure = failure; // erreur transitoire : on garde la page
          } else {
            _announcement = null; // 403/404 : plus aucune donnée
            _failure = failure;
          }
        });
    }
  }

  /// La vue est enregistrée à l'ouverture (idempotent), jamais pour l'auteur.
  void _recordView(Announcement a) {
    if (_viewRecorded || a.isAuthor) return;
    if (a.statut != AnnouncementStatus.enCours && a.statut != AnnouncementStatus.archivee) {
      return;
    }
    _viewRecorded = true;
    ref.read(announcementRepositoryProvider).recordView(a.id).ignore();
  }

  Future<void> _confirmRead() async {
    final a = _announcement;
    if (a == null || _sending || a.confirmeParMoi) return;
    ++_generation; // les lectures en vol deviennent périmées
    setState(() {
      _sending = true;
      _readError = null;
    });
    final result = await ref.read(announcementRepositoryProvider).confirmRead(a.id);
    if (!mounted) return;
    ++_generation; // et celles lancées pendant l'envoi aussi
    _refreshing = false; // (leur résultat sera ignoré : plus de barre en attente)

    switch (result) {
      case Ok():
        setState(() {
          _sending = false;
          _announcement = a.copyWith(confirmeParMoi: true);
          _readStatus = 'Lecture confirmée.';
        });
        ref.read(announcerProvider).announce('Lecture confirmée.');
        // L'action attendue de l'accueil disparaît.
        if (ref.exists(homeProvider)) {
          ref.read(homeProvider.notifier).refreshQuietly().ignore();
        }
      case Err(:final failure):
        if (failure is NotFoundFailure ||
            (failure is ForbiddenFailure && failure.code != 'PROJECT_CLOSED')) {
          // L'annonce n'est plus accessible : plus aucune donnée affichée.
          setState(() {
            _sending = false;
            _announcement = null;
            _failure = failure;
          });
          return;
        }
        setState(() {
          _sending = false;
          _readError = failure.userMessage;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Annonce'),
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
    if (_loading) return const LoadingIndicator(label: "Chargement de l'annonce");
    final failure = _failure;
    final a = _announcement;
    if (failure != null || a == null) {
      return FailurePanel(failure: failure ?? const NotFoundFailure(), onRetry: _load);
    }
    final theme = Theme.of(context);
    final palette = levelPalette(a.niveau, theme.brightness);
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (_refreshing) const RefreshingBar(label: "Actualisation de l'annonce"),
          if (_refreshFailure case final failure?)
            RefreshFailureBanner(failure: failure, onRetry: _load),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              LevelBadge(level: a.niveau),
              if (a.epingleeAt != null) const TagChip(label: 'Épinglée', icon: Icons.push_pin),
              if (a.statut != AnnouncementStatus.enCours) TagChip(label: a.statut.label),
            ],
          ),
          const SizedBox(height: 12),
          Semantics(
            header: true,
            child: Text(
              a.announcedTitle,
              style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Publiée par ${a.auteurNom ?? 'un membre du groupe'}'
            '${a.statut == AnnouncementStatus.programmee ? '' : ' le ${formatDateTimeFr(a.publishAt)}'}',
            style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
          if (a.statut == AnnouncementStatus.retiree) ...[
            const SizedBox(height: 12),
            _notice(theme, Icons.lock_outline, 'Cette annonce a été retirée.'),
          ] else if (a.statut == AnnouncementStatus.programmee) ...[
            const SizedBox(height: 12),
            _notice(theme, Icons.schedule, announcementValidityLabel(a)),
          ] else if (a.statut == AnnouncementStatus.archivee && a.endsAt != null) ...[
            const SizedBox(height: 12),
            _notice(theme, Icons.schedule, 'Annonce archivée depuis le ${formatDayWithYear(a.endsAt!)}.'),
          ],
          const SizedBox(height: 16),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: palette.background,
              border: Border(left: BorderSide(color: palette.border, width: 4)),
            ),
            child: Text(
              a.texte,
              style: theme.textTheme.bodyLarge?.copyWith(color: palette.foreground),
            ),
          ),
          const SizedBox(height: 16),
          _meta(theme, 'Rattachement', a.projectName != null ? 'Projet : ${a.projectName}' : 'Tout le groupe'),
          _meta(theme, 'Date de fin', a.endsAt != null ? formatDateTimeFr(a.endsAt!) : 'Sans date de fin'),
          if (a.readConfirmationRequired) _meta(theme, 'Accusé de lecture', 'Demandé à chaque membre'),
          if (a.needsConfirmation) ...[
            const SizedBox(height: 20),
            Semantics(
              header: true,
              child: Text(
                'Confirmation de lecture',
                style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
            ),
            const SizedBox(height: 6),
            const Text('L\'auteur demande que chaque membre confirme avoir lu cette annonce.'),
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerLeft,
              // Un seul bouton, qui reste à la même place : une fois la
              // lecture confirmée il ne fait plus rien mais garde le focus.
              child: a.confirmeParMoi
                  ? WrappingButton.outlined(
                      onPressed: () {},
                      icon: const Icon(Icons.check),
                      label: const Text('Lecture confirmée'),
                    )
                  : FilledButton(
                      onPressed: _sending ? null : _confirmRead,
                      child: Text(_sending ? 'Envoi…' : "J'ai lu cette annonce"),
                    ),
            ),
            const SizedBox(height: 8),
            // Région vivante toujours présente : annonce discrète, sans
            // déplacer le focus.
            Semantics(
              liveRegion: true,
              child: Text(_readStatus ?? '', style: theme.textTheme.bodyMedium),
            ),
            if (_readError != null)
              Semantics(
                liveRegion: true,
                child: Text(_readError!, style: TextStyle(color: theme.colorScheme.error)),
              ),
          ],
        ],
      ),
    );
  }

  Widget _notice(ThemeData theme, IconData icon, String text) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          border: Border.all(color: theme.colorScheme.outline),
          borderRadius: BorderRadius.circular(6),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, size: 20),
            const SizedBox(width: 8),
            Expanded(child: Text(text)),
          ],
        ),
      );

  Widget _meta(ThemeData theme, String label, String value) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Semantics(
          container: true,
          child: Text.rich(
            TextSpan(
              children: [
                TextSpan(text: '$label : ', style: const TextStyle(fontWeight: FontWeight.w700)),
                TextSpan(text: value),
              ],
            ),
          ),
        ),
      );
}
