/// Formulaire « titre + détail » (question, problème, solution, amélioration,
/// proposition de sujet) avec envoi sans doublon silencieux.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../providers.dart';
import '../widgets/bell_button.dart';
import 'debate_fields.dart';
import 'debate_widgets.dart';
import 'submit_flow.dart';

class TitleDetailForm extends ConsumerStatefulWidget {
  const TitleDetailForm({
    super.key,
    required this.screenTitle,
    required this.titleLabel,
    required this.titleMax,
    required this.detailLabel,
    required this.detailMax,
    required this.submitLabel,
    required this.announcement,
    required this.send,
    required this.exists,
    required this.onDone,
    this.titleHint,
    this.detailRequired = false,
    this.intro,
    this.blockedMessage,
  });

  final String screenTitle;
  final String titleLabel;
  final int titleMax;
  final String? titleHint;
  final String detailLabel;
  final int detailMax;
  final bool detailRequired;
  final String submitLabel;
  final String announcement;

  /// Explication au-dessus du formulaire.
  final String? intro;

  /// Non nul : l'écriture est impossible (étape terminée, projet clos…) ; le
  /// brouillon reste affiché et modifiable mais ne peut pas être envoyé.
  final String? blockedMessage;

  /// Crée la contribution et renvoie son identifiant.
  final Future<Result<String>> Function(String title, String detail) send;

  /// La contribution de l'utilisateur à ce titre existe-t-elle déjà ?
  final Future<Result<Snapshot>> Function(String title) exists;

  /// Appelé avec l'identifiant créé (ou `null` si retrouvée par « Vérifier »).
  final void Function(String? createdId) onDone;

  @override
  ConsumerState<TitleDetailForm> createState() => _TitleDetailFormState();
}

class _TitleDetailFormState extends ConsumerState<TitleDetailForm> {
  final _title = TextEditingController();
  final _detail = TextEditingController();
  final _titleFocus = FocusNode();
  final _detailFocus = FocusNode();
  final _flow = SubmitFlow();
  String? _titleError;
  String? _detailError;

  @override
  void dispose() {
    _title.dispose();
    _detail.dispose();
    _titleFocus.dispose();
    _detailFocus.dispose();
    _flow.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final titleProblem = validateText(
      _title.text,
      label: widget.titleLabel,
      max: widget.titleMax,
    );
    final detailProblem = validateText(
      _detail.text,
      label: widget.detailLabel,
      max: widget.detailMax,
      required: widget.detailRequired,
    );
    if (titleProblem != null || detailProblem != null) {
      setState(() {
        _titleError = titleProblem;
        _detailError = detailProblem;
      });
      (titleProblem != null ? _titleFocus : _detailFocus).requestFocus();
      return;
    }
    setState(() {
      _titleError = null;
      _detailError = null;
    });
    final title = _title.text;
    final detail = _detail.text;
    final result = await _flow.send<String>(
      () => widget.send(title, detail),
      baseline: () => widget.exists(title),
    );
    if (!mounted || result == null) return;
    switch (result) {
      case Ok(:final value):
        ref.read(announcerProvider).announce(widget.announcement);
        widget.onDone(value);
      case Err(:final failure):
        if (failure is RejectedFailure && failure.fieldErrors.isNotEmpty) {
          setState(() {
            _titleError = failure.fieldErrors['title'] ?? failure.fieldErrors['name'];
            _detailError = failure.fieldErrors['detail'] ?? failure.fieldErrors['description'];
          });
          (_titleError != null ? _titleFocus : _detailFocus).requestFocus();
        }
    }
  }

  Future<void> _verify() async {
    final title = _title.text;
    final found = await _flow.verify(() => widget.exists(title));
    if (!mounted || !found) return;
    ref.read(announcerProvider).announce(widget.announcement);
    widget.onDone(null);
  }

  @override
  Widget build(BuildContext context) {
    final blocked = widget.blockedMessage;
    return Scaffold(
      appBar: AppBar(title: Text(widget.screenTitle), actions: const [BellButton()]),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            if (blocked != null)
              NoticeBox(
                live: true,
                icon: Icons.lock_outline,
                text: '$blocked Votre brouillon est conservé ci-dessous.',
              ),
            Semantics(
              header: true,
              child: Text(
                widget.screenTitle,
                style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
              ),
            ),
            if (widget.intro != null) HintText(widget.intro!),
            DebateTextField(
              controller: _title,
              focusNode: _titleFocus,
              label: widget.titleLabel,
              max: widget.titleMax,
              hint: widget.titleHint,
              errorText: _titleError,
              minLines: 1,
              maxLines: 3,
            ),
            DebateTextField(
              controller: _detail,
              focusNode: _detailFocus,
              label: widget.detailLabel,
              max: widget.detailMax,
              required: widget.detailRequired,
              errorText: _detailError,
              minLines: 3,
              maxLines: 8,
            ),
            SubmitStatus(flow: _flow, onVerify: _verify, onResend: _submit),
            gap8,
            SubmitButton(
              flow: _flow,
              label: widget.submitLabel,
              enabled: blocked == null,
              onPressed: _submit,
            ),
          ],
        ),
      ),
    );
  }
}
