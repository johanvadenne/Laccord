/// Fournisseurs du débat (tranche 16) : dépôts, bandeau « nouvelles
/// contributions ». Aucun contenu du débat n'est conservé ici hors de la durée
/// de vie des écrans (fournisseurs autoDispose).
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/http_debate_repositories.dart';
import '../../domain/access_models.dart';
import '../../domain/debate_repositories.dart';
import '../../domain/result.dart';
import '../providers.dart';

final identityRepositoryProvider = Provider<IdentityRepository>(
  (ref) => HttpIdentityRepository(ref.watch(apiClientProvider)),
);

final debateRepositoryProvider = Provider<DebateRepository>(
  (ref) => HttpDebateRepository(ref.watch(apiClientProvider)),
);

final discussionRepositoryProvider = Provider<DiscussionRepository>(
  (ref) => HttpDiscussionRepository(ref.watch(apiClientProvider)),
);

final voteFinalRepositoryProvider = Provider<VoteFinalRepository>(
  (ref) => HttpVoteFinalRepository(ref.watch(apiClientProvider)),
);

final adminRepositoryProvider = Provider<AdminRepository>(
  (ref) => HttpAdminRepository(ref.watch(apiClientProvider)),
);

final choixRepositoryProvider = Provider<ChoixRepository>(
  (ref) => HttpChoixRepository(ref.watch(apiClientProvider)),
);

final reviewRepositoryProvider = Provider<ReviewRepository>(
  (ref) => HttpReviewRepository(ref.watch(apiClientProvider)),
);

final proposalRepositoryProvider = Provider<ProposalRepository>(
  (ref) => HttpProposalRepository(ref.watch(apiClientProvider)),
);

/// Nombre de nouvelles contributions annoncées par le flux temps réel, par
/// sujet. Seul un compteur est conservé : jamais le contenu. Les événements
/// provoqués par ses propres publications sont ignorés (voir [suppress]).
class NewContributions extends Notifier<Map<String, int>> {
  final Map<String, DateTime> _suppressedUntil = {};
  final Map<String, int> _writing = {};

  @override
  Map<String, int> build() {
    // Un autre compte ne voit jamais les compteurs du précédent.
    ref.watch(sessionProvider.select((s) => s.status));
    return const {};
  }

  /// Début d'une écriture de l'utilisateur sur [sujetId] : l'écho temps réel
  /// de sa propre publication ne doit pas devenir « 1 nouvelle contribution ».
  void beginOwnWrite(String sujetId) {
    _writing[sujetId] = (_writing[sujetId] ?? 0) + 1;
  }

  void endOwnWrite(String sujetId) {
    final n = (_writing[sujetId] ?? 1) - 1;
    if (n <= 0) {
      _writing.remove(sujetId);
    } else {
      _writing[sujetId] = n;
    }
    _suppressedUntil[sujetId] = ref.read(clockProvider)().add(const Duration(seconds: 4));
  }

  void add(String sujetId) {
    if ((_writing[sujetId] ?? 0) > 0) return;
    final until = _suppressedUntil[sujetId];
    if (until != null && ref.read(clockProvider)().isBefore(until)) return;
    state = {...state, sujetId: (state[sujetId] ?? 0) + 1};
  }

  void clear(String sujetId) {
    if (!state.containsKey(sujetId)) return;
    state = {...state}..remove(sujetId);
  }
}

final newContributionsProvider =
    NotifierProvider<NewContributions, Map<String, int>>(NewContributions.new);

/// Identité courante et adhésions (`GET /me`), relue à chaque ouverture d'un
/// écran qui en dépend ; liée à la session (un autre compte ne voit jamais
/// l'identité du précédent). L'identifiant n'est jamais affiché ni journalisé.
final meProvider = FutureProvider.autoDispose<Result<Me>>((ref) {
  ref.watch(sessionProvider.select((s) => s.status));
  return ref.watch(identityRepositoryProvider).me();
});

/// Adhésion de l'utilisateur à [groupId], si l'identité est chargée.
MembershipInfo? membershipIn(WidgetRef ref, String groupId) {
  final result = ref.watch(meProvider).asData?.value;
  return switch (result) {
    Ok(:final value) => value.membershipOf(groupId),
    _ => null,
  };
}

/// Incrémenté à chaque `ready` du flux temps réel et au retour au premier
/// plan : les écrans du débat ouverts relisent leur état par REST (rien n'est
/// rejoué par le serveur), sans perdre un brouillon ni la position de lecture.
class DebateResync extends Notifier<int> {
  @override
  int build() => 0;

  void bump() => state++;
}

final debateResyncProvider = NotifierProvider<DebateResync, int>(DebateResync.new);
