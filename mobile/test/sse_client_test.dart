import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laccord_mobile/data/sse_client.dart';

final _uri = Uri.parse('http://api.test/evenements/flux');

class _FixedRandom implements Random {
  _FixedRandom(this.value);

  final double value;

  @override
  bool nextBool() => false;

  @override
  double nextDouble() => value;

  @override
  int nextInt(int max) => 0;
}

class _CountingClient extends http.BaseClient {
  _CountingClient(this._inner, this._onClose);

  final http.Client _inner;
  final void Function() _onClose;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) => _inner.send(request);

  @override
  void close() {
    _onClose();
    _inner.close();
  }
}

/// Serveur simulé : chaque connexion obtient son propre flux, pilotable.
class _Server {
  final List<StreamController<List<int>>> streams = [];
  final List<http.BaseRequest> requests = [];
  final List<Duration> openedAt = [];
  int closedClients = 0;
  int status = 200;
  int failNext = 0;
  late FakeAsync async;

  http.Client Function() get factory => () => _CountingClient(
        MockClient.streaming((req, _) async {
          requests.add(req);
          openedAt.add(async.elapsed);
          if (failNext > 0) {
            failNext--;
            throw http.ClientException('réseau coupé');
          }
          final c = StreamController<List<int>>();
          streams.add(c);
          return http.StreamedResponse(c.stream, status);
        }),
        () => closedClients++,
      );

  int get connections => requests.length;

  void send(int index, String text) => streams[index].add(utf8.encode(text));
}

SseClient _client(
  _Server server, {
  Backoff backoff = const Backoff(jitter: 0),
  Random? random,
  void Function()? onUnauthorized,
}) =>
    SseClient(
      uri: _uri,
      headers: () async => {'cookie': 'laccord_session=x'},
      clientFactory: server.factory,
      backoff: backoff,
      random: random,
      onUnauthorized: onUnauthorized,
    );

void _run(String name, void Function(FakeAsync async, _Server server) body) {
  test(name, () {
    fakeAsync((async) {
      final server = _Server()..async = async;
      body(async, server);
    });
  });
}

List<int> _gaps(_Server server) => [
      for (var i = 1; i < server.openedAt.length; i++)
        (server.openedAt[i] - server.openedAt[i - 1]).inSeconds,
    ];

