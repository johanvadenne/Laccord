/// Donner une raison d'être pour ou contre (tranche 16).
///
/// Anonymat : en mode Nominatif rien de plus ; en mode Anonyme un texte dit
/// que la contribution sera publiée sous « Membre N » (aucun choix) ; en mode
/// Mixte une case « Publier anonymement » (décochée par défaut). `estAnonyme`
/// n'est envoyé qu'en mode Mixte.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/access_models.dart' show writeBlockMessage;
import '../../domain/debate_models.dart';
import '../../domain/debate_rules.dart';
import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import 'debate_fields.dart';
import 'debate_providers.dart';
import 'debate_widgets.dart';
import 'submit_flow.dart';
import 'sujet_page_controller.dart';
import 'sujet_page_state.dart';

const Result<Never> _busy = Err<Never>(
  RejectedFailure(code: 'BUSY', message: 'Un envoi est déjà en cours.'),
);

class ArgumentFormScreen extends ConsumerStatefulWidget {
  const ArgumentFormScreen({super.key, required this.sujetId, required this.orientation});

  final String sujetId;
  final Camp orientation;

  @override
  ConsumerState<ArgumentFormScreen> createState() => _ArgumentFormScreenState();
}

class _ArgumentFormScreenState extends ConsumerState<ArgumentFormScreen> {
  final _text = TextEditingController();
  final _detail = TextEditingController();
  final _textFocus = FocusNode();
  final _flow = SubmitFlow();
  bool _anonymous = false;
  String? _error;

  @override
  void dispose() {
    _text.dispose();
    _detail.dispose();
    _textFocus.dispose();
    _flow.dispose();
    super.dispose();
  }

  bool get _pour => widget.orientation == Camp.pour;

  Future<void> _submit(AnonymatMode mode) async {
    // Jamais d'envoi tant que le mode d'anonymat n'est pas connu.
    if (mode == AnonymatMode.inconnu) return;
    final problem = validateText(
          _text.text,
          label: 'Votre raison d’être',
          max: DebateLimits.argumentText,
        ) ??
        validateText(
          _detail.text,
          label: 'Détail',
          max: DebateLimits.argumentDetail,
          required: false,
        );
    if (problem != null) {
      setState(() => _error = problem);
      _textFocus.requestFocus();
      return;
    }
    setState(() => _error = null);
    final controller = ref.read(sujetPageProvider(widget.sujetId).notifier);
    final text = _text.text;
    final detail = _detail.text;
    // Uniquement en mode Mixte.
    final bool? anonymous = mode == AnonymatMode.mixte ? _anonymous : null;
    final result = await _flow.send<Argument>(
      () async =>
          await controller.ownWrite(
            'create:${widget.orientation.api}',
            () => ref.read(debateRepositoryProvider).createArgument(
                  widget.sujetId,
                  orientation: widget.orientation,
                  text: text,
                  detail: detail,
                  estAnonyme: anonymous,
                ),
          ) ??
          _busy,
      baseline: () => _snapshot(text),
    );
    if (!mounted || result == null) return;
    switch (result) {
      case Ok(:final value):
        ref.read(announcerProvider).announce('Votre raison d’être a été publiée.');
        context.pop(value.id);
      case Err(:final failure):
        if (failure is RejectedFailure && failure.fieldErrors.isNotEmpty) {
          setState(() => _error = failure.fieldErrors.values.first);
          _textFocus.requestFocus();
        }
    }
  }

  /// Mes raisons d'être au texte identique (le drapeau `isOwnContribution`
  /// de l'API est sûr, même en anonyme).
  Future<Result<Snapshot>> _snapshot(String raw) async {
    final text = raw.trim();
    final list = await ref.read(debateRepositoryProvider).arguments(widget.sujetId, widget.orientation);
    return list.map(
      (all) => Snapshot(
        all.where((a) => a.isOwnContribution && !a.isWithdrawn && (a.text ?? '').trim() == text).length,
      ),
    );
  }

