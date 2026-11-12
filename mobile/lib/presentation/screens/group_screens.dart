import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../domain/access_models.dart' show GroupRole;
import '../../domain/announcement_models.dart';
import '../../domain/event_models.dart';
import '../../domain/failure.dart';
import '../../domain/group_models.dart';
import '../../domain/home_models.dart';
import '../../domain/models.dart';
import '../../domain/paris_dates.dart';
import '../../domain/poll_models.dart';
import '../../domain/result.dart';
import '../debate/debate_providers.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/home_widgets.dart';
import '../widgets/level_badge.dart' show TagChip;
import '../widgets/selectable_chip.dart';
import '../widgets/wrapping_button.dart';
import 'announcement_screens.dart' show AnnouncementTile;
import 'home_screen.dart' show roleLabel;

enum GroupTab { projects, closed, participants }

GroupTab groupTabFromQuery(String? raw) => switch (raw) {
      'participants' => GroupTab.participants,
      'clos' => GroupTab.closed,
      _ => GroupTab.projects,
    };

/// Comparaison de noms insensible à la casse et aux accents (filtre des
/// projets clos).
String normalizeForSearch(String value) {
  const from = 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæ';
  const to = 'aaaaaaceeeeiiiinooooouuuuyyoa';
  final lower = value.toLowerCase();
  final buffer = StringBuffer();
  for (final unit in lower.runes) {
    final ch = String.fromCharCode(unit);
    final i = from.indexOf(ch);
    buffer.write(i >= 0 ? to[i] : ch);
  }
  return buffer.toString();
}

/// Page d'un groupe : « À la une », puis onglets Projets / Projets clos /
/// Participants, et liens vers annonces, agenda et sondages.
class GroupScreen extends ConsumerStatefulWidget {
  const GroupScreen({super.key, required this.groupId, this.initialTab = GroupTab.projects});

  final String groupId;
  final GroupTab initialTab;

  @override
  ConsumerState<GroupScreen> createState() => _GroupScreenState();
}

class _GroupScreenState extends ConsumerState<GroupScreen> {
  late GroupTab _tab = widget.initialTab;
  List<Announcement>? _announcements;
  AgendaEvent? _nextEvent;
  Poll? _poll;
  bool _highlightsLoaded = false;
  AppFailure? _highlightsFailure;
  final _search = TextEditingController();
  String _query = '';
  int _highlightGeneration = 0;
  bool _opened = false;