void main() {
  _run('transmet les trames, ignore le keep-alive, ouvre avec le cookie', (async, server) {
    final frames = <String>[];
    final sub = _client(server).frames().listen((f) => frames.add('${f.event}:${f.data}'));
    async.flushMicrotasks();
    server.send(0, ': keep-alive\n\nevent: ready\ndata: {}\n\nevent: noti');
    server.send(0, 'fication\ndata: {"unreadCount":2}\n\n');
    async.flushMicrotasks();
    expect(frames, ['ready:{}', 'notification:{"unreadCount":2}']);
    expect(server.requests.single.headers['accept'], 'text/event-stream');
    expect(server.requests.single.headers['cookie'], 'laccord_session=x');
    expect((server.requests.single as http.Request).followRedirects, isFalse);
    sub.cancel();
    async.flushMicrotasks();
  });

  _run('reconnexion automatique après coupure et après erreur réseau', (async, server) {
    final frames = <String>[];
    final sub = _client(server).frames().listen((f) => frames.add(f.data));
    async.flushMicrotasks();
    server.send(0, 'data: un\n\n');
    async.flushMicrotasks();
    server.failNext = 1; // la 2e connexion échoue, la 3e réussit
    server.streams[0].close();
    async.elapse(const Duration(seconds: 1)); // backoff 1 s puis échec
    async.elapse(const Duration(seconds: 2)); // backoff 2 s puis succès
    expect(server.requests.length, 3);
    server.send(1, 'data: deux\n\n');
    async.flushMicrotasks();
    expect(frames, ['un', 'deux']);
    sub.cancel();
    async.flushMicrotasks();
  });

  _run('annulation : plus aucune reconnexion et client fermé', (async, server) {
    server.status = 503;
    final sub = _client(server).frames().listen((_) {});
    async.elapse(const Duration(seconds: 10));
    final atCancel = server.connections;
    expect(atCancel, greaterThan(1));
    sub.cancel();
    async.flushMicrotasks();
    async.elapse(const Duration(minutes: 5));
    expect(server.connections, atCancel);
    expect(server.closedClients, atCancel);
  });

  _run('annulation en plein flux actif : abonnement coupé, client fermé, aucune trame ensuite',
      (async, server) {
    final frames = <String>[];
    final sub = _client(server).frames().listen((f) => frames.add(f.data));
    async.flushMicrotasks();
    server.send(0, 'data: a\n\n');
    async.flushMicrotasks();
    expect(server.streams[0].hasListener, isTrue);

    sub.cancel();
    async.flushMicrotasks();
    expect(server.streams[0].hasListener, isFalse);
    expect(server.closedClients, 1);

    async.elapse(const Duration(minutes: 5));
    expect(frames, ['a']);
    expect(server.connections, 1);
  });

  _run('401 : arrêt sans boucle et rappel de déconnexion', (async, server) {
    server.status = 401;
    var unauthorized = 0;
    var done = false;
    _client(server, onUnauthorized: () => unauthorized++)
        .frames()
        .listen((_) {}, onDone: () => done = true);
    async.elapse(const Duration(minutes: 2));
    expect(server.connections, 1);
    expect(unauthorized, 1);
    expect(done, isTrue);
  });

  for (final status in [403, 404, 302, 301]) {
    _run('$status : arrêt définitif, pas de reconnexion en boucle', (async, server) {
      server.status = status;
      var unauthorized = 0;
      var done = false;
      _client(server, onUnauthorized: () => unauthorized++)
          .frames()
          .listen((_) {}, onDone: () => done = true);
      async.elapse(const Duration(minutes: 10));
      expect(server.connections, 1);
      expect(unauthorized, 0);
      expect(done, isTrue);
      expect(server.closedClients, 1);
    });
  }

  _run('5xx : reconnexion avec backoff croissant', (async, server) {
    server.status = 503;
    _client(server).frames().listen((_) {});
    async.elapse(const Duration(seconds: 40));
    expect(_gaps(server).take(4), [1, 2, 4, 8]);
  });

  group('flux muet', () {
    _run('aucune donnée pendant 60 s : coupure détectée, ancien flux fermé, reconnexion',
        (async, server) {
      final sub = _client(server).frames().listen((_) {});
      async.flushMicrotasks();
      expect(server.connections, 1);
      async.elapse(const Duration(seconds: 59));
      expect(server.connections, 1);
      async.elapse(const Duration(seconds: 2)); // 61 s : délai dépassé
      expect(server.streams[0].hasListener, isFalse);
      expect(server.closedClients, 1);
      async.elapse(const Duration(seconds: 2)); // backoff
      expect(server.connections, 2);
      sub.cancel();
      async.flushMicrotasks();
    });

    _run('les pings toutes les 25 s maintiennent la connexion', (async, server) {
      final sub = _client(server).frames().listen((_) {});
      async.flushMicrotasks();
      for (var i = 0; i < 24; i++) {
        async.elapse(const Duration(seconds: 25));
        server.send(0, ': ping\n\n');
        async.flushMicrotasks();
      }
      expect(server.connections, 1);
      sub.cancel();
      async.flushMicrotasks();
    });

    _run('le serveur ne répond jamais aux en-têtes : abandon puis reconnexion', (async, server) {
      var calls = 0;
      final client = SseClient(
        uri: _uri,
        headers: () async => const {},
        clientFactory: () => MockClient.streaming((req, _) {
          calls++;
          return Completer<http.StreamedResponse>().future;
        }),
        backoff: const Backoff(jitter: 0),
      );
      final sub = client.frames().listen((_) {});
      async.elapse(const Duration(seconds: 65));
      async.elapse(const Duration(seconds: 2));
      expect(calls, 2);
      sub.cancel();
      async.flushMicrotasks();
    });
  });

  group('backoff', () {
    _run('coupure juste après ready : le délai continue de croître', (async, server) {
      _client(server).frames().listen((_) {});
      async.flushMicrotasks();
      for (var i = 0; i < 5; i++) {
        final last = server.streams.length - 1;
        server.send(last, 'event: ready\ndata: {}\n\n');
        async.flushMicrotasks();
        server.streams[last].close();
        async.elapse(Duration(seconds: 1 << i, milliseconds: 100));
      }
      expect(_gaps(server).take(4), [1, 2, 4, 8]);
    });

    _run('connexion stable (>= 30 s) : le délai repart de 1 s', (async, server) {
      _client(server).frames().listen((_) {});
      async.flushMicrotasks();
      // Deux coupures rapides font monter le délai (1 s puis 2 s).
      server.streams[0].close();
      async.elapse(const Duration(seconds: 1, milliseconds: 50));
      server.streams[1].close();
      async.elapse(const Duration(seconds: 2, milliseconds: 50));
      expect(server.connections, 3);
      // La 3e connexion tient 31 s avec des pings, puis est coupée.
      async.elapse(const Duration(seconds: 20));
      server.send(2, ': ping\n\n');
      async.elapse(const Duration(seconds: 11));
      final cutAt = async.elapsed;
      server.streams[2].close();
      async.elapse(const Duration(seconds: 1, milliseconds: 50));
      expect(server.connections, 4);
      expect((server.openedAt[3] - cutAt).inMilliseconds, lessThanOrEqualTo(1000));
    });

    test('jitter : réduit le délai sans jamais dépasser le plafond', () {
      const backoff = Backoff(
        base: Duration(seconds: 1),
        max: Duration(seconds: 30),
        jitter: 0.5,
      );
      expect(backoff.delayFor(2, random: _FixedRandom(0)), const Duration(seconds: 4));
      expect(backoff.delayFor(2, random: _FixedRandom(1)), const Duration(seconds: 2));
      expect(backoff.delayFor(2, random: _FixedRandom(0.5)), const Duration(seconds: 3));
      expect(backoff.delayFor(40, random: _FixedRandom(0)), const Duration(seconds: 30));
    });

    _run('le client applique le jitter à ses attentes', (async, server) {
      server.status = 503;
      SseClient(
        uri: _uri,
        headers: () async => const {},
        clientFactory: server.factory,
        backoff: const Backoff(jitter: 0.5),
        random: _FixedRandom(1),
      ).frames().listen((_) {});
      async.elapse(const Duration(milliseconds: 600));
      // 1 s avec jitter maximal -> 0,5 s : la 2e connexion a eu lieu avant 1 s.
      expect(server.connections, 2);
    });

    test('exponentiel et borné', () {
      const b = Backoff(base: Duration(seconds: 1), max: Duration(seconds: 30));
      expect(b.delayFor(0), const Duration(seconds: 1));
      expect(b.delayFor(1), const Duration(seconds: 2));
      expect(b.delayFor(4), const Duration(seconds: 16));
      expect(b.delayFor(5), const Duration(seconds: 30));
      expect(b.delayFor(500), const Duration(seconds: 30));
    });
  });
}
