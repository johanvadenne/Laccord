/// Actions d'administration et de modération existantes sur le web (P4).
///
/// Chaque action est cachée pour un rôle insuffisant, confirmée avant
/// exécution, et les refus de l'API sont relayés tels quels.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../../domain/review_models.dart';
import '../providers.dart';
import '../widgets/selectable_chip.dart';
import '../widgets/wrapping_button.dart';
import 'debate_fields.dart';
import 'debate_providers.dart';
import 'debate_widgets.dart';
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';

/// Confirmation avant une action : `true` si l'utilisateur confirme.
Future<bool> confirmAction(
  BuildContext context, {
  required String title,
  required String text,
  required String confirmLabel,
}) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(title),
      content: Text(text),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('Annuler')),
        FilledButton(onPressed: () => Navigator.of(context).pop(true), child: Text(confirmLabel)),
      ],
    ),
  );
  return ok == true;
}

/// Feuille « motif obligatoire » (refus, masquage…) : [send] fait l'appel.
Future<bool> showReasonSheet(
  BuildContext context, {
  required String title,
  required String fieldLabel,
  required int max,
  required String submitLabel,
  required Future<Result<Object?>> Function(String reason) send,
  String? intro,
}) async {
  final done = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (sheet) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(sheet).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: _ReasonForm(
          title: title,
          fieldLabel: fieldLabel,
          max: max,
          submitLabel: submitLabel,
          send: send,
          intro: intro,
        ),
      ),
    ),
  );
  return done == true;
}

class _ReasonForm extends ConsumerStatefulWidget {
  const _ReasonForm({
    required this.title,
    required this.fieldLabel,
    required this.max,
    required this.submitLabel,
    required this.send,
    this.intro,
  });

  final String title;
  final String fieldLabel;
  final int max;
  final String submitLabel;
  final Future<Result<Object?>> Function(String reason) send;
  final String? intro;

  @override
  ConsumerState<_ReasonForm> createState() => _ReasonFormState();
}

class _ReasonFormState extends ConsumerState<_ReasonForm> {
  final _text = TextEditingController();
  final _focus = FocusNode();
  String? _error;
  AppFailure? _failure;
  bool _sending = false;

  @override
  void dispose() {
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_sending) return;
    final problem = validateText(_text.text, label: widget.fieldLabel, max: widget.max);
    if (problem != null) {
      setState(() => _error = problem);
      _focus.requestFocus();
      return;
    }
    setState(() {
      _error = null;
      _failure = null;
      _sending = true;
    });
    final result = await widget.send(_text.text);
    if (!mounted) return;
    switch (result) {
      case Ok():
        Navigator.of(context).pop(true);
      case Err(:final failure):
        setState(() {
          _sending = false;
          _failure = failure;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionTitle(widget.title, top: 0),
        if (widget.intro != null) HintText(widget.intro!),
        DebateTextField(
          controller: _text,
          focusNode: _focus,
          label: widget.fieldLabel,
          max: widget.max,
          minLines: 2,
          maxLines: 5,
          errorText: _error,
        ),
        if (_failure != null) ActionError(_failure!),
        gap8,
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            WrappingButton.filled(
              onPressed: _sending ? null : _submit,
              icon: const Icon(Icons.check),
              label: Text(_sending ? 'Envoi…' : widget.submitLabel),
            ),
            WrappingButton.outlined(
              onPressed: () => Navigator.of(context).pop(false),
              icon: const Icon(Icons.close),
              label: const Text('Annuler'),
            ),
          ],
        ),
      ],
    );
  }
}

/// Bloc « Administration » de la page d'un sujet, selon le rôle et l'étape.
class AdminSection extends ConsumerStatefulWidget {
  const AdminSection({super.key, required this.sujetId, required this.data});

  final String sujetId;
  final SujetData data;

  @override
  ConsumerState<AdminSection> createState() => _AdminSectionState();
}

class _AdminSectionState extends ConsumerState<AdminSection> {
  AppFailure? _failure;
  String? _message;
  bool _busy = false;

  SujetPageController get _controller => ref.read(sujetPageProvider(widget.sujetId).notifier);

