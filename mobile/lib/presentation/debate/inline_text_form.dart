/// Formulaire à un seul champ (réponse à une question, à une solution…) avec
/// l'envoi sans doublon silencieux : « Vérifier » / « Renvoyer ».
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../providers.dart';
import 'debate_fields.dart';
import 'submit_flow.dart';

class InlineTextForm extends ConsumerStatefulWidget {
  const InlineTextForm({
    super.key,
    required this.label,
    required this.max,
    required this.submitLabel,
    required this.send,
    required this.exists,
    required this.onPublished,
    required this.announcement,
    this.minLines = 2,
  });

  final String label;
  final int max;
  final String submitLabel;
  final int minLines;

  /// Envoie le texte ; une création non idempotente : jamais renvoyée seule.
  final Future<Result<Object?>> Function(String text) send;

  /// Relit la liste : la contribution de l'utilisateur au texte identique
  /// existe-t-elle déjà ?
  final Future<Result<Snapshot>> Function(String text) exists;

  /// Appelé une fois la contribution publiée (confirmée par le serveur).
  final Future<void> Function() onPublished;
  final String announcement;

  @override
  ConsumerState<InlineTextForm> createState() => _InlineTextFormState();
}

class _InlineTextFormState extends ConsumerState<InlineTextForm> {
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
    final problem = validateText(_text.text, label: widget.label, max: widget.max);
    if (problem != null) {
      setState(() => _error = problem);
      _focus.requestFocus();
      return;
    }
    setState(() => _error = null);
    final text = _text.text;
    final result = await _flow.send<Object?>(
      () => widget.send(text),
      baseline: () => widget.exists(text),
    );
    if (!mounted || result == null) return;
    if (result.isOk) {
      _text.clear();
      ref.read(announcerProvider).announce(widget.announcement);
      await widget.onPublished();
    } else if (result.failureOrNull case final RejectedFailure f when f.fieldErrors.isNotEmpty) {
      setState(() => _error = f.fieldErrors.values.first);
      _focus.requestFocus();
    }
  }

  Future<void> _verify() async {
    final text = _text.text;
    final found = await _flow.verify(() => widget.exists(text));
    if (!mounted || !found) return;
    _text.clear();
    ref.read(announcerProvider).announce(widget.announcement);
    await widget.onPublished();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        DebateTextField(
          controller: _text,
          focusNode: _focus,
          label: widget.label,
          max: widget.max,
          minLines: widget.minLines,
          maxLines: 6,
          errorText: _error,
        ),
        SubmitStatus(flow: _flow, onVerify: _verify, onResend: _submit),
        SubmitButton(flow: _flow, label: widget.submitLabel, onPressed: _submit),
      ],
    );
  }
}