  Future<void> _verify() async {
    final text = _text.text;
    final found = await _flow.verify(() => _snapshot(text));
    if (!mounted || !found) return;
    ref.read(announcerProvider).announce('Votre raison d’être est bien publiée.');
    await ref.read(sujetPageProvider(widget.sujetId).notifier).load();
    if (mounted) context.pop();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(sujetPageProvider(widget.sujetId));
    final title = _pour ? 'Donner une raison d’être pour' : 'Donner une raison d’être contre';
    return Scaffold(
      appBar: AppBar(title: Text(title), actions: const [BellButton()]),
      body: SafeArea(
        child: Builder(builder: (context) {
          if (state.loading) return const LoadingIndicator(label: 'Chargement du sujet');
          final data = state.data;
          if (data == null) {
            return FailurePanel(
              failure: state.failure ?? const NotFoundFailure(),
              onRetry: () => ref.read(sujetPageProvider(widget.sujetId).notifier).load(),
            );
          }
          return _form(context, data);
        }),
      ),
    );
  }

  Widget _form(BuildContext context, SujetData data) {
    final mode = data.access.anonymat;
    final sideLabel = _pour ? 'pour' : 'contre';
    final modeKnown = data.access.anonymatKnown;
    final allowed = data.access.canParticipate && modeKnown;
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        if (!modeKnown)
          NoticeBox(
            live: true,
            icon: Icons.privacy_tip_outlined,
            error: true,
            title: 'Mode d’anonymat à vérifier',
            text: 'Le mode d’anonymat de ce sujet n’a pas pu être vérifié. Pour que votre '
                'contribution soit publiée comme vous l’attendez, l’envoi est suspendu '
                'jusqu’à la vérification. Votre brouillon est conservé.',
            action: ActionButton(
              label: 'Réessayer',
              icon: Icons.refresh,
              onPressed: () => ref.read(sujetPageProvider(widget.sujetId).notifier).load(),
            ),
          )
        else if (!allowed)
          NoticeBox(
            live: true,
            icon: Icons.lock_outline,
            text: '${writeBlockMessage(data.access.writeBlock) ?? 'Le débat est terminé : il n’est plus possible de publier.'} Votre brouillon est conservé ci-dessous.',
          ),
        Semantics(
          header: true,
          child: Text(
            'Votre raison d’être $sideLabel',
            style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        const HintText('Une phrase courte suffit. Vous pourrez ajouter un détail.'),
        DebateTextField(
          controller: _text,
          focusNode: _textFocus,
          label: 'Votre raison d’être $sideLabel',
          max: DebateLimits.argumentText,
          hint: _pour ? 'Par exemple : Ça protège les abeilles' : 'Par exemple : Risque pour les enfants',
          errorText: _error,
        ),
        DebateTextField(
          controller: _detail,
          label: 'Détail',
          max: DebateLimits.argumentDetail,
          required: false,
          minLines: 3,
          maxLines: 6,
        ),
        if (mode == AnonymatMode.anonyme)
          const NoticeBox(
            icon: Icons.lock_outline,
            text: 'Ce sujet est en mode Anonyme : votre contribution sera publiée '
                'sous « Membre N », jamais sous votre nom.',
          ),
        if (mode == AnonymatMode.mixte)
          LabeledCheckbox(
            value: _anonymous,
            label: 'Publier anonymement (affiché « Membre N » au lieu de votre nom)',
            onChanged: (v) => setState(() => _anonymous = v),
          ),
        gap8,
        SubmitStatus(flow: _flow, onVerify: _verify, onResend: () => _submit(mode)),
        gap8,
        SubmitButton(
          flow: _flow,
          label: _pour ? 'Donner une raison d’être pour' : 'Donner une raison d’être contre',
          enabled: allowed,
          onPressed: () => _submit(mode),
        ),
      ],
    );
  }
}
