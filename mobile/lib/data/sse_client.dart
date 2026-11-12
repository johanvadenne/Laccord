import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:http/http.dart' as http;

import '../domain/models.dart';
import '../domain/repositories.dart';
import 'api_client.dart';
import 'realtime_event_decoder.dart';
import 'sse_parser.dart';

/// Backoff exponentiel borné : base, 2×base, 4×base… plafonné à [max], avec
/// un jitter optionnel (réduction aléatoire d'au plus [jitter] du délai, pour
/// ne pas resynchroniser tous les clients après une panne du serveur).
class Backoff {
  const Backoff({
    this.base = const Duration(seconds: 1),
    this.max = const Duration(seconds: 30),
    this.jitter = 0.25,
  });

  final Duration base;
  final Duration max;

  /// Part maximale (0 à 1) retirée au délai nominal.
  final double jitter;

  Duration delayFor(int attempt, {Random? random}) {
    final factor = 1 << (attempt > 16 ? 16 : attempt);
    final micros = base.inMicroseconds * factor;
    final nominal = micros > max.inMicroseconds ? max : Duration(microseconds: micros);
    if (random == null || jitter <= 0) return nominal;
    final reduction = jitter.clamp(0.0, 1.0) * random.nextDouble();
    return Duration(microseconds: (nominal.inMicroseconds * (1 - reduction)).round());
  }
}

/// Connexion SSE avec reconnexion automatique.
///
/// - L'écoute du flux ouvre la connexion ; l'annulation de l'abonnement ferme
///   le client HTTP, annule l'attente de backoff et libère tout.
/// - Le serveur envoie un ping toutes les 25 s : sans aucune donnée pendant
///   [idleTimeout] (ou sans réponse à l'ouverture), la connexion est
///   considérée comme morte et refaite.
/// - Un 401 arrête la boucle et appelle [onUnauthorized] (pas de reconnexion
///   en boucle avec une session morte). Un 403, un 404 ou une redirection
///   (3xx, jamais suivie) sont définitifs : le flux se termine.
/// - Toute autre fin de flux (coupure, 5xx, erreur réseau) déclenche une
///   reconnexion après backoff ; le compteur d'essais ne repart à zéro
///   qu'après une connexion stable ([stableAfter]).
class SseClient {
  SseClient({
    required this.uri,
    required this.headers,
    required this.clientFactory,
    this.backoff = const Backoff(),
    this.onUnauthorized,
    this.idleTimeout = const Duration(seconds: 60),
    this.stableAfter = const Duration(seconds: 30),
    Random? random,
  }) : _random = random ?? Random();

  final Uri uri;
  final Future<Map<String, String>> Function() headers;
  final http.Client Function() clientFactory;
  final Backoff backoff;
  final void Function()? onUnauthorized;
  final Duration idleTimeout;
  final Duration stableAfter;
  final Random _random;

  Stream<SseFrame> frames() {
    late StreamController<SseFrame> controller;
    var closed = false;
    http.Client? current;
    Timer? timer;
    Completer<void>? waiting;
    void Function()? abortStream;

    Future<void> pause(Duration d) {
      final c = Completer<void>();
      waiting = c;
      timer = Timer(d, () {
        if (!c.isCompleted) c.complete();
      });
      return c.future;
    }

    Future<void> run() async {
      var attempt = 0;
      while (!closed) {
        final client = clientFactory();
        current = client;
        Timer? stableTimer;
        try {
          final request = http.Request('GET', uri)
            ..followRedirects = false
            ..headers.addAll(await headers())
            ..headers['accept'] = 'text/event-stream'
            ..headers['cache-control'] = 'no-cache';
          final response = await client.send(request).timeout(idleTimeout);
          if (closed) break;
          final status = response.statusCode;
          if (status == 401) {
            onUnauthorized?.call();
            break;
          }
          if (status == 403 || status == 404 || (status >= 300 && status < 400)) {
            break;
          }
          if (status == 200) {
            stableTimer = Timer(stableAfter, () => attempt = 0);
            final parser = SseParser();
            final ended = Completer<void>();
            // Chien de garde : le serveur envoie un ping toutes les 25 s, un
            // silence plus long que [idleTimeout] signe un flux mort.
            Timer? idle;
            void armIdle() {
              idle?.cancel();
              idle = Timer(idleTimeout, () {
                if (!ended.isCompleted) ended.complete();
              });
            }

            armIdle();
            final subscription = response.stream.transform(utf8.decoder).listen(
              (chunk) {
                if (closed) return;
                armIdle();
                for (final frame in parser.feed(chunk)) {
                  if (!controller.isClosed) controller.add(frame);
                }
              },
              // Réponse tronquée : on reconnecte.
              onError: (Object _) {
                if (!ended.isCompleted) ended.complete();
              },
              onDone: () {
                if (!ended.isCompleted) ended.complete();
              },
              cancelOnError: true,
            );
            abortStream = () {
              idle?.cancel();
              unawaited(subscription.cancel());
              if (!ended.isCompleted) ended.complete();
            };
            await ended.future;
            idle?.cancel();
            abortStream = null;
            unawaited(subscription.cancel());
          }
        } on Exception {
          // Réseau coupé, délai dépassé, réponse tronquée… : on reconnecte.
        } finally {
          stableTimer?.cancel();
          // Déjà fermé par l'annulation si `current` a été remis à zéro.
          if (identical(current, client)) {
            current = null;
            client.close();
          }
        }
        if (closed) break;
        await pause(backoff.delayFor(attempt, random: _random));
        attempt++;
      }
      if (!controller.isClosed) await controller.close();
    }

    controller = StreamController<SseFrame>(
      onListen: () => unawaited(run()),
      onCancel: () {
        closed = true;
        timer?.cancel();
        if (waiting != null && !waiting!.isCompleted) waiting!.complete();
        abortStream?.call();
        final active = current;
        current = null;
        active?.close();
      },
    );
    return controller.stream;
  }
}

/// Dépôt temps réel branché sur `GET /evenements/flux`.
class SseRealtimeRepository implements RealtimeRepository {
  SseRealtimeRepository({
    required this.api,
    required this.clientFactory,
    this.backoff = const Backoff(),
  });

  final ApiClient api;
  final http.Client Function() clientFactory;
  final Backoff backoff;

  @override
  Stream<RealtimeEvent> events() {
    if (api.isInsecure) return const Stream<RealtimeEvent>.empty();
    // Cookie réellement envoyé à la dernière ouverture : un 401 tardif d'une
    // ancienne session ne doit pas déconnecter la nouvelle.
    String? sentCookie;
    final client = SseClient(
      uri: api.uri('/evenements/flux'),
      headers: () async {
        final headers = await api.authHeaders();
        sentCookie = headers['cookie'];
        return headers;
      },
      clientFactory: clientFactory,
      backoff: backoff,
      onUnauthorized: () => unawaited(api.notifyUnauthorized(sentCookie)),
    );
    return client
        .frames()
        .map(decodeRealtimeFrame)
        .where((e) => e != null)
        .cast<RealtimeEvent>();
  }
}
