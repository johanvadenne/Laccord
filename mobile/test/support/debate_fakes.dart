import 'dart:async';

import 'package:laccord_mobile/domain/access_models.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/debate_repositories.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/result.dart';

/// Identité fixe du testeur dans les fakes du débat.
const String meId = 'me';

class FakeIdentityRepository implements IdentityRepository {
  Me me0 = const Me(
    id: meId,
    memberships: [
      MembershipInfo(groupId: 'g1', role: GroupRole.membre, status: MembershipStatus.actif),
    ],
  );
  AppFailure? failure;
  int calls = 0;

  void setMembership(GroupRole role, MembershipStatus status, {bool deletion = false}) {
    me0 = Me(
      id: meId,
      memberships: [MembershipInfo(groupId: 'g1', role: role, status: status)],
      deletionRequested: deletion,
    );
  }

  @override
  Future<Result<Me>> me() async {
    calls++;
    final f = failure;
    return f == null ? Ok(me0) : Err(f);
  }
}

class StoredArgument {
  StoredArgument({
    required this.id,
    required this.sujetId,
    required this.author,
    required this.orientation,
    required this.text,
    this.detail,
    this.anonymous = false,
    this.pseudo,
    this.linkedFrom,
  });

  final String id;
  final String sujetId;
  final String author;
  final Camp orientation;
  String text;
  String? detail;
  final bool anonymous;
  final int? pseudo;
  final String? linkedFrom;
  String? precisedBy;
  bool withdrawn = false;
  bool masked = false;
  String? maskedReason;
  final Map<String, Reaction> reactions = {};
  final List<(String author, String text, bool anonymous)> replies = [];
}

/// Faux dépôt du débat fidèle au contrat : l'API ne donne jamais l'identité
/// d'un auteur anonyme ; la valeur d'un vote d'intérêt n'est visible que de
/// son auteur ; la répartition n'est fournie que si les drapeaux le disent.
class FakeDebateRepository implements DebateRepository {
  final Map<String, StoredArgument> _args = {};
  int _seq = 0;
  final Map<String, int> _pseudos = {};

  /// Mode d'anonymat effectif des sujets (par défaut Nominatif).
  final Map<String, AnonymatMode> modes = {};
  List<MemberName> names = const [
    MemberName(userId: 'u2', name: 'Béatrice'),
    MemberName(userId: 'u3', name: 'Chloé'),
  ];
  AppFailure? namesFailure;

  /// Échecs forcés par méthode (consommés à l'usage si [failOnce]).
  final Map<String, AppFailure> failures = {};
  bool failOnce = true;

  /// Pour les écritures : l'écriture est faite mais la réponse est perdue.
  final Set<String> lostResponse = {};
  final List<String> calls = [];
  final List<Map<String, Object?>> createBodies = [];

  /// Gel d'une méthode jusqu'à la complétion (réseau lent).
  final Map<String, Completer<void>> gates = {};

  // Vote d'intérêt / avis
  final Map<String, InterestValue> interestVotes = {};
  final Map<String, int> interestOthers = {};
  bool showInterestBreakdown = false;
  final Map<String, AvisValue> avisVotes = {};
  bool showAvisBreakdown = true;

  AppFailure? _fail(String method) {
    final f = failures[method];
    if (f != null && failOnce) failures.remove(method);
    return f;
  }

  Future<void> _gate(String method) async {
    final g = gates[method];
    if (g != null) await g.future;
  }

  /// Ajoute une raison d'être d'un autre membre (ou de soi avec [author]).
  String seed(
    String sujetId,
    Camp orientation,
    String text, {
    String author = 'u2',
    bool anonymous = false,
    String? detail,
    int dAccord = 0,
    int pasDAccord = 0,
  }) {
    final id = 'a${++_seq}';
    final s = StoredArgument(
      id: id,
      sujetId: sujetId,
      author: author,
      orientation: orientation,
      text: text,
      detail: detail,
      anonymous: anonymous,
      pseudo: anonymous ? _pseudoFor(sujetId, author) : null,
    );
    for (var i = 0; i < dAccord; i++) {
      s.reactions['x$i'] = Reaction.dAccord;
    }
    for (var i = 0; i < pasDAccord; i++) {
      s.reactions['y$i'] = Reaction.pasDAccord;
    }
    _args[id] = s;
    return id;
  }

  int _pseudoFor(String sujetId, String author) =>
      _pseudos.putIfAbsent('$sujetId/$author', () => _pseudos.length + 1);

  StoredArgument stored(String id) => _args[id]!;

  Iterable<StoredArgument> storedFor(String sujetId) => _args.values.where((a) => a.sujetId == sujetId);

  bool _locked(StoredArgument s) => s.reactions.isNotEmpty || s.replies.isNotEmpty;