  @override
  void initState() {
    super.initState();
    _loadHighlights();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _loadHighlights() async {
    final generation = ++_highlightGeneration;
    setState(() => _highlightsFailure = null);
    final results = await Future.wait<Result<Object?>>([
      ref.read(announcementRepositoryProvider).highlights(widget.groupId),
      ref.read(eventRepositoryProvider).nextEvent(widget.groupId),
      ref.read(pollRepositoryProvider).highlight(widget.groupId),
    ]);
    if (!mounted || generation != _highlightGeneration) return;
    AppFailure? failure;
    for (final r in results) {
      if (r case Err(failure: final f)) failure ??= f;
    }
    setState(() {
      _highlightsLoaded = true;
      _highlightsFailure = failure;
      _announcements = switch (results[0]) {
        Ok(:final value) => value as List<Announcement>,
        _ => null,
      };
      _nextEvent = switch (results[1]) {
        Ok(:final value) => value as AgendaEvent?,
        _ => null,
      };
      _poll = switch (results[2]) {
        Ok(:final value) => value as Poll?,
        _ => null,
      };
    });
  }

  /// Ouvre un élément de « À la une » ; au retour (J'ai lu, réponse) le bloc
  /// est relu sans le vider.
  Future<void> _openFromHighlights(String location) async {
    await context.push<void>(location);
    if (mounted) unawaited(_loadHighlights());
  }

  /// R-232 : ouvrir le groupe efface ses nouveautés (jamais ses actions

  /// attendues). Fait une fois la page réellement affichée.
  Future<void> _markOpened() async {
    if (_opened) return;
    _opened = true;
    final result = await ref.read(notificationRepositoryProvider).markAllRead(groupId: widget.groupId);
    if (!mounted || result is! Ok<int>) return;
    await ref.read(unreadCountProvider.notifier).refresh();
    if (mounted && ref.exists(homeProvider)) {
      ref.read(homeProvider.notifier).refreshQuietly().ignore();
    }
  }

  String _groupName() {
    final home = ref.watch(homeProvider).items;
    if (home != null) {
      for (final g in home) {
        if (g.groupId == widget.groupId) return g.name;
      }
    }
    final groups = ref.watch(groupsProvider).asData?.value;
    if (groups case Ok(:final value)) {
      for (final g in value) {
        if (g.id == widget.groupId) return g.name;
      }
    }
    return 'Groupe';
  }

  /// Bloc de ce groupe sur l'accueil, s'il est déjà connu.
  HomeGroup? _homeGroup() {
    // La dernière lecture serveur fait foi (l'ordre affiché peut être en
    // retard, jamais le statut d'un groupe).
    final state = ref.watch(homeProvider);
    final items = state.fresh ?? state.items;
    if (items == null) return null;
    for (final g in items) {
      if (g.groupId == widget.groupId) return g;
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final name = _groupName();
    final known = _homeGroup();
    // Suspendu, demande en attente ou refusée : l'API répondrait 403 à tout.
    // On le dit clairement, sans solliciter le serveur ni montrer de contenu.
    if (known != null && !known.isOpenable || known?.status == HomeStatus.suspendu) {
      return Scaffold(
        appBar: AppBar(title: Text(name), actions: const [BellButton()]),
        body: SafeArea(
          child: EmptyState(
            icon: known!.status == HomeStatus.suspendu
                ? Icons.pause_circle_outline
                : Icons.hourglass_empty,
            title: known.status == HomeStatus.suspendu
                ? 'Accès suspendu'
                : "Vous n'êtes pas encore membre",
            message: known.status == HomeStatus.suspendu
                ? '${known.ligneInfo.texte}. Les contenus du groupe ne sont plus accessibles pendant la suspension.'
                : known.ligneInfo.texte,
          ),
        ),
      );
    }
    final projects = ref.watch(projectsProvider(widget.groupId));
    return Scaffold(
      appBar: AppBar(
        title: Text(name),
        actions: [
          IconButton(
            tooltip: 'Paramètres du groupe $name',
            icon: const Icon(Icons.settings_outlined),
            onPressed: () => context.push('/groupes/${Uri.encodeComponent(widget.groupId)}/parametres'),
          ),
          const BellButton(),
        ],
      ),
      body: SafeArea(
        child: AsyncResultView(
          value: projects,
          loadingLabel: 'Chargement du groupe',
          onRetry: () {
            ref.invalidate(projectsProvider(widget.groupId));
            _loadHighlights();
          },
          builder: (context, list) {
            // Page réellement affichée : les nouveautés du groupe sont lues.
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted) _markOpened();
            });
            return RefreshIndicator(
              onRefresh: () async {
                ref.invalidate(projectsProvider(widget.groupId));
                ref.invalidate(participantsProvider(widget.groupId));
                await _loadHighlights();
              },
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.only(bottom: 24),
                children: [
                  ..._highlights(context),
                  _links(context),
                  _tabs(context),
                  ..._tabContent(context, list),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  List<Widget> _highlights(BuildContext context) {
    final theme = Theme.of(context);
    final announcements = _announcements ?? const <Announcement>[];
    final event = _nextEvent;
    final poll = _poll;
    final hasAny = announcements.isNotEmpty || event != null || poll != null;
    return [
      if (hasAny)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
          child: Semantics(
            header: true,
            child: Text('À la une', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
          ),
        ),
      for (final a in announcements) ...[
        AnnouncementTile(
          announcement: a,
          showProject: false,
          onTap: () => _openFromHighlights(
            '/groupes/${Uri.encodeComponent(widget.groupId)}/annonces/${Uri.encodeComponent(a.id)}',
          ),
        ),
        const Divider(),
      ],
      if (event != null) ...[
        _HighlightLine(
          icon: Icons.event_outlined,
          semanticLabel:
              'Prochain événement : ${event.titre}, ${formatShortDay(event.startsAt)}${eventStatusTags(event).isEmpty ? '' : ', ${eventStatusTags(event).join(', ')}'}',
          text: '${event.titre} · ${formatShortDay(event.startsAt)}',
          tags: [
            if (event.statutAffiche == EventDisplayStatus.enCours) EventDisplayStatus.enCours.label,
            if (event.complet) 'Complet',
          ],
          onTap: () => _openFromHighlights(
            '/groupes/${Uri.encodeComponent(widget.groupId)}/evenements/${Uri.encodeComponent(event.id)}',
          ),
        ),
        const Divider(),
      ],
      if (poll != null) ...[
        _HighlightLine(
          icon: Icons.bar_chart,
          semanticLabel:
              '${pollHighlightLine(poll)}${!poll.aRepondu && poll.statut == PollStatus.enCours ? '. À répondre' : ''}',
          text: pollHighlightLine(poll),
          tags: [if (!poll.aRepondu && poll.statut == PollStatus.enCours) 'À répondre'],
          onTap: () => _openFromHighlights(
            '/groupes/${Uri.encodeComponent(widget.groupId)}/sondages/${Uri.encodeComponent(poll.id)}',
          ),
        ),
        const Divider(),
      ],
      if (_highlightsLoaded && _highlightsFailure != null && _highlightsFailure is! UnauthenticatedFailure)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Semantics(
            liveRegion: true,
            child: Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              children: [
                Text('« À la une » est incomplet : ${_highlightsFailure!.userMessage}'),
                TextButton(onPressed: _loadHighlights, child: const Text('Réessayer')),
              ],
            ),
          ),
        ),
    ];
  }

  Widget _links(BuildContext context) {
    final id = Uri.encodeComponent(widget.groupId);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          OutlinedButton(
            onPressed: () => context.push('/groupes/$id/annonces'),
            child: const Text('Toutes les annonces'),
          ),
          OutlinedButton(
            onPressed: () => context.push('/groupes/$id/agenda'),
            child: const Text('Agenda'),
          ),
          OutlinedButton(
            onPressed: () => context.push('/groupes/$id/sondages'),
            child: const Text('Sondages'),
          ),
        ],
      ),
    );
  }

  Widget _tabs(BuildContext context) {
    const labels = {
      GroupTab.projects: 'Projets',
      GroupTab.closed: 'Projets clos',
      GroupTab.participants: 'Participants',
    };
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
      child: Semantics(
        container: true,
        label: 'Sections du groupe',
        child: Wrap(
          spacing: 8,
          runSpacing: 4,
          children: [
            for (final entry in labels.entries)
              SelectableChip(
                label: entry.value,
                selected: _tab == entry.key,
                semanticLabel: '${entry.value}${_tab == entry.key ? ', onglet sélectionné' : ''}',
                onSelected: () => setState(() => _tab = entry.key),
              ),
          ],
        ),
      ),
    );
  }