  Future<void> _run(Future<Result<Object?>> Function() action, String done) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _failure = null;
      _message = null;
    });
    final result = await action();
    if (!mounted) return;
    setState(() => _busy = false);
    switch (result) {
      case Ok():
        setState(() => _message = done);
        ref.read(announcerProvider).announce(done);
        unawaited(_controller.load());
      case Err(:final failure):
        setState(() => _failure = failure);
        if (failure is RejectedFailure || failure is ForbiddenFailure) unawaited(_controller.load());
    }
  }

  Future<void> _simple(String title, String text, String confirm, Future<Result<Object?>> Function() action, String done) async {
    if (!await confirmAction(context, title: title, text: text, confirmLabel: confirm)) return;
    await _run(action, done);
  }

  @override
  Widget build(BuildContext context) {
    final access = widget.data.access;
    final status = widget.data.sujet.status;
    final repo = ref.read(adminRepositoryProvider);
    final id = widget.sujetId;
    final buttons = <Widget>[];
    if (!access.canWrite) return const SizedBox.shrink();
    if (status == 'EN_ATTENTE_VALIDATION' && access.isAdminOrModo) {
      buttons
        ..add(ActionButton(
          label: 'Valider cette proposition',
          icon: Icons.check_circle_outline,
          filled: true,
          onPressed: () => _simple(
            'Valider cette proposition ?',
            'Le sujet sera proposé au groupe.',
            'Valider',
            () => repo.validate(id),
            'Proposition validée.',
          ),
        ))
        ..add(ActionButton(
          label: 'Refuser cette proposition',
          icon: Icons.cancel_outlined,
          onPressed: () async {
            final done = await showReasonSheet(
              context,
              title: 'Refuser cette proposition',
              fieldLabel: 'Motif du refus',
              max: DebateLimits.refusMotif,
              submitLabel: 'Refuser la proposition',
              intro: 'Le motif sera communiqué à l’auteur.',
              send: (reason) => repo.refuse(id, reason),
            );
            if (done && mounted) {
              setState(() => _message = 'Proposition refusée.');
              ref.read(announcerProvider).announce('Proposition refusée.');
              unawaited(_controller.load());
            }
          },
        ));
    }
    if (status == 'PROPOSE' && access.isAdmin) {
      buttons
        ..add(ActionButton(
          label: "Ouvrir un vote d'intérêt",
          icon: Icons.how_to_vote_outlined,
          filled: true,
          onPressed: () => _simple(
            "Ouvrir le vote d'intérêt ?",
            'Les membres diront si le sujet mérite d’être débattu.',
            'Ouvrir le vote',
            () => repo.openVoteInteret(id),
            "Vote d'intérêt ouvert.",
          ),
        ))
        ..add(ActionButton(
          label: 'Ouvrir le débat directement',
          icon: Icons.forum_outlined,
          onPressed: () => _simple(
            'Ouvrir le débat ?',
            'Le vote d’intérêt sera ignoré et les membres pourront débattre.',
            'Ouvrir le débat',
            () => repo.openDebat(id),
            'Débat ouvert.',
          ),
        ));
    }
    if (status == 'DEBAT' && access.isAdmin) {
      buttons.add(ActionButton(
        label: 'Clore le débat et passer au compte rendu',
        icon: Icons.lock_clock_outlined,
        onPressed: () => _simple(
          'Clore le débat ?',
          'Cette action est définitive et irréversible : le compte rendu est généré à partir '
              'des contributions actuelles et le sujet passe en relecture. Plus personne ne '
              'pourra contribuer au débat.',
          'Clore définitivement',
          () => repo.closeDebate(id),
          'Débat clos : le compte rendu est généré.',
        ),
      ));
    }
    if (buttons.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Administration'),
        HintText(access.isAdmin ? 'Réservé aux administrateurs et modérateurs.' : 'Réservé à l’administration du groupe.'),
        Wrap(spacing: 8, runSpacing: 8, children: buttons),
        if (_message != null) NoticeBox(icon: Icons.check_circle_outline, live: true, text: _message!),
        if (_failure != null) ActionError(_failure!),
      ],
    );
  }
}

/// Une issue possible d'une clôture manuelle.
class CloseOutcome {
  const CloseOutcome(this.label, {this.needsItem = false});

  final String label;

  /// Faut-il choisir la réponse / la solution retenue ?
  final bool needsItem;
}

/// Feuille de clôture manuelle d'une question ou d'un problème : issue,
/// réponse ou solution retenue si besoin, commentaire facultatif.
Future<bool> showCloseSheet(
  BuildContext context, {
  required String title,
  required List<CloseOutcome> outcomes,
  required String itemsLabel,
  required List<({String id, String label})> items,
  required Future<Result<Object?>> Function(int outcome, String? itemId, String comment) send,
}) async {
  final done = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (sheet) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(sheet).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: _CloseForm(
          title: title,
          outcomes: outcomes,
          itemsLabel: itemsLabel,
          items: items,
          send: send,
        ),
      ),
    ),
  );
  return done == true;
}

class _CloseForm extends StatefulWidget {
  const _CloseForm({
    required this.title,
    required this.outcomes,
    required this.itemsLabel,
    required this.items,
    required this.send,
  });

  final String title;
  final List<CloseOutcome> outcomes;
  final String itemsLabel;
  final List<({String id, String label})> items;
  final Future<Result<Object?>> Function(int outcome, String? itemId, String comment) send;

  @override
  State<_CloseForm> createState() => _CloseFormState();
}

