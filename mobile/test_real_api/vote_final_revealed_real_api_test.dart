// Vote final RÉVÉLÉ contre une API LOCALE réelle (base jetable `laccord_copy_*`).
//
// L'échéance du vote est avancée dans la copie jetable par
// `scripts/dev-expire-vote-final.mjs` (refuse toute base qui n'est pas
// `laccord_copy_*` : jamais laccord_dev). La lecture de `/vote-final/results`
// ferme alors le vote (transition paresseuse de l'API) et révèle le résultat.
//
// Lancement (voir mobile/README.md), avec DATABASE_URL = URL de la copie jetable
// dans l'environnement de la commande :
//   flutter test test_real_api/vote_final_revealed_real_api_test.dart \
//     --dart-define=LACCORD_API_URL=http://127.0.0.1:3201 \
//     --dart-define=LACCORD_API_LOG=/chemin/vers/api.log \
//     --dart-define=LACCORD_EXPIRE_SCRIPT=/chemin/absolu/scripts/dev-expire-vote-final.mjs
//
// 6 connexions (limite de l'API : 10 demandes de code par IP et par heure).
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_community_repositories.dart';
import 'package:laccord_mobile/data/http_debate_repositories.dart';
import 'package:laccord_mobile/data/http_repositories.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart' show LoginOutcome;
import 'package:laccord_mobile/domain/result.dart';
import 'package:laccord_mobile/domain/vote_final_models.dart';

import '../test/support/local_only.dart';
import '../test/support/memory_session_storage.dart';

const _url = String.fromEnvironment('LACCORD_API_URL');
const _logPath = String.fromEnvironment('LACCORD_API_LOG');
const _expireScript = String.fromEnvironment('LACCORD_EXPIRE_SCRIPT');

class _User {
  _User(this.email, this.name) {
    api = ApiClient(
      baseUrl: _url,
      httpClient: http.Client(),
      storage: InMemorySessionStorage(),
      timeout: const Duration(seconds: 20),
    );
    auth = HttpAuthRepository(api);
    membership = HttpMembershipRepository(api);
    groups = HttpGroupRepository(api);
    identity = HttpIdentityRepository(api);
    voteFinal = HttpVoteFinalRepository(api);
    proposals = HttpProposalRepository(api);
    admin = HttpAdminRepository(api);
  }

  final String email;
  final String name;
  late final ApiClient api;
  late final HttpAuthRepository auth;
  late final HttpMembershipRepository membership;
  late final HttpGroupRepository groups;
  late final HttpIdentityRepository identity;
  late final HttpVoteFinalRepository voteFinal;
  late final HttpProposalRepository proposals;
  late final HttpAdminRepository admin;

  Future<void> login() async {
    expect((await auth.requestCode(email)).isOk, isTrue);
    final code = await _readCode(email);
    final outcome = await auth.verifyCode(email, code);
    expect(outcome.isOk, isTrue, reason: 'connexion de $email');
    if ((outcome as Ok<LoginOutcome>).value.isNewUser) {
      expect((await auth.completeProfile(name)).isOk, isTrue);
    }
  }

  Future<Map<String, dynamic>> post(String path, [Map<String, Object?> body = const {}]) async {
    final r = await api.post(path, body: body);
    return _value(r, 'POST $path') as Map<String, dynamic>;
  }
}

Future<String> _readCode(String email) async {
  final files = [for (final p in _logPath.split(',')) File(p.trim())];
  for (var i = 0; i < 60; i++) {
    for (final file in files) {
      if (!file.existsSync()) continue;
      for (final block in file.readAsStringSync().split('[mail:console]').reversed) {
        if (block.contains('À : $email')) {
          final m = RegExp(r'saisissez ce code : (\d{6})').firstMatch(block);
          if (m != null) return m.group(1)!;
        }
      }
    }
    await Future<void>.delayed(const Duration(milliseconds: 500));
  }
  fail('code introuvable pour $email');
}

T _value<T>(Result<T> r, String what) {
  switch (r) {
    case Ok(:final value):
      return value;
    case Err(:final failure):
      fail('$what : ${failure.runtimeType} (${failure.userMessage})');
  }
}