  List<Widget> _tabContent(BuildContext context, List<Project> all) {
    switch (_tab) {
      case GroupTab.projects:
        return _projects(context, all.where((p) => !p.closed).toList());
      case GroupTab.closed:
        return _closedProjects(context, all.where((p) => p.closed).toList());
      case GroupTab.participants:
        return _participants(context);
    }
  }

  /// Administrateurs et modérateurs actifs seulement (projectService).
  bool get _canCreateProject {
    final m = membershipIn(ref, widget.groupId);
    return m != null &&
        m.isActive &&
        (m.role == GroupRole.administrateur || m.role == GroupRole.moderateur);
  }

  Widget _createProjectButton() => Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        child: Align(
          alignment: Alignment.centerLeft,
          child: WrappingButton.outlined(
            onPressed: () =>
                context.push('/groupes/${Uri.encodeComponent(widget.groupId)}/projet/nouveau'),
            icon: const Icon(Icons.create_new_folder_outlined),
            label: const Text('Créer un projet'),
          ),
        ),
      );

  List<Widget> _projects(BuildContext context, List<Project> open) {
    final theme = Theme.of(context);
    if (open.isEmpty) {
      return [
        if (_canCreateProject) _createProjectButton(),
        const SizedBox(
          height: 260,
          child: EmptyState(
            icon: Icons.folder_open,
            title: 'Aucun projet en cours',
            message:
                'Les administrateurs et les modérateurs du groupe peuvent créer un projet. Vous serez prévenu dès qu\'il y en aura un.',
          ),
        ),
      ];
    }
    return [
      if (_canCreateProject) _createProjectButton(),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        child: Semantics(
          header: true,
          child: Text('Projets en cours', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
        ),
      ),
      for (final p in open) ...[
        _ProjectCard(
          project: p,
          info: p.ligneAction ?? describeProjectResume(p.resume),
          indicator: buildHomeIndicator(p.actionsAttendues, 0),
          onTap: () => context.push('/projets/${Uri.encodeComponent(p.id)}'),
        ),
        const Divider(),
      ],
    ];
  }

  List<Widget> _closedProjects(BuildContext context, List<Project> closed) {
    final theme = Theme.of(context);
    final filtered = _query.isEmpty
        ? closed
        : closed.where((p) => normalizeForSearch(p.name).contains(normalizeForSearch(_query))).toList();
    return [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        child: Semantics(
          header: true,
          child: Text('Projets clos', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
        ),
      ),
      if (closed.isNotEmpty)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
          child: TextField(
            controller: _search,
            onChanged: (v) => setState(() => _query = v.trim()),
            decoration: const InputDecoration(labelText: 'Rechercher un projet clos par son nom'),
          ),
        ),
      if (filtered.isEmpty)
        SizedBox(
          height: 240,
          child: EmptyState(
            icon: Icons.lock_outline,
            title: _query.isNotEmpty ? 'Aucun projet clos ne correspond à « $_query ».' : 'Aucun projet clos',
            message: _query.isNotEmpty ? '' : 'Les projets terminés apparaissent ici, en lecture seule.',
          ),
        )
      else
        for (final p in filtered) ...[
          _ProjectCard(
            project: p,
            info: '${p.closedAt != null ? 'Clos le ${formatDayWithYear(p.closedAt!)} · ' : ''}'
                '${describeProjectResume(p.resume, closed: true)}',
            indicator: null,
            closed: true,
            onTap: () => context.push('/projets/${Uri.encodeComponent(p.id)}'),
          ),
          const Divider(),
        ],
    ];
  }

  List<Widget> _participants(BuildContext context) {
    final theme = Theme.of(context);
    final participants = ref.watch(participantsProvider(widget.groupId));
    return [
      participants.when(
        loading: () => const SizedBox(height: 160, child: LoadingIndicator(label: 'Chargement des participants')),
        error: (_, _) => SizedBox(
          height: 240,
          child: FailurePanel(
            failure: const ServerFailure(),
            onRetry: () => ref.invalidate(participantsProvider(widget.groupId)),
          ),
        ),
        data: (result) => switch (result) {
          Err(:final failure) => SizedBox(
              height: 240,
              child: FailurePanel(
                failure: failure,
                onRetry: () => ref.invalidate(participantsProvider(widget.groupId)),
              ),
            ),
          Ok(:final value) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
                  child: Semantics(
                    header: true,
                    child: Text(
                      'Participants (${value.length})',
                      style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                ),
                for (final person in value) _ParticipantRow(person: person),
              ],
            ),
        },
      ),
    ];
  }
}

