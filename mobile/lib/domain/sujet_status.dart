/// Présentation française d'un statut de sujet (jamais la couleur seule :
/// libellé + icône côté interface).
class SujetStageInfo {
  const SujetStageInfo({
    required this.label,
    required this.explanation,
    this.step,
    this.totalSteps = 9,
  });

  final String label;
  final String explanation;

  /// Rang dans le parcours nominal, `null` pour les issues négatives.
  final int? step;
  final int totalSteps;

  String get stageText =>
      step == null ? label : 'Étape $step sur $totalSteps : $label';
}

SujetStageInfo sujetStageInfo(String status) {
  switch (status) {
    case 'EN_ATTENTE_VALIDATION':
      return const SujetStageInfo(
        label: 'En attente de validation',
        explanation: 'Un modérateur doit valider ce sujet.',
        step: 1,
      );
    case 'PROPOSE':
      return const SujetStageInfo(
        label: 'Proposé',
        explanation: 'Le sujet est proposé au groupe.',
        step: 2,
      );
    case 'VOTE_INTERET':
      return const SujetStageInfo(
        label: "Vote d'intérêt",
        explanation: "Le groupe dit si le sujet l'intéresse.",
        step: 3,
      );
    case 'DEBAT':
      return const SujetStageInfo(
        label: 'Débat',
        explanation: 'Les membres échangent des arguments.',
        step: 4,
      );
    case 'RELECTURE':
      return const SujetStageInfo(
        label: 'Relecture',
        explanation: 'Le compte rendu du débat est relu.',
        step: 5,
      );
    case 'VOTE_FINAL':
      return const SujetStageInfo(
        label: 'Vote final',
        explanation: 'Le groupe tranche.',
        step: 6,
      );
    case 'VALIDE':
      return const SujetStageInfo(
        label: 'Validé',
        explanation: 'Le groupe a validé le sujet.',
        step: 7,
      );
    case 'REALISATION':
      return const SujetStageInfo(
        label: 'En réalisation',
        explanation: 'Les tâches décidées sont en cours.',
        step: 8,
      );
    case 'TERMINE':
      return const SujetStageInfo(
        label: 'Terminé',
        explanation: 'Le sujet est réalisé.',
        step: 9,
      );
    case 'REFUSE_AU_VOTE':
      return const SujetStageInfo(
        label: 'Refusé au vote',
        explanation: 'Le groupe a refusé le sujet au vote final.',
      );
    case 'PAS_RETENU':
      return const SujetStageInfo(
        label: 'Pas retenu',
        explanation: "Le sujet n'a pas suscité assez d'intérêt.",
      );
    case 'REFUSE':
      return const SujetStageInfo(
        label: 'Refusé',
        explanation: 'Le sujet a été refusé à la validation.',
      );
    default:
      return const SujetStageInfo(
        label: 'Statut inconnu',
        explanation: "Ce statut n'est pas connu de cette version de l'application.",
      );
  }
}
