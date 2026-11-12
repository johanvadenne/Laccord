/// Points d'accord et compte rendu, en lecture (tranche 16).
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/paris_dates.dart';
import '../../domain/result.dart';
import '../../domain/review_models.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/level_badge.dart' show TagChip;
import 'admin_actions.dart';
import 'debate_providers.dart';
import 'debate_widgets.dart';
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';

String _short(String text, [int max = 80]) {
  final t = text.trim();
  return t.runes.length <= max ? t : '${String.fromCharCodes(t.runes.take(max - 1))}…';
}

/// Ratios D'accord par camp, en texte.
String pointRatioText(PointAccord p) =>
    'Pour : ${p.pourAgree} D’accord sur ${p.pourTotal} · '
    'Contre : ${p.contreAgree} D’accord sur ${p.contreTotal}';

class PointAccordTile extends StatelessWidget {
  const PointAccordTile({super.key, required this.point, this.onOpen, this.onValidate});

  final PointAccord point;
  final void Function(String argumentId)? onOpen;

  /// Réservé à l'administration : valide ce point d'accord (en cours).
  final Future<void> Function(PointAccord point)? onValidate;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        border: Border.all(color: theme.colorScheme.outline, width: 1.5),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          TagChip(
            label: point.status.label,
            icon: point.status == PointAccordStatus.valide ? Icons.check_circle_outline : Icons.hourglass_empty,
          ),
          gap8,
          if (onOpen != null)
            LinkRow(
              label: 'Voir la contribution concernée : « ${_short(point.text)} »',
              onTap: () => onOpen!(point.argumentId),
            )
          else
            Text('« ${_short(point.text, 200)} »'),
          HintText(pointRatioText(point)),
          if (onValidate != null && point.status == PointAccordStatus.enCours)
            ActionButton(
              label: 'Valider ce point d’accord',
              icon: Icons.check_circle_outline,
              onPressed: () => onValidate!(point),
            ),
        ],
      ),
    );
  }
}

/// Bloc « Points d'accord » de la page du sujet : jusqu'à 3, masqué tant qu'il
/// n'y en a aucun (R-642).
class PointsAccordSection extends StatelessWidget {
  const PointsAccordSection({
    super.key,
    required this.sujetId,
    required this.points,
    this.onOpen,
    this.onValidate,
  });

  final String sujetId;
  final PointsAccord points;
  final void Function(String argumentId)? onOpen;
  final Future<void> Function(PointAccord point)? onValidate;

  @override
  Widget build(BuildContext context) {
    if (points.top.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle("Points d'accord"),
        const HintText('Des raisons d’être sur lesquelles les deux camps (Pour et Contre) s’accordent largement.'),
        gap8,
        for (final p in points.top) PointAccordTile(point: p, onOpen: onOpen, onValidate: onValidate),
        if (points.othersCount > 0)
          LinkRow(
            label: 'Voir les ${points.othersCount} autres points d’accord',
            onTap: () => context.push('/sujets/${Uri.encodeComponent(sujetId)}/points-accord'),
          ),
      ],
    );
  }
}

/// Les autres points d'accord (`/points-accord/autres`).
class PointsAccordScreen extends ConsumerStatefulWidget {
  const PointsAccordScreen({super.key, required this.sujetId});

  final String sujetId;

  @override
  ConsumerState<PointsAccordScreen> createState() => _PointsAccordScreenState();
}

