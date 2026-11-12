import 'dart:async';

import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/debate_repositories.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/domain/result.dart';
import 'package:laccord_mobile/domain/review_models.dart';
import 'package:laccord_mobile/domain/vote_final_models.dart';

import 'debate_fakes.dart';

/// Faux dépôt des questions, problèmes et solutions (nominatifs).
class FakeDiscussionRepository implements DiscussionRepository {
  final List<Question> questionList = [];
  final Map<String, List<QuestionResponse>> responses = {};
  final Set<String> interested = {};
  final List<Probleme> problemeList = [];
  final Map<String, List<Solution>> solutionMap = {};
  final Map<String, List<Reply>> solutionReplyMap = {};
  final Map<String, ProblemeAvisValue> avisVotes = {};
  final Set<String> supportedSolutions = {};
  final Set<String> supportedResponses = {};
  bool showProblemeBreakdown = true;

  final Map<String, AppFailure> failures = {};
  final Set<String> lostResponse = {};
  final List<String> calls = [];
  int _seq = 100;

  AppFailure? _fail(String m) => failures.remove(m);

  @override
  Future<Result<List<Question>>> questions(String sujetId) async {
    calls.add('questions');
    final f = _fail('questions');
    if (f != null) return Err(f);
    return Ok([for (final q in questionList) if (q.sujetId == sujetId) q]);
  }

  @override
  Future<Result<Question>> question(String questionId) async {
    calls.add('question');
    final f = _fail('question');
    if (f != null) return Err(f);
    for (final q in questionList) {
      if (q.id == questionId) {
        return Ok(_withInterest(q));
      }
    }
    return const Err(NotFoundFailure());
  }

  Question _withInterest(Question q) => Question(
        id: q.id,
        sujetId: q.sujetId,
        authorUserId: q.authorUserId,
        title: q.title,
        status: q.status,
        createdAt: q.createdAt,
        detail: q.detail,
        retainedResponseId: q.retainedResponseId,
        closedAt: q.closedAt,
        closureComment: q.closureComment,
        interestedCount: q.interestedCount + (interested.contains(q.id) ? 1 : 0),
        ownInterest: interested.contains(q.id),
      );

  @override
  Future<Result<Question>> askQuestion(String sujetId, {required String title, String? detail}) async {
    calls.add('askQuestion');
    final f = _fail('askQuestion');
    if (f != null) return Err(f);
    final q = Question(
      id: 'q${++_seq}',
      sujetId: sujetId,
      authorUserId: meId,
      title: title.trim(),
      detail: detail,
      status: QuestionStatus.ouverte,
      createdAt: DateTime.utc(2026, 10, 14),
    );
    questionList.add(q);
    if (lostResponse.contains('askQuestion')) return const Err(NetworkFailure());
    return Ok(q);
  }

  @override
  Future<Result<int>> interestInQuestion(String questionId) async {
    calls.add('interest');
    final f = _fail('interestInQuestion');
    if (f != null) return Err(f);
    interested.add(questionId);
    final q = questionList.firstWhere((q) => q.id == questionId);
    return Ok(q.interestedCount + 1);
  }

  @override
  Future<Result<List<QuestionResponse>>> questionResponses(String questionId) async {
    calls.add('responses');
    final f = _fail('questionResponses');
    if (f != null) return Err(f);
    return Ok([
      for (final r in responses[questionId] ?? const <QuestionResponse>[])
        QuestionResponse(
          id: r.id,
          questionId: r.questionId,
          authorUserId: r.authorUserId,
          text: r.text,
          createdAt: r.createdAt,
          supportCount: r.supportCount + (supportedResponses.contains(r.id) ? 1 : 0),
          ownSupport: supportedResponses.contains(r.id),
        ),
    ]);
  }

