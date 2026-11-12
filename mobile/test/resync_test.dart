import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/providers.dart';
import 'package:laccord_mobile/presentation/router.dart';

import 'support/fakes.dart';

const _group = Group(
  id: 'g1',
  name: 'Les Voisins du Clos',
  type: 'ASSOCIATION',
  role: 'MEMBRE',
  status: 'ACTIF',
);

final _today = DateTime(2026, 10, 15, 9, 5);

TestHarness _harness(List<AppNotification> items) {
  final h = TestHarness(
    storage: signedInStorage(),
    notifications: FakeNotificationRepository(items),
  );
  h.groups.groups = const [_group];
  return h;
}

void main() {
  group('resynchronisation de la cloche (M1)', () {
    testWidgets('premier ready : compteur relu par REST', (tester) async {
      final h = _harness([notif('a', createdAt: _today)]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      final unreadBefore = h.notifications.unreadCalls;

      h.realtime.pushReady();
      await tester.pumpAndSettle();

      expect(h.notifications.unreadCalls, unreadBefore + 1);
    });

    testWidgets('ready avec le centre ouvert : la liste est relue aussi', (tester) async {
      final h = _harness([notif('a', createdAt: _today, titre: 'Ancienne')]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      h.container.read(routerProvider).go('/notifications');
      await tester.pumpAndSettle();
      final listBefore = h.notifications.listCalls;
      h.notifications.items = [
        notif('b', createdAt: _today, titre: 'Manquée pendant la coupure'),
        ...h.notifications.items,
      ];

      h.realtime.pushReady();
      await tester.pumpAndSettle();

      expect(h.notifications.listCalls, greaterThan(listBefore));
      expect(find.text('Manquée pendant la coupure'), findsOneWidget);
    });

    testWidgets('reconnexion après coupure : les notifications manquées sont rattrapées',
        (tester) async {
      final h = _harness([notif('a', createdAt: _today)]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      h.realtime.pushReady();
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel('1 notification non lue'), findsOneWidget);

      // Pendant la coupure, deux notifications arrivent côté serveur.
      h.notifications.items = [
        notif('b', createdAt: _today),
        notif('c', createdAt: _today),
        ...h.notifications.items,
      ];
      h.realtime.pushReady(); // le serveur renvoie ready à la reconnexion
      await tester.pumpAndSettle();

      expect(find.bySemanticsLabel('3 notifications non lues'), findsOneWidget);
      expect(h.container.read(unreadCountProvider), 3);
    });

    testWidgets('retour au premier plan : compteur et liste relus', (tester) async {
      final h = _harness([notif('a', createdAt: _today)]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel('1 notification non lue'), findsOneWidget);
      h.container.read(routerProvider).go('/notifications');
      await tester.pumpAndSettle();
      final unreadBefore = h.notifications.unreadCalls;
      final listBefore = h.notifications.listCalls;

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      h.notifications.items = [notif('b', createdAt: _today), ...h.notifications.items];
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();

      expect(h.notifications.unreadCalls, unreadBefore + 1);
      expect(h.notifications.listCalls, greaterThan(listBefore));
      expect(h.container.read(unreadCountProvider), 2);
    });

    testWidgets('retour au premier plan sans session : aucun appel', (tester) async {
      final h = TestHarness(notifications: FakeNotificationRepository([]));
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(h.notifications.unreadCalls, 0);
      expect(h.notifications.listCalls, 0);
    });
  });
}
