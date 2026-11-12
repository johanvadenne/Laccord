/// Réponse (300 caractères, un seul niveau) à une raison d'être.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/debate_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../providers.dart';
import 'debate_fields.dart';
import 'debate_providers.dart';
import 'submit_flow.dart';
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';

const Result<Never> _busy = Err<Never>(
  RejectedFailure(code: 'BUSY', message: 'Un envoi est déjà en cours.'),
);

class ReplyForm extends ConsumerStatefulWidget {
  const ReplyForm({
    super.key,
    required this.sujetId,
    required this.argument,
    required this.data,
  });

  final String sujetId;
  final Argument argument;
  final SujetData data;

  @override
  ConsumerState<ReplyForm> createState() => _ReplyFormState();
}

class _ReplyFormState extends ConsumerState<ReplyForm> {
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
    final problem = validateText(_text.text, label: 'Réponse', max: DebateLimits.reply);
    if (problem != null) {
      setState(() => _error = problem);
      _focus.requestFocus();
      return;
    }
    setState(() => _error = null);
    final sujetId = widget.sujetId;
    final controller = ref.read(sujetPageProvider(sujetId).notifier);
    final text = _text.text;
    final result = await _flow.send<String>(
      () async =>
          await controller.ownWrite(
            'reply:${widget.argument.id}',
            () => ref.read(debateRepositoryProvider).reply(widget.argument.id, text),
          ) ??
          _busy,
      baseline: () => _snapshot(text),
    );
    if (!mounted || result == null) return;
    if (result.isOk) {
      _text.clear();
      ref.read(announcerProvider).announce('Réponse publiée.');
    } else {
      final f = result.failureOrNull;
      if (f is RejectedFailure && f.fieldErrors.isNotEmpty) {
        setState(() => _error = f.fieldErrors.values.first);
        _focus.requestFocus();
      }
    }
  }

  /// Réponses au texte identique : celles dont l'auteur est certain (la
  /// personne) et celles dont l'auteur est inconnu (réponse anonyme : peut être
  /// celle de quelqu'un d'autre, donc jamais prise pour un succès).
  Future<Result<Snapshot>> _snapshot(String raw) async {
    final text = raw.trim();
    final me = widget.data.userId;
    final replies = await ref.read(debateRepositoryProvider).replies(widget.argument.id);
    return replies.map(
      (list) => Snapshot(
        list.where((r) => r.text.trim() == text && r.authorUserId == me).length,
        list.where((r) => r.text.trim() == text && r.authorUserId == null).length,
      ),
    );
  }

  Future<void> _verify() async {
    final text = _text.text;
    final found = await _flow.verify(() => _snapshot(text));
    if (!mounted) return;
    if (found) {
      _text.clear();
      ref.read(announcerProvider).announce('Réponse publiée.');
      await ref.read(sujetPageProvider(widget.sujetId).notifier).load();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        DebateTextField(
          controller: _text,
          focusNode: _focus,
          label: 'Répondre',
          max: DebateLimits.reply,
          minLines: 2,
          maxLines: 4,
          errorText: _error,
        ),
        SubmitStatus(flow: _flow, onVerify: _verify, onResend: _submit),
        SubmitButton(flow: _flow, label: 'Envoyer la réponse', onPressed: _submit),
      ],
    );
  }
}