  @override
  Future<Result<String>> answerQuestion(String questionId, String text) async {
    calls.add('answerQuestion');
    final f = _fail('answerQuestion');
    if (f != null) return Err(f);
    final id = 'r${++_seq}';
    responses.putIfAbsent(questionId, () => []).add(QuestionResponse(
          id: id,
          questionId: questionId,
          authorUserId: meId,
          text: text.trim(),
          createdAt: DateTime.utc(2026, 10, 14),
          supportCount: 0,
          ownSupport: false,
        ));
    if (lostResponse.contains('answerQuestion')) return const Err(NetworkFailure());
    return Ok(id);
  }

  @override
  Future<Result<int>> supportResponse(String responseId) async {
    calls.add('supportResponse');
    final f = _fail('supportResponse');
    if (f != null) return Err(f);
    supportedResponses.add(responseId);
    return const Ok(1);
  }

  @override
  Future<Result<Question>> retainResponse(String questionId, String responseId) async {
    calls.add('retain');
    final f = _fail('retain');
    if (f != null) return Err(f);
    final i = questionList.indexWhere((q) => q.id == questionId);
    final q = questionList[i];
    if (q.authorUserId != meId) {
      return const Err(ForbiddenFailure(
        code: 'FORBIDDEN',
        apiMessage: "Seul l'auteur de la question peut retenir une réponse.",
      ));
    }
    final updated = Question(
      id: q.id,
      sujetId: q.sujetId,
      authorUserId: q.authorUserId,
      title: q.title,
      status: QuestionStatus.repondue,
      createdAt: q.createdAt,
      detail: q.detail,
      retainedResponseId: responseId,
      closedAt: DateTime.utc(2026, 10, 15),
    );
    questionList[i] = updated;
    return Ok(updated);
  }

  @override
  Future<Result<List<Probleme>>> problemes(String sujetId) async {
    calls.add('problemes');
    final f = _fail('problemes');
    if (f != null) return Err(f);
    return Ok([for (final p in problemeList) if (p.sujetId == sujetId) p]);
  }

  @override
  Future<Result<Probleme>> probleme(String problemeId) async {
    calls.add('probleme');
    final f = _fail('probleme');
    if (f != null) return Err(f);
    for (final p in problemeList) {
      if (p.id == problemeId) return Ok(p);
    }
    return const Err(NotFoundFailure());
  }

  @override
  Future<Result<Probleme>> reportProbleme(String sujetId, {required String title, String? detail}) async {
    calls.add('reportProbleme');
    final f = _fail('reportProbleme');
    if (f != null) return Err(f);
    final p = Probleme(
      id: 'p${++_seq}',
      sujetId: sujetId,
      authorUserId: meId,
      title: title.trim(),
      detail: detail,
      status: ProblemeStatus.ouvert,
      createdAt: DateTime.utc(2026, 10, 14),
    );
    problemeList.add(p);
    if (lostResponse.contains('reportProbleme')) return const Err(NetworkFailure());
    return Ok(p);
  }

  ProblemeAvisSummary _avis(String problemeId) {
    final own = avisVotes[problemeId];
    return ProblemeAvisSummary(
      hasGiven: own != null,
      ownValeur: own,
      breakdown: own != null && showProblemeBreakdown
          ? ProblemeAvisBreakdown(
              oui: 4 + (own == ProblemeAvisValue.oui ? 1 : 0),
              non: 1 + (own == ProblemeAvisValue.non ? 1 : 0),
              jeNeSaisPas: own == ProblemeAvisValue.jeNeSaisPas ? 1 : 0,
            )
          : null,
    );
  }

  @override
  Future<Result<ProblemeAvisSummary>> problemeAvis(String problemeId) async {
    calls.add('problemeAvis');
    final f = _fail('problemeAvis');
    if (f != null) return Err(f);
    return Ok(_avis(problemeId));
  }

  @override
  Future<Result<ProblemeAvisSummary>> giveProblemeAvis(String problemeId, ProblemeAvisValue value) async {
    calls.add('giveProblemeAvis');
    final f = _fail('giveProblemeAvis');
    if (f != null) return Err(f);
    avisVotes[problemeId] = value;
    return Ok(_avis(problemeId));
  }

