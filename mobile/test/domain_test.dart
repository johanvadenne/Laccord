import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/notification_grouping.dart';
import 'package:laccord_mobile/domain/notification_link.dart';

import 'support/fakes.dart';

void main() {
  group('parseLienUrl', () {
    test('routes internes reconnues', () {
      expect(parseLienUrl('/sujets/abc123'), isA<SujetTarget>());
      expect((parseLienUrl('/sujets/abc123') as SujetTarget).sujetId, 'abc123');
      expect((parseLienUrl('/sujets/abc/compte-rendu') as SujetTarget).sujetId, 'abc');
      expect((parseLienUrl('/sujets/abc#argument-9') as SujetTarget).sujetId, 'abc');
      expect((parseLienUrl('/groupes/g-1/demandes') as GroupTarget).groupId, 'g-1');
    });

    test('repli sur le centre pour tout lien douteux', () {
      const dangerous = [
        'https://evil.example/sujets/a',
        'http://evil.example',
        '//evil.example/sujets/a',
        '/\\evil.example',
        'javascript:alert(1)',
        'mailto:x@y.fr',
        'sujets/abc',
        '/taches/t1',
        '/sujets',
        '/sujets/',
        '/sujets/../../etc',
        '/sujets/a%2Fb',
        '/sujets/a b',
        '/inconnu/x',
        '',
        '   ',
        '/sujets/\u0000abc',
      ];
      for (final link in dangerous) {
        expect(
          parseLienUrl(link),
          isA<NotificationCenterTarget>(),
          reason: 'lien ignoré attendu pour "$link"',
        );
      }
      expect(parseLienUrl(null), isA<NotificationCenterTarget>());
    });
  });

  group('groupNotificationsByDay (horloge injectée)', () {
    final now = DateTime(2026, 10, 15, 14, 30);

    test('regroupe par jour, libellés relatifs, du plus récent au plus ancien', () {
      final groups = groupNotificationsByDay([
        notif('a', createdAt: DateTime(2026, 10, 13, 9)),
        notif('b', createdAt: DateTime(2026, 10, 15, 8)),
        notif('c', createdAt: DateTime(2026, 10, 14, 22, 59)),
        notif('d', createdAt: DateTime(2026, 10, 15, 13)),
      ], now);
      expect(groups.map((g) => g.label), [
        "Aujourd'hui",
        'Hier',
        'mardi 13 octobre 2026',
      ]);
      expect(groups[0].notifications.map((n) => n.id), ['d', 'b']);
    });

    test('le libellé dépend uniquement de l\'horloge injectée', () {
      final input = [notif('a', createdAt: DateTime(2026, 10, 15, 9))];
      expect(groupNotificationsByDay(input, DateTime(2026, 10, 15, 23)).single.label, "Aujourd'hui");
      expect(groupNotificationsByDay(input, DateTime(2026, 10, 16, 1)).single.label, 'Hier');
      expect(groupNotificationsByDay(input, DateTime(2026, 10, 20)).single.label, 'jeudi 15 octobre 2026');
    });

    test('liste vide', () {
      expect(groupNotificationsByDay(const [], now), isEmpty);
    });

    test('premier du mois', () {
      expect(formatLongDate(DateTime(2026, 11, 1)), 'dimanche 1er novembre 2026');
    });
  });

  group('compteur de cloche', () {
    test('plafond 99+ à l\'affichage seulement', () {
      expect(unreadBadgeText(5), '5');
      expect(unreadBadgeText(99), '99');
      expect(unreadBadgeText(100), '99+');
      expect(unreadCountLabel(150), '150 notifications non lues');
    });

    test('libellés accessibles', () {
      expect(unreadCountLabel(null), 'Notifications');
      expect(unreadCountLabel(0), 'Notifications, aucune non lue');
      expect(unreadCountLabel(1), '1 notification non lue');
      expect(unreadCountLabel(3), '3 notifications non lues');
    });
  });
}
