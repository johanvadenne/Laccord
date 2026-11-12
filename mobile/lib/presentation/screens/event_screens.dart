import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/paris_time.dart';
import '../../core/theme.dart';
import '../../domain/event_models.dart';
import '../../domain/failure.dart';
import '../../domain/paris_dates.dart';
import '../../domain/result.dart';
import '../external_actions.dart';
import '../paged_loader.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/filter_dropdown.dart';
import '../widgets/level_badge.dart' show TagChip;
import '../widgets/selectable_chip.dart';
import '../widgets/wrapping_button.dart';

/// Ligne d'agenda : jour et heure en texte, statut en mot.
class EventTile extends StatelessWidget {
  const EventTile({super.key, required this.event, required this.reference, required this.onTap});

  final AgendaEvent event;
  final DateTime reference;
  final VoidCallback onTap;

  String get semanticLabel {
    final e = event;
    final parts = <String>[
      e.titre,
      formatEventWhen(e.startsAt, e.endsAt, reference: reference),
      if (e.lieu != null) 'Lieu : ${e.lieu}',
      ...eventStatusTags(e),
      if (myResponseText(e.maReponse) != null) myResponseText(e.maReponse)!,
    ];
    return parts.join('. ');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final e = event;
    final wall = ParisWall.of(e.startsAt);
    final tags = eventStatusTags(e);
    final mine = myResponseText(e.maReponse);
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
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SizedBox(
                  width: 52,
                  child: Column(
                    children: [
                      Text(
                        '${wall.day}',
                        style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
                      ),
                      Text(
                        formatShortDay(e.startsAt).split(' ').last,
                        style: theme.textTheme.labelMedium,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        e.titre,
                        style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        formatEventWhen(e.startsAt, e.endsAt, reference: reference),
                        style: theme.textTheme.bodyMedium,
                      ),
                      if (e.lieu != null)
                        Text(
                          e.lieu!,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                      if (tags.isNotEmpty) ...[
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: [for (final t in tags) TagChip(label: t)],
                        ),
                      ],
                      if (mine != null) ...[
                        const SizedBox(height: 4),
                        Text(mine, style: theme.textTheme.bodySmall),
                      ],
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

/// Agenda du groupe : à venir puis passés, groupé par mois civil (Paris).
class AgendaScreen extends ConsumerStatefulWidget {
  const AgendaScreen({super.key, required this.groupId});

  final String groupId;

  @override
  ConsumerState<AgendaScreen> createState() => _AgendaScreenState();
}

class _AgendaScreenState extends ConsumerState<AgendaScreen> {
  late final PagedLoader<AgendaEvent> _loader = PagedLoader<AgendaEvent>(idOf: (e) => e.id);
  EventSection _section = EventSection.aVenir;
  EventCategory? _category;
  String? _projectId;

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

  /// Ouvre un événement ; au retour (réponse enregistrée) la liste est relue
  /// sans l'effacer.
  Future<void> _openDetail(AgendaEvent e) async {
    await context.push<void>(
      '/groupes/${Uri.encodeComponent(widget.groupId)}/evenements/${Uri.encodeComponent(e.id)}',
    );
    if (mounted) unawaited(_loader.refreshSilently());
  }

  void _apply() {
    final repo = ref.read(eventRepositoryProvider);

    final section = _section;
    final category = _category;
    final project = _projectId;
    _loader.reset(
      (offset) => repo.list(
        widget.groupId,
        section: section,
        categorie: category,
        projectId: project,
        offset: offset,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final projectResult = ref.watch(projectsProvider(widget.groupId)).asData?.value;
    final projectList = switch (projectResult) {
      Ok(:final value) => value,
      _ => null,
    };
    final now = ref.watch(clockProvider)();
    return Scaffold(
      appBar: AppBar(title: const Text('Agenda'), actions: const [BellButton()]),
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
                      for (final s in EventSection.values)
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
                  child: FilterDropdown<EventCategory>(
                    label: 'Catégorie',
                    value: _category,
                    options: [
                      (null, 'Toutes les catégories'),
                      for (final c in EventCategory.values) (c, c.label),
                    ],
                    onChanged: (v) {
                      setState(() => _category = v);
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
      return const [SizedBox(height: 200, child: LoadingIndicator(label: "Chargement de l'agenda"))];
    }
    final failure = l.failure;
    if (failure != null) {
      return [SizedBox(height: 260, child: FailurePanel(failure: failure, onRetry: l.reload))];
    }
    if (l.items.isEmpty) {
      final filtered = _category != null || _projectId != null;
      return [
        SizedBox(
          height: 300,
          child: EmptyState(
            icon: Icons.event_outlined,
            title: filtered
                ? 'Aucun événement ne correspond'
                : _section == EventSection.aVenir
                    ? 'Aucun événement à venir'
                    : 'Aucun événement passé',
            message: filtered
                ? 'Retirez un filtre pour voir plus d\'événements.'
                : _section == EventSection.aVenir
                    ? 'Les prochains rendez-vous du groupe apparaîtront ici.'
                    : "L'historique des événements du groupe apparaîtra ici.",
            action: filtered
                ? OutlinedButton(
                    onPressed: () {
                      setState(() {
                        _category = null;
                        _projectId = null;
                      });
                      _apply();
                    },
                    child: const Text('Retirer les filtres'),
                  )
                : null,
          ),
        ),
      ];
    }
    final theme = Theme.of(context);
    final groups = groupByMonth<AgendaEvent>(l.items, (e) => e.startsAt);
    return [
      for (final g in groups) ...[
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
          child: Semantics(
            header: true,
            child: Text(
              g.label[0].toUpperCase() + g.label.substring(1),
              style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
            ),
          ),
        ),
        for (final e in g.items) ...[
          EventTile(
            event: e,
            reference: now,
            onTap: () => _openDetail(e),
          ),
          const Divider(),
        ],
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
              child: Text(l.loadingMore ? 'Chargement…' : "Voir plus d'événements"),
            ),
          ),
        ),
    ];
  }
}

/// Détail d'un événement : réponse, places, participants, agenda, itinéraire.
class EventDetailScreen extends ConsumerStatefulWidget {
  const EventDetailScreen({super.key, required this.groupId, required this.eventId});

  final String groupId;
  final String eventId;

  @override
  ConsumerState<EventDetailScreen> createState() => _EventDetailState();
}

class _EventDetailState extends ConsumerState<EventDetailScreen> {
  /// Version affichée (peut être optimiste pendant l'envoi).
  AgendaEvent? _event;

  /// Dernière version confirmée par le serveur.
  AgendaEvent? _confirmed;
  EventParticipants? _participants;
  AppFailure? _failure;
  bool _loading = true;
  bool _refreshing = false;

  /// Échec transitoire d'une actualisation : le contenu affiché est conservé.
  AppFailure? _refreshFailure;
  bool _submitting = false;
  bool _calendarBusy = false;
  int _people = 1;
  String? _status;
  String? _error;
  String? _calendarMessage;
  /// Numérote chaque lecture ET chaque envoi de réponse : une lecture lente ne
  /// peut jamais écraser une réponse enregistrée entre-temps.
  int _generation = 0;
  int _participantsGeneration = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool keepStatus = false}) async {
    final generation = ++_generation;
    setState(() {
      // Une actualisation garde la page (et sa position de défilement).
      _loading = _event == null;
      _refreshing = _event != null;
      _failure = null;
      _refreshFailure = null;
      if (!keepStatus) {
        _status = null;
        _error = null;
      }
    });
    final result = await ref.read(eventRepositoryProvider).get(widget.eventId);
    if (!mounted || generation != _generation) return;
    switch (result) {
      case Ok(:final value):
        if (value.groupId != widget.groupId) {
          setState(() {
            _loading = false;
            _refreshing = false;
            _event = null;
            _confirmed = null;
            _failure = const NotFoundFailure();
          });
          return;
        }
        final first = _confirmed == null;
        final before = _confirmed?.maReponse;
        final after = value.maReponse;
        setState(() {
          _loading = false;
          _refreshing = false;
          _event = value;
          _confirmed = value;
          // Le nombre de personnes saisi n'est re-semé que si la réponse du
          // serveur a changé (jamais sous le doigt de l'utilisateur).
          if (first ||
              before?.reponse
 != after?.reponse ||
              before?.personnes != after?.personnes) {
            _people = (after?.personnes ?? 1).clamp(1, value.personnesMax);
          }
        });
        unawaited(_loadParticipants(value));
      case Err(:final failure):
        setState(() {
          _loading = false;
          _refreshing = false;
          if (_event != null && !clearsDisplayedContent(failure)) {
            _refreshFailure = failure; // erreur transitoire : on garde la page
          } else {
            _event = null; // 403/404 : plus aucune donnée
            _confirmed = null;
            _participants = null;
            _failure = failure;
          }
        });
    }
  }

  Future<void> _loadParticipants(AgendaEvent e) async {
    if (e.statut != EventStatus.publie && e.statut != EventStatus.annule) return;
    final generation = ++_participantsGeneration;
    final result = await ref.read(eventRepositoryProvider).participants(e.id);
    if (!mounted || generation != _participantsGeneration) return;
    if (result case Ok(:final value)) setState(() => _participants = value);
  }

  Future<void> _respond(EventResponseKind kind) async {
    final base = _confirmed;
    if (base == null || _submitting || !base.canRespond) return;
    final people = kind == EventResponseKind.neVientPas ? 1 : _people;
    final current = base.maReponse;
    final alreadySent = current != null &&
        (current.reponse == kind ||
            (kind == EventResponseKind.vient && current.reponse == EventResponseKind.enAttente)) &&
        (kind == EventResponseKind.neVientPas || current.personnes == people);
    if (alreadySent) {
      setState(() {
        _error = null;
        _status = 'Votre réponse est déjà enregistrée.';
      });
      return;
    }
    ++_generation; // les lectures en vol deviennent périmées
    setState(() {
      _submitting = true;
      _error = null;
      _status = 'Envoi de votre réponse…';
      // État optimiste, remplacé par la réponse du serveur.
      _event = base.withResponse(MyEventResponse(reponse: kind, personnes: people));
    });
    final result = await ref.read(eventRepositoryProvider).respond(base.id, kind, people);
    if (!mounted) return;
    ++_generation; // et celles lancées pendant l'envoi aussi
    _refreshing = false; // (leur résultat sera ignoré : plus de barre en attente)
    switch (result) {
      case Ok(:final value):
        final text = myResponseText(value.maReponse);
        final places = eventPlacesText(value);
        setState(() {
          _submitting = false;
          _event = value;
          _confirmed = value;
          _people = (value.maReponse?.personnes ?? people).clamp(1, value.personnesMax);
          _status = 'Réponse enregistrée. ${text ?? ''}${places != null ? ' $places.' : ''}'.trim();
        });
        ref.read(announcerProvider).announce(_status!);
        unawaited(_loadParticipants(value));
        if (ref.exists(homeProvider)) {
          ref.read(homeProvider.notifier).refreshQuietly().ignore();
        }
      case Err(:final failure):
        // L'état affiché revient à celui du serveur.
        setState(() {
          _submitting = false;
          _event = _confirmed;
          _status = null;
        });
        if (failure is NotFoundFailure ||
            (failure is ForbiddenFailure && failure.code != 'PROJECT_CLOSED')) {
          setState(() {
            _event = null;
            _confirmed = null;
            _failure = failure;
          });
          return;
        }
        setState(() => _error = failure.userMessage);
        // Complet, réponses closes, événement annulé : l'état a changé côté
        // serveur, on le relit pour afficher les bonnes possibilités.
        if (failure is RejectedFailure) await _load(keepStatus: true);
    }
  }

  Future<void> _addToCalendar() async {
    final e = _confirmed;
    if (e == null || _calendarBusy) return;
    setState(() {
      _calendarBusy = true;
      _calendarMessage = 'Préparation du fichier de calendrier…';
    });
    final result = await ref.read(eventRepositoryProvider).calendarFile(e.id);
    if (!mounted) return;
    switch (result) {
      case Err(:final failure):
        setState(() {
          _calendarBusy = false;
          _calendarMessage = failure.userMessage;
        });
      case Ok(:final value):
        if (!value.contains('BEGIN:VCALENDAR')) {
          setState(() {
            _calendarBusy = false;
            _calendarMessage = const InvalidResponseFailure().userMessage;
          });
          return;
        }
        final outcome = await ref.read(externalActionsProvider).shareCalendar(
              fileName: e.titre,
              content: value,
            );
        if (!mounted) return;
        setState(() {
          _calendarBusy = false;
          _calendarMessage = switch (outcome) {
            CalendarShareOutcome.shared =>
              'Le fichier de l\'événement est prêt : choisissez votre application de calendrier pour l\'ajouter.',
            CalendarShareOutcome.cancelled =>
              "Partage annulé : l'événement n'a pas été ajouté à votre agenda.",

            CalendarShareOutcome.unavailable =>
              "Impossible de transmettre l'événement à un calendrier sur cet appareil.",
          };
        });
        ref.read(announcerProvider).announce(_calendarMessage!);
    }
  }

  Future<void> _openItinerary(AgendaEvent e) async {
    final opened = await ref.read(externalActionsProvider).openWebLink(e.itineraireUrl ?? '');
    if (!opened && mounted) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(content: Text("Impossible d'ouvrir l'itinéraire sur cet appareil.")),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Événement'),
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
    if (_loading) return const LoadingIndicator(label: "Chargement de l'événement");
    final e = _event;
    final failure = _failure;
    if (failure != null || e == null) {
      return FailurePanel(failure: failure ?? const NotFoundFailure(), onRetry: _load);
    }
    final theme = Theme.of(context);
    final now = ref.watch(clockProvider)();
    final tags = [e.categorie.label, ...eventStatusTags(e)];
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (_refreshing) const RefreshingBar(label: "Actualisation de l'événement"),
          if (_refreshFailure case final failure?)
            RefreshFailureBanner(failure: failure, onRetry: _load),
          Wrap(

            spacing: 6,
            runSpacing: 4,
            children: [for (final t in tags) TagChip(label: t)],
          ),
          const SizedBox(height: 10),
          Semantics(
            header: true,
            child: Text(
              e.titre,
              style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
            ),
          ),
          const SizedBox(height: 12),
          ..._banner(theme, e, now),
          _fact(theme, 'Quand', formatEventWhen(e.startsAt, e.endsAt, reference: now)),
          if (e.lieu != null) _fact(theme, 'Où', e.lieu!),
          if (e.lieu != null && safeExternalUri(e.itineraireUrl ?? '') != null)
            Align(
              alignment: Alignment.centerLeft,
              child: WrappingButton.text(
                onPressed: () => _openItinerary(e),
                icon: const Icon(Icons.directions_outlined),
                label: Text('Itinéraire vers ${e.lieu}'),
              ),
            ),
          _fact(theme, 'Rattachement', e.projectName != null ? 'Projet : ${e.projectName}' : 'Tout le groupe'),
          _fact(theme, 'Organisateur', e.organisateurNom ?? 'Un membre du groupe'),
          if (e.inscriptionActive && e.repondreAvant != null)
            _fact(
              theme,
              'Répondre avant',
              '${formatEventDay(e.repondreAvant!, reference: now)}, ${formatEventHour(e.repondreAvant!)}',
            ),
          if (e.description != null && e.description!.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(e.description!, style: theme.textTheme.bodyLarge),
          ],
          if (e.statut == EventStatus.publie || e.statut == EventStatus.annule)
            ..._participantsSection(theme, e),
          if (e.statut == EventStatus.publie) ..._responseSection(theme, e),
          if (e.statut == EventStatus.publie || e.statut == EventStatus.annule) ...[
            const SizedBox(height: 20),
            Align(
              alignment: Alignment.centerLeft,
              child: WrappingButton.outlined(
                onPressed: _calendarBusy ? null : _addToCalendar,
                icon: const Icon(Icons.event_available_outlined),
                label: const Text('Ajouter à mon agenda'),
              ),
            ),
            Semantics(
              liveRegion: true,
              child: Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(_calendarMessage ?? '', style: theme.textTheme.bodyMedium),
              ),
            ),
          ],
        ],
      ),
    );
  }

