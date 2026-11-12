/// Feuilles d'action sur une raison d'être : modifier, préciser, retirer,
/// signaler. Utilisables au lecteur d'écran, sans geste complexe.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/debate_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../providers.dart';
import '../widgets/selectable_chip.dart';
import '../widgets/wrapping_button.dart';
import 'debate_fields.dart';
import 'debate_providers.dart';
import 'debate_widgets.dart';
import 'submit_flow.dart';
import 'sujet_page_controller.dart';

const Result<Never> _busy = Err<Never>(
  RejectedFailure(code: 'BUSY', message: 'Un envoi est déjà en cours.'),
);

Future<T?> _sheet<T>(BuildContext context, WidgetBuilder builder) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (context) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: builder(context),
      ),
    ),
  );
}

// --- Modifier -------------------------------------------------------------

Future<void> showEditSheet(
  BuildContext context, {
  required String sujetId,
  required Argument argument,
}) =>
    _sheet<void>(context, (_) => _EditSheet(sujetId: sujetId, argument: argument));

class _EditSheet extends ConsumerStatefulWidget {
  const _EditSheet({required this.sujetId, required this.argument});

  final String sujetId;
  final Argument argument;

  @override
  ConsumerState<_EditSheet> createState() => _EditSheetState();
}

class _EditSheetState extends ConsumerState<_EditSheet> {
  late final _text = TextEditingController(text: widget.argument.text ?? '');
  late final _detail = TextEditingController(text: widget.argument.detail ?? '');
  final _textFocus = FocusNode();
  String? _error;
  AppFailure? _failure;
  bool _sending = false;

  @override
  void dispose() {
    _text.dispose();
    _detail.dispose();
    _textFocus.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_sending) return;
    final problem = validateText(_text.text, label: 'Texte', max: DebateLimits.argumentText) ??
        validateText(_detail.text, label: 'Détail', max: DebateLimits.argumentDetail, required: false);
    if (problem != null) {
      setState(() => _error = problem);
      _textFocus.requestFocus();
      return;
    }
    setState(() {
      _error = null;
      _failure = null;
      _sending = true;
    });
    final controller = ref.read(sujetPageProvider(widget.sujetId).notifier);
    final result = await controller.guarded(
      'edit:${widget.argument.id}',
      () => ref
          .read(debateRepositoryProvider)
          .edit(widget.argument.id, text: _text.text, detail: _detail.text),
    );
    if (!mounted) return;
    setState(() => _sending = false);
    if (result == null) return;
    switch (result) {
      case Ok():
        ref.read(announcerProvider).announce('Modification enregistrée.');
        Navigator.of(context).pop();
      case Err(:final failure):
        setState(() => _failure = failure);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Modifier ma contribution', top: 0),
        DebateTextField(
          controller: _text,
          focusNode: _textFocus,
          label: 'Texte',
          max: DebateLimits.argumentText,
          errorText: _error,
        ),
        DebateTextField(
          controller: _detail,
          label: 'Détail',
          max: DebateLimits.argumentDetail,
          required: false,
          minLines: 2,
          maxLines: 5,
        ),
        if (_failure != null) ActionError(_failure!),
        gap8,
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            WrappingButton.filled(
              onPressed: _sending ? null : _save,
              icon: const Icon(Icons.check),
              label: Text(_sending ? 'Enregistrement…' : 'Enregistrer la modification'),
            ),
            WrappingButton.outlined(
              onPressed: () => Navigator.of(context).pop(),
              icon: const Icon(Icons.close),
              label: const Text('Annuler'),
            ),
          ],
        ),
      ],
    );
  }
}

// --- Préciser -------------------------------------------------------------

Future<void> showPreciseSheet(
  BuildContext context, {
  required String sujetId,
  required Argument argument,
}) =>
    _sheet<void>(context, (_) => _PreciseSheet(sujetId: sujetId, argument: argument));

class _PreciseSheet extends ConsumerStatefulWidget {
  const _PreciseSheet({required this.sujetId, required this.argument});

  final String sujetId;
  final Argument argument;

  @override
  ConsumerState<_PreciseSheet> createState() => _PreciseSheetState();
}

class _PreciseSheetState extends ConsumerState<_PreciseSheet> {
  final _text = TextEditingController();
  final _focus = FocusNode();
  final _flow = SubmitFlow();
  String? _error;

  @override
  void dispose() {
    _text.dispose();
    _focus.dispose();
    _flow.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final problem = validateText(_text.text, label: 'Précision', max: DebateLimits.argumentText);
    if (problem != null) {
      setState(() => _error = problem);
      _focus.requestFocus();
      return;
    }
    setState(() => _error = null);
    final controller = ref.read(sujetPageProvider(widget.sujetId).notifier);
    final text = _text.text;
    final result = await _flow.send<Argument>(
      () async =>
          await controller.ownWrite(
            'precise:${widget.argument.id}',
            () => ref.read(debateRepositoryProvider).precise(widget.argument.id, text),
          ) ??
          _busy,
      baseline: () => _snapshot(text),
    );
    if (!mounted || result == null) return;
    if (result.isOk) _finish();
  }

  void _finish() {
    ref.read(announcerProvider).announce('Précision publiée.');
    Navigator.of(context).pop();
  }

  Future<Result<Snapshot>> _snapshot(String raw) async {
    final text = raw.trim();
    final list = await ref
        .read(debateRepositoryProvider)
        .arguments(widget.sujetId, widget.argument.orientation);
    return list.map(
      (all) => Snapshot(
        all
            .where(
              (a) =>
                  a.isOwnContribution &&
                  a.linkedFromArgumentId == widget.argument.id &&
                  (a.text ?? '').trim() == text,
            )
            .length,
      ),
    );
  }

