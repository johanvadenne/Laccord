import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/failure.dart';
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

TestHarness _harness(List<AppNotification> items) {
  final h = TestHarness(
    storage: signedInStorage(),
    notifications: FakeNotificationRepository(items),
  );
  h.groups.groups = const [_group];
  h.groups.sujetById = {'s1': sujet()};
  return h;
}

final _today = DateTime(2026, 10, 15, 9, 5);
final _yesterday = DateTime(2026, 10, 14, 18);

Future<void> _openCenter(WidgetTester tester) async {
  await tester.tap(find.bySemanticsLabel(RegExp('notification')).first);
  await tester.pumpAndSettle();
}

void main() {
  group('cloche', () {
    testWidgets('compteur initial et libellé accessible', (tester) async {
      final h = _harness([
        notif('a', createdAt: _today),
        notif('b', createdAt: _today),
        notif('c', createdAt: _yesterday, luAt: _today),
      ]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel('2 notifications non lues'), findsOneWidget);
      expect(find.text('2'), findsOneWidget);
    });

    testWidgets('compteur mis à jour en direct par un flux simulé, annonce temporisée', (tester) async {
      final h = _harness([notif('a', createdAt: _today)]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel('1 notification non lue'), findsOneWidget);
      expect(h.realtime.listenCount, 1);

      h.realtime.push(2);
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel('2 notifications non lues'), findsOneWidget);
      h.realtime.push(5);
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel('5 notifications non lues'), findsOneWidget);
      expect(find.text('5'), findsOneWidget);
      expect(h.announcer.messages, ['2 notifications non lues', '5 notifications non lues']);
    });

    testWidgets('plafond 99+ à l\'affichage, libellé avec la valeur réelle', (tester) async {
      final h = _harness([notif('a', createdAt: _today)]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      h.realtime.push(150);
      await tester.pumpAndSettle();
      expect(find.text('99+'), findsOneWidget);
      expect(find.bySemanticsLabel('150 notifications non lues'), findsOneWidget);
    });

    testWidgets('flux fermé quand on quitte l\'accueil et la session', (tester) async {
      final h = _harness([notif('a', createdAt: _today)]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      expect(h.realtime.hasListener, isTrue);
      await h.container.read(sessionProvider.notifier).logout();
      await tester.pumpAndSettle();
      expect(h.realtime.hasListener, isFalse);
      expect(h.realtime.cancelCount, h.realtime.listenCount);
    });

    testWidgets('cible tactile >= 48 dp', (tester) async {
      final h = _harness([notif('a', createdAt: _today)]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      final size = tester.getSize(find.bySemanticsLabel('1 notification non lue'));
      expect(size.width, greaterThanOrEqualTo(48));
      expect(size.height, greaterThanOrEqualTo(48));
    });
  });

  group('centre de notifications', () {
    testWidgets('groupé par jour, non lue = pastille + texte', (tester) async {
      final h = _harness([
        notif('a', createdAt: _today, titre: 'Réponse à votre argument'),
        notif('b', createdAt: _yesterday, luAt: _today, titre: 'Vote final ouvert'),
      ]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await _openCenter(tester);

      expect(find.text("Aujourd'hui"), findsOneWidget);
      expect(find.text('Hier'), findsOneWidget);
      expect(find.text('Non lue'), findsOneWidget);
      expect(find.text('Lue'), findsOneWidget);
      expect(find.byIcon(Icons.circle), findsOneWidget);
      expect(find.byIcon(Icons.circle_outlined), findsOneWidget);
    });

    testWidgets('ouvrir : marque lue, décrémente la cloche, navigue vers le sujet', (tester) async {
      final h = _harness([notif('a', createdAt: _today, lienUrl: '/sujets/s1')]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await _openCenter(tester);

      await tester.tap(find.text('Nouvelle réponse à votre argument'));
      await tester.pumpAndSettle();

      expect(h.notifications.items.single.isUnread, isFalse);
      expect(h.container.read(unreadCountProvider), 0);
      expect(find.text('Remplacer les bancs de la place'), findsOneWidget);
    });

    testWidgets('lienUrl externe ignoré : on reste sur le centre', (tester) async {
      final h = _harness([
        notif('a', createdAt: _today, lienUrl: 'https://evil.example/sujets/s1'),
      ]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await _openCenter(tester);
      await tester.tap(find.text('Nouvelle réponse à votre argument'));
      await tester.pumpAndSettle();
      expect(find.text('Notifications'), findsOneWidget);
      expect(find.text('Remplacer les bancs de la place'), findsNothing);
      expect(h.notifications.items.single.isUnread, isFalse);
    });

    testWidgets('notification d\'autrui (403) : message clair, liste rechargée sans résidu', (tester) async {
      final h = _harness([
        notif('a', createdAt: _today, titre: 'Secret d\'un autre'),
        notif('b', createdAt: _today, titre: 'Mienne'),
      ]);
      addTearDown(h.dispose);
      h.notifications.forbiddenIds = {'a'};
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await _openCenter(tester);
      await tester.tap(find.text("Secret d'un autre"));
      await tester.pumpAndSettle();
      expect(find.text("Cette notification n'est plus disponible."), findsOneWidget);
      expect(find.text("Secret d'un autre"), findsNothing);
      expect(find.text('Mienne'), findsOneWidget);
    });

    testWidgets('échec réseau du marquage : on navigue quand même, puis message affiché',
        (tester) async {
      final h = _harness([notif('a', createdAt: _today, lienUrl: '/sujets/s1')]);
      addTearDown(h.dispose);
      h.notifications.markFailure = const NetworkFailure();
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await _openCenter(tester);

      await tester.tap(find.text('Nouvelle réponse à votre argument'));
      await tester.pumpAndSettle();

      expect(find.text('Remplacer les bancs de la place'), findsOneWidget);
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
    });

    testWidgets('erreur serveur du marquage : navigation aussi', (tester) async {
      final h = _harness([notif('a', createdAt: _today, lienUrl: '/sujets/s1')]);
      addTearDown(h.dispose);
      h.notifications.markFailure = const ServerFailure();
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await _openCenter(tester);
      await tester.tap(find.text('Nouvelle réponse à votre argument'));
      await tester.pumpAndSettle();
      expect(find.text('Remplacer les bancs de la place'), findsOneWidget);
    });

    testWidgets('Tout lire : confirmation, annonce, compteur à zéro', (tester) async {
      final h = _harness([
        notif('a', createdAt: _today),
        notif('b', createdAt: _yesterday),
      ]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await _openCenter(tester);

      await tester.tap(find.text('Tout lire'));
      await tester.pumpAndSettle();
      // Annuler ne change rien.
      await tester.tap(find.text('Annuler'));
      await tester.pumpAndSettle();
      expect(h.notifications.items.every((n) => n.isUnread), isTrue);

      await tester.tap(find.text('Tout lire'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Tout lire'));
      await tester.pumpAndSettle();

      expect(h.notifications.items.every((n) => !n.isUnread), isTrue);
      expect(h.container.read(unreadCountProvider), 0);
      expect(find.text('Non lue'), findsNothing);
      expect(h.announcer.messages, ['2 notifications marquées comme lues.']);
    });

    testWidgets('état vide', (tester) async {
      final h = _harness([]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      h.container.read(routerProvider).go('/notifications');
      await tester.pumpAndSettle();
      expect(find.text('Rien de nouveau'), findsOneWidget);
    });

    testWidgets('erreur réseau : message et réessayer', (tester) async {
      final h = _harness([notif('a', createdAt: _today)]);
      addTearDown(h.dispose);
      h.notifications.listFailure = const NetworkFailure();
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      h.container.read(routerProvider).go('/notifications');
      await tester.pumpAndSettle();
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      h.notifications.listFailure = null;
      await tester.tap(find.text('Réessayer'));
      await tester.pumpAndSettle();
      expect(find.text('Nouvelle réponse à votre argument'), findsOneWidget);
    });

    testWidgets('nouvelle notification poussée : liste rafraîchie', (tester) async {
      final h = _harness([notif('a', createdAt: _today)]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await _openCenter(tester);
      h.notifications.items = [
        notif('z', createdAt: _today.add(const Duration(hours: 1)), titre: 'Toute fraîche'),
        ...h.notifications.items,
      ];
      h.realtime.push(2);
      await tester.pumpAndSettle();
      expect(find.text('Toute fraîche'), findsOneWidget);
    });

    testWidgets('réouverture du centre : la liste périmée est rechargée', (tester) async {
      final h = _harness([notif('a', createdAt: _today, titre: 'Première')]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await _openCenter(tester);
      expect(find.text('Première'), findsOneWidget);

      h.container.read(routerProvider).pop();
      await tester.pumpAndSettle();
      // Pendant que le centre est fermé, une notification arrive.
      h.notifications.items = [
        notif('b', createdAt: _today, titre: 'Arrivée entre-temps'),
        ...h.notifications.items,
      ];

      await _openCenter(tester);
      expect(find.text('Arrivée entre-temps'), findsOneWidget);
      expect(find.text('Première'), findsOneWidget);
    });

    testWidgets('réouverture : la liste précédente reste affichée pendant le rechargement', (tester) async {
      final h = _harness([notif('a', createdAt: _today, titre: 'Première')]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app());
      await tester.pumpAndSettle();
      await _openCenter(tester);
      h.container.read(routerProvider).pop();
      await tester.pumpAndSettle();
      final before = h.notifications.listCalls;
      await _openCenter(tester);
      expect(h.notifications.listCalls, greaterThan(before));
      expect(find.byType(CircularProgressIndicator), findsNothing);
    });

    testWidgets('lisible à 200 % sans débordement', (tester) async {
      tester.view.physicalSize = const Size(360 * 3, 640 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final h = _harness([
        notif(
          'a',
          createdAt: _today,
          titre: 'Une notification au titre assez long pour passer à la ligne',
          groupedCount: 12,
          important: true,
        ),
        notif('b', createdAt: _yesterday, luAt: _today),
      ]);
      addTearDown(h.dispose);
      await tester.pumpWidget(h.app(textScale: 2));
      await tester.pumpAndSettle();
      h.container.read(routerProvider).go('/notifications');
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Non lue'), findsOneWidget);
    });
  });
}
