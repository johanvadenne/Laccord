/// Points d'accord et compte rendu d'un sujet, en lecture (tranche 16).
library;

import 'api_enum.dart';
import 'debate_models.dart';

enum PointAccordStatus implements ApiEnum {
  enCours('EN_COURS', 'En cours'),
  valide('VALIDE', 'Validé'),
  inconnu(unknownApiCode, 'Statut inconnu');

  const PointAccordStatus(this.api, this.label);
  @override
  final String api;
  final String label;
}

/// Un point d'accord : une raison d'être sur laquelle les deux camps
/// s'accordent largement (ratios D'accord par camp).
class PointAccord {
  const PointAccord({
    required this.argumentId,
    required this.camp,
    required this.text,
    required this.status,
    required this.pourAgree,
    required this.pourTotal,
    required this.contreAgree,
    required this.contreTotal,
  });

  final String argumentId;
  final Camp camp;
  final String text;
  final PointAccordStatus status;

  /// D'accord / total des réactions, parmi les personnes du camp Pour.
  final int pourAgree;
  final int pourTotal;
  final int contreAgree;
  final int contreTotal;
}

class PointsAccord {
  const PointsAccord({required this.top, required this.othersCount});

  final List<PointAccord> top;
  final int othersCount;
}

enum CompteRenduStatus implements ApiEnum {
  brouillon('BROUILLON', 'Brouillon'),
  enRelecture('EN_RELECTURE', 'En relecture'),
  approuve('APPROUVE', 'Approuvé et publié'),
  inconnu(unknownApiCode, 'Statut inconnu');

  const CompteRenduStatus(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum CompteRenduNoteType implements ApiEnum {
  introduction('INTRODUCTION', 'Introduction'),
  conclusion('CONCLUSION', 'Conclusion'),
  note('NOTE', 'Note');

  const CompteRenduNoteType(this.api, this.label);
  @override
  final String api;
  final String label;
}

class CompteRenduLine {
  const CompteRenduLine({required this.cle, required this.texte});

  final String cle;
  final String texte;
}

class CompteRenduSection {
  const CompteRenduSection({required this.cle, required this.titre, required this.lignes});

  final String cle;
  final String titre;
  final List<CompteRenduLine> lignes;
}

class CompteRenduNote {
  const CompteRenduNote({
    required this.id,
    required this.type,
    required this.text,
    required this.authorUserId,
  });

  final String id;
  final CompteRenduNoteType type;
  final String text;
  final String authorUserId;
}

/// Résultat du vote final intégré au compte rendu (après la clôture).
class CompteRenduVote {
  const CompteRenduVote({
    required this.verdict,
    required this.motifLabel,
    required this.pour,
    required this.contre,
    required this.abstention,
  });

  final String verdict;
  final String motifLabel;
  final int pour;
  final int contre;
  final int abstention;
}

class CompteRendu {
  const CompteRendu({
    required this.id,
    required this.status,
    required this.enBref,
    required this.sections,
    required this.notes,
    this.resultat,
    this.relectureDeadline,
  });

  final String id;
  final CompteRenduStatus status;
  final List<String> enBref;

  /// Dans l'ordre fourni par l'API.
  final List<CompteRenduSection> sections;
  final List<CompteRenduNote> notes;
  final CompteRenduVote? resultat;
  final DateTime? relectureDeadline;
}

/// Motifs de signalement d'une erreur du compte rendu.
enum CompteRenduReportMotif implements ApiEnum {
  erreur('ERREUR', 'Erreur'),
  oubli('OUBLI', 'Oubli'),
  reformulation('REFORMULATION', 'Reformulation souhaitée'),
  autre('AUTRE', 'Autre');

  const CompteRenduReportMotif(this.api, this.label);
  @override
  final String api;
  final String label;
}

/// Sections du compte rendu dont le contenu est protégé (résultat établi) :
/// aucune correction n'y est proposée.
const Set<String> protectedCompteRenduSections = {
  'voteInteret',
  'participation',
  'pointsDesaccord',
  'positionsMinoritaires',
  'pointsAccord',
  'questionsReponses',
  'problemesSolutions',
  'choixTranches',
  'propositionVote',
};