  @override
  Future<Result<List<Solution>>> solutions(String problemeId) async {
    calls.add('solutions');
    final f = _fail('solutions');
    if (f != null) return Err(f);
    return Ok([
      for (final s in solutionMap[problemeId] ?? const <Solution>[])
        Solution(
          id: s.id,
          problemeId: s.problemeId,
          authorUserId: s.authorUserId,
          title: s.title,
          detail: s.detail,
          parentSolutionId: s.parentSolutionId,
          createdAt: s.createdAt,
          supportCount: s.supportCount + (supportedSolutions.contains(s.id) ? 1 : 0),
          ownSupport: supportedSolutions.contains(s.id),
          replyCount: (solutionReplyMap[s.id] ?? const []).length,
          remainingForRetention: s.remainingForRetention,
          improvedByIds: [
            for (final other in solutionMap[problemeId] ?? const <Solution>[])
              if (other.parentSolutionId == s.id) other.id,
          ],
        ),
    ]);
  }

  @override
  Future<Result<Solution>> proposeSolution(String problemeId, {required String title, String? detail}) async {
    calls.add('proposeSolution');
    final f = _fail('proposeSolution');
    if (f != null) return Err(f);
    final s = Solution(
      id: 's${++_seq}',
      problemeId: problemeId,
      authorUserId: meId,
      title: title.trim(),
      detail: detail,
      createdAt: DateTime.utc(2026, 10, 14),
      supportCount: 0,
      ownSupport: false,
      replyCount: 0,
      remainingForRetention: 5,
    );
    solutionMap.putIfAbsent(problemeId, () => []).add(s);
    if (lostResponse.contains('proposeSolution')) return const Err(NetworkFailure());
    return Ok(s);
  }

  @override
  Future<Result<int>> supportSolution(String solutionId) async {
    calls.add('supportSolution');
    final f = _fail('supportSolution');
    if (f != null) return Err(f);
    supportedSolutions.add(solutionId);
    return const Ok(1);
  }

  @override
  Future<Result<Solution>> improveSolution(String solutionId, {required String title, String? detail}) async {
    calls.add('improveSolution');
    final f = _fail('improveSolution');
    if (f != null) return Err(f);
    for (final entry in solutionMap.entries) {
      for (final s in entry.value) {
        if (s.id == solutionId) {
          final n = Solution(
            id: 's${++_seq}',
            problemeId: s.problemeId,
            authorUserId: meId,
            title: title.trim(),
            detail: detail,
            parentSolutionId: solutionId,
            createdAt: DateTime.utc(2026, 10, 14),
            supportCount: 0,
            ownSupport: false,
            replyCount: 0,
            remainingForRetention: 5,
          );
          entry.value.add(n);
          return Ok(n);
        }
      }
    }
    return const Err(NotFoundFailure());
  }

  @override
  Future<Result<List<Reply>>> solutionReplies(String solutionId) async {
    calls.add('solutionReplies');
    return Ok(List.of(solutionReplyMap[solutionId] ?? const []));
  }

  @override
  Future<Result<String>> replyToSolution(String solutionId, String text) async {
    calls.add('replyToSolution');
    final f = _fail('replyToSolution');
    if (f != null) return Err(f);
    solutionReplyMap.putIfAbsent(solutionId, () => []).add(Reply(
          id: 'sr${++_seq}',
          authorUserId: meId,
          text: text.trim(),
          createdAt: DateTime.utc(2026, 10, 14),
        ));
    return const Ok('sr');
  }
}

/// Faux vote final : la valeur du vote reste dans ce faux « serveur » ; le
/// client ne la reçoit que pour son propre vote.
class FakeVoteFinalRepository implements VoteFinalRepository {
  bool revealed = false;
  int others = 11;
  int active = 40;
  bool warnLow = false;
  FinalVoteState? revealedState;
  FinalVoteValue? _own;
  final Map<String, AppFailure> failures = {};
  final List<String> calls = [];
  final List<Completer<void>> gates = [];

