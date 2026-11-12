/// Balance Pour / Contre : toutes les raisons d'être pour, puis toutes les
/// raisons d'être contre (ordre de lecture), « Voir les N autres ».
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/debate_models.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../widgets/wrapping_button.dart';
import 'argument_card.dart';
import 'debate_widgets.dart';
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';

class BalanceSection extends ConsumerStatefulWidget {
  const BalanceSection({
    super.key,
    required this.sujetId,
    required this.data,
    required this.cardKeys,
    this.highlightedId,
    this.onOpenArgument,
  });

  final String sujetId;
  final SujetData data;

  /// Clés de défilement par raison d'être (liens profonds).
  final Map<String, GlobalKey> cardKeys;
  final String? highlightedId;
  final void Function(String argumentId)? onOpenArgument;

  @override
  ConsumerState<BalanceSection> createState() => _BalanceSectionState();
}

class _BalanceSectionState extends ConsumerState<BalanceSection> {
  final Map<Camp, AppFailure> _failures = {};

  Future<void> _loadAll(Camp side) async {
    setState(() => _failures.remove(side));
    final result = await ref.read(sujetPageProvider(widget.sujetId).notifier).loadSide(side);
    if (!mounted || result == null) return;
    if (result case Err(:final failure)) setState(() => _failures[side] = failure);
  }

  Widget _side(BuildContext context, Camp side) {
    final data = widget.data;
    final info = data.sideOf(side);
    final list = data.argumentsOf(side);
    final total = info?.totalCount ?? 0;
    final name = side == Camp.pour ? 'pour' : 'contre';
    final expanded = data.fullSides.containsKey(side);
    final remaining = expanded ? 0 : (info?.remainingCount ?? 0);
    final busy = ref.watch(
      sujetPageProvider(widget.sujetId).select((s) => s.busy.contains('side:${side.api}')),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionTitle('Raisons d’être $name ($total)', top: 16),
        if (total == 0)
          HintText('Aucune raison d’être $name pour l’instant.')
        else
          for (final a in list)
            KeyedSubtree(
              key: widget.cardKeys.putIfAbsent(a.id, GlobalKey.new),
              child: ArgumentCard(
                sujetId: widget.sujetId,
                argument: a,
                data: data,
                highlighted: widget.highlightedId == a.id,
                onOpenArgument: widget.onOpenArgument,
              ),
            ),
        if (remaining > 0)
          WrappingButton.outlined(
            onPressed: busy ? null : () => _loadAll(side),
            icon: const Icon(Icons.unfold_more),
            label: Text(
              remaining == 1
                  ? 'Voir l’autre raison d’être $name'
                  : 'Voir les $remaining autres raisons d’être $name',
            ),
          ),
        if (_failures[side] != null) ActionError(_failures[side]!),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Balance Pour / Contre'),
        const HintText('Les plus soutenues d’abord, autant de chaque côté.'),
        _side(context, Camp.pour),
        _side(context, Camp.contre),
      ],
    );
  }
}
