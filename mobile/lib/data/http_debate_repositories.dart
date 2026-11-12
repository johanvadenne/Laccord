/// Dépôts HTTP du débat (tranche 16). Tout identifiant passe par `pathId`.
/// Ni le texte saisi, ni une valeur de vote, ni le cookie ne sont journalisés.
library;

import '../domain/access_models.dart';
import '../domain/choix_models.dart';
import '../domain/debate_models.dart';
import '../domain/debate_repositories.dart';
import '../domain/models.dart';
import '../domain/result.dart';
import '../domain/review_models.dart';
import '../domain/vote_final_models.dart';
import 'api_client.dart';
import 'dto_choix.dart';
import 'dto_debate.dart';
import 'dto_discussion.dart';
import 'dto_review.dart';
import 'dto_vote_final.dart';
import 'http_repositories.dart' show parsed, pathId;

/// Corps JSON sans valeur vide ni nulle.
Map<String, Object> _body(Map<String, Object?> raw) => {
      for (final e in raw.entries)
        if (e.value != null) e.key: e.value!,
    };

/// Détail facultatif : absent s'il est vide.
String? _optionalText(String? raw) {
  final t = raw?.trim() ?? '';
  return t.isEmpty ? null : t;
}

class HttpIdentityRepository implements IdentityRepository {
  HttpIdentityRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<Me>> me() async => parsed(await _api.get('/me'), meFromJson);
}

class HttpDebateRepository implements DebateRepository {
  HttpDebateRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<List<MemberName>>> memberNames(String groupId) async => parsed(
        await _api.get('/groups/${pathId(groupId)}/members/names'),
        memberNamesFromJson,
      );

  @override
  Future<Result<InterestSummary>> interest(String sujetId) async => parsed(
        await _api.get('/sujets/${pathId(sujetId)}/vote-interet'),
        interestFromJson,
      );

  @override
  Future<Result<InterestValue>> voteInterest(String sujetId, InterestValue value) async =>
      parsed(
        await _api.post(
          '/sujets/${pathId(sujetId)}/vote-interet',
          body: {'valeur': value.api},
        ),
        interestVoteFromJson,
      );

  @override
  Future<Result<AvisSummary>> avis(String sujetId) async =>
      parsed(await _api.get('/sujets/${pathId(sujetId)}/avis'), avisFromJson);

  @override
  Future<Result<AvisValue>> giveAvis(String sujetId, AvisValue value) async => parsed(
        await _api.post('/sujets/${pathId(sujetId)}/avis', body: {'valeur': value.api}),
        avisVoteFromJson,
      );

  @override
  Future<Result<Balance>> balance(String sujetId) async =>
      parsed(await _api.get('/sujets/${pathId(sujetId)}/balance'), balanceFromJson);

  @override
  Future<Result<List<Argument>>> arguments(String sujetId, Camp orientation) async =>
      parsed(
        await _api.get(
          '/sujets/${pathId(sujetId)}/arguments',
          query: {'orientation': orientation.api},
        ),
        argumentListFromJson,
      );

  @override
  Future<Result<Argument>> createArgument(
    String sujetId, {
    required Camp orientation,
    required String text,
    String? detail,
    bool? estAnonyme,
  }) async =>
      parsed(
        await _api.post(
          '/sujets/${pathId(sujetId)}/arguments',
          body: _body({
            'orientation': orientation.api,
            'text': text.trim(),
            'detail': _optionalText(detail),
            // Uniquement en mode Mixte : l'appelant passe null sinon.
            'estAnonyme': estAnonyme,
          }),
        ),
        argumentFromJson,
      );

  @override
  Future<Result<ReactionCounts>> react(String argumentId, Reaction reaction) async =>
      parsed(
        await _api.post(
          '/arguments/${pathId(argumentId)}/react',
          body: {'type': reaction.api},
        ),
        reactionCountsFromJson,
      );

  @override
  Future<Result<List<Reply>>> replies(String argumentId) async => parsed(
        await _api.get('/arguments/${pathId(argumentId)}/replies'),
        replyListFromJson,
      );

  @override
  Future<Result<String>> reply(String argumentId, String text) async => parsed(
        await _api.post(
          '/arguments/${pathId(argumentId)}/replies',
          body: {'text': text.trim()},
        ),
        createdIdFromJson,
      );

  @override
  Future<Result<Argument>> edit(String argumentId, {required String text, String? detail}) async =>
      parsed(
        await _api.patch(
          '/arguments/${pathId(argumentId)}',
          body: _body({'text': text.trim(), 'detail': _optionalText(detail)}),
        ),
        argumentFromJson,
      );

