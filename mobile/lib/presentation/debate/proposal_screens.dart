/// Proposer un sujet (tout membre actif, projet non clos) et créer un projet
/// (administrateurs et modérateurs).
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/access_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/models.dart';
import '../../domain/result.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import 'debate_fields.dart';
import 'debate_providers.dart';
import 'debate_widgets.dart';
import 'submit_flow.dart';
import 'title_detail_form.dart';

/// Message sur la suite d'une proposition, selon le statut renvoyé.
String proposalFollowUp(Sujet s) => s.status == 'EN_ATTENTE_VALIDATION'
    ? 'Votre proposition sera examinée par un administrateur ou un modérateur.'
    : 'Votre proposition est publiée : le sujet est ouvert.';

class SujetProposalScreen extends ConsumerWidget {
  const SujetProposalScreen({super.key, required this.projectId});

  final String projectId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final project = ref.watch(projectProvider(projectId));
    final me = ref.watch(meProvider);
    Widget loading() => Scaffold(
          appBar: AppBar(title: const Text('Proposer un sujet')),
          body: const LoadingIndicator(label: 'Chargement du projet'),
        );
    final p = project.asData?.value;
    final m = me.asData?.value;
    if (p == null || m == null) return loading();
    if (p is Err<Project> || m is Err<Me>) {
      final f = p.failureOrNull ?? m.failureOrNull ?? const NotFoundFailure();
      return Scaffold(
        appBar: AppBar(title: const Text('Proposer un sujet')),
        body: FailurePanel(
          failure: f,
          onRetry: () {
            ref.invalidate(projectProvider(projectId));
            ref.invalidate(meProvider);
          },
        ),
      );
    }
    final proj = (p as Ok<Project>).value;
    final membership = (m as Ok<Me>).value.membershipOf(proj.groupId);
    String? blocked;
    if (!(membership?.isActive ?? false)) {
      blocked = 'Seul un membre actif du groupe peut proposer un sujet.';
    } else if (proj.closed) {
      blocked = projectClosedMessage;
    } else if (m.value.deletionRequested) {
      blocked = writeBlockMessage(ParticipationBlock.deletionPending);
    }
    final repo = ref.read(proposalRepositoryProvider);
    final userId = m.value.id;
    return TitleDetailForm(
      screenTitle: 'Proposer un sujet',
      intro: 'Dans le projet « ${proj.name} ».',
      titleLabel: 'Titre du sujet',
      titleMax: DebateLimits.sujetTitle,
      titleHint: 'Par exemple : Remplacer les bancs de la place',
      detailLabel: 'Description',
      detailMax: DebateLimits.sujetDescription,
      detailRequired: true,
      submitLabel: 'Proposer ce sujet',
      announcement: 'Votre proposition est envoyée.',
      blockedMessage: blocked,
      send: (title, description) async {
        final result = await repo.proposeSujet(projectId, title: title, description: description);
        if (result case Ok(:final value) when context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(proposalFollowUp(value))),
          );
        }
        return result.map((s) => s.id);
      },
      exists: (title) async => (await ref.read(groupRepositoryProvider).listSujets(projectId)).map(
        (list) => Snapshot(list.where((s) => s.authorUserId == userId && s.title.trim() == title.trim()).length),
      ),
      onDone: (id) {
        ref.invalidate(sujetsProvider(projectId));
        if (id == null) {
          context.pop();
        } else {
          context.pushReplacement('/sujets/${Uri.encodeComponent(id)}');
        }
      },
    );
  }
}

class ProjectFormScreen extends ConsumerStatefulWidget {
  const ProjectFormScreen({super.key, required this.groupId});

  final String groupId;

  @override
  ConsumerState<ProjectFormScreen> createState() => _ProjectFormScreenState();
}

class _ProjectFormScreenState extends ConsumerState<ProjectFormScreen> {
  final _name = TextEditingController();
  final _fields = {for (final k in const ['pourquoi', 'quoi', 'qui', 'quand']) k: TextEditingController()};
  final _nameFocus = FocusNode();
  final _flow = SubmitFlow();
  String? _nameError;
  String? _fieldError;

