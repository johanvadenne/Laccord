import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/data/realtime_event_decoder.dart';
import 'package:laccord_mobile/data/sse_parser.dart';
import 'package:laccord_mobile/domain/models.dart';

void main() {
  group('SseParser', () {
    test('parse une trame complète', () {
      final frames = SseParser().feed('event: ready\ndata: {}\n\n');
      expect(frames, hasLength(1));
      expect(frames.single.event, 'ready');
      expect(frames.single.data, '{}');
    });

    test('reconstitue une trame fragmentée en plein milieu de ligne', () {
      final parser = SseParser();
      expect(parser.feed('event: notif'), isEmpty);
      expect(parser.feed('ication\ndata: {"unread'), isEmpty);
      expect(parser.feed('Count":3}\n'), isEmpty);
      final frames = parser.feed('\n');
      expect(frames.single.event, 'notification');
      expect(frames.single.data, '{"unreadCount":3}');
    });

    test('gère \\r\\n coupé entre deux fragments', () {
      final parser = SseParser();
      expect(parser.feed('data: a\r'), isEmpty);
      expect(parser.feed('\ndata: b\r\n\r'), hasLength(1));
      expect(parser.feed('\n'), isEmpty);
    });

    test('concatène les lignes data multiples avec un saut de ligne', () {
      final frames = SseParser().feed('data: ligne1\ndata: ligne2\n\n');
      expect(frames.single.data, 'ligne1\nligne2');
      expect(frames.single.event, 'message');
    });

    test('ignore les commentaires de keep-alive', () {
      final frames = SseParser().feed(': keep-alive\n\n: encore\nevent: ping\ndata: {}\n\n');
      expect(frames, hasLength(1));
      expect(frames.single.event, 'ping');
    });

    test('plusieurs trames dans un même fragment', () {
      final frames = SseParser().feed('event: a\ndata: 1\n\nevent: b\ndata: 2\n\n');
      expect(frames.map((f) => f.event), ['a', 'b']);
    });

    test('pas de trame si aucune ligne data', () {
      expect(SseParser().feed('event: x\n\n'), isEmpty);
    });

    test('ignore le BOM initial et les champs inconnus', () {
      final frames = SseParser().feed('﻿retry: 3000\nfoo: bar\ndata: ok\n\n');
      expect(frames.single.data, 'ok');
    });

    test('abandonne toute la trame démesurée jusqu\'à la ligne vide', () {
      final parser = SseParser(maxBufferChars: 100);
      expect(parser.feed('event: notification\ndata: ${'x' * 500}'), isEmpty);
      // Fin de la ligne trop longue, lignes suivantes de la même trame : rien.
      expect(parser.feed('yyy\ndata: reste\n\n'), isEmpty);
      // La trame suivante est lue normalement.
      final frames = parser.feed('data: ok\n\n');
      expect(frames.single.data, 'ok');
      expect(frames.single.event, 'message');
    });

    test('trame dont les data cumulées dépassent le plafond : abandonnée entière', () {
      final parser = SseParser(maxBufferChars: 20);
      final frames = parser.feed(
        'data: ${'a' * 15}\ndata: ${'b' * 15}\ndata: fin\n\ndata: ok\n\n',
      );
      expect(frames.map((f) => f.data), ['ok']);
    });

    test('plafond dépassé, ligne sans fin répartie sur plusieurs fragments', () {
      final parser = SseParser(maxBufferChars: 10);
      expect(parser.feed('data: ${'x' * 30}'), isEmpty);
      expect(parser.feed('x' * 30), isEmpty);
      expect(parser.feed('\r'), isEmpty);
      expect(parser.feed('\ndata: perdu\r\n\r\ndata: ok\n\n').map((f) => f.data), ['ok']);
    });
  });

  group('decodeRealtimeFrame', () {
    SseFrame frame(String event, String data) => SseFrame(event: event, data: data);

    test('notification valide', () {
      final e = decodeRealtimeFrame(
        frame('notification', '{"groupId":"g1","sujetId":null,"unreadCount":4}'),
      );
      expect(e, isA<UnreadCountEvent>());
      expect((e! as UnreadCountEvent).unreadCount, 4);
      expect((e as UnreadCountEvent).groupId, 'g1');
    });

    test('JSON invalide ignoré sans exception', () {
      expect(decodeRealtimeFrame(frame('notification', '{pas du json')), isNull);
    });

    test('payload hors contrat ignoré', () {
      expect(decodeRealtimeFrame(frame('notification', '{"unreadCount":"3"}')), isNull);
      expect(decodeRealtimeFrame(frame('notification', '{"unreadCount":-1}')), isNull);
      expect(decodeRealtimeFrame(frame('notification', '[1,2]')), isNull);
      expect(
        decodeRealtimeFrame(frame('notification', '{"unreadCount":1,"groupId":5}')),
        isNull,
      );
    });

    test('ready devient un ReadyEvent, quelle que soit sa charge', () {
      expect(decodeRealtimeFrame(frame('ready', '{}')), isA<ReadyEvent>());
      expect(decodeRealtimeFrame(frame('ready', 'pas du json')), isA<ReadyEvent>());
    });

    test('ping et événements inconnus ignorés', () {
      expect(decodeRealtimeFrame(frame('ping', '{}')), isNull);
      expect(decodeRealtimeFrame(frame('autre', '{"unreadCount":1}')), isNull);
    });
  });
}