  @override
  Future<Result<Argument>> precise(String argumentId, String text) async => parsed(
        await _api.post(
          '/arguments/${pathId(argumentId)}/precise',
          body: {'text': text.trim()},
        ),
        argumentFromJson,
      );

  @override
  Future<Result<bool>> withdraw(String argumentId) async => parsed(
        await _api.post('/arguments/${pathId(argumentId)}/withdraw'),
        withdrawDeletedFromJson,
      );

  @override
  Future<Result<bool>> report(
    String argumentId,
    ReportMotif motif, {
    String? commentaire,
  }) async =>
      parsed(
        await _api.post(
          '/arguments/${pathId(argumentId)}/report',
          body: _body({'motif': motif.api, 'commentaire': _optionalText(commentaire)}),
        ),
        reportAutoMaskedFromJson,
      );
}

class HttpDiscussionRepository implements DiscussionRepository {
  HttpDiscussionRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<List<Question>>> questions(String sujetId) async => parsed(
        await _api.get('/sujets/${pathId(sujetId)}/questions'),
        questionListFromJson,
      );

  @override
  Future<Result<Question>> question(String questionId) async => parsed(
        await _api.get('/questions/${pathId(questionId)}'),
        questionFromJson,
      );

  @override
  Future<Result<Question>> askQuestion(
    String sujetId, {
    required String title,
    String? detail,
  }) async =>
      parsed(
        await _api.post(
          '/sujets/${pathId(sujetId)}/questions',
          body: _body({'title': title.trim(), 'detail': _optionalText(detail)}),
        ),
        questionFromJson,
      );

  @override
  Future<Result<int>> interestInQuestion(String questionId) async => parsed(
        await _api.post('/questions/${pathId(questionId)}/interest'),
        interestedCountFromJson,
      );

  @override
  Future<Result<List<QuestionResponse>>> questionResponses(String questionId) async =>
      parsed(
        await _api.get('/questions/${pathId(questionId)}/responses'),
        questionResponseListFromJson,
      );

  @override
  Future<Result<String>> answerQuestion(String questionId, String text) async => parsed(
        await _api.post(
          '/questions/${pathId(questionId)}/responses',
          body: {'text': text.trim()},
        ),
        createdIdFromJson,
      );

  @override
  Future<Result<int>> supportResponse(String responseId) async => parsed(
        await _api.post('/responses/${pathId(responseId)}/support'),
        supportCountFromJson,
      );

  @override
  Future<Result<Question>> retainResponse(String questionId, String responseId) async =>
      parsed(
        await _api.post(
          '/questions/${pathId(questionId)}/retain',
          body: {'responseId': responseId},
        ),
        questionFromJson,
      );

  @override
  Future<Result<List<Probleme>>> problemes(String sujetId) async => parsed(
        await _api.get('/sujets/${pathId(sujetId)}/problemes'),
        problemeListFromJson,
      );

  @override
  Future<Result<Probleme>> probleme(String problemeId) async => parsed(
        await _api.get('/problemes/${pathId(problemeId)}'),
        problemeFromJson,
      );

  @override
  Future<Result<Probleme>> reportProbleme(
    String sujetId, {
    required String title,
    String? detail,
  }) async =>
      parsed(
        await _api.post(
          '/sujets/${pathId(sujetId)}/problemes',
          body: _body({'title': title.trim(), 'detail': _optionalText(detail)}),
        ),
        problemeFromJson,
      );

  @override
  Future<Result<ProblemeAvisSummary>> problemeAvis(String problemeId) async => parsed(
        await _api.get('/problemes/${pathId(problemeId)}/avis'),
        problemeAvisFromJson,
      );

  @override
  Future<Result<ProblemeAvisSummary>> giveProblemeAvis(
    String problemeId,
    ProblemeAvisValue value,
  ) async =>
      parsed(
        await _api.post(
          '/problemes/${pathId(problemeId)}/avis',
          body: {'valeur': value.api},
        ),
        problemeAvisFromJson,
      );

  @override
  Future<Result<List<Solution>>> solutions(String problemeId) async => parsed(
        await _api.get('/problemes/${pathId(problemeId)}/solutions'),
        solutionListFromJson,
      );

  @override
  Future<Result<Solution>> proposeSolution(
    String problemeId, {
    required String title,
    String? detail,
  }) async =>
      parsed(
        await _api.post(
          '/problemes/${pathId(problemeId)}/solutions',
          body: _body({'title': title.trim(), 'detail': _optionalText(detail)}),
        ),
        solutionFromJson,
      );

  @override
  Future<Result<int>> supportSolution(String solutionId) async => parsed(
        await _api.post('/solutions/${pathId(solutionId)}/support'),
        supportCountFromJson,
      );