  static const _labels = {
    'pourquoi': 'Pourquoi ce projet ?',
    'quoi': 'Quoi ?',
    'qui': 'Qui ?',
    'quand': 'Quand ?',
  };

  @override
  void dispose() {
    _name.dispose();
    for (final c in _fields.values) {
      c.dispose();
    }
    _nameFocus.dispose();
    _flow.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final nameProblem = validateText(
      _name.text,
      label: 'Nom du projet',
      max: DebateLimits.projectName,
      min: DebateLimits.projectNameMin,
    );
    String? fieldProblem;
    for (final e in _fields.entries) {
      fieldProblem ??= validateText(
        e.value.text,
        label: _labels[e.key]!,
        max: DebateLimits.projectField,
        required: false,
      );
    }
    if (nameProblem != null || fieldProblem != null) {
      setState(() {
        _nameError = nameProblem;
        _fieldError = fieldProblem;
      });
      if (nameProblem != null) _nameFocus.requestFocus();
      return;
    }
    setState(() {
      _nameError = null;
      _fieldError = null;
    });
    final result = await _flow.send<Project>(
      () => ref.read(proposalRepositoryProvider).createProject(
            widget.groupId,
            name: _name.text,
            pourquoi: _fields['pourquoi']!.text,
            quoi: _fields['quoi']!.text,
            qui: _fields['qui']!.text,
            quand: _fields['quand']!.text,
          ),
      baseline: _snapshot,
    );
    if (!mounted || result == null) return;
    switch (result) {
      case Ok(:final value):
        ref.read(announcerProvider).announce('Projet créé.');
        ref.invalidate(projectsProvider(widget.groupId));
        context.pushReplacement('/projets/${Uri.encodeComponent(value.id)}');
      case Err(:final failure):
        if (failure is RejectedFailure && failure.fieldErrors.isNotEmpty) {
          setState(() => _nameError = failure.fieldErrors['name']);
          _nameFocus.requestFocus();
        }
    }
  }

  Future<Result<Snapshot>> _snapshot() async {
    final name = _name.text.trim();
    final me = ref.read(meProvider).asData?.value;
    final userId = me is Ok<Me> ? me.value.id : null;
    final list = await ref.read(groupRepositoryProvider).listProjects(widget.groupId);
    return list.map(
      (all) => Snapshot(all.where((p) => p.createdByUserId == userId && p.name.trim() == name).length),
    );
  }

  Future<void> _verify() async {
    final found = await _flow.verify(_snapshot);
    if (!mounted || !found) return;
    ref.invalidate(projectsProvider(widget.groupId));
    ref.read(announcerProvider).announce('Projet créé.');
    context.pop();
  }

  @override
  Widget build(BuildContext context) {
    final membership = membershipIn(ref, widget.groupId);
    final allowed = membership != null &&
        membership.isActive &&
        (membership.role == GroupRole.administrateur || membership.role == GroupRole.moderateur);
    return Scaffold(
      appBar: AppBar(title: const Text('Créer un projet'), actions: const [BellButton()]),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            if (!allowed && membership != null)
              const NoticeBox(
                live: true,
                icon: Icons.lock_outline,
                text: 'Seuls les administrateurs et les modérateurs du groupe peuvent créer un projet.',
              ),
            Semantics(
              header: true,
              child: Text(
                'Créer un projet',
                style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
              ),
            ),
            DebateTextField(
              controller: _name,
              focusNode: _nameFocus,
              label: 'Nom du projet',
              max: DebateLimits.projectName,
              errorText: _nameError,
            ),
            for (final e in _labels.entries)
              DebateTextField(
                controller: _fields[e.key]!,
                label: e.value,
                max: DebateLimits.projectField,
                required: false,
                minLines: 2,
                maxLines: 5,
              ),
            if (_fieldError != null) NoticeBox(text: _fieldError!, icon: Icons.error_outline, error: true, live: true),
            SubmitStatus(flow: _flow, onVerify: _verify, onResend: _submit),
            gap8,
            SubmitButton(flow: _flow, label: 'Créer le projet', onPressed: _submit),
          ],
        ),
      ),
    );
  }
}
