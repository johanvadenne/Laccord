import 'dart:async';

import 'package:laccord_mobile/domain/choix_models.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/debate_repositories.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/result.dart';

import 'debate_fakes.dart';

class _Item {
  _Item(this.id, this.optionId, this.type, this.author, this.text);

  final String id;
  final String optionId;
  final ChoixItemType type;
  final String author;
  final String text;
  final Map<String, Reaction> reactions = {};
}

/// Faux dépôt des choix à faire : le vote d'un autre n'est jamais visible,
/// les résultats ne sortent qu'une fois `revealed`.
class FakeChoixRepository implements ChoixRepository {
  final List<Choix> choixList = [];
  final Map<String, List<ChoixOption>> optionMap = {};
  final List<_Item> _items = [];
  final Map<String, String?> avisOwn = {};
  final Map<String, bool> avisDontKnow = {};
  final Map<String, ChoixOwnVote> ownVotes = {};
  bool showAvisBreakdown = true;
  int othersVoted = 3;
  bool revealed = false;
  ChoixTally? finalTally;
  String? outcomeKind;
  String? outcomeOptionId;
  final Map<String, AppFailure> failures = {};
  final Set<String> lostResponse = {};
  final List<String> calls = [];
  final List<ChoixOwnVote> castVotes = [];
  final Map<String, Completer<void>> gates = {};
  int _seq = 500;

  AppFailure? _fail(String m) => failures.remove(m);

  void seedItem(String optionId, ChoixItemType type, String text, {String author = 'u2'}) {
    _items.add(_Item('i${++_seq}', optionId, type, author, text));
  }

  @override
  Future<Result<List<Choix>>> list(String sujetId) async {
    calls.add('list');
    final f = _fail('list');
    if (f != null) return Err(f);
    return Ok([for (final c in choixList) if (c.sujetId == sujetId) c]);
  }

  @override
  Future<Result<Choix>> get(String choixId) async {
    calls.add('get');
    final f = _fail('get');
    if (f != null) return Err(f);
    for (final c in choixList) {
      if (c.id == choixId) return Ok(c);
    }
    return const Err(NotFoundFailure());
  }

  @override
  Future<Result<List<ChoixOption>>> options(String choixId) async {
    calls.add('options');
    final f = _fail('options');
    if (f != null) return Err(f);
    return Ok(List.of(optionMap[choixId] ?? const []));
  }

  @override
  Future<Result<Map<String, ChoixOptionBalance>>> balance(String choixId) async {
    calls.add('balance');
    final f = _fail('balance');
    if (f != null) return Err(f);
    ChoixSide side(String optionId, ChoixItemType t) {
      final items = _items.where((i) => i.optionId == optionId && i.type == t).toList();
      return ChoixSide(
        shown: [
          for (final i in items.take(3))
            ChoixItem(
              id: i.id,
              authorUserId: i.author,
              text: i.text,
              dAccordCount: i.reactions.values.where((r) => r == Reaction.dAccord).length,
              pasDAccordCount: i.reactions.values.where((r) => r == Reaction.pasDAccord).length,
              ownReaction: i.reactions[meId]?.api,
            ),
        ],
        remainingCount: items.length > 3 ? items.length - 3 : 0,
        totalCount: items.length,
      );
    }

    return Ok({
      for (final o in optionMap[choixId] ?? const <ChoixOption>[])
        o.id: ChoixOptionBalance(
          avantage: side(o.id, ChoixItemType.avantage),
          inconvenient: side(o.id, ChoixItemType.inconvenient),
        ),
    });
  }

  @override
  Future<Result<ChoixAvis>> avis(String choixId) async {
    calls.add('avis');
    final f = _fail('avis');
    if (f != null) return Err(f);
    final given = avisOwn.containsKey(choixId) || (avisDontKnow[choixId] ?? false);
    return Ok(ChoixAvis(
      hasGiven: given,
      ownJeNeSaisPas: avisDontKnow[choixId] ?? false,
      ownOptionId: avisOwn[choixId],
      perOption: given && showAvisBreakdown
          ? {for (final o in optionMap[choixId] ?? const <ChoixOption>[]) o.id: o.id == avisOwn[choixId] ? 2 : 1}
          : null,
      jeNeSaisPas: given && showAvisBreakdown ? 1 : null,
    ));
  }