void main() {
  final notLocal = nonLocalHostError(_url);
  final skip = notLocal ??
      (_url.isEmpty || _logPath.isEmpty || _expireScript.isEmpty
          ? 'LACCORD_API_URL, LACCORD_API_LOG et LACCORD_EXPIRE_SCRIPT non définis'
          : null);

  test('refuse tout hôte non local', () {
    expect(nonLocalHostError(_url), isNull);
  });

  test('vote final révélé : verdict, répartition, commentaires, aucun identifiant de votant', () async {
    final stamp = DateTime.now().millisecondsSinceEpoch;
    final alice = _User('gen16r-$stamp-alice@example.test', 'Alice Durand');
    final members = [
      for (var i = 1; i <= 5; i++) _User('gen16r-$stamp-m$i@example.test', 'Membre Numero$i'),
    ];
    for (final u in [alice, ...members]) {
      await u.login();
    }
    final group = await alice.post('/groups', {'name': 'Révélé $stamp'});
    final groupId = group['id'] as String;
    final project = await alice.post('/groups/$groupId/projects', {'name': 'Projet', 'pourquoi': 'Tester'});
    final token = (await alice.post('/groups/$groupId/invitations'))['token'] as String;
    for (final m in members) {
      final joined = _value(await m.membership.join(token), 'rejoindre');
      await alice.post('/groups/$groupId/members/${joined.membershipId}/validate');
    }
    final sujet = _value(
      await members[0].proposals.proposeSujet(project['id'] as String, title: 'Sujet révélé', description: 'D'),
      'proposer',
    );
    _value(await alice.admin.validate(sujet.id), 'valider');
    _value(await alice.admin.openDebat(sujet.id), 'ouvrir le débat');
    final crId = _value(await alice.admin.closeDebate(sujet.id), 'clôturer le débat');
    await alice.post('/comptes-rendus/$crId/approuver');

    // 5 Pour (dont 4 avec commentaire), 1 Contre : le Contre a moins de 5 votants.
    final votes = <(_User, FinalVoteValue, String?)>[
      (alice, FinalVoteValue.pour, 'Commentaire pour A'),
      (members[0], FinalVoteValue.pour, 'Commentaire pour B'),
      (members[1], FinalVoteValue.pour, 'Commentaire pour C'),
      (members[2], FinalVoteValue.pour, 'Commentaire pour D'),
      (members[3], FinalVoteValue.pour, null),
      (members[4], FinalVoteValue.contre, 'Commentaire contre'),
    ];
    for (final v in votes) {
      _value(await v.$1.voteFinal.cast(sujet.id, v.$2, commentaire: v.$3), 'voter');
    }

    // Avant l'échéance : participation seulement.
    final open = _value(await alice.voteFinal.state(sujet.id), 'participation');
    expect(open.revealed, isFalse);
    expect(open.participantCount, 6);
    expect(open.tally, isNull);
    expect(open.verdict, isNull);

    // Échéance avancée dans la copie jetable.
    final expire = await Process.run('node', [_expireScript, sujet.id], environment: Platform.environment);
    expect(expire.exitCode, 0, reason: 'dev-expire-vote-final : ${expire.stdout}${expire.stderr}');

    // La lecture ferme le vote et révèle le résultat.
    final revealed = _value(await members[0].voteFinal.state(sujet.id), 'résultat');
    expect(revealed.revealed, isTrue);
    expect(revealed.verdict, FinalVerdict.valide);
    expect(revealed.motifLabel, isNotEmpty);
    expect(revealed.tally!.pour, 5);
    expect(revealed.tally!.contre, 1);
    expect(revealed.tally!.abstention, 0);
    expect(revealed.tally!.total, 6);
    expect(revealed.participantCount, 6);
    expect(revealed.activeMemberCount, 6);
    expect(revealed.warnLowParticipation, isTrue);

    // Commentaires : groupe Pour détaillé (>= 5 votants), Contre non détaillé.
    final pour = revealed.commentsByReponse[FinalVoteValue.pour]!;
    expect(pour.count, 5);
    expect(pour.comments, isNotNull);
    expect(pour.comments!.map((c) => c.text).toSet(), {
      'Commentaire pour A',
      'Commentaire pour B',
      'Commentaire pour C',
      'Commentaire pour D',
    });
    expect(pour.comments!.every((c) => !c.masked), isTrue);
    final contre = revealed.commentsByReponse[FinalVoteValue.contre]!;
    expect(contre.count, 1);
    expect(contre.comments, isNull, reason: 'moins de 5 votants : jamais détaillé');

    // Même ordre pour tous les lecteurs, jamais lié à un votant.
    final other = _value(await members[4].voteFinal.state(sujet.id), 'résultat vu par un autre');
    expect(
      other.commentsByReponse[FinalVoteValue.pour]!.comments!.map((c) => c.id).toList(),
      pour.comments!.map((c) => c.id).toList(),
    );

    // Réponse brute : aucun identifiant, adresse ni nom de votant.
    final raw = jsonEncode(_value(await alice.api.get('/sujets/${sujet.id}/vote-final/results'), 'brut'));
    for (final u in [alice, ...members]) {
      expect(raw.contains(u.email), isFalse);
      expect(raw.contains(u.name), isFalse);
    }
    final ids = <String>[];
    for (final u in [alice, ...members]) {
      ids.add(_value(await u.identity.me(), 'me').id);
    }
    for (final id in ids) {
      expect(raw.contains(id), isFalse, reason: 'aucun identifiant de votant dans le résultat');
    }

    // Le sujet est validé ; masquer un commentaire (administrateur) est relayé.
    expect(_value(await alice.groups.getSujet(sujet.id), 'sujet').status, 'VALIDE');
    final target = pour.comments!.first;
    final denied = await members[0].admin.maskVoteComment(target.id, 'Motif');
    expect(denied.failureOrNull, isA<ForbiddenFailure>());
    _value(await alice.admin.maskVoteComment(target.id, 'Propos déplacés'), 'masquer');
    final masked = _value(await members[1].voteFinal.state(sujet.id), 'après masquage');
    final comment = masked.commentsByReponse[FinalVoteValue.pour]!.comments!.firstWhere((c) => c.id == target.id);
    expect(comment.masked, isTrue);
    expect(comment.text, isNot(contains('Commentaire pour')));
  }, skip: skip, timeout: const Timeout(Duration(minutes: 4)));
}