  @override
  Future<Result<Solution>> improveSolution(
    String solutionId, {
    required String title,
    String? detail,
  }) async =>
      parsed(
        await _api.post(
          '/solutions/${pathId(solutionId)}/improvements',
          body: _body({'title': title.trim(), 'detail': _optionalText(detail)}),
        ),
        solutionFromJson,
      );

  @override
  Future<Result<List<Reply>>> solutionReplies(String solutionId) async => parsed(
        await _api.get('/solutions/${pathId(solutionId)}/replies'),
        solutionReplyListFromJson,
      );

  @override
  Future<Result<String>> replyToSolution(String solutionId, String text) async => parsed(
        await _api.post(
          '/solutions/${pathId(solutionId)}/replies',
          body: {'text': text.trim()},
        ),
        createdIdFromJson,
      );
}

class HttpVoteFinalRepository implements VoteFinalRepository {
  HttpVoteFinalRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<FinalVoteState>> state(String sujetId) async => parsed(
        await _api.get('/sujets/${pathId(sujetId)}/vote-final/results'),
        finalVoteStateFromJson,
      );

  @override
  Future<Result<FinalVoteReceipt>> cast(
    String sujetId,
    FinalVoteValue value, {
    String? commentaire,
  }) async =>
      parsed(
        await _api.post(
          '/sujets/${pathId(sujetId)}/vote-final',
          body: _body({'valeur': value.api, 'commentaire': _optionalText(commentaire)}),
        ),
        finalVoteReceiptFromJson,
      );
}

class HttpProposalRepository implements ProposalRepository {
  HttpProposalRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<Sujet>> proposeSujet(
    String projectId, {
    required String title,
    required String description,
  }) async =>
      parsed(
        await _api.post(
          '/projects/${pathId(projectId)}/sujets',
          body: {'title': title.trim(), 'description': description.trim()},
        ),
        sujetDetailFromJson,
      );

  @override
  Future<Result<Project>> createProject(
    String groupId, {
    required String name,
    String? pourquoi,
    String? quoi,
    String? qui,
    String? quand,
  }) async =>
      parsed(
        await _api.post(
          '/groups/${pathId(groupId)}/projects',
          body: _body({
            'name': name.trim(),
            'pourquoi': _optionalText(pourquoi),
            'quoi': _optionalText(quoi),
            'qui': _optionalText(qui),
            'quand': _optionalText(quand),
          }),
        ),
        projectDetailFromJson,
      );
}

class HttpReviewRepository implements ReviewRepository {
  HttpReviewRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<PointsAccord>> pointsAccord(String sujetId) async => parsed(
        await _api.get('/sujets/${pathId(sujetId)}/points-accord'),
        pointsAccordFromJson,
      );

  @override
  Future<Result<List<PointAccord>>> otherPointsAccord(String sujetId) async => parsed(
        await _api.get('/sujets/${pathId(sujetId)}/points-accord/autres'),
        pointsAccordListFromJson,
      );

  @override
  Future<Result<CompteRendu>> compteRendu(String sujetId) async => parsed(
        await _api.get('/sujets/${pathId(sujetId)}/compte-rendu'),
        compteRenduFromJson,
      );
}

class HttpChoixRepository implements ChoixRepository {
  HttpChoixRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<List<Choix>>> list(String sujetId) async => parsed(
        await _api.get('/sujets/${pathId(sujetId)}/choix'),
        choixListFromJson,
      );

  @override
  Future<Result<Choix>> get(String choixId) async =>
      parsed(await _api.get('/choix/${pathId(choixId)}'), choixFromJson);

  @override
  Future<Result<List<ChoixOption>>> options(String choixId) async => parsed(
        await _api.get('/choix/${pathId(choixId)}/options'),
        choixOptionListFromJson,
      );

  @override
  Future<Result<Map<String, ChoixOptionBalance>>> balance(String choixId) async => parsed(
        await _api.get('/choix/${pathId(choixId)}/balance'),
        choixBalanceFromJson,
      );

  @override
  Future<Result<ChoixAvis>> avis(String choixId) async => parsed(
        await _api.get('/choix/${pathId(choixId)}/avis-rapide'),
        choixAvisFromJson,
      );

  @override
  Future<Result<bool>> giveAvis(
    String choixId, {
    String? optionId,
    required bool jeNeSaisPas,
  }) async =>
      parsed(
        await _api.post(
          '/choix/${pathId(choixId)}/avis-rapide',
          body: {'optionId': optionId, 'jeNeSaisPas': jeNeSaisPas},
        ),
        choixAvisPostFromJson,
      );

  @override
  Future<Result<ChoixResults>> results(String choixId) async => parsed(
        await _api.get('/choix/${pathId(choixId)}/results'),
        choixResultsFromJson,
      );