  Future<void> _verify() async {
    final text = _text.text;
    final found = await _flow.verify(() => _snapshot(text));
    if (!mounted) return;
    if (found) {
      await ref.read(sujetPageProvider(widget.sujetId).notifier).load();
      if (mounted) _finish();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Préciser ma contribution', top: 0),
        const HintText(
          'Votre contribution a reçu des réactions : elle ne peut plus être modifiée. '
          'La précision est publiée comme une nouvelle contribution liée à la première.',
        ),
        DebateTextField(
          controller: _text,
          focusNode: _focus,
          label: 'Précision',
          max: DebateLimits.argumentText,
          errorText: _error,
        ),
        SubmitStatus(flow: _flow, onVerify: _verify, onResend: _submit),
        gap8,
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            SubmitButton(flow: _flow, label: 'Publier la précision', onPressed: _submit),
            WrappingButton.outlined(
              onPressed: () => Navigator.of(context).pop(),
              icon: const Icon(Icons.close),
              label: const Text('Annuler'),
            ),
          ],
        ),
      ],
    );
  }
}

// --- Retirer --------------------------------------------------------------

Future<void> confirmWithdraw(
  BuildContext context, {
  required String sujetId,
  required Argument argument,
}) async {
  final container = ProviderScope.containerOf(context);
  final ok = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: const Text('Retirer cette contribution ?'),
      content: const Text(
        'Si personne n’y a réagi ni répondu, elle disparaît. Sinon, son texte est '
        'effacé et elle reste visible comme « Retirée par son auteur ». '
        'Cette action est définitive.',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('Annuler'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(true),
          child: const Text('Retirer'),
        ),
      ],
    ),
  );
  if (ok != true) return;
  final controller = container.read(sujetPageProvider(sujetId).notifier);
  final result = await controller.guarded(
    'withdraw:${argument.id}',
    () => container.read(debateRepositoryProvider).withdraw(argument.id),
  );
  if (result == null) return;
  final announcer = container.read(announcerProvider);
  switch (result) {
    case Ok():
      announcer.announce('Contribution retirée.');
    case Err(:final failure):
      announcer.announce(debateFailureText(failure));
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(debateFailureText(failure))),
        );
      }
  }
}

// --- Signaler -------------------------------------------------------------

Future<void> showReportSheet(
  BuildContext context, {
  required String sujetId,
  required Argument argument,
}) =>
    _sheet<void>(context, (_) => _ReportSheet(sujetId: sujetId, argument: argument));

class _ReportSheet extends ConsumerStatefulWidget {
  const _ReportSheet({required this.sujetId, required this.argument});

  final String sujetId;
  final Argument argument;

  @override
  ConsumerState<_ReportSheet> createState() => _ReportSheetState();
}

class _ReportSheetState extends ConsumerState<_ReportSheet> {
  ReportMotif? _motif;
  final _comment = TextEditingController();
  String? _error;
  AppFailure? _failure;
  bool _sending = false;
  bool _done = false;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_sending) return;
    if (_motif == null) {
      setState(() => _error = 'Choisissez un motif (obligatoire).');
      return;
    }
    final problem = validateText(
      _comment.text,
      label: 'Commentaire',
      max: DebateLimits.reportComment,
      required: false,
    );
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    setState(() {
      _error = null;
      _failure = null;
      _sending = true;
    });
    final result = await ref.read(debateRepositoryProvider).report(
          widget.argument.id,
          _motif!,
          commentaire: _comment.text,
        );
    if (!mounted) return;
    switch (result) {
      case Ok():
        setState(() {
          _sending = false;
          _done = true;
        });
        ref.read(announcerProvider).announce('Signalement enregistré.');
        ref.read(sujetPageProvider(widget.sujetId).notifier).load().ignore();
      case Err(:final failure):
        setState(() {
          _sending = false;
          _failure = failure;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_done) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SectionTitle('Signalement', top: 0),
          const NoticeBox(
            icon: Icons.check_circle_outline,
            live: true,
            text: 'Signalement enregistré. Un modérateur va l’examiner.',
          ),
          WrappingButton.outlined(
            onPressed: () => Navigator.of(context).pop(),
            icon: const Icon(Icons.close),
            label: const Text('Fermer'),
          ),
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Signaler cette contribution', top: 0),
        const HintText('Motif du signalement (obligatoire)'),
        gap8,
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final m in ReportMotif.values)
              SelectableChip(
                label: m.label,
                selected: _motif == m,
                semanticLabel: _motif == m ? '${m.label}, sélectionné' : m.label,
                onSelected: () => setState(() {
                  _motif = m;
                  _error = null;
                }),
              ),
          ],
        ),
        DebateTextField(
          controller: _comment,
          label: 'Commentaire',
          max: DebateLimits.reportComment,
          required: false,
          minLines: 2,
          maxLines: 4,
        ),
        if (_error != null) NoticeBox(text: _error!, icon: Icons.error_outline, error: true, live: true),
        if (_failure != null) ActionError(_failure!),
        gap8,
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            WrappingButton.filled(
              onPressed: _sending ? null : _send,
              icon: const Icon(Icons.flag),
              label: Text(_sending ? 'Envoi…' : 'Envoyer le signalement'),
            ),
            WrappingButton.outlined(
              onPressed: () => Navigator.of(context).pop(),
              icon: const Icon(Icons.close),
              label: const Text('Annuler'),
            ),
          ],
        ),
      ],
    );
  }
}