class _CloseFormState extends State<_CloseForm> {
  int? _outcome;
  String? _item;
  final _comment = TextEditingController();
  String? _error;
  AppFailure? _failure;
  bool _sending = false;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_sending) return;
    final outcome = _outcome;
    if (outcome == null) {
      setState(() => _error = 'Choisissez une issue (obligatoire).');
      return;
    }
    if (widget.outcomes[outcome].needsItem && _item == null && widget.items.isNotEmpty) {
      setState(() => _error = '${widget.itemsLabel} : faites un choix (obligatoire).');
      return;
    }
    final problem = validateText(
      _comment.text,
      label: 'Commentaire',
      max: DebateLimits.closeComment,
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
    final result = await widget.send(
      outcome,
      widget.outcomes[outcome].needsItem ? _item : null,
      _comment.text,
    );
    if (!mounted) return;
    switch (result) {
      case Ok():
        Navigator.of(context).pop(true);
      case Err(:final failure):
        setState(() {
          _sending = false;
          _failure = failure;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    final needsItem = _outcome != null && widget.outcomes[_outcome!].needsItem;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionTitle(widget.title, top: 0),
        const HintText('Cette action est définitive. Issue (obligatoire)'),
        gap8,
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (var i = 0; i < widget.outcomes.length; i++)
              SelectableChip(
                label: widget.outcomes[i].label,
                selected: _outcome == i,
                semanticLabel: _outcome == i ? '${widget.outcomes[i].label}, sélectionné' : widget.outcomes[i].label,
                onSelected: () => setState(() {
                  _outcome = i;
                  _error = null;
                }),
              ),
          ],
        ),
        if (needsItem) ...[
          SectionTitle(widget.itemsLabel, top: 12),
          if (widget.items.isEmpty)
            const HintText('Aucun élément à retenir pour le moment.')
          else
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final it in widget.items)
                  SelectableChip(
                    label: it.label,
                    selected: _item == it.id,
                    semanticLabel: _item == it.id ? '${it.label}, sélectionné' : it.label,
                    onSelected: () => setState(() => _item = it.id),
                  ),
              ],
            ),
        ],
        DebateTextField(
          controller: _comment,
          label: 'Commentaire',
          max: DebateLimits.closeComment,
          required: false,
          minLines: 2,
          maxLines: 5,
        ),
        if (_error != null) NoticeBox(text: _error!, icon: Icons.error_outline, error: true, live: true),
        if (_failure != null) ActionError(_failure!),
        gap8,
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            WrappingButton.filled(
              onPressed: _sending ? null : _submit,
              icon: const Icon(Icons.lock_outline),
              label: Text(_sending ? 'Envoi…' : 'Clôturer définitivement'),
            ),
            WrappingButton.outlined(
              onPressed: () => Navigator.of(context).pop(false),
              icon: const Icon(Icons.close),
              label: const Text('Annuler'),
            ),
          ],
        ),
      ],
    );
  }
}

/// Signalement d'une erreur dans une section du compte rendu.
class CompteRenduReportForm extends StatefulWidget {
  const CompteRenduReportForm({super.key, required this.sectionTitle, required this.send});

  final String sectionTitle;
  final Future<Result<Object?>> Function(CompteRenduReportMotif motif, String commentaire) send;

  @override
  State<CompteRenduReportForm> createState() => _CompteRenduReportFormState();
}

class _CompteRenduReportFormState extends State<CompteRenduReportForm> {
  CompteRenduReportMotif _motif = CompteRenduReportMotif.erreur;
  final _comment = TextEditingController();
  final _focus = FocusNode();
  String? _error;
  AppFailure? _failure;
  bool _sending = false;
  bool _done = false;

  @override
  void dispose() {
    _comment.dispose();
    _focus.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_sending) return;
    final problem = validateText(
      _comment.text,
      label: 'Commentaire',
      max: DebateLimits.reviewReportComment,
    );
    if (problem != null) {
      setState(() => _error = problem);
      _focus.requestFocus();
      return;
    }
    setState(() {
      _error = null;
      _failure = null;
      _sending = true;
    });
    final result = await widget.send(_motif, _comment.text);
    if (!mounted) return;
    switch (result) {
      case Ok():
        setState(() {
          _sending = false;
          _done = true;
        });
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
            text: 'Signalement enregistré. L’administrateur va l’examiner.',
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
        SectionTitle('Signaler un problème : ${widget.sectionTitle}', top: 0),
        const HintText('Motif (obligatoire)'),
        gap8,
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final m in CompteRenduReportMotif.values)
              SelectableChip(
                label: m.label,
                selected: _motif == m,
                semanticLabel: _motif == m ? '${m.label}, sélectionné' : m.label,
                onSelected: () => setState(() => _motif = m),
              ),
          ],
        ),
        DebateTextField(
          controller: _comment,
          focusNode: _focus,
          label: 'Commentaire',
          max: DebateLimits.reviewReportComment,
          minLines: 2,
          maxLines: 5,
          errorText: _error,
        ),
        if (_failure != null) ActionError(_failure!),
        gap8,
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            WrappingButton.filled(
              onPressed: _sending ? null : _submit,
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