class _HighlightLine extends StatelessWidget {
  const _HighlightLine({
    required this.icon,
    required this.semanticLabel,
    required this.text,
    required this.tags,
    required this.onTap,
  });

  final IconData icon;
  final String semanticLabel;
  final String text;
  final List<String> tags;
  final VoidCallback onTap;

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
          constraints: const BoxConstraints(minHeight: kMinTarget + 8),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Row(
              children: [
                Icon(icon, size: 22),
                const SizedBox(width: 12),
                Expanded(
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(text, style: theme.textTheme.bodyLarge),
                      for (final t in tags) TagChip(label: t),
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

class _ProjectCard extends StatelessWidget {
  const _ProjectCard({
    required this.project,
    required this.info,
    required this.indicator,
    required this.onTap,
    this.closed = false,
  });

  final Project project;
  final String info;
  final HomeIndicator? indicator;
  final VoidCallback onTap;
  final bool closed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final label = [
      project.name,
      if (closed) 'projet clos',
      info,
      if (indicator != null && indicator!.texte.isNotEmpty) indicator!.texte,
    ].join('. ');
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: kMinTarget + 16),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        project.name,
                        style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      if (closed) const TagChip(label: 'Projet clos', icon: Icons.lock_outline),
                      Text(
                        info,
                        style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                      ),
                    ],
                  ),
                ),
                if (indicator != null) IndicatorBubble(indicator: indicator!),
                const Icon(Icons.chevron_right),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _ParticipantRow extends StatelessWidget {
  const _ParticipantRow({required this.person});

  final Participant person;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final name = person.name ?? '(nom non renseigné)';
    final role = person.role == 'MEMBRE' ? null : roleLabel(person.role);
    return Semantics(
      container: true,
      label: role == null ? name : '$name, $role',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Wrap(
          spacing: 8,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(name, style: theme.textTheme.bodyLarge),
            if (role != null) TagChip(label: role),
          ],
        ),
      ),
    );
  }
}