  Argument _view(StoredArgument s) {
    final mode = modes[s.sujetId] ?? AnonymatMode.nominatif;
    final own = s.author == meId;
    final hidden = s.anonymous || mode == AnonymatMode.anonyme;
    final pseudo = hidden ? (s.pseudo ?? _pseudoFor(s.sujetId, s.author)) : null;
    final mine = s.reactions[meId];
    return Argument(
      id: s.id,
      sujetId: s.sujetId,
      orientation: s.orientation,
      createdAt: DateTime.utc(2026, 10, 14, 10),
      text: s.withdrawn ? null : (s.masked ? null : s.text),
      detail: s.withdrawn || s.masked ? null : s.detail,
      linkedFromArgumentId: s.linkedFrom,
      withdrawnAt: s.withdrawn ? DateTime.utc(2026, 10, 14, 12) : null,
      withdrawnTextCleared: s.withdrawn,
      dAccordCount: s.reactions.values.where((r) => r == Reaction.dAccord).length,
      pasDAccordCount: s.reactions.values.where((r) => r == Reaction.pasDAccord).length,
      replyCount: s.replies.length,
      locked: _locked(s),
      precisedByArgumentId: s.precisedBy,
      ownReaction: mine,
      estAnonyme: hidden,
      // Jamais l'identifiant d'un auteur anonyme.
      displayAuthorUserId: hidden ? null : s.author,
      pseudonymeNumero: pseudo,
      isOwnContribution: own,
      isMasked: s.masked,
      maskedReason: s.masked ? (s.maskedReason ?? 'Contenu masqué par la modération.') : null,
    );
  }

  int _support(StoredArgument s) =>
      s.reactions.values.where((r) => r == Reaction.dAccord).length;

  List<Argument> _sorted(String sujetId, Camp o) {
    final list = storedFor(sujetId).where((a) => a.orientation == o).toList()
      ..sort((a, b) => _support(b).compareTo(_support(a)));
    return [for (final s in list) _view(s)];
  }

  @override
  Future<Result<List<MemberName>>> memberNames(String groupId) async {
    calls.add('names');
    final f = namesFailure;
    return f == null ? Ok(names) : Err(f);
  }

  @override
  Future<Result<InterestSummary>> interest(String sujetId) async {
    calls.add('interest');
    await _gate('interest');
    final f = _fail('interest');
    if (f != null) return Err(f);
    final own = interestVotes[sujetId];
    var oui = interestOthers['oui'] ?? 0;
    var non = interestOthers['non'] ?? 0;
    if (own == InterestValue.oui) oui++;
    if (own == InterestValue.non) non++;
    return Ok(InterestSummary(
      participantCount: oui + non,
      ownVote: own,
      breakdown: showInterestBreakdown ? InterestBreakdown(oui: oui, non: non) : null,
    ));
  }

  @override
  Future<Result<InterestValue>> voteInterest(String sujetId, InterestValue value) async {
    calls.add('voteInterest');
    await _gate('voteInterest');
    final f = _fail('voteInterest');
    if (f != null) return Err(f);
    interestVotes[sujetId] = value;
    if (lostResponse.contains('voteInterest')) return const Err(NetworkFailure());
    return Ok(value);
  }

  @override
  Future<Result<AvisSummary>> avis(String sujetId) async {
    calls.add('avis');
    final f = _fail('avis');
    if (f != null) return Err(f);
    final own = avisVotes[sujetId];
    return Ok(AvisSummary(
      hasGiven: own != null,
      ownValeur: own,
      breakdown: own != null && showAvisBreakdown
          ? AvisBreakdown(
              pour: 3 + (own == AvisValue.pour ? 1 : 0),
              contre: 2 + (own == AvisValue.contre ? 1 : 0),
              sansAvis: 1 + (own == AvisValue.sansAvis ? 1 : 0),
            )
          : null,
    ));
  }

  @override
  Future<Result<AvisValue>> giveAvis(String sujetId, AvisValue value) async {
    calls.add('giveAvis');
    final f = _fail('giveAvis');
    if (f != null) return Err(f);
    avisVotes[sujetId] = value;
    return Ok(value);
  }

  @override
  Future<Result<Balance>> balance(String sujetId) async {
    calls.add('balance');
    await _gate('balance');
    final f = _fail('balance');
    if (f != null) return Err(f);
    BalanceSide side(Camp o) {
      final all = _sorted(sujetId, o);
      return BalanceSide(
        shown: all.take(3).toList(),
        remainingCount: all.length > 3 ? all.length - 3 : 0,
        totalCount: all.length,
      );
    }

    return Ok(Balance(pour: side(Camp.pour), contre: side(Camp.contre)));
  }

  @override
  Future<Result<List<Argument>>> arguments(String sujetId, Camp orientation) async {
    calls.add('arguments');
    final f = _fail('arguments');
    if (f != null) return Err(f);
    return Ok(_sorted(sujetId, orientation));
  }

