import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/debate_repositories.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/domain/result.dart';
import 'package:laccord_mobile/domain/review_models.dart';


/// Faux dépôt des actions d'administration : enregistre les appels (sans les
/// textes saisis dans les journaux de l'application) et applique les
/// changements d'étape via [onStatus].
class FakeAdminRepository implements AdminRepository {
  final List<String> calls = [];
  final List<Map<String, Object?>> bodies = [];
  final Map<String, AppFailure> failures = {};

  /// Appelé quand une action change l'étape d'un sujet (le test met alors à
  /// jour le faux serveur de sujets).
  void Function(String sujetId, String status)? onStatus;

  AppFailure? _fail(String m) => failures.remove(m);

  Sujet _sujet(String id, String status) => Sujet(
        id: id,
        projectId: 'p1',
        groupId: 'g1',
        title: 'Remplacer les bancs de la place',
        description: '',
        status: status,
      );

  Future<Result<Sujet>> _status(String method, String sujetId, String status, [Map<String, Object?> body = const {}]) async {
    calls.add(method);
    bodies.add(body);
    final f = _fail(method);
    if (f != null) return Err(f);
    onStatus?.call(sujetId, status);
    return Ok(_sujet(sujetId, status));
  }

  @override
  Future<Result<Sujet>> validate(String sujetId) => _status('validate', sujetId, 'PROPOSE');

  @override
  Future<Result<Sujet>> refuse(String sujetId, String motif) =>
      _status('refuse', sujetId, 'REFUSE', {'motif': motif});

  @override
  Future<Result<Sujet>> openVoteInteret(String sujetId) => _status('openVoteInteret', sujetId, 'VOTE_INTERET');

  @override
  Future<Result<Sujet>> openDebat(String sujetId) => _status('openDebat', sujetId, 'DEBAT');

  @override
  Future<Result<String>> closeDebate(String sujetId) async {
    final r = await _status('closeDebate', sujetId, 'RELECTURE');
    return r.map((_) => 'cr1');
  }

  @override
  Future<Result<PointAccord>> validatePointAccord(String argumentId) async {
    calls.add('validatePointAccord');
    final f = _fail('validatePointAccord');
    if (f != null) return Err(f);
    return Ok(PointAccord(
      argumentId: argumentId,
      camp: Camp.pour,
      text: 'x',
      status: PointAccordStatus.valide,
      pourAgree: 1,
      pourTotal: 1,
      contreAgree: 1,
      contreTotal: 1,
    ));
  }

  @override
  Future<Result<Question>> closeQuestion(
    String questionId, {
    required QuestionStatus outcome,
    String? retainedResponseId,
    String? comment,
  }) async {
    calls.add('closeQuestion');
    bodies.add({'outcome': outcome.api, 'retained': retainedResponseId, 'comment': comment});
    final f = _fail('closeQuestion');
    if (f != null) return Err(f);
    return Ok(Question(
      id: questionId,
      sujetId: 's1',
      authorUserId: 'u2',
      title: 't',
      status: outcome,
      createdAt: DateTime.utc(2026, 10, 1),
      closedAt: DateTime.utc(2026, 10, 16),
    ));
  }

  @override
  Future<Result<Probleme>> closeProbleme(
    String problemeId, {
    required ProblemeStatus outcome,
    String? retainedSolutionId,
    String? comment,
  }) async {
    calls.add('closeProbleme');
    bodies.add({'outcome': outcome.api, 'retained': retainedSolutionId, 'comment': comment});
    final f = _fail('closeProbleme');
    if (f != null) return Err(f);
    return Ok(Probleme(
      id: problemeId,
      sujetId: 's1',
      authorUserId: 'u2',
      title: 't',
      status: outcome,
      createdAt: DateTime.utc(2026, 10, 1),
      closedAt: DateTime.utc(2026, 10, 16),
    ));
  }

  @override
  Future<Result<String>> maskVoteComment(String voteId, String motif) async {
    calls.add('maskVoteComment:$voteId');
    bodies.add({'motif': motif});
    final f = _fail('maskVoteComment');
    return f == null ? const Ok('v') : Err(f);
  }

  @override
  Future<Result<String>> reportCompteRendu(
    String compteRenduId, {
    required String sectionCle,
    required CompteRenduReportMotif motif,
    required String commentaire,
  }) async {
    calls.add('reportCompteRendu:$sectionCle:${motif.api}');
    bodies.add({'commentaire': commentaire});
    final f = _fail('reportCompteRendu');
    return f == null ? const Ok('sig') : Err(f);
  }
}
