// Test d'intégration du DÉBAT contre une API LOCALE en cours d'exécution (pas de mock).
//
// Il appelle chaque route du débat utilisée par l'application avec les VRAIS
// dépôts HTTP et DTO, dans les trois modes d'anonymat, et vérifie les règles
// (libellés d'auteur, secret des votes, refus typés, projet clos, SSE).
//
// Lancement (voir mobile/README.md) :
//   flutter test test_real_api/debate_real_api_test.dart \
//     --dart-define=LACCORD_API_URL=http://127.0.0.1:3201 \
//     --dart-define=LACCORD_API_LOG=/chemin/vers/api.log
//
// Adresses en @example.test : rien ne part en vrai. Aucun cookie ni code affiché.
import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_community_repositories.dart';
import 'package:laccord_mobile/data/http_debate_repositories.dart';
import 'package:laccord_mobile/data/http_repositories.dart';
import 'package:laccord_mobile/data/sse_client.dart';
import 'package:laccord_mobile/domain/access_models.dart';
import 'package:laccord_mobile/domain/choix_models.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/debate_rules.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart' show ContributionEvent, LoginOutcome, ReadyEvent, RealtimeEvent, Sujet;
import 'package:laccord_mobile/domain/result.dart';
import 'package:laccord_mobile/domain/review_models.dart';
import 'package:laccord_mobile/domain/vote_final_models.dart';

import '../test/support/local_only.dart';
import '../test/support/memory_session_storage.dart';

const _url = String.fromEnvironment('LACCORD_API_URL');
const _logPath = String.fromEnvironment('LACCORD_API_LOG');

class _User {
  _User(this.email, this.name) {
    storage = InMemorySessionStorage();
    api = ApiClient(
      baseUrl: _url,
      httpClient: http.Client(),
      storage: storage,
      timeout: const Duration(seconds: 20),
    );
    auth = HttpAuthRepository(api);
    membership = HttpMembershipRepository(api);
    groups = HttpGroupRepository(api);
    identity = HttpIdentityRepository(api);
    debate = HttpDebateRepository(api);
    discussion = HttpDiscussionRepository(api);
    voteFinal = HttpVoteFinalRepository(api);
    proposals = HttpProposalRepository(api);
    review = HttpReviewRepository(api);
    choix = HttpChoixRepository(api);
    admin = HttpAdminRepository(api);
  }

  final String email;
  final String name;
  late final InMemorySessionStorage storage;
  late final ApiClient api;
  late final HttpAuthRepository auth;
  late final HttpMembershipRepository membership;
  late final HttpGroupRepository groups;
  late final HttpIdentityRepository identity;
  late final HttpDebateRepository debate;
  late final HttpDiscussionRepository discussion;
  late final HttpVoteFinalRepository voteFinal;
  late final HttpProposalRepository proposals;
  late final HttpReviewRepository review;
  late final HttpChoixRepository choix;
  late final HttpAdminRepository admin;

  String? _id;

  Future<String> id() async => _id ??= _value<Me>(await identity.me(), 'GET /me').id;

  Future<void> login() async {
    final started = DateTime.now();
    expect((await auth.requestCode(email)).isOk, isTrue);
    final code = await _readCode(email, started);
    final outcome = await auth.verifyCode(email, code);
    expect(outcome.isOk, isTrue, reason: 'connexion de $email');
    if ((outcome as Ok<LoginOutcome>).value.isNewUser) {
      expect((await auth.completeProfile(name)).isOk, isTrue);
    }
  }

  Future<Map<String, dynamic>> post(String path, [Map<String, Object?> body = const {}]) async =>
      _value(await api.post(path, body: body), 'POST $path') as Map<String, dynamic>;

  Future<Map<String, dynamic>> patch(String path, Map<String, Object?> body) async =>
      _value(await api.patch(path, body: body), 'PATCH $path') as Map<String, dynamic>;
}

Future<String> _readCode(String email, DateTime since) async {
  // Plusieurs journaux possibles (séparés par une virgule) si plusieurs
  // instances de l'API partagent la même file d'envoi.
  final files = [for (final p in _logPath.split(',')) File(p.trim())];
  for (var i = 0; i < 60; i++) {
    for (final file in files) {
      if (!file.existsSync()) continue;
      final blocks = file.readAsStringSync().split('[mail:console]');
      for (final block in blocks.reversed) {
        if (block.contains('À : $email')) {
          final m = RegExp(r'saisissez ce code : (\d{6})').firstMatch(block);
          if (m != null) return m.group(1)!;
        }
      }
    }
    await Future<void>.delayed(const Duration(milliseconds: 500));
  }
  fail("code de connexion introuvable dans le journal de l'API pour $email");
}