/// Paramètres du groupe côté membre : notifications, quitter le groupe.
class GroupSettingsScreen extends ConsumerStatefulWidget {
  const GroupSettingsScreen({super.key, required this.groupId});

  final String groupId;

  @override
  ConsumerState<GroupSettingsScreen> createState() => _GroupSettingsScreenState();
}

class _GroupSettingsScreenState extends ConsumerState<GroupSettingsScreen> {
  bool _leaving = false;
  String? _error;

  HomeGroup? _group() {
    final items = ref.read(homeProvider).items;
    if (items == null) return null;
    for (final g in items) {
      if (g.groupId == widget.groupId) return g;
    }
    return null;
  }

  Future<void> _leave(String name) async {
    if (_leaving) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: Text('Quitter « $name » ?'),
        content: const Text(
          'Vous ne verrez plus ses projets ni ses sujets. Pour revenir, il faudra une nouvelle invitation, puis la validation d\'un administrateur. Vos contributions passées restent visibles.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Non, rester dans le groupe'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Oui, quitter le groupe'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _leaving = true;
      _error = null;
    });
    final result = await ref.read(membershipRepositoryProvider).leave(widget.groupId);
    if (!mounted) return;
    switch (result) {
      case Ok():
        final messenger = ScaffoldMessenger.of(context);
        final router = GoRouter.of(context);
        final home = ref.read(homeProvider.notifier);
        final announcer = ref.read(announcerProvider);
        final reloaded = await home.reload();
        // Relecture en échec : le groupe quitté ne doit pas rester affiché
        // comme si l'on en était encore membre.
        if (!reloaded) home.forget(widget.groupId);
        announcer.announce('Vous avez quitté $name.');
        messenger

          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(content: Text('Vous avez quitté « $name ».')));
        router.go('/');
      case Err(:final failure):
        setState(() {
          _leaving = false;
          _error = failure is RejectedFailure
              ? failure.userMessage
              : failure.userMessage;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final group = _group();
    final name = group?.name ?? 'ce groupe';
    final isAdmin = group?.role == 'ADMINISTRATEUR';
    return Scaffold(
      appBar: AppBar(title: const Text('Paramètres du groupe'), actions: const [BellButton()]),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Semantics(
                header: true,
                child: Text(name, style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
              ),
              if (group != null) Text('Votre rôle : ${roleLabel(group.role)}'),
              const SizedBox(height: 20),
              Semantics(
                header: true,
                child: Text('Notifications', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
              ),
              const SizedBox(height: 6),
              const Text('Choisissez si ce groupe vous écrit par e-mail, indépendamment de votre préférence générale.'),
              const SizedBox(height: 8),
              WrappingButton.outlined(
                onPressed: () => context.push('/preferences-notifications'),
                icon: const Icon(Icons.tune),
                label: const Text('Préférences de notification'),
              ),
              const SizedBox(height: 28),
              Semantics(
                header: true,
                child: Text('Quitter le groupe', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
              ),
              const SizedBox(height: 6),
              Text(
                'Vous ne verrez plus les projets ni les sujets de $name. Pour revenir, il faudra une nouvelle invitation, puis la validation d\'un administrateur.',
              ),
              if (isAdmin)
                const Padding(
                  padding: EdgeInsets.only(top: 6),
                  child: Text(
                    'Vous êtes administrateur : si vous êtes le dernier, désignez d\'abord un autre administrateur avant de partir.',
                  ),
                ),
              const SizedBox(height: 10),
              WrappingButton.outlined(
                onPressed: _leaving ? null : () => _leave(name),
                icon: const Icon(Icons.logout),
                label: Text(_leaving ? 'Départ…' : 'Quitter le groupe'),
              ),
              Semantics(
                liveRegion: true,
                child: Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: _error == null
                      ? const SizedBox.shrink()
                      : Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
