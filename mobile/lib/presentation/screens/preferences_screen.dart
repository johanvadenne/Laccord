import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/failure.dart';
import '../../domain/group_models.dart';
import '../../domain/models.dart';
import '../../domain/result.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/filter_dropdown.dart';
import '../widgets/poll_widgets.dart' show PollChoiceTile;
import '../widgets/wrapping_button.dart';

/// Préférences de notification par e-mail : générale, puis par groupe. Le
/// centre de notifications garde toujours l'historique complet.
class PreferencesScreen extends ConsumerStatefulWidget {
  const PreferencesScreen({super.key});

  @override
  ConsumerState<PreferencesScreen> createState() => _PreferencesScreenState();
}

class _PreferencesScreenState extends ConsumerState<PreferencesScreen> {
  /// Valeur affichée (optimiste pendant l'enregistrement).
  NotificationPreferences? _prefs;

  /// Dernière valeur CONFIRMÉE par le serveur : c'est elle qu'on remet quand un
  /// enregistrement échoue, même après plusieurs modifications successives.
  NotificationPreferences? _confirmed;
  List<Group>? _groups;
  AppFailure? _failure;
  AppFailure? _groupsFailure;
  bool _loading = true;
  String? _status;
  String? _error;

  /// Numéro de la dernière demande par clé (`general` ou identifiant de
  /// groupe) : la réponse d'une demande périmée est ignorée.
  final Map<String, int> _sequence = {};
  int _loadGeneration = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final generation = ++_loadGeneration;
    setState(() {
      _loading = true;
      _failure = null;
      _groupsFailure = null;
    });
    final results = await Future.wait([
      ref.read(preferencesRepositoryProvider).load(),
      ref.read(groupRepositoryProvider).listGroups(),
    ]);
    if (!mounted || generation != _loadGeneration) return;
    final prefs = results[0] as Result<NotificationPreferences>;
    final groups = results[1] as Result<List<Group>>;
    setState(() {
      _loading = false;
      switch (prefs) {
        case Ok(:final value):
          _prefs = value;
          _confirmed = value;
        case Err(:final failure):
          _prefs = null;
          _confirmed = null;
          _failure = failure;
      }
      switch (groups) {
        case Ok(:final value):
          _groups = value.where((g) => g.isActive).toList();
        case Err(:final failure):
          _groups = null;
          _groupsFailure = failure;
      }
    });
  }

  Future<void> _setGeneral(EmailChannel channel) async {
    final before = _prefs;
    if (before == null || before.general == channel) return;
    final seq = (_sequence['general'] ?? 0) + 1;
    _sequence['general'] = seq;
    setState(() {
      _prefs = before.withGeneral(channel); // optimiste
      _error = null;
      _status = 'Enregistrement…';
    });
    final result = await ref.read(preferencesRepositoryProvider).setGeneral(channel);
    if (!mounted || _sequence['general'] != seq) return;
    switch (result) {
      case Ok(:final value):
        _confirmed = _confirmed?.withGeneral(value);
        setState(() {
          _prefs = _prefs?.withGeneral(value);
          _status = 'Préférence générale enregistrée.';
        });
        ref.read(announcerProvider).announce('Préférence générale enregistrée.');
      case Err(:final failure):
        setState(() {
          // Retour à la dernière valeur confirmée par le serveur.
          _prefs = _prefs?.withGeneral((_confirmed ?? before).general);
          _status = null;
          _error = failure.userMessage;
        });
    }
  }

  Future<void> _setGroup(Group g, GroupNotificationMode mode) async {
    final before = _prefs;
    if (before == null || before.modeFor(g.id) == mode) return;
    final seq = (_sequence[g.id] ?? 0) + 1;
    _sequence[g.id] = seq;
    setState(() {
      _prefs = before.withGroup(g.id, mode);
      _error = null;
      _status = 'Enregistrement…';
    });
    final result = await ref.read(preferencesRepositoryProvider).setGroup(g.id, mode);
    if (!mounted || _sequence[g.id] != seq) return;
    switch (result) {
      case Ok(:final value):
        _confirmed = _confirmed?.withGroup(g.id, value);
        setState(() {
          _prefs = _prefs?.withGroup(g.id, value);
          _status = 'Préférence enregistrée pour ${g.name}.';
        });
        ref.read(announcerProvider).announce('Préférence enregistrée pour ${g.name}.');
      case Err(:final failure):
        setState(() {
          // Retour à la dernière valeur confirmée par le serveur.
          _prefs = _prefs?.withGroup(g.id, (_confirmed ?? before).modeFor(g.id));

          _status = null;
          _error = failure.userMessage;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Préférences de notification')),
      body: SafeArea(child: _body(context)),
    );
  }

  Widget _body(BuildContext context) {
    if (_loading) return const LoadingIndicator(label: 'Chargement des préférences');
    final prefs = _prefs;
    if (_failure != null || prefs == null) {
      return FailurePanel(failure: _failure ?? const ServerFailure(), onRetry: _load);
    }
    final theme = Theme.of(context);
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            "Le centre de notifications garde toujours l'historique de tous les événements qui vous concernent, quelles que soient vos préférences : elles ne gouvernent que l'envoi d'e-mails.",
            style: theme.textTheme.bodyLarge,
          ),
          const SizedBox(height: 16),
          Semantics(
            liveRegion: true,
            child: Text(_status ?? '', style: theme.textTheme.bodyMedium),
          ),
          if (_error != null)
            Semantics(
              liveRegion: true,
              child: Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
            ),
          const SizedBox(height: 8),
          Semantics(
            header: true,
            child: Text(
              'Préférence générale',
              style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
            ),
          ),
          const SizedBox(height: 4),
          Text('E-mail', style: theme.textTheme.titleSmall),
          for (final channel in EmailChannel.values)
            PollChoiceTile(
              text: channel.label,
              selected: prefs.general == channel,
              multiple: false,
              onTap: () => _setGeneral(channel),
            ),
          const SizedBox(height: 24),
          Semantics(
            header: true,
            child: Text(
              'Par groupe',
              style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Une surcharge ponctuelle pour un groupe précis où vous êtes moins actif, par exemple.',
            style: theme.textTheme.bodyMedium,
          ),
          ..._groupSection(prefs),
        ],
      ),
    );
  }

  List<Widget> _groupSection(NotificationPreferences prefs) {
    final groupsFailure = _groupsFailure;
    if (groupsFailure != null) {
      return [
        const SizedBox(height: 8),
        Text(groupsFailure.userMessage),
        WrappingButton.outlined(
          onPressed: _load,
          icon: const Icon(Icons.refresh),
          label: const Text('Réessayer'),
        ),
      ];
    }
    final groups = _groups ?? const <Group>[];
    if (groups.isEmpty) {
      return const [
        SizedBox(height: 8),
        Text("Vous n'êtes membre d'aucun groupe pour l'instant."),
      ];
    }
    return [
      for (final g in groups)
        Padding(
          padding: const EdgeInsets.only(top: 12),
          child: FilterDropdown<GroupNotificationMode>(
            label: g.name,
            value: prefs.modeFor(g.id),
            options: [
              for (final m in GroupNotificationMode.values) (m, m.label),
            ],
            onChanged: (m) {
              if (m != null) _setGroup(g, m);
            },
          ),
        ),
    ];
  }
}