  @override
  Future<Result<ChoixResults>> vote(
    String choixId, {
    required List<String> optionIds,
    required bool lesDeuxConvient,
    required bool aucuneConvient,
  }) async =>
      parsed(
        await _api.post(
          '/choix/${pathId(choixId)}/vote',
          body: {
            'optionIds': optionIds,
            'lesDeuxConvient': lesDeuxConvient,
            'aucuneConvient': aucuneConvient,
          },
        ),
        choixResultsFromJson,
      );

  @override
  Future<Result<Choix>> create(
    String sujetId, {
    required String title,
    String? detail,
    required List<String> options,
  }) async =>
      parsed(
        await _api.post(
          '/sujets/${pathId(sujetId)}/choix',
          body: {
            'title': title.trim(),
            ..._body({'detail': _optionalText(detail)}),
            'options': [for (final o in options) o.trim()],
          },
        ),
        choixCreatedFromJson,
      );

  @override
  Future<Result<ChoixOption>> addOption(String choixId, String label) async => parsed(
        await _api.post(
          '/choix/${pathId(choixId)}/options',
          body: {'label': label.trim()},
        ),
        choixOptionFromJson,
      );

  @override
  Future<Result<ChoixItem>> addItem(String optionId, ChoixItemType type, String text) async =>
      parsed(
        await _api.post(
          '/choix-options/${pathId(optionId)}/avantages-inconvenients',
          body: {'type': type.api, 'text': text.trim()},
        ),
        choixItemFromJson,
      );

  @override
  Future<Result<ReactionCounts>> reactItem(String itemId, Reaction reaction) async => parsed(
        await _api.post(
          '/choix-items/${pathId(itemId)}/react',
          body: {'type': reaction.api},
        ),
        reactionCountsFromJson,
      );
}

class HttpAdminRepository implements AdminRepository {
  HttpAdminRepository(this._api);

  final ApiClient _api;

  @override
  Future<Result<Sujet>> validate(String sujetId) async =>
      parsed(await _api.post('/sujets/${pathId(sujetId)}/validate'), sujetDetailFromJson);

  @override
  Future<Result<Sujet>> refuse(String sujetId, String motif) async => parsed(
        await _api.post('/sujets/${pathId(sujetId)}/refuse', body: {'motif': motif.trim()}),
        sujetDetailFromJson,
      );

  @override
  Future<Result<Sujet>> openVoteInteret(String sujetId) async => parsed(
        await _api.post('/sujets/${pathId(sujetId)}/open-vote-interet'),
        sujetDetailFromJson,
      );

  @override
  Future<Result<Sujet>> openDebat(String sujetId) async =>
      parsed(await _api.post('/sujets/${pathId(sujetId)}/open-debat'), sujetDetailFromJson);

  @override
  Future<Result<String>> closeDebate(String sujetId) async => parsed(
        await _api.post('/sujets/${pathId(sujetId)}/cloturer-debat'),
        createdIdFromJson,
      );

  @override
  Future<Result<PointAccord>> validatePointAccord(String argumentId) async => parsed(
        await _api.post('/arguments/${pathId(argumentId)}/point-accord/valider'),
        pointAccordFromJson,
      );

  @override
  Future<Result<Question>> closeQuestion(
    String questionId, {
    required QuestionStatus outcome,
    String? retainedResponseId,
    String? comment,
  }) async =>
      parsed(
        await _api.post(
          '/questions/${pathId(questionId)}/close',
          body: _body({
            'outcome': outcome.api,
            'retainedResponseId': retainedResponseId,
            'comment': _optionalText(comment),
          }),
        ),
        questionFromJson,
      );

  @override
  Future<Result<Probleme>> closeProbleme(
    String problemeId, {
    required ProblemeStatus outcome,
    String? retainedSolutionId,
    String? comment,
  }) async =>
      parsed(
        await _api.post(
          '/problemes/${pathId(problemeId)}/close',
          body: _body({
            'outcome': outcome.api,
            'retainedSolutionId': retainedSolutionId,
            'comment': _optionalText(comment),
          }),
        ),
        problemeFromJson,
      );

  @override
  Future<Result<String>> maskVoteComment(String voteId, String motif) async => parsed(
        await _api.post('/votes-finaux/${pathId(voteId)}/masquer', body: {'motif': motif.trim()}),
        createdIdFromJson,
      );

  @override
  Future<Result<String>> reportCompteRendu(
    String compteRenduId, {
    required String sectionCle,
    required CompteRenduReportMotif motif,
    required String commentaire,
  }) async =>
      parsed(
        await _api.post(
          '/comptes-rendus/${pathId(compteRenduId)}/signalements',
          body: {
            'sectionCle': sectionCle,
            'motif': motif.api,
            'commentaire': commentaire.trim(),
          },
        ),
        createdIdFromJson,
      );
}