T _value<T>(Result<T> r, String what) {
  switch (r) {
    case Ok(:final value):
      return value;
    case Err(:final failure):
      fail('$what : ${failure.runtimeType} (${failure.userMessage})');
  }
}

AppFailure _failure<T>(Result<T> r, String what) {
  switch (r) {
    case Ok():
      fail('$what devait échouer');
    case Err(:final failure):
      return failure;
  }
}

void main() {
  final notLocal = nonLocalHostError(_url);
  final skip = notLocal ??
      (_url.isEmpty || _logPath.isEmpty ? 'LACCORD_API_URL et LACCORD_API_LOG non définis' : null);

  test('refuse tout hôte non local', () {
    expect(nonLocalHostError(_url), isNull);
  });

  final stamp = DateTime.now().millisecondsSinceEpoch;
  late _User alice; // administratrice
  late _User bob;
  late _User carla;
  late _User dave; // demande en attente (jamais validée)
  late String gNom;
  late String gMix;
  late String gAno;
  late String pNom;
  late String pMix;
  late String pAno;
  late Map<String, String?> names;

  /// Bob propose, Alice valide et ouvre le débat directement.
  Future<String> openDebate(String projectId, String title) async {
    final s = _value(
      await bob.proposals.proposeSujet(projectId, title: title, description: 'Description de $title'),
      'proposer un sujet',
    );
    expect(s.status, 'EN_ATTENTE_VALIDATION');
    _value(await alice.admin.validate(s.id), 'valider');
    final opened = _value(await alice.admin.openDebat(s.id), 'ouvrir le débat');
    expect(opened.status, 'DEBAT');
    return s.id;
  }

  setUpAll(() async {
    if (skip != null) return;
    alice = _User('gen16-$stamp-alice@example.test', 'Alice Durand');
    bob = _User('gen16-$stamp-bob@example.test', 'Bob Martin');
    carla = _User('gen16-$stamp-carla@example.test', 'Carla Lopez');
    dave = _User('gen16-$stamp-dave@example.test', 'Dave Petit');
    for (final u in [alice, bob, carla, dave]) {
      await u.login();
    }
    Future<(String, String)> makeGroup(String label, String? mode) async {
      final g = await alice.post('/groups', {'name': '$label $stamp'});
      final id = g['id'] as String;
      if (mode != null) await alice.post('/groups/$id/anonymat-mode', {'mode': mode});
      final p = await alice.post('/groups/$id/projects', {'name': 'Projet $label', 'pourquoi': 'Tester'});
      final inv = await alice.post('/groups/$id/invitations', <String, Object?>{});
      final token = inv['token'] as String;
      for (final u in [bob, carla]) {
        final joined = _value(await u.membership.join(token), 'rejoindre');
        await alice.post('/groups/$id/members/${joined.membershipId}/validate');
      }
      if (label == 'Nominatif') {
        // Dave reste en attente de validation.
        _value(await dave.membership.join(token), 'rejoindre (en attente)');
      }
      return (id, p['id'] as String);
    }

    (gNom, pNom) = await makeGroup('Nominatif', null);
    (gMix, pMix) = await makeGroup('Mixte', 'MIXTE');
    (gAno, pAno) = await makeGroup('Anonyme', 'ANONYME');
    final members = _value(await alice.debate.memberNames(gNom), 'noms');
    names = {for (final m in members) m.userId: m.name};
  });

  test('identité (GET /me) et noms des membres', () async {
    final me = _value(await bob.identity.me(), 'GET /me');
    expect(me.id, isNotEmpty);
    expect(me.membershipOf(gNom)!.status, MembershipStatus.actif);
    expect(me.membershipOf(gNom)!.role, GroupRole.membre);
    final alMe = _value(await alice.identity.me(), 'GET /me');
    expect(alMe.membershipOf(gNom)!.role, GroupRole.administrateur);
    final list = _value(await bob.groups.listGroups(), 'GET /groups');
    expect(list.firstWhere((g) => g.id == gMix).anonymatMode, AnonymatMode.mixte);
    expect(list.firstWhere((g) => g.id == gAno).anonymatMode, AnonymatMode.anonyme);
    expect(names.values.whereType<String>(), containsAll(['Alice Durand', 'Bob Martin', 'Carla Lopez']));
    // Un membre en attente n'obtient pas les noms.
    expect(_failure(await dave.debate.memberNames(gNom), 'dave names'), isA<ForbiddenFailure>());
  }, skip: skip);

  test('proposition de sujet : visible de son auteur et de l’administration seulement', () async {
    final s = _value(
      await bob.proposals.proposeSujet(pNom, title: 'Un nouveau banc', description: 'Pour se reposer'),
      'proposer',
    );
    expect(s.status, 'EN_ATTENTE_VALIDATION');
    expect(s.authorUserId, await bob.id());
    final own = _value(await bob.groups.getSujet(s.id), 'GET sujet (auteur)');
    expect(own.title, 'Un nouveau banc');
    _value(await alice.groups.getSujet(s.id), 'GET sujet (admin)');
    expect(_failure(await carla.groups.getSujet(s.id), 'carla'), anyOf(isA<ForbiddenFailure>(), isA<NotFoundFailure>()));
    expect(_failure(await dave.groups.getSujet(s.id), 'dave'), anyOf(isA<ForbiddenFailure>(), isA<NotFoundFailure>()));
    // Refus avec motif (membre : refusé par l'API).
    expect(_failure(await carla.admin.validate(s.id), 'validate par un membre'), isA<ForbiddenFailure>());
    final refused = _value(await alice.admin.refuse(s.id, 'Hors budget'), 'refuser');
    expect(refused.status, 'REFUSE');
    expect(refused.refusMotif, 'Hors budget');
    final list = _value(await carla.groups.listSujets(pNom), 'liste du projet');
    expect(list, isNotEmpty);
    expect(_failure(await bob.groups.getSujet('inexistant'), '404'), isA<NotFoundFailure>());
  }, skip: skip);

  test('vote d’intérêt : valeur personnelle, répartition cachée avant la fin', () async {
    final s = _value(await bob.proposals.proposeSujet(pNom, title: 'Vote d’intérêt', description: 'D'), 'proposer');
    _value(await alice.admin.validate(s.id), 'valider');
    final opened = _value(await alice.admin.openVoteInteret(s.id), 'ouvrir le vote d’intérêt');
    expect(opened.status, 'VOTE_INTERET');
    expect(opened.voteInteretDeadlineAt, isNotNull);
    expect(_value(await bob.debate.voteInterest(s.id, InterestValue.oui), 'voter'), InterestValue.oui);
    _value(await carla.debate.voteInterest(s.id, InterestValue.non), 'voter');
    final b = _value(await bob.debate.interest(s.id), 'GET vote-interet');
    expect(b.ownVote, InterestValue.oui);
    expect(b.participantCount, 2);
    expect(b.breakdown, isNull, reason: 'secret R-80 : jamais de répartition avant la fin');
    // Modifiable.
    _value(await bob.debate.voteInterest(s.id, InterestValue.non), 'modifier');
    expect(_value(await bob.debate.interest(s.id), 'relire').ownVote, InterestValue.non);
    expect(_failure(await dave.debate.voteInterest(s.id, InterestValue.oui), 'dave vote'), isA<ForbiddenFailure>());
  }, skip: skip);

  test('Nominatif : raisons d’être, noms, avis, réactions, réponses, modification, précision, retrait, signalement',
      () async {
    final s = await openDebate(pNom, 'Débat nominatif');
    final bobId = await bob.id();
    // Avis : répartition seulement après avoir donné le sien.
    final before = _value(await carla.debate.avis(s), 'avis avant');
    expect(before.hasGiven, isFalse);
    expect(before.breakdown, isNull);
    _value(await carla.debate.giveAvis(s, AvisValue.pour), 'donner un avis');
    final after = _value(await carla.debate.avis(s), 'avis après');
    expect(after.hasGiven, isTrue);
    expect(after.ownValeur, AvisValue.pour);

    final a = _value(
      await bob.debate.createArgument(s, orientation: Camp.pour, text: 'Ça protège les abeilles', detail: 'Détail'),
      'créer une raison d’être',
    );
    expect(a.isOwnContribution, isTrue);
    expect(argumentAuthorLabel(a, names), 'Vous');
    final c = _value(await carla.debate.createArgument(s, orientation: Camp.contre, text: 'Risque pour les enfants'), 'contre');

    final balance = _value(await carla.debate.balance(s), 'balance');
    final seen = balance.pour.shown.firstWhere((x) => x.id == a.id);
    expect(seen.isOwnContribution, isFalse);
    expect(seen.displayAuthorUserId, bobId);
    expect(argumentAuthorLabel(seen, names), 'Bob Martin');
    expect(balance.contre.shown.single.isOwnContribution, isTrue);
    expect(_value(await carla.debate.arguments(s, Camp.pour), 'liste Pour').map((x) => x.id), contains(a.id));

    // Réaction : pas sur la sienne (409), oui sur celle d'un autre.
    final own = _failure(await bob.debate.react(a.id, Reaction.dAccord), 'réaction à la sienne');
    expect(own, isA<RejectedFailure>());
    expect((own as RejectedFailure).code, 'CANNOT_REACT_TO_OWN_ARGUMENT');
    final counts = _value(await carla.debate.react(a.id, Reaction.dAccord), 'réagir');
    expect(counts.dAccord, 1);
    final counts2 = _value(await carla.debate.react(a.id, Reaction.pasDAccord), 'modifier la réaction');
    expect((counts2.dAccord, counts2.pasDAccord), (0, 1));

    // Verrouillée : modification refusée (409), précision possible.
    final locked = _failure(await bob.debate.edit(a.id, text: 'Autre'), 'modifier une contribution verrouillée');
    expect(locked, isA<RejectedFailure>());
    final precise = _value(await bob.debate.precise(a.id, 'Précision utile'), 'préciser');
    expect(precise.linkedFromArgumentId, a.id);
    // Non verrouillée : modification possible (celle de Carla, personne n'a réagi).
    final edited = _value(await carla.debate.edit(c.id, text: 'Risque réel pour les enfants', detail: 'Précisé'), 'modifier');
    expect(edited.text, 'Risque réel pour les enfants');
    expect(edited.detail, 'Précisé');

    // Réponses.
    final replyId = _value(await carla.debate.reply(a.id, 'Je confirme'), 'répondre');
    expect(replyId, isNotEmpty);
    final replies = _value(await bob.debate.replies(a.id), 'réponses');
    expect(replies.single.text, 'Je confirme');
    expect(memberAuthorLabel(replies.single.authorUserId, bobId, names), 'Carla Lopez');
    expect(_failure(await dave.debate.reply(a.id, 'Intrus'), 'dave réponse'), isA<ForbiddenFailure>());

    // Signalement.
    final masked = _value(await carla.debate.report(a.id, ReportMotif.horsSujet, commentaire: 'Pas le sujet'), 'signaler');
    expect(masked, isA<bool>());
    // Retrait de la sienne.
    final deleted = _value(await carla.debate.withdraw(c.id), 'retirer');
    expect(deleted, isTrue, reason: 'sans réaction ni réponse : supprimée');
    // Un signalement en attente empêche le retrait (règle de l'API relayée).
    final blocked = _failure(await bob.debate.withdraw(a.id), 'retrait avec signalement en attente');
    expect(blocked, isA<RejectedFailure>());
    final d = _value(await bob.debate.createArgument(s, orientation: Camp.pour, text: 'À retirer plus tard'), 'créer');
    _value(await carla.debate.react(d.id, Reaction.dAccord), 'réagir');
    final withdrawnLocked = _value(await bob.debate.withdraw(d.id), 'retirer une verrouillée');
    expect(withdrawnLocked, isFalse, reason: 'avec réaction : texte effacé, reste visible comme retirée');
    final after2 = _value(await carla.debate.arguments(s, Camp.pour), 'liste');
    expect(after2.firstWhere((x) => x.id == d.id).isWithdrawn, isTrue);

    // Membre en attente : aucun accès.
    expect(_failure(await dave.debate.balance(s), 'dave balance'), isA<ForbiddenFailure>());
    expect(_failure(await dave.debate.createArgument(s, orientation: Camp.pour, text: 'x'), 'dave'), isA<ForbiddenFailure>());
  }, skip: skip);

  test('Mixte : estAnonyme respecté, jamais de nom pour une contribution anonyme', () async {
    final s = await openDebate(pMix, 'Débat mixte');
    final anon = _value(
      await bob.debate.createArgument(s, orientation: Camp.pour, text: 'Anonyme mixte', estAnonyme: true),
      'anonyme',
    );
    final plain = _value(
      await bob.debate.createArgument(s, orientation: Camp.pour, text: 'Nominative mixte', estAnonyme: false),
      'nominative',
    );
    final bobId = await bob.id();
    final seenByCarla = _value(await carla.debate.arguments(s, Camp.pour), 'liste Carla');
    final aSeen = seenByCarla.firstWhere((x) => x.id == anon.id);
    expect(aSeen.estAnonyme, isTrue);
    expect(aSeen.displayAuthorUserId, isNull, reason: 'l\'API ne donne jamais l\'identifiant d\'un auteur anonyme');
    expect(aSeen.pseudonymeNumero, isNotNull);
    final label = argumentAuthorLabel(aSeen, names);
    expect(label, startsWith('Membre '));
    expect(label.contains('Bob'), isFalse);
    final pSeen = seenByCarla.firstWhere((x) => x.id == plain.id);
    expect(pSeen.displayAuthorUserId, bobId);
    expect(argumentAuthorLabel(pSeen, names), 'Bob Martin');
    // L'auteur se reconnaît : « Vous (Membre N) ».
    final mine = _value(await bob.debate.arguments(s, Camp.pour), 'liste Bob').firstWhere((x) => x.id == anon.id);
    expect(argumentAuthorLabel(mine, names), 'Vous (Membre ${mine.pseudonymeNumero})');
    // Même numéro pour la même personne (pseudonyme stable).
    expect(mine.pseudonymeNumero, aSeen.pseudonymeNumero);
  }, skip: skip);

  test('Anonyme : toutes les raisons d’être sous Membre N, réponses sans identité', () async {
    final s = await openDebate(pAno, 'Débat anonyme');
    final a = _value(await bob.debate.createArgument(s, orientation: Camp.contre, text: 'Raison anonyme'), 'créer');
    expect(a.estAnonyme, isTrue);
    final seen = _value(await carla.debate.arguments(s, Camp.contre), 'liste').single;
    expect(seen.displayAuthorUserId, isNull);
    final label = argumentAuthorLabel(seen, names);
    expect(label.contains('Bob'), isFalse);
    expect(label, seen.pseudonymeNumero == null ? 'Membre anonyme' : 'Membre ${seen.pseudonymeNumero}');
    _value(await carla.debate.reply(a.id, 'Réponse de Carla'), 'répondre');
    final bobId = await bob.id();
    final replies = _value(await bob.debate.replies(a.id), 'réponses vues par Bob');
    expect(replies.single.authorUserId, isNull, reason: 'sujet anonyme : aucune identité');
    expect(memberAuthorLabel(replies.single.authorUserId, bobId, names), 'Membre anonyme');
    _value(await bob.debate.reply(a.id, 'Réponse de Bob'), 'répondre');
    final mine = _value(await carla.debate.replies(a.id), 'réponses vues par Carla');
    final carlaId = await carla.id();
    for (final r in mine) {
      if (r.text == 'Réponse de Bob') {
        expect(r.authorUserId, isNull, reason: 'Carla ne peut pas savoir qui a répondu');
        expect(memberAuthorLabel(r.authorUserId, carlaId, names), 'Membre anonyme');
      } else {
        expect(r.authorUserId, carlaId);
        expect(memberAuthorLabel(r.authorUserId, carlaId, names), 'Vous');
      }
    }
  }, skip: skip);

  test('questions, problèmes et solutions', () async {
    final s = await openDebate(pNom, 'Débat questions');
    final q = _value(await bob.discussion.askQuestion(s, title: 'Où sera la zone ?', detail: 'Précision'), 'poser');
    expect(q.status, QuestionStatus.ouverte);
    expect(_value(await carla.discussion.questions(s), 'liste').single.id, q.id);
    expect(_value(await carla.discussion.interestInQuestion(q.id), 'intérêt'), greaterThanOrEqualTo(1));
    final rid = _value(await carla.discussion.answerQuestion(q.id, 'Près du lac'), 'répondre');
    final responses = _value(await bob.discussion.questionResponses(q.id), 'réponses');
    expect(responses.single.id, rid);
    expect(_value(await bob.discussion.supportResponse(rid), 'soutenir'), 1);
    expect(_failure(await carla.discussion.retainResponse(q.id, rid), 'retenir par un autre'), isA<ForbiddenFailure>());
    final retained = _value(await bob.discussion.retainResponse(q.id, rid), 'retenir');
    expect(retained.status, QuestionStatus.repondue);
    expect(_value(await bob.discussion.question(q.id), 'relire').isClosed, isTrue);

    final p = _value(await bob.discussion.reportProbleme(s, title: 'Piqûres', detail: 'Risque'), 'signaler');
    expect(p.status, ProblemeStatus.ouvert);
    expect(_value(await carla.discussion.problemes(s), 'liste').single.id, p.id);
    final avis = _value(await carla.discussion.giveProblemeAvis(p.id, ProblemeAvisValue.oui), 'avis');
    expect(avis.ownValeur, ProblemeAvisValue.oui);
    expect(_value(await carla.discussion.problemeAvis(p.id), 'avis relu').hasGiven, isTrue);
    final sol = _value(await carla.discussion.proposeSolution(p.id, title: 'Grillage', detail: 'Fin'), 'solution');
    expect(sol.remainingForRetention, greaterThanOrEqualTo(0));
    expect(_value(await bob.discussion.supportSolution(sol.id), 'me convient'), 1);
    final imp = _value(await bob.discussion.improveSolution(sol.id, title: 'Grillage avec portillon'), 'améliorer');
    expect(imp.parentSolutionId, sol.id);
    _value(await bob.discussion.replyToSolution(sol.id, 'Bonne idée'), 'répondre');
    final replies = _value(await carla.discussion.solutionReplies(sol.id), 'réponses solution');
    expect(replies.single.authorUserId, isNotNull);
    final solutions = _value(await bob.discussion.solutions(p.id), 'solutions');
    expect(solutions.firstWhere((x) => x.id == sol.id).improvedByIds, [imp.id]);
    expect(_value(await bob.discussion.probleme(p.id), 'problème').id, p.id);

    // Clôture manuelle : réservée à l'administration, et seulement après 7 jours d'inactivité.
    expect(
      _failure(await bob.admin.closeProbleme(p.id, outcome: ProblemeStatus.nonResolu), 'clôture par un membre'),
      isA<ForbiddenFailure>(),
    );
    final early = _failure(
      await alice.admin.closeProbleme(p.id, outcome: ProblemeStatus.nonResolu, comment: 'Clôture'),
      'clôture avant le délai',
    );
    expect(early, isA<RejectedFailure>());
    expect(early.userMessage, contains('7 jours'));
  }, skip: skip);

  test('choix à faire : vote simple, vote par approbation, résultats cachés', () async {
    final s = await openDebate(pNom, 'Débat choix');
    final c = _value(
      await bob.choix.create(s, title: 'Où ?', detail: 'Zone', options: ['Au lac', 'À l’école']),
      'proposer un choix',
    );
    expect(c.status, ChoixStatus.discussion);
    expect(_value(await carla.choix.list(s), 'liste').single.id, c.id);
    final options = _value(await carla.choix.options(c.id), 'options');
    expect(options.map((o) => o.label), ['Au lac', 'À l’école']);
    final item = _value(await carla.choix.addItem(options.first.id, ChoixItemType.avantage, 'Proche'), 'avantage');
    final counts = _value(await bob.choix.reactItem(item.id, Reaction.dAccord), 'réagir à un avantage');
    expect(counts.dAccord, 1);
    final balance = _value(await bob.choix.balance(c.id), 'balance du choix');
    expect(balance[options.first.id]!.avantage.shown.single.text, 'Proche');
    final extra = _value(await bob.choix.addOption(c.id, 'Au centre'), 'ajouter une option');
    expect(extra.label, 'Au centre');
    _value(await bob.choix.giveAvis(c.id, optionId: options.first.id, jeNeSaisPas: false), 'avis rapide');
    final avis = _value(await bob.choix.avis(c.id), 'avis relu');
    expect(avis.hasGiven, isTrue);
    expect(avis.ownOptionId, options.first.id);

    // Démarrage du vote (préparation, route réservée à l'auteur ou à l'administration).
    await bob.post('/choix/${c.id}/start-vote');
    final voted = _value(
      await bob.choix.vote(c.id, optionIds: [options.first.id, extra.id], lesDeuxConvient: false, aucuneConvient: false),
      'voter (approbation)',
    );
    expect(voted.ownVote!.optionIds, hasLength(2));
    expect(voted.revealed, isFalse);
    expect(voted.tally, isNull, reason: 'résultats seulement à la révélation');
    final others = _value(await carla.choix.results(c.id), 'résultats vus par Carla');
    expect(others.ownVote, isNull, reason: 'jamais le vote d’un autre');
    expect(others.tally, isNull);
    expect(others.participantCount, 1);
    // Modifiable : « Aucune ne me convient ».
    final changed = _value(
      await bob.choix.vote(c.id, optionIds: const [], lesDeuxConvient: false, aucuneConvient: true),
      'modifier',
    );
    expect(changed.ownVote!.aucuneConvient, isTrue);
    expect(_value(await bob.choix.get(c.id), 'choix').status, ChoixStatus.vote);

    // Choix à deux options : « Les deux me conviennent ».
    final two = _value(await carla.choix.create(s, title: 'Deux options', options: ['A', 'B']), 'deux options');
    await carla.post('/choix/${two.id}/start-vote');
    final both = _value(
      await bob.choix.vote(two.id, optionIds: const [], lesDeuxConvient: true, aucuneConvient: false),
      'voter (les deux)',
    );
    expect(both.ownVote!.lesDeuxConvient, isTrue);
  }, skip: skip);

  test('points d’accord, clôture du débat, compte rendu, vote final secret', () async {
    final s = await openDebate(pNom, 'Débat jusqu’au vote final');
    final a = _value(await bob.debate.createArgument(s, orientation: Camp.pour, text: 'Raison consensuelle'), 'créer');
    _value(await carla.debate.react(a.id, Reaction.dAccord), 'réagir');
    final points = _value(await bob.review.pointsAccord(s), 'points d’accord');
    expect(points.top.length, lessThanOrEqualTo(3));
    _value(await bob.review.otherPointsAccord(s), 'autres points d’accord');
    // Clôture du débat : réservée à l'administrateur.
    expect(_failure(await bob.admin.closeDebate(s), 'clôture par un membre'), isA<ForbiddenFailure>());
    final crId = _value(await alice.admin.closeDebate(s), 'clôturer le débat');
    expect(crId, isNotEmpty);
    expect(_value(await bob.groups.getSujet(s), 'sujet').status, 'RELECTURE');
    final cr = _value(await bob.review.compteRendu(s), 'compte rendu');
    expect(cr.enBref, isNotEmpty);
    expect(cr.sections, isNotEmpty);
    // Signaler une erreur de section (membre actif, relecture).
    final editable = cr.sections.firstWhere((x) => !protectedCompteRenduSections.contains(x.cle));
    _value(
      await bob.admin.reportCompteRendu(
        cr.id,
        sectionCle: editable.cle,
        motif: CompteRenduReportMotif.oubli,
        commentaire: 'Il manque une raison',
      ),
      'signaler le compte rendu',
    );
    await alice.post('/comptes-rendus/${cr.id}/approuver');
    expect(_value(await bob.groups.getSujet(s), 'sujet').status, 'VOTE_FINAL');

    // Vote final : participation visible, résultat jamais.
    final start = _value(await bob.voteFinal.state(s), 'participation');
    expect(start.revealed, isFalse);
    expect(start.participantCount, 0);
    expect(start.ownVote, isNull);
    expect(start.tally, isNull);
    expect(start.activeMemberCount, greaterThanOrEqualTo(3));
    expect(start.warnLowParticipation, isTrue, reason: 'moins de 10 membres actifs');
    final receipt = _value(await bob.voteFinal.cast(s, FinalVoteValue.pour, commentaire: 'Oui'), 'voter');
    expect(receipt.ownVote, FinalVoteValue.pour);
    expect(receipt.participantCount, 1);
    final seenByCarla = _value(await carla.voteFinal.state(s), 'participation vue par Carla');
    expect(seenByCarla.ownVote, isNull, reason: 'jamais le vote d’un autre');
    expect(seenByCarla.participantCount, 1);
    expect(seenByCarla.revealed, isFalse);
    expect(seenByCarla.tally, isNull);
    // Modification (dernier vote gagnant).
    final changed = _value(await bob.voteFinal.cast(s, FinalVoteValue.contre), 'modifier');
    expect(changed.ownVote, FinalVoteValue.contre);
    expect(changed.participantCount, 1, reason: 'un seul votant même après modification');
    expect(_value(await bob.voteFinal.state(s), 'relire').ownVote, FinalVoteValue.contre);
    expect(_failure(await dave.voteFinal.cast(s, FinalVoteValue.pour), 'dave'), isA<ForbiddenFailure>());
  }, skip: skip);

  test('projet clos : lecture seule, refus PROJECT_CLOSED', () async {
    final s = await openDebate(pNom, 'Débat avant clôture du projet');
    final a = _value(await bob.debate.createArgument(s, orientation: Camp.pour, text: 'Avant la clôture'), 'créer');
    await alice.post('/projects/$pNom/close');
    final sujet = _value(await bob.groups.getSujet(s), 'sujet d’un projet clos');
    expect(sujet.projectClosedAt, isNotNull);
    expect(_value(await bob.groups.getProject(pNom), 'projet').closed, isTrue);
    // Tout se lit encore.
    expect(_value(await carla.debate.balance(s), 'balance').pour.shown.single.id, a.id);
    // Rien ne s'écrit.
    final refused = _failure(
      await carla.debate.createArgument(s, orientation: Camp.contre, text: 'Trop tard'),
      'écriture en projet clos',
    );
    expect(refused, isA<ForbiddenFailure>());
    expect((refused as ForbiddenFailure).isProjectClosed, isTrue);
    expect(refused.userMessage, isNotEmpty);
    expect(
      _failure(await carla.debate.react(a.id, Reaction.dAccord), 'réaction en projet clos'),
      isA<ForbiddenFailure>(),
    );
    final propose = _failure(
      await bob.proposals.proposeSujet(pNom, title: 'Nouveau', description: 'D'),
      'proposition en projet clos',
    );
    expect(propose, isA<ForbiddenFailure>());
    await alice.post('/projects/$pNom/reopen');
  }, skip: skip);

  test('créer un projet : administrateur seulement', () async {
    final denied = _failure(await bob.proposals.createProject(gNom, name: 'Interdit'), 'membre');
    expect(denied, isA<ForbiddenFailure>());
    final created = _value(
      await alice.proposals.createProject(gNom, name: 'Projet créé du mobile', pourquoi: 'Parce que', quand: 'Bientôt'),
      'créer un projet',
    );
    expect(created.name, 'Projet créé du mobile');
    expect(created.createdByUserId, await alice.id());
    expect(created.closed, isFalse);
    final listed = _value(await bob.groups.listProjects(gNom), 'liste des projets');
    expect(listed.map((p) => p.id), contains(created.id));
  }, skip: skip);

  test('temps réel : l’événement `contribution` arrive à un autre membre', () async {
    final s = await openDebate(pMix, 'Débat temps réel');
    final repo = SseRealtimeRepository(api: bob.api, clientFactory: http.Client.new);
    final ready = Completer<void>();
    final contribution = Completer<ContributionEvent>();
    final sub = repo.events().listen((RealtimeEvent e) {
      if (e is ReadyEvent && !ready.isCompleted) ready.complete();
      if (e is ContributionEvent && e.sujetId == s && !contribution.isCompleted) contribution.complete(e);
    });
    addTearDown(sub.cancel);
    await ready.future.timeout(const Duration(seconds: 15));
    _value(await carla.debate.createArgument(s, orientation: Camp.pour, text: 'Nouvelle pour le flux'), 'créer');
    final event = await contribution.future.timeout(const Duration(seconds: 15));
    expect(event.groupId, gMix);
    await sub.cancel();
  }, skip: skip);

  test('contrat : sujet complet lu par le client', () async {
    final s = await openDebate(pAno, 'Lecture du contrat');
    final Sujet sujet = _value(await bob.groups.getSujet(s), 'sujet');
    expect(sujet.status, 'DEBAT');
    expect(sujet.authorUserId, await bob.id());
    expect(sujet.debatDeadlineAt, isNotNull);
    expect(stageDeadline(sujet), sujet.debatDeadlineAt);
  }, skip: skip);
}