class _PointsAccordScreenState extends ConsumerState<PointsAccordScreen> {
  List<PointAccord>? _points;
  AppFailure? _failure;
  bool _loading = true;
  int _generation = 0;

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
    setState(() {
      _loading = _points == null;
      _failure = null;
    });
    final result = await ref.read(reviewRepositoryProvider).otherPointsAccord(widget.sujetId);
    if (!mounted || generation != _generation) return;
    setState(() {
      _loading = false;
      switch (result) {
        case Ok(:final value):
          _points = value;
        case Err(:final failure):
          _points = null;
          _failure = failure;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final points = _points;
    return Scaffold(
      appBar: AppBar(title: const Text("Points d'accord"), actions: const [BellButton()]),
      body: SafeArea(
        child: _loading
            ? const LoadingIndicator(label: "Chargement des points d'accord")
            : _failure != null
                ? FailurePanel(failure: _failure!, onRetry: _load)
                : ListView(
                    padding: const EdgeInsets.all(20),
                    children: [
                      SectionTitle("Autres points d'accord (${points!.length})", top: 0),
                      if (points.isEmpty) const HintText("Il n'y a pas d'autre point d'accord pour le moment."),
                      for (final p in points)
                        PointAccordTile(
                          point: p,
                          onOpen: (id) => context.go(
                            '/sujets/${Uri.encodeComponent(widget.sujetId)}?argument=${Uri.encodeComponent(id)}',
                          ),
                        ),
                    ],
                  ),
      ),
    );
  }
}

/// Compte rendu du débat : en bref, sections dans l'ordre de l'API, statut,
/// notes de l'administrateur signées, résultat du vote quand il existe.
class CompteRenduScreen extends ConsumerStatefulWidget {
  const CompteRenduScreen({super.key, required this.sujetId});

  final String sujetId;

  @override
  ConsumerState<CompteRenduScreen> createState() => _CompteRenduScreenState();
}

class _CompteRenduScreenState extends ConsumerState<CompteRenduScreen> {
  CompteRendu? _cr;
  AppFailure? _failure;
  AppFailure? _refreshFailure;
  DateTime? _loadedAt;
  bool _loading = true;
  int _generation = 0;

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
    final had = _cr != null;
    setState(() {
      _loading = !had;
      _failure = null;
      _refreshFailure = null;
    });
    final result = await ref.read(reviewRepositoryProvider).compteRendu(widget.sujetId);
    if (!mounted || generation != _generation) return;
    setState(() {
      _loading = false;
      switch (result) {
        case Ok(:final value):
          _cr = value;
          _loadedAt = ref.read(clockProvider)();
        case Err(:final failure):
          if (had && !SujetPageController.clearsContent(failure)) {
            _refreshFailure = failure;
          } else {
            _cr = null;
            _failure = failure;
          }
      }
    });
  }

  Future<void> _reportSection(CompteRendu cr, CompteRenduSection section) async {
    final repo = ref.read(adminRepositoryProvider);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheet) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(sheet).bottom),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: CompteRenduReportForm(
            sectionTitle: section.titre,
            send: (motif, commentaire) => repo.reportCompteRendu(
              cr.id,
              sectionCle: section.cle,
              motif: motif,
              commentaire: commentaire,
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<int>(debateResyncProvider, (_, _) => unawaited(_load()));
    final page = ref.watch(sujetPageProvider(widget.sujetId));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Compte rendu'),
        actions: [
          IconButton(tooltip: 'Actualiser', icon: const Icon(Icons.refresh), onPressed: _load),
          const BellButton(),
        ],
      ),
      body: SafeArea(child: _body(context, page)),
    );
  }

  Widget _body(BuildContext context, SujetPageState page) {
    if (_loading || page.loading) return const LoadingIndicator(label: 'Chargement du compte rendu');
    final cr = _cr;
    final data = page.data;
    if (cr == null || data == null) {
      final f = _failure ?? page.failure ?? const NotFoundFailure();
      if (f is NotFoundFailure) {
        return const EmptyState(
          icon: Icons.description_outlined,
          title: 'Pas de compte rendu',
          message: "Aucun compte rendu n'a encore été généré pour ce sujet, ou il est introuvable.",
        );
      }
      if (f is ForbiddenFailure) {
        return const EmptyState(
          icon: Icons.lock_outline,
          title: 'Compte rendu inaccessible',
          message: "Ce sujet est introuvable, ou vous n'y avez pas accès.",
        );
      }
      return FailurePanel(failure: f, onRetry: _load);
    }
    final theme = Theme.of(context);
    String author(String id) => memberAuthorLabel(id, data.userId, data.names);
    final intro = cr.notes.where((n) => n.type == CompteRenduNoteType.introduction);
    final others = cr.notes.where((n) => n.type == CompteRenduNoteType.note);
    final conclusion = cr.notes.where((n) => n.type == CompteRenduNoteType.conclusion);
    Widget note(CompteRenduNote n) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SectionTitle(n.type.label),
            Text(n.text),
            HintText('— ${author(n.authorUserId)}, note signée'),
          ],
        );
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
          Semantics(
            header: true,
            child: Text(
              'Compte rendu du débat',
              style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
            ),
          ),
          gap8,
          TagChip(
            label: cr.status.label,
            icon: cr.status == CompteRenduStatus.approuve ? Icons.verified_outlined : Icons.edit_note,
          ),
          if (cr.status == CompteRenduStatus.enRelecture && cr.relectureDeadline != null)
            HintText('Relecture jusqu’au ${formatDayWithYear(cr.relectureDeadline!)}.'),
          const SectionTitle('En bref'),
          if (cr.enBref.isEmpty)
            const HintText('Rien à signaler.')
          else
            for (final line in cr.enBref)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('• '),
                    Expanded(child: Text(line)),
                  ],
                ),
              ),
          for (final n in intro) note(n),
          for (final s in cr.sections) ...[
            SectionTitle(s.titre),
            if (protectedCompteRenduSections.contains(s.cle))
              const HintText('Cette section ne peut pas être modifiée (résultat déjà établi).'),
            if (s.lignes.isEmpty)
              const HintText('Rien à afficher dans cette section.')
            else
              for (final l in s.lignes)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Text(
                    l.texte,
                    style: l.texte.startsWith('[Retiré]') ? const TextStyle(fontStyle: FontStyle.italic) : null,
                  ),
                ),
            if (data.access.canWrite &&
                cr.status == CompteRenduStatus.enRelecture &&
                !protectedCompteRenduSections.contains(s.cle))
              ActionButton(
                label: 'Signaler un problème sur cette section',
                icon: Icons.flag_outlined,
                onPressed: () => _reportSection(cr, s),
              ),
          ],
          if (cr.resultat != null) ...[
            const SectionTitle('Résultat du vote'),
            Text(
              '${cr.resultat!.verdict == 'VALIDE' ? 'Validé' : 'Refusé au vote'} · ${cr.resultat!.motifLabel}',
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            Text(
              'Pour : ${cr.resultat!.pour} · Contre : ${cr.resultat!.contre} · '
              'Abstention : ${cr.resultat!.abstention}',
            ),
          ],
          for (final n in others) note(n),
          for (final n in conclusion) note(n),
          gap16,
        ],
      ),
    );
  }
}
