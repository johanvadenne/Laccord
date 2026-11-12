/// Vote d'intérêt (R-80, secret) et avis général sur un sujet.
///
/// La répartition n'est affichée que si l'API la renvoie ; l'avis d'un autre
/// membre n'est jamais montré (R-634).
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/debate_models.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../providers.dart';
import '../widgets/selectable_chip.dart';
import 'debate_widgets.dart';
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';

String _people(int n, String one, String many) => '$n ${n < 2 ? one : many}';

class InterestSection extends ConsumerStatefulWidget {
  const InterestSection({super.key, required this.sujetId, required this.data});

  final String sujetId;
  final SujetData data;

  @override
  ConsumerState<InterestSection> createState() => _InterestSectionState();
}

class _InterestSectionState extends ConsumerState<InterestSection> {
  AppFailure? _failure;

  Future<void> _vote(InterestValue value) async {
    setState(() => _failure = null);
    final result = await ref.read(sujetPageProvider(widget.sujetId).notifier).voteInterest(value);
    if (!mounted || result == null) return;
    switch (result) {
      case Ok():
        ref.read(announcerProvider).announce('Votre réponse est enregistrée : ${value.label}.');
      case Err(:final failure):
        setState(() => _failure = failure);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = widget.data;
    final interest = data.interest;
    final canVote = data.access.canVoteInterest;
    final busy = ref.watch(
      sujetPageProvider(widget.sujetId).select((s) => s.busy.contains('interest')),
    );
    final own = interest?.ownVote;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle("Ce sujet mérite-t-il d'être débattu ?"),
        const HintText(
          "Aucune discussion n'est possible à cette étape. Votre réponse reste "
          "modifiable jusqu'à l'échéance.",
        ),
        gap8,
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final v in InterestValue.values)
              SelectableChip(
                label: v.label,
                selected: own == v,
                semanticLabel: own == v ? '${v.label}, votre réponse actuelle, sélectionné' : v.label,
                onSelected: (!canVote || busy) ? null : () => _vote(v),
              ),
          ],
        ),
        if (_failure != null) ActionError(_failure!),
        if (!canVote) const HintText('Vous pouvez consulter ce vote mais pas y répondre.'),
        if (interest != null) ...[
          gap8,
          HintText(
            '${_people(interest.participantCount, 'personne a', 'personnes ont')} déjà répondu.',
            live: true,
          ),
          if (interest.breakdown != null)
            HintText(
              'Répartition : ${interest.breakdown!.oui} Oui · ${interest.breakdown!.non} Non.',
            )
          else
            const HintText('La répartition Oui/Non reste cachée jusqu’à la fin du vote.'),
        ],
      ],
    );
  }
}

/// Résultat d'un vote d'intérêt (sujet « Pas retenu »).
class InterestResult extends StatelessWidget {
  const InterestResult({super.key, required this.interest});

  final InterestSummary? interest;

  @override
  Widget build(BuildContext context) {
    final i = interest;
    if (i == null) return const SizedBox.shrink();
    final b = i.breakdown;
    if (b == null) {
      return HintText('${_people(i.participantCount, 'votant', 'votants')} au vote d’intérêt.');
    }
    return HintText(
      'Résultat : ${b.oui} Oui · ${b.non} Non · ${_people(i.participantCount, 'votant', 'votants')}.',
    );
  }
}

class AvisSection extends ConsumerStatefulWidget {
  const AvisSection({super.key, required this.sujetId, required this.data});

  final String sujetId;
  final SujetData data;

  @override
  ConsumerState<AvisSection> createState() => _AvisSectionState();
}

class _AvisSectionState extends ConsumerState<AvisSection> {
  AppFailure? _failure;

  Future<void> _give(AvisValue value) async {
    setState(() => _failure = null);
    final result = await ref.read(sujetPageProvider(widget.sujetId).notifier).giveAvis(value);
    if (!mounted || result == null) return;
    switch (result) {
      case Ok():
        ref.read(announcerProvider).announce('Votre avis est enregistré : ${value.label}.');
      case Err(:final failure):
        setState(() => _failure = failure);
    }
  }

  @override
  Widget build(BuildContext context) {
    final avis = widget.data.avis;
    final canWrite = widget.data.access.canParticipate;
    final busy = ref.watch(
      sujetPageProvider(widget.sujetId).select((s) => s.busy.contains('avis')),
    );
    final own = avis?.ownValeur;
    final b = avis?.breakdown;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle("Votre avis pour l'instant"),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final v in AvisValue.values)
              SelectableChip(
                label: v.label,
                selected: own == v,
                semanticLabel: own == v ? '${v.label}, sélectionné' : v.label,
                onSelected: (!canWrite || busy) ? null : () => _give(v),
              ),
          ],
        ),
        if (_failure != null) ActionError(_failure!),
        gap8,
        if (avis != null && avis.hasGiven && b != null)
          HintText(
            'Répartition : ${b.pour} Pour · ${b.contre} Contre · ${b.sansAvis} Sans avis.',
            live: true,
          )
        else
          const HintText('Donnez votre avis pour voir la répartition des avis du groupe.'),
      ],
    );
  }
}
