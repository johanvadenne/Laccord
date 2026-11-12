/// Envoi d'une création non idempotente (raison d'être, réponse, question,
/// problème, solution, choix, sujet, projet) sans doublon silencieux :
///
/// - un seul envoi à la fois (double appui sans effet) ;
/// - jamais de renvoi automatique ;
/// - après un échec réseau ou un délai dépassé, on ne sait pas si la
///   contribution a été enregistrée : « Vérifier » relit la liste et vide le
///   brouillon si elle y est, sinon le brouillon reste et « Renvoyer » est
///   proposé ;
/// - le texte saisi reste en mémoire (dans le formulaire) en cas d'échec.
library;

import 'package:flutter/material.dart';

import '../../domain/failure.dart';
import '../../domain/result.dart';
import '../widgets/wrapping_button.dart';
import 'debate_widgets.dart';

enum SubmitPhase { idle, sending, uncertain, notFound, undetermined, failed, done }

/// Nombre d'éléments identiques à ce que la personne vient d'envoyer, relevé
/// dans une liste. `certain` : éléments dont l'auteur est SÛREMENT elle ;
/// `ambiguous` : éléments au texte identique dont l'auteur n'est pas
/// identifiable (réponse anonyme, option sans auteur…).
class Snapshot {
  const Snapshot(this.certain, [this.ambiguous = 0]);

  final int certain;
  final int ambiguous;
}

typedef SnapshotReader = Future<Result<Snapshot>> Function();

/// Vrai si l'issue d'une écriture est inconnue (réseau coupé, délai dépassé,
/// erreur serveur, réponse illisible) : le serveur a pu l'enregistrer.
bool isUncertainOutcome(AppFailure failure) =>
    failure is NetworkFailure || failure is ServerFailure || failure is InvalidResponseFailure;

class SubmitFlow extends ChangeNotifier {
  SubmitPhase phase = SubmitPhase.idle;
  AppFailure? failure;
  bool _disposed = false;
  Snapshot? _baseline;

  bool get sending => phase == SubmitPhase.sending;

  /// Messages de champ renvoyés par le serveur (clé = nom du champ).
  Map<String, String> fieldErrors = const {};

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  void _set(SubmitPhase p, {AppFailure? f, Map<String, String> fields = const {}}) {
    if (_disposed) return;
    phase = p;
    failure = f;
    fieldErrors = fields;
    notifyListeners();
  }

  /// Lance [send]. Renvoie `null` si un envoi est déjà en cours.
  ///
  /// [baseline] relève, AVANT l'envoi, ce qui ressemble déjà à la contribution :
  /// « Vérifier » ne conclut à un succès que si ce nombre a AUGMENTÉ pour des
  /// éléments dont l'auteur est certain (jamais sur une simple ressemblance de
  /// texte avec une publication antérieure ou celle d'un autre membre).
  Future<Result<T>?> send<T>(Future<Result<T>> Function() send, {SnapshotReader? baseline}) async {
    if (sending) return null;
    _set(SubmitPhase.sending);
    _baseline = null;
    if (baseline != null) {
      try {
        if (await baseline() case Ok(:final value)) _baseline = value;
      } on Exception {
        _baseline = null;
      }
    }
    final result = await send();
    switch (result) {
      case Ok():
        _set(SubmitPhase.done);
      case Err(:final failure):
        if (isUncertainOutcome(failure)) {
          _set(SubmitPhase.uncertain, f: failure);
        } else {
          _set(
            SubmitPhase.failed,
            f: failure,
            fields: failure is RejectedFailure ? failure.fieldErrors : const {},
          );
        }
    }
    return result;
  }