  @override
  Future<Result<bool>> giveAvis(String choixId, {String? optionId, required bool jeNeSaisPas}) async {
    calls.add('giveAvis');
    final f = _fail('giveAvis');
    if (f != null) return Err(f);
    avisOwn.remove(choixId);
    avisDontKnow[choixId] = jeNeSaisPas;
    if (optionId != null) avisOwn[choixId] = optionId;
    return const Ok(true);
  }

  ChoixResults _results(String choixId) {
    final own = ownVotes[choixId];
    return ChoixResults(
      participantCount: othersVoted + (own == null ? 0 : 1),
      revealed: revealed,
      ownVote: own,
      tally: revealed ? finalTally : null,
      outcomeKind: revealed ? outcomeKind : null,
      outcomeOptionId: revealed ? outcomeOptionId : null,
    );
  }

  @override
  Future<Result<ChoixResults>> results(String choixId) async {
    calls.add('results');
    final f = _fail('results');
    if (f != null) return Err(f);
    // Instantané pris AVANT l'attente : simule une lecture lente et périmée.
    final snapshot = _results(choixId);
    final gate = gates['results'];
    if (gate != null) await gate.future;
    return Ok(snapshot);
  }

  @override
  Future<Result<ChoixResults>> vote(
    String choixId, {
    required List<String> optionIds,
    required bool lesDeuxConvient,
    required bool aucuneConvient,
  }) async {
    calls.add('vote');
    final gate = gates['vote'];
    if (gate != null) await gate.future;
    final f = _fail('vote');
    if (f != null) return Err(f);
    final v = ChoixOwnVote(
      optionIds: List.of(optionIds),
      lesDeuxConvient: lesDeuxConvient,
      aucuneConvient: aucuneConvient,
    );
    castVotes.add(v);
    ownVotes[choixId] = v;
    return Ok(_results(choixId));
  }

  @override
  Future<Result<Choix>> create(
    String sujetId, {
    required String title,
    String? detail,
    required List<String> options,
  }) async {
    calls.add('create');
    final f = _fail('create');
    if (f != null) return Err(f);
    final id = 'c${++_seq}';
    final c = Choix(
      id: id,
      sujetId: sujetId,
      authorUserId: meId,
      title: title.trim(),
      detail: detail,
      status: ChoixStatus.discussion,
      voteDebutAt: DateTime.utc(2026, 10, 18),
    );
    choixList.add(c);
    optionMap[id] = [
      for (var i = 0; i < options.length; i++)
        ChoixOption(id: 'o$id$i', label: options[i], ordre: i),
    ];
    if (lostResponse.contains('create')) return const Err(NetworkFailure());
    return Ok(c);
  }

  @override
  Future<Result<ChoixOption>> addOption(String choixId, String label) async {
    calls.add('addOption');
    final f = _fail('addOption');
    if (f != null) return Err(f);
    final list = optionMap.putIfAbsent(choixId, () => []);
    final o = ChoixOption(id: 'o${++_seq}', label: label.trim(), ordre: list.length);
    list.add(o);
    return Ok(o);
  }

  @override
  Future<Result<ChoixItem>> addItem(String optionId, ChoixItemType type, String text) async {
    calls.add('addItem');
    final f = _fail('addItem');
    if (f != null) return Err(f);
    final i = _Item('i${++_seq}', optionId, type, meId, text.trim());
    _items.add(i);
    if (lostResponse.contains('addItem')) return const Err(NetworkFailure());
    return Ok(ChoixItem(id: i.id, authorUserId: meId, text: i.text, dAccordCount: 0, pasDAccordCount: 0));
  }

  @override
  Future<Result<ReactionCounts>> reactItem(String itemId, Reaction reaction) async {
    calls.add('reactItem');
    final f = _fail('reactItem');
    if (f != null) return Err(f);
    final i = _items.firstWhere((x) => x.id == itemId);
    if (i.author == meId) {
      return const Err(RejectedFailure(
        code: 'CANNOT_REACT_TO_OWN_ITEM',
        message: 'Vous ne pouvez pas réagir à votre propre contribution.',
      ));
    }
    i.reactions[meId] = reaction;
    return Ok(ReactionCounts(
      dAccord: i.reactions.values.where((r) => r == Reaction.dAccord).length,
      pasDAccord: i.reactions.values.where((r) => r == Reaction.pasDAccord).length,
    ));
  }
}