  List<Widget> _banner(ThemeData theme, AgendaEvent e, DateTime now) {
    String? title;
    String? body;
    IconData icon = Icons.info_outline;
    switch (e.statutAffiche) {
      case EventDisplayStatus.annule:
        title = e.annuleAt == null ? 'Annulé' : 'Annulé le ${formatEventDay(e.annuleAt!, reference: now)}';
        body = '${e.motifAnnulation != null && e.motifAnnulation!.isNotEmpty ? 'Motif : ${e.motifAnnulation}' : "Aucun motif n'a été indiqué."}\nLes réponses sont closes : les participants ont été prévenus.';
        icon = Icons.cancel_outlined;
      case EventDisplayStatus.enAttenteValidation:
        title = 'En attente de validation';
        body = 'Un administrateur ou un modérateur doit valider cette proposition avant qu\'elle soit publiée.';
        icon = Icons.schedule;
      case EventDisplayStatus.refuse:
        title = 'Proposition refusée';
        body = e.motifRefus != null && e.motifRefus!.isNotEmpty
            ? 'Motif : ${e.motifRefus}'
            : "Aucun motif n'a été indiqué.";
        icon = Icons.block;
      default:
        return const [];
    }
    return [
      Container(
        width: double.infinity,
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          border: Border.all(color: theme.colorScheme.error, width: 1.5),
          borderRadius: BorderRadius.circular(6),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: theme.colorScheme.error),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                  Text(body),
                ],
              ),
            ),
          ],
        ),
      ),
    ];
  }

  Widget _fact(ThemeData theme, String label, String value) => Padding(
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

  List<Widget> _participantsSection(ThemeData theme, AgendaEvent e) {
    final totals = e.totaux;
    final places = eventPlacesText(e);
    final summary = [
      participantsCountText(totals.vient),
      if (totals.peutEtre > 0) '${totals.peutEtre} peut-être',
      if (totals.enAttente > 0) "${totals.enAttente} en liste d'attente",
      ?places,
    ].join(' · ');
    final p = _participants;
    List<Widget> names(String title, List<EventParticipant>? list) {
      if (list == null || list.isEmpty) return const [];
      return [
        const SizedBox(height: 8),
        Semantics(
          header: true,
          child: Text(title, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
        ),
        for (final person in list)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 2),
            child: Text('${person.nom}${person.personnes > 1 ? ' (${person.personnes} personnes)' : ''}'),
          ),
      ];
    }

    return [
      const SizedBox(height: 20),
      Semantics(
        header: true,
        child: Text('Participants', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
      ),
      const SizedBox(height: 4),
      Semantics(liveRegion: true, child: Text(summary)),
      if (p != null && p.hasNames) ...[
        ...names('Ils viennent', p.vient),
        ...names('Peut-être', p.peutEtre),
        ...names("En liste d'attente", p.enAttente),
        ...names('Ne viennent pas', p.neVientPas),
      ] else if (e.visibiliteParticipants == ParticipantsVisibility.nombre)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(
            'Pour cet événement, seul le nombre de participants est affiché, jamais leurs noms.',
            style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
        ),
    ];
  }

  List<Widget> _responseSection(ThemeData theme, AgendaEvent e) {
    final mine = myResponseText(e.maReponse);
    final closed = eventClosedText(e);
    final pressed = e.maReponse?.reponse == EventResponseKind.enAttente
        ? EventResponseKind.vient
        : e.maReponse?.reponse;
    return [
      const SizedBox(height: 20),
      Semantics(
        header: true,
        child: Text('Votre réponse', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
      ),
      if (mine != null)
        Padding(padding: const EdgeInsets.only(top: 4), child: Text(mine)),
      if (e.canRespond) ...[
        const SizedBox(height: 10),
        Semantics(
          container: true,
          label: 'Nombre de personnes : $_people, de 1 à ${e.personnesMax}, vous compris',
          child: Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 4,
            children: [
              ExcludeSemantics(
                child: Text('Nombre de personnes (1 à ${e.personnesMax}, vous compris)'),
              ),
              IconButton(
                tooltip: 'Une personne de moins',
                icon: const Icon(Icons.remove_circle_outline),
                onPressed: _people > 1 ? () => setState(() => _people--) : null,
              ),
              ExcludeSemantics(
                child: Text('$_people', style: theme.textTheme.titleMedium),
              ),
              IconButton(
                tooltip: 'Une personne de plus',
                icon: const Icon(Icons.add_circle_outline),
                onPressed: _people < e.personnesMax ? () => setState(() => _people++) : null,
              ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final kind in requestableResponses)
              Semantics(
                button: true,
                toggled: pressed == kind,
                label: pressed == kind
                    ? '${kind.label}, sélectionné'
                    : kind.label,
                excludeSemantics: true,
                onTap: () => _respond(kind),
                child: pressed == kind
                    ? WrappingButton.filled(
                        onPressed: () => _respond(kind),
                        icon: const Icon(Icons.check),
                        label: Text(kind.label),
                      )
                    : OutlinedButton(
                        onPressed: () => _respond(kind),
                        child: Text(kind.label),
                      ),
              ),
          ],
        ),
        if (e.complet)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              e.listeAttenteActive
                  ? "L'événement est complet : « Je viens » vous place en liste d'attente, et vous êtes prévenu dès qu'une place se libère."
                  : "L'événement est complet : « Je viens » est refusé.",
            ),
          ),
      ] else if (closed != null)
        Padding(padding: const EdgeInsets.only(top: 6), child: Text(closed)),
      // Région vivante toujours présente : annonce discrète, sans déplacer le focus.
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
          child: Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
        ),
    ];
  }
}