  @override
  Future<Result<Argument>> createArgument(
    String sujetId, {
    required Camp orientation,
    required String text,
    String? detail,
    bool? estAnonyme,
  }) async {
    calls.add('createArgument');
    createBodies.add({
      'orientation': orientation.api,
      'text': text.trim(),
      'detail': detail,
      'estAnonyme': ?estAnonyme,
    });
    await _gate('createArgument');
    final f = _fail('createArgument');
    if (f != null) return Err(f);
    final mode = modes[sujetId] ?? AnonymatMode.nominatif;
    final id = 'a${++_seq}';
    final anon = mode == AnonymatMode.anonyme || (mode == AnonymatMode.mixte && estAnonyme == true);
    _args[id] = StoredArgument(
      id: id,
      sujetId: sujetId,
      author: meId,
      orientation: orientation,
      text: text.trim(),
      detail: (detail?.trim().isEmpty ?? true) ? null : detail!.trim(),
      anonymous: anon,
      pseudo: anon ? _pseudoFor(sujetId, meId) : null,
    );
    if (lostResponse.contains('createArgument')) return const Err(NetworkFailure());
    return Ok(_view(_args[id]!));
  }

  @override
  Future<Result<ReactionCounts>> react(String argumentId, Reaction reaction) async {
    calls.add('react');
    await _gate('react');
    final f = _fail('react');
    if (f != null) return Err(f);
    final s = _args[argumentId];
    if (s == null) return const Err(NotFoundFailure());
    if (s.author == meId) {
      return const Err(RejectedFailure(
        code: 'CANNOT_REACT_TO_OWN_ARGUMENT',
        message: 'Vous ne pouvez pas réagir à votre propre contribution.',
      ));
    }
    s.reactions[meId] = reaction;
    final v = _view(s);
    return Ok(ReactionCounts(dAccord: v.dAccordCount, pasDAccord: v.pasDAccordCount));
  }

  @override
  Future<Result<List<Reply>>> replies(String argumentId) async {
    calls.add('replies');
    final f = _fail('replies');
    if (f != null) return Err(f);
    final s = _args[argumentId];
    if (s == null) return const Err(NotFoundFailure());
    final mode = modes[s.sujetId] ?? AnonymatMode.nominatif;
    var n = 0;
    return Ok([
      for (final r in s.replies)
        Reply(
          id: 'r${n++}',
          // Sujet anonyme, ou réponse de l'auteur anonyme à sa propre raison
          // d'être : aucun identifiant fourni.
          authorUserId: mode == AnonymatMode.anonyme || r.$3 ? null : r.$1,
          text: r.$2,
          createdAt: DateTime.utc(2026, 10, 14, 11),
        ),
    ]);
  }

  @override
  Future<Result<String>> reply(String argumentId, String text) async {
    calls.add('reply');
    await _gate('reply');
    final f = _fail('reply');
    if (f != null) return Err(f);
    final s = _args[argumentId];
    if (s == null) return const Err(NotFoundFailure());
    s.replies.add((meId, text.trim(), s.anonymous && s.author == meId));
    if (lostResponse.contains('reply')) return const Err(NetworkFailure());
    return Ok('r${s.replies.length}');
  }

  @override
  Future<Result<Argument>> edit(String argumentId, {required String text, String? detail}) async {
    calls.add('edit');
    final f = _fail('edit');
    if (f != null) return Err(f);
    final s = _args[argumentId];
    if (s == null) return const Err(NotFoundFailure());
    if (s.author != meId) {
      return const Err(ForbiddenFailure(
        code: 'FORBIDDEN',
        apiMessage: "Seul l'auteur peut modifier cette contribution.",
      ));
    }
    if (_locked(s)) {
      return const Err(RejectedFailure(
        code: 'LOCKED',
        message: 'Cette contribution a déjà reçu une réaction ou une réponse ; elle ne peut plus être modifiée.',
      ));
    }
    s.text = text.trim();
    s.detail = (detail?.trim().isEmpty ?? true) ? null : detail!.trim();
    return Ok(_view(s));
  }

  @override
  Future<Result<Argument>> precise(String argumentId, String text) async {
    calls.add('precise');
    final f = _fail('precise');
    if (f != null) return Err(f);
    final s = _args[argumentId];
    if (s == null) return const Err(NotFoundFailure());
    final id = 'a${++_seq}';
    _args[id] = StoredArgument(
      id: id,
      sujetId: s.sujetId,
      author: meId,
      orientation: s.orientation,
      text: text.trim(),
      anonymous: s.anonymous,
      pseudo: s.pseudo,
      linkedFrom: s.id,
    );
    s.precisedBy = id;
    return Ok(_view(_args[id]!));
  }

  @override
  Future<Result<bool>> withdraw(String argumentId) async {
    calls.add('withdraw');
    final f = _fail('withdraw');
    if (f != null) return Err(f);
    final s = _args[argumentId];
    if (s == null) return const Err(NotFoundFailure());
    if (!_locked(s)) {
      _args.remove(argumentId);
      return const Ok(true);
    }
    s.withdrawn = true;
    return const Ok(false);
  }

  @override
  Future<Result<bool>> report(String argumentId, ReportMotif motif, {String? commentaire}) async {
    calls.add('report:${motif.api}');
    final f = _fail('report');
    if (f != null) return Err(f);
    if (!_args.containsKey(argumentId)) return const Err(NotFoundFailure());
    return const Ok(false);
  }
}
