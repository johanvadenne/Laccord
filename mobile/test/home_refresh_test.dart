import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/home_models.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/home_controller.dart';
import 'package:laccord_mobile/presentation/providers.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';

TestHarness _harness(List<HomeGroup> groups, {Duration delay = Duration.zero}) {
  final h = TestHarness(storage: signedInStorage(), homeRefreshDelay: delay);
  h.home.groups = groups;
  h.groups.groups = const [
    Group(id: 'a', name: 'Alpha', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
  ];
  return h;
}

void main() {
  testWidgets('un groupe quitté depuis un autre appareil disparaît tout de suite (REV-2)', (tester) async {
    final h = _harness([homeGroup('a', name: 'Alpha'), homeGroup('b', name: 'Bravo')]);
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    expect(find.text('Bravo'), findsOneWidget);

    h.home.groups = [homeGroup('a', name: 'Alpha')];
    h.realtime.pushHome('b');
    await tester.pumpAndSettle();
    expect(find.text('Bravo'), findsNothing);
    expect(h.container.read(homeProvider).orderPending, isFalse);
  });

  testWidgets('« Descendre » se base sur les positions fraîches (REV-2)', (tester) async {
    final h = _harness([
      homeGroup('a', name: 'Alpha', pinned: true, position: 0),
      homeGroup('b', name: 'Bravo', pinned: true, position: 1),
    ]);
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    // Bravo est désépinglé ailleurs : Alpha devient le seul épinglé.
    h.home.groups = [
      homeGroup('a', name: 'Alpha', pinned: true, position: 0),
      homeGroup('b', name: 'Bravo'),
    ];
    h.realtime.pushHome('b');
    await tester.pumpAndSettle();
    expect(h.container.read(homeProvider).pinnedCount, 1);
    await tester.tap(find.byTooltip('Actions pour Alpha'));
    await tester.pumpAndSettle();
    expect(find.text('Descendre'), findsNothing);
    expect(find.text('Monter'), findsNothing);
  });

  testWidgets('une rafale de 20 notifications ne fait pas 20 lectures (LOW-3)', (tester) async {
    final h = _harness([homeGroup('a', name: 'Alpha')], delay: homeRefreshDebounce);
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    final before = h.home.loadCalls;
    final controller = h.container.read(homeProvider.notifier);
    for (var i = 0; i < 20; i++) {
      controller.scheduleRefresh();
    }
    await tester.pumpAndSettle(const Duration(milliseconds: 500));
    expect(h.home.loadCalls - before, 1);
  });

  testWidgets('double appui : ignoré, pas un faux succès, menu désactivé pendant l\'action (LOW-2)', (tester) async {
    final h = _harness([homeGroup('a', name: 'Alpha')]);
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    final controller = h.container.read(homeProvider.notifier);
    final group = h.container.read(homeProvider).items!.single;

    final gate = Completer<void>();
    h.home.loadGate = gate;
    final first = controller.pin(group);
    await tester.pump();
    expect(h.container.read(homeProvider).busyIds, {'a'});
    final second = await controller.pin(group);
    expect(second.ignored, isTrue);
    expect(second.succeeded, isFalse);
    h.home.loadGate = null;
    gate.complete();
    expect((await first).succeeded, isTrue);
    await tester.pumpAndSettle();
    expect(h.container.read(homeProvider).busyIds, isEmpty);
    expect(h.home.calls.where((c) => c.startsWith('pin:')), hasLength(1));
  });

  testWidgets('relecture en échec après une action : pas d\'annonce « épinglé en haut »', (tester) async {
    final h = _harness([homeGroup('a', name: 'Alpha')]);
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    final controller = h.container.read(homeProvider.notifier);
    final group = h.container.read(homeProvider).items!.single;
    // L'action réussit, mais la relecture suivante échoue.
    h.home.failLoadAfterAction = true;
    await controller.pin(group);
    await tester.pumpAndSettle();
    expect(h.announcer.messages.where((m) => m.contains('en haut')), isEmpty);
    expect(h.announcer.messages.last, contains("n'a pas pu être actualisée"));
  });
}
