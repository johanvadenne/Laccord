import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/data/realtime_event_decoder.dart';
import 'package:laccord_mobile/data/sse_parser.dart';
import 'package:laccord_mobile/domain/models.dart';

void main() {
  test("l'événement `home` (action attendue apparue ou disparue) est décodé", () {
    final event = decodeRealtimeFrame(
      const SseFrame(event: 'home', data: '{"groupId":"g1"}'),
    );
    expect(event, isA<HomeChangedEvent>());
    expect((event as HomeChangedEvent).groupId, 'g1');
  });

  test('`home` : charge utile invalide ignorée sans lever d\'exception', () {
    for (final data in ['', '{pas du json', '[]', '{"groupId":3}', '{}']) {
      expect(
        decodeRealtimeFrame(SseFrame(event: 'home', data: data)),
        isNull,
        reason: data,
      );
    }
  });

  test('les autres événements sont inchangés', () {
    expect(decodeRealtimeFrame(const SseFrame(event: 'ready', data: '{}')), isA<ReadyEvent>());
    expect(decodeRealtimeFrame(const SseFrame(event: 'ping', data: '{}')), isNull);
    expect(
      decodeRealtimeFrame(
        const SseFrame(
          event: 'notification',
          data: '{"groupId":"g","sujetId":null,"unreadCount":4}',
        ),
      ),
      isA<UnreadCountEvent>(),
    );
  });
}
