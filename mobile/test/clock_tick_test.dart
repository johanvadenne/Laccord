import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/router.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';

/// LOW-5 : l'horloge n'est pas figée à la construction de l'écran.
void main() {
  testWidgets('« Se termine demain » devient « aujourd\'hui » après minuit, au retour au premier plan', (tester) async {
    var now = DateTime.utc(2026, 10, 14, 21); // 23 h à Paris, la veille
    final h = TestHarness(storage: signedInStorage(), clockSource: () => now);
    addTearDown(h.dispose);
    h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos')];
    h.groups.groups = const [
      Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
    ];
    h.polls.polls = [poll('p1', endsAt: DateTime.utc(2026, 10, 15, 18))];
    tester.view.physicalSize = const Size(800, 3200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    h.container.read(routerProvider).go('/groupes/g1/sondages/p1');
    await tester.pumpAndSettle();
    expect(find.textContaining('Se termine demain'), findsOneWidget);

    now = DateTime.utc(2026, 10, 14, 23); // minuit passé à Paris
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(find.textContaining("Se termine aujourd'hui"), findsOneWidget);
    expect(find.textContaining('Se termine demain'), findsNothing);
  });
}
