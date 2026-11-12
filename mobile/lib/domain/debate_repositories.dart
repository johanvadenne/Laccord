/// Dépôts du débat (tranche 16), derrière des interfaces : les écrans ne
/// connaissent ni HTTP ni JSON.
library;

import 'access_models.dart';
import 'choix_models.dart';
import 'debate_models.dart';
import 'models.dart';
import 'result.dart';
import 'review_models.dart';
import 'vote_final_models.dart';

/// Identité courante (`GET /me`).
abstract interface class IdentityRepository {
  Future<Result<Me>> me();
}

/// Sujet : noms, vote d'intérêt, avis, balance et raisons d'être.
abstract interface class DebateRepository {
  Future<Result<List<MemberName>>> memberNames(String groupId);

  Future<Result<InterestSummary>> interest(String sujetId);

  /// Idempotent : renvoie la valeur enregistrée par le serveur.
  Future<Result<InterestValue>> voteInterest(String sujetId, InterestValue value);

  Future<Result<AvisSummary>> avis(String sujetId);
  Future<Result<AvisValue>> giveAvis(String sujetId, AvisValue value);

  Future<Result<Balance>> balance(String sujetId);
  Future<Result<List<Argument>>> arguments(String sujetId, Camp orientation);

  /// Non idempotent. `estAnonyme` n'est envoyé que s'il est non nul (mode Mixte).
  Future<Result<Argument>> createArgument(
    String sujetId, {
    required Camp orientation,
    required String text,
    String? detail,
    bool? estAnonyme,
  });

  Future<Result<ReactionCounts>> react(String argumentId, Reaction reaction);
  Future<Result<List<Reply>>> replies(String argumentId);

  /// Non idempotent.
  Future<Result<String>> reply(String argumentId, String text);

  Future<Result<Argument>> edit(String argumentId, {required String text, String? detail});
  Future<Result<Argument>> precise(String argumentId, String text);

  /// `true` : supprimée ; `false` : texte effacé, reste visible comme retirée.
  Future<Result<bool>> withdraw(String argumentId);

  /// `true` si la contribution a été masquée d'office par ce signalement.
  Future<Result<bool>> report(String argumentId, ReportMotif motif, {String? commentaire});
}

/// Questions, problèmes et solutions.
abstract interface class DiscussionRepository {
  Future<Result<List<Question>>> questions(String sujetId);
  Future<Result<Question>> question(String questionId);
  Future<Result<Question>> askQuestion(String sujetId, {required String title, String? detail});
  Future<Result<int>> interestInQuestion(String questionId);
  Future<Result<List<QuestionResponse>>> questionResponses(String questionId);
  Future<Result<String>> answerQuestion(String questionId, String text);
  Future<Result<int>> supportResponse(String responseId);
  Future<Result<Question>> retainResponse(String questionId, String responseId);

  Future<Result<List<Probleme>>> problemes(String sujetId);
  Future<Result<Probleme>> probleme(String problemeId);
  Future<Result<Probleme>> reportProbleme(String sujetId, {required String title, String? detail});
  Future<Result<ProblemeAvisSummary>> problemeAvis(String problemeId);
  Future<Result<ProblemeAvisSummary>> giveProblemeAvis(String problemeId, ProblemeAvisValue value);
  Future<Result<List<Solution>>> solutions(String problemeId);
  Future<Result<Solution>> proposeSolution(String problemeId, {required String title, String? detail});
  Future<Result<int>> supportSolution(String solutionId);
  Future<Result<Solution>> improveSolution(String solutionId, {required String title, String? detail});
  Future<Result<List<Reply>>> solutionReplies(String solutionId);
  Future<Result<String>> replyToSolution(String solutionId, String text);
}

/// Vote final secret.
abstract interface class VoteFinalRepository {
  /// Participation, et résultat seulement quand `revealed`. 503 : dépouillement
  /// en cours (jamais de résultat partiel).
  Future<Result<FinalVoteState>> state(String sujetId);