  /// Relit la liste. `true` seulement sur CERTITUDE : le nombre d'éléments de
  /// l'utilisateur (auteur sûr) a augmenté depuis l'avant-envoi. Une
  /// contribution anonyme au texte identique, ou une base de comparaison
  /// illisible, donnent « impossible de confirmer » : le brouillon reste.
  Future<bool> verify(SnapshotReader reader) async {
    if (sending) return false;
    _set(SubmitPhase.sending);
    final result = await reader();
    switch (result) {
      case Ok(:final value):
        final before = _baseline;
        if (before == null) {
          _set(SubmitPhase.undetermined);
          return false;
        }
        if (value.certain > before.certain) {
          _set(SubmitPhase.done);
          return true;
        }
        if (value.ambiguous > before.ambiguous) {
          _set(SubmitPhase.undetermined);
          return false;
        }
        _set(SubmitPhase.notFound);
        return false;
      case Err(:final failure):
        _set(SubmitPhase.uncertain, f: failure);
        return false;
    }
  }

  void reset() => _set(SubmitPhase.idle);
}

/// Zone d'état d'un envoi : message annoncé poliment, « Vérifier » et
/// « Renvoyer » après un échec dont l'issue est inconnue.
class SubmitStatus extends StatelessWidget {
  const SubmitStatus({
    super.key,
    required this.flow,
    required this.onVerify,
    required this.onResend,
  });

  final SubmitFlow flow;
  final VoidCallback onVerify;
  final VoidCallback onResend;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: flow,
      builder: (context, _) {
        switch (flow.phase) {
          case SubmitPhase.idle:
          case SubmitPhase.done:
            return const SizedBox.shrink();
          case SubmitPhase.sending:
            return const HintText('Envoi en cours…', live: true);
          case SubmitPhase.uncertain:
            return NoticeBox(
              icon: Icons.sync_problem,
              error: true,
              live: true,
              title: 'Envoi incertain',
              text: 'Nous ne savons pas si votre contribution a été enregistrée. '
                  'Votre texte est conservé. Vérifiez avant de renvoyer, pour '
                  'éviter un doublon.',
              action: ActionButton(
                label: 'Vérifier',
                icon: Icons.fact_check_outlined,
                onPressed: onVerify,
              ),
            );
          case SubmitPhase.notFound:
            return NoticeBox(
              icon: Icons.error_outline,
              error: true,
              live: true,
              title: 'Contribution non retrouvée',
              text: "Votre contribution n'a pas été enregistrée. Votre texte est "
                  'conservé : vous pouvez la renvoyer.',
              action: ActionButton(
                label: 'Renvoyer',
                icon: Icons.send,
                onPressed: onResend,
              ),
            );
          case SubmitPhase.undetermined:
            return NoticeBox(
              icon: Icons.help_outline,
              error: true,
              live: true,
              title: 'Impossible de confirmer',
              text: "Nous n'avons pas pu confirmer si votre contribution a été enregistrée "
                  '(une contribution anonyme au texte identique peut venir de quelqu’un d’autre). '
                  'Votre texte est conservé. Consultez la page avant de la renvoyer : '
                  'renvoyer risque de créer un doublon.',
              action: ActionButton(
                label: 'Renvoyer',
                icon: Icons.send,
                onPressed: onResend,
              ),
            );
          case SubmitPhase.failed:
            final f = flow.failure;
            return f == null ? const SizedBox.shrink() : ActionError(f);
        }
      },
    );
  }
}

/// Bouton d'envoi désactivé pendant l'envoi.
class SubmitButton extends StatelessWidget {
  const SubmitButton({
    super.key,
    required this.flow,
    required this.label,
    required this.onPressed,
    this.enabled = true,
  });

  final SubmitFlow flow;
  final String label;
  final VoidCallback onPressed;

  /// Faux : l'envoi est impossible (étape terminée…), le brouillon reste.
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: flow,
      builder: (context, _) => WrappingButton.filled(
        onPressed: (flow.sending || !enabled) ? null : onPressed,
        icon: const Icon(Icons.send),
        label: Text(flow.sending ? 'Envoi en cours…' : label),
      ),
    );
  }
}
