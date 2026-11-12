import 'dart:async';
import 'dart:ui' show PlatformDispatcher, TextDirection;

import 'package:flutter/semantics.dart';

/// Annonce vocale discrète (région vivante polie) sans déplacer le focus.
abstract interface class Announcer {
  void announce(String message);
  void dispose();
}

/// Temporise les annonces : seule la dernière d'une rafale est dite, après
/// [delay]. Évite de saturer un lecteur d'écran quand le compteur bouge vite.
class DebouncedAnnouncer implements Announcer {
  DebouncedAnnouncer({
    this.delay = const Duration(milliseconds: 1200),
    void Function(String message)? sink,
  }) : _sink = sink ?? _platformSink;

  final Duration delay;
  final void Function(String message) _sink;
  Timer? _timer;
  bool _disposed = false;

  static void _platformSink(String message) {
    final view = PlatformDispatcher.instance.implicitView;
    if (view == null) return;
    unawaited(SemanticsService.sendAnnouncement(view, message, TextDirection.ltr));
  }

  @override
  void announce(String message) {
    if (_disposed) return;
    _timer?.cancel();
    _timer = Timer(delay, () {
      if (!_disposed) _sink(message);
    });
  }

  @override
  void dispose() {
    _disposed = true;
    _timer?.cancel();
    _timer = null;
  }
}