  /// Idempotent (dernier vote gagnant). Aucune valeur n'est conservée ici.
  Future<Result<FinalVoteReceipt>> cast(
    String sujetId,
    FinalVoteValue value, {
    String? commentaire,
  });
}

/// Création d'un sujet (proposition) et d'un projet.
abstract interface class ProposalRepository {
  Future<Result<Sujet>> proposeSujet(
    String projectId, {
    required String title,
    required String description,
  });

  Future<Result<Project>> createProject(
    String groupId, {
    required String name,
    String? pourquoi,
    String? quoi,
    String? qui,
    String? quand,
  });
}

/// Points d'accord et compte rendu (lecture seule).
abstract interface class ReviewRepository {
  Future<Result<PointsAccord>> pointsAccord(String sujetId);
  Future<Result<List<PointAccord>>> otherPointsAccord(String sujetId);

  /// 404 : aucun compte rendu généré pour ce sujet.
  Future<Result<CompteRendu>> compteRendu(String sujetId);
}

/// Choix à faire.
abstract interface class ChoixRepository {
  Future<Result<List<Choix>>> list(String sujetId);
  Future<Result<Choix>> get(String choixId);
  Future<Result<List<ChoixOption>>> options(String choixId);
  Future<Result<Map<String, ChoixOptionBalance>>> balance(String choixId);
  Future<Result<ChoixAvis>> avis(String choixId);

  /// optionId nul avec jeNeSaisPas vrai : « Je ne sais pas ». Idempotent.
  Future<Result<bool>> giveAvis(String choixId, {String? optionId, required bool jeNeSaisPas});

  /// Participation, et résultats seulement quand revealed.
  Future<Result<ChoixResults>> results(String choixId);

  /// Idempotent (dernier vote gagnant). Aucune valeur n'est conservée ici.
  Future<Result<ChoixResults>> vote(
    String choixId, {
    required List<String> optionIds,
    required bool lesDeuxConvient,
    required bool aucuneConvient,
  });

  /// Non idempotent : 2 à 4 options.
  Future<Result<Choix>> create(
    String sujetId, {
    required String title,
    String? detail,
    required List<String> options,
  });
  Future<Result<ChoixOption>> addOption(String choixId, String label);
  Future<Result<ChoixItem>> addItem(String optionId, ChoixItemType type, String text);
  Future<Result<ReactionCounts>> reactItem(String itemId, Reaction reaction);
}

/// Actions d'administration et de modération existantes sur le web. Chaque
/// action est refusée par l'API pour un rôle insuffisant (403) : le mobile
/// ne l'affiche que selon le rôle, et relaie le refus.
abstract interface class AdminRepository {
  Future<Result<Sujet>> validate(String sujetId);
  Future<Result<Sujet>> refuse(String sujetId, String motif);
  Future<Result<Sujet>> openVoteInteret(String sujetId);
  Future<Result<Sujet>> openDebat(String sujetId);

  /// Clôture définitive du débat : le compte rendu est généré. Renvoie son id.
  Future<Result<String>> closeDebate(String sujetId);
  Future<Result<PointAccord>> validatePointAccord(String argumentId);
  Future<Result<Question>> closeQuestion(
    String questionId, {
    required QuestionStatus outcome,
    String? retainedResponseId,
    String? comment,
  });
  Future<Result<Probleme>> closeProbleme(
    String problemeId, {
    required ProblemeStatus outcome,
    String? retainedSolutionId,
    String? comment,
  });
  Future<Result<String>> maskVoteComment(String voteId, String motif);

  /// Signalement d'une erreur du compte rendu (membre actif, en relecture).
  Future<Result<String>> reportCompteRendu(
    String compteRenduId, {
    required String sectionCle,
    required CompteRenduReportMotif motif,
    required String commentaire,
  });
}