  FinalVoteValue? get serverSideVote => _own;

  @override
  Future<Result<FinalVoteState>> state(String sujetId) async {
    calls.add('state');
    final f = failures['state'];
    if (f != null) {
      failures.remove('state');
      return Err(f);
    }
    if (revealed && revealedState != null) return Ok(revealedState!);
    return Ok(FinalVoteState(
      revealed: false,
      participantCount: others + (_own == null ? 0 : 1),
      activeMemberCount: active,
      warnLowParticipation: warnLow,
      ownVote: _own,
    ));
  }

  @override
  Future<Result<FinalVoteReceipt>> cast(
    String sujetId,
    FinalVoteValue value, {
    String? commentaire,
  }) async {
    calls.add('cast');
    for (final g in gates) {
      await g.future;
    }
    final f = failures['cast'];
    if (f != null) {
      failures.remove('cast');
      return Err(f);
    }
    _own = value;
    return Ok(FinalVoteReceipt(
      participantCount: others + 1,
      activeMemberCount: active,
      warnLowParticipation: warnLow,
      ownVote: value,
    ));
  }
}

class FakeProposalRepository implements ProposalRepository {
  final List<String> calls = [];
  final List<Sujet> proposed = [];
  final List<Project> created = [];
  AppFailure? failure;
  bool lostResponse = false;
  String nextStatus = 'EN_ATTENTE_VALIDATION';

  @override
  Future<Result<Sujet>> proposeSujet(String projectId, {required String title, required String description}) async {
    calls.add('proposeSujet');
    final f = failure;
    if (f != null) return Err(f);
    final s = Sujet(
      id: 'new${proposed.length + 1}',
      projectId: projectId,
      groupId: 'g1',
      title: title.trim(),
      description: description.trim(),
      status: nextStatus,
      authorUserId: meId,
    );
    proposed.add(s);
    if (lostResponse) return const Err(NetworkFailure());
    return Ok(s);
  }

  @override
  Future<Result<Project>> createProject(
    String groupId, {
    required String name,
    String? pourquoi,
    String? quoi,
    String? qui,
    String? quand,
  }) async {
    calls.add('createProject');
    final f = failure;
    if (f != null) return Err(f);
    final p = Project(
      id: 'np${created.length + 1}',
      groupId: groupId,
      name: name.trim(),
      pourquoi: pourquoi,
      createdByUserId: meId,
    );
    created.add(p);
    if (lostResponse) return const Err(NetworkFailure());
    return Ok(p);
  }
}

/// Faux dépôt des points d'accord et du compte rendu (lecture).
class FakeReviewRepository implements ReviewRepository {
  PointsAccord points = const PointsAccord(top: [], othersCount: 0);
  List<PointAccord> others = [];
  CompteRendu? compteRenduValue;
  final Map<String, AppFailure> failures = {};
  final List<String> calls = [];

  @override
  Future<Result<PointsAccord>> pointsAccord(String sujetId) async {
    calls.add('pointsAccord');
    final f = failures.remove('pointsAccord');
    return f == null ? Ok(points) : Err(f);
  }

  @override
  Future<Result<List<PointAccord>>> otherPointsAccord(String sujetId) async {
    calls.add('otherPointsAccord');
    final f = failures.remove('otherPointsAccord');
    return f == null ? Ok(List.of(others)) : Err(f);
  }

  @override
  Future<Result<CompteRendu>> compteRendu(String sujetId) async {
    calls.add('compteRendu');
    final f = failures.remove('compteRendu');
    if (f != null) return Err(f);
    final cr = compteRenduValue;
    return cr == null ? const Err(NotFoundFailure()) : Ok(cr);
  }
}
