/// Vote final secret (tranche 16).
///
/// Secret : la valeur choisie n'existe que dans l'état de cet écran (libéré à
/// la sortie) ; elle n'est ni écrite sur le disque, ni journalisée, ni placée
/// dans une URL. Le résultat n'est affiché que lorsque l'API dit `revealed`.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/access_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../../domain/vote_final_models.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/selectable_chip.dart';
import '../widgets/wrapping_button.dart';
import 'admin_actions.dart';
import 'debate_fields.dart';
import 'debate_providers.dart';
import 'debate_widgets.dart';
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';
import 'vote_final_results.dart';

/// Texte d'un dépouillement en cours (503 CONVERSION_PENDING / SEALING_PENDING).
const String countingMessage =
    'Le dépouillement est en cours, rien n’est perdu. Réessayez dans un instant.';

class VoteFinalScreen extends ConsumerStatefulWidget {
  const VoteFinalScreen({super.key, required this.sujetId});

  final String sujetId;

  @override
  ConsumerState<VoteFinalScreen> createState() => _VoteFinalScreenState();
}

class _VoteFinalScreenState extends ConsumerState<VoteFinalScreen> {
  FinalVoteState? _state;
  AppFailure? _failure;
  bool _loading = true;
  int _generation = 0;

  // Brouillon du vote : en mémoire, le temps de l'écran seulement.
  FinalVoteValue? _choice;
  bool _choiceTouched = false;
  final _comment = TextEditingController();
  String? _commentError;
  bool _reviewing = false;
  bool _sending = false;
  AppFailure? _castFailure;
  String? _confirmation;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    _generation++;
    _comment.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final generation = ++_generation;
    setState(() {
      _loading = _state == null;
      _failure = null;
    });
    final result = await ref.read(voteFinalRepositoryProvider).state(widget.sujetId);
    if (!mounted || generation != _generation) return;
    switch (result) {
      case Ok(:final value):
        setState(() {
          _loading = false;
          _state = value;
          // La sélection de l'utilisateur prime sur la relecture.
          if (!_choiceTouched) _choice = value.ownVote;
        });
      case Err(:final failure):
        setState(() {
          _loading = false;
          // Jamais de résultat partiel ni périmé après un échec.
          _state = null;
          _failure = failure;
        });
    }
  }

  Future<void> _cast() async {
    final choice = _choice;
    if (choice == null || _sending) return;
    setState(() {
      _sending = true;
      _castFailure = null;
    });
    ++_generation;
    final result = await ref.read(voteFinalRepositoryProvider).cast(
          widget.sujetId,
          choice,
          commentaire: _comment.text,
        );
    if (!mounted) return;
    switch (result) {
      case Ok(:final value):
        final until = _deadlineText();
        final text = 'Vous avez voté ${value.ownVote?.label ?? choice.label}'
            ' · modifiable jusqu’à $until';
        setState(() {
          _sending = false;
          _reviewing = false;
          _choiceTouched = false;
          _comment.clear();
          _confirmation = text;
          _state = FinalVoteState(
            revealed: false,
            participantCount: value.participantCount,
            activeMemberCount: value.activeMemberCount,
            warnLowParticipation: value.warnLowParticipation,
            ownVote: value.ownVote ?? choice,
          );
          _choice = value.ownVote ?? choice;
        });
        ref.read(announcerProvider).announce(text);
      case Err(:final failure):
        setState(() {
          _sending = false;
          _castFailure = failure;
          _reviewing = false;
        });
        // Vote clos entre-temps : la page se relit.
        if (failure is RejectedFailure || failure is ForbiddenFailure) {
          unawaited(ref.read(sujetPageProvider(widget.sujetId).notifier).load());
          unawaited(_load());
        }
    }
  }

  Future<void> _mask(FinalVoteComment comment) async {
    final done = await showReasonSheet(
      context,
      title: 'Masquer ce commentaire',
      fieldLabel: 'Motif du masquage',
      max: DebateLimits.maskMotif,
      submitLabel: 'Confirmer le masquage',
      intro: 'Le commentaire restera visible comme masqué, avec la mention du masquage.',
      send: (reason) => ref.read(adminRepositoryProvider).maskVoteComment(comment.id, reason),
    );
    if (done && mounted) {
      ref.read(announcerProvider).announce('Commentaire masqué.');
      await _load();
    }
  }

  String _deadlineText() {
    final data = ref.read(sujetPageProvider(widget.sujetId)).data;
    final end = data == null ? null : stageDeadline(data.sujet);
    return end == null ? 'l’échéance' : formatDeadlineFull(end);
  }

  void _review() {
    final problem = validateText(
      _comment.text,
      label: 'Commentaire',
      max: DebateLimits.voteComment,
      required: false,
    );
    if (_choice == null) {
      setState(() => _commentError = null);
      return;
    }
    if (problem != null) {
      setState(() => _commentError = problem);
      return;
    }
    setState(() {
      _commentError = null;
      _reviewing = true;
      _confirmation = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(realtimeSyncProvider);
    ref.listen<int>(debateResyncProvider, (_, _) => unawaited(_load()));
    final page = ref.watch(sujetPageProvider(widget.sujetId));
    return Scaffold(
      appBar: AppBar(title: const Text('Vote final'), actions: const [BellButton()]),
      body: SafeArea(child: _body(context, page)),
    );
  }

  Widget _body(BuildContext context, SujetPageState page) {
    if (_loading || page.loading) return const LoadingIndicator(label: 'Chargement du vote final');
    final data = page.data;
    if (data == null) {
      return FailurePanel(
        failure: page.failure ?? const NotFoundFailure(),
        onRetry: () => ref.read(sujetPageProvider(widget.sujetId).notifier).load(),
      );
    }
    final failure = _failure;
    if (failure != null) return _failurePanel(failure);
    final state = _state;
    if (state == null) return const LoadingIndicator(label: 'Chargement du vote final');
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Semantics(
          header: true,
          child: Text(
            'Vote final : ${data.sujet.title}',
            style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        if (state.revealed)
          VoteFinalResultView(
            state: state,
            onMask: data.access.isAdmin ? (c) => _mask(c) : null,
          )
        else
          ..._open(context, data, state),
        gap16,
        LinkRow(
          label: 'Voir le compte rendu',
          onTap: () => context.push('/sujets/${Uri.encodeComponent(widget.sujetId)}/compte-rendu'),
        ),
      ],
    );
  }

  Widget _failurePanel(AppFailure failure) {
    if (failure is UnavailableFailure) {
      final seconds = failure.retryAfterSeconds;
      return Padding(
        padding: const EdgeInsets.all(20),
        child: NoticeBox(
          icon: Icons.hourglass_top,
          live: true,
          title: 'Dépouillement en cours',
          text: seconds == null
              ? countingMessage
              : '$countingMessage (environ $seconds s)',
          action: WrappingButton.outlined(
            onPressed: _load,
            icon: const Icon(Icons.refresh),
            label: const Text('Réessayer'),
          ),
        ),
      );
    }
    if (failure is NotFoundFailure || failure is ForbiddenFailure) {
      return const EmptyState(
        icon: Icons.lock_outline,
        title: 'Vote final inaccessible',
        message: "Ce sujet est introuvable, ou vous n'y avez pas accès.",
      );
    }
    return FailurePanel(failure: failure, onRetry: _load);
  }

  List<Widget> _open(BuildContext context, SujetData data, FinalVoteState state) {
    final access = data.access;
    final deadline = stageDeadlineText(data.sujet, ref.watch(clockProvider)());
    final people = state.participantCount;
    final canVote = access.canVoteFinal;
    return [
      if (deadline != null) HintText('Échéance : $deadline'),
      const SectionTitle('Proposition soumise au vote'),
      Text(data.sujet.title, style: const TextStyle(fontWeight: FontWeight.w600)),
      if (data.sujet.description.isNotEmpty) Text(data.sujet.description),
      const SectionTitle('Participation'),
      Semantics(
        container: true,
        liveRegion: true,
        child: Text(
          '$people ${people < 2 ? 'votant' : 'votants'} sur '
          '${state.activeMemberCount} membres actifs',
        ),
      ),
      const HintText(
        'Le résultat reste secret jusqu’à la clôture du vote ; seule la participation est visible.',
      ),
      if (state.warnLowParticipation)
        const NoticeBox(
          icon: Icons.warning_amber_outlined,
          live: true,
          title: 'Attention',
          text: 'Moins de 10 membres actifs dans ce groupe : le résultat pourrait manquer de '
              'représentativité.',
        ),
      if (_confirmation != null)
        NoticeBox(icon: Icons.check_circle_outline, live: true, text: _confirmation!),
      if (!canVote)
        NoticeBox(
          icon: Icons.lock_outline,
          text: writeBlockMessage(access.writeBlock) ??
              "Le vote final n'est pas (ou plus) ouvert pour ce sujet.",
        )
      else if (_reviewing)
        ..._recap(context, state)
      else
        ..._form(context, state),
      if (_castFailure != null)
        _castFailure is UnavailableFailure
            ? const NoticeBox(icon: Icons.hourglass_top, live: true, text: countingMessage)
            : ActionError(_castFailure!),
    ];
  }

  List<Widget> _form(BuildContext context, FinalVoteState state) {
    return [
      SectionTitle(state.ownVote == null ? 'Votre vote' : 'Modifier mon vote'),
      if (state.ownVote != null)
        HintText(
          'Votre vote actuel : ${state.ownVote!.label}. Vous pouvez le modifier jusqu’à '
          '${_deadlineText()}.',
        ),
      const HintText('Votre réponse (obligatoire)'),
      gap8,
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final v in FinalVoteValue.values)
            SelectableChip(
              label: v.label,
              selected: _choice == v,
              semanticLabel: _choice == v ? '${v.label}, sélectionné' : v.label,
              onSelected: () => setState(() {
                _choice = v;
                _choiceTouched = true;
              }),
            ),
        ],
      ),
      DebateTextField(
        controller: _comment,
        label: 'Commentaire',
        private: true,
        max: DebateLimits.voteComment,
        required: false,
        minLines: 2,
        maxLines: 5,
        errorText: _commentError,
      ),
      gap8,
      WrappingButton.filled(
        onPressed: _choice == null ? null : _review,
        icon: const Icon(Icons.how_to_vote_outlined),
        label: Text(state.ownVote == null ? 'Voter' : 'Modifier mon vote'),
      ),
      if (_choice == null) const HintText('Choisissez Pour, Contre ou Abstention pour continuer.'),
    ];
  }

  List<Widget> _recap(BuildContext context, FinalVoteState state) {
    final choice = _choice!;
    return [
      const SectionTitle('Récapitulatif avant envoi'),
      NoticeBox(
        icon: Icons.fact_check_outlined,
        live: true,
        text: 'Vous allez voter ${choice.label}. Le résultat reste secret jusqu’à la clôture. '
            'Vous pourrez modifier votre vote jusqu’à ${_deadlineText()}.',
      ),
      if (_comment.text.trim().isNotEmpty) HintText('Commentaire : ${_comment.text.trim()}'),
      gap8,
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          WrappingButton.filled(
            onPressed: _sending ? null : _cast,
            icon: const Icon(Icons.check),
            label: Text(_sending ? 'Envoi…' : 'Confirmer mon vote'),
          ),
          WrappingButton.outlined(
            onPressed: _sending ? null : () => setState(() => _reviewing = false),
            icon: const Icon(Icons.edit_outlined),
            label: const Text('Modifier'),
          ),
        ],
      ),
    ];
  }
}
