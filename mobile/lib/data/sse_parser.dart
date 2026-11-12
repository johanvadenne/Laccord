/// Trame SSE complète.
class SseFrame {
  const SseFrame({required this.event, required this.data, this.id});

  final String event;
  final String data;
  final String? id;

  @override
  String toString() => 'SseFrame($event)';
}

/// Analyseur incrémental de `text/event-stream` (WHATWG) : accepte des
/// fragments de texte arbitraires (coupés au milieu d'une ligne, de `\r\n`),
/// ignore les commentaires (keep-alive `: ...`), concatène les lignes `data:`
/// multiples avec `\n`. Un tampon trop gros est abandonné (protection mémoire).
class SseParser {
  SseParser({this.maxBufferChars = 1 << 20});

  final int maxBufferChars;

  String _pending = '';
  bool _skipLeadingLf = false;
  bool _started = false;

  /// Vrai tant que le reste de la trame en cours doit être ignoré (jusqu'à
  /// la prochaine ligne vide).
  bool _discardFrame = false;

  /// Vrai tant que la fin de la ligne démesurée n'a pas été atteinte.
  bool _overflowLine = false;
  String _event = '';
  final List<String> _data = [];
  String? _id;
  int _dataChars = 0;

  /// Alimente l'analyseur et renvoie les trames complétées par ce fragment.
  List<SseFrame> feed(String chunk) {
    var text = chunk;
    if (!_started && text.isNotEmpty) {
      _started = true;
      if (text.startsWith('﻿')) text = text.substring(1);
    }
    final frames = <SseFrame>[];
    if (_overflowLine) {
      // Fin d'une ligne déjà abandonnée : on saute jusqu'à son terminateur.
      final eol = text.indexOf(RegExp('[\r\n]'));
      if (eol == -1) return frames;
      _overflowLine = false;
      final isCr = text.codeUnitAt(eol) == 0x0D;
      if (isCr && eol + 1 >= text.length) {
        _skipLeadingLf = true;
        text = '';
      } else if (isCr && text.codeUnitAt(eol + 1) == 0x0A) {
        text = text.substring(eol + 2);
      } else {
        text = text.substring(eol + 1);
      }
    }
    final buffer = _pending + text;
    _pending = '';
    var start = 0;
    var i = 0;
    while (i < buffer.length) {
      final c = buffer.codeUnitAt(i);
      if (_skipLeadingLf && i == start) {
        _skipLeadingLf = false;
        if (c == 0x0A) {
          i++;
          start = i;
          continue;
        }
      }
      if (c == 0x0A || c == 0x0D) {
        final frame = _line(buffer.substring(start, i));
        if (frame != null) frames.add(frame);
        if (c == 0x0D) {
          if (i + 1 < buffer.length) {
            if (buffer.codeUnitAt(i + 1) == 0x0A) i++;
          } else {
            _skipLeadingLf = true;
          }
        }
        i++;
        start = i;
      } else {
        i++;
      }
    }
    _pending = buffer.substring(start);
    if (_pending.length > maxBufferChars) {
      // Ligne démesurée : on l'abandonne, ainsi que toute la trame en cours
      // (jusqu'à la prochaine ligne vide), pour ne jamais livrer une trame
      // tronquée.
      _pending = '';
      _resetFrame();
      _discardFrame = true;
      _overflowLine = true;
    }
    return frames;
  }

  void _resetFrame() {
    _event = '';
    _data.clear();
    _id = null;
    _dataChars = 0;
  }

  SseFrame? _line(String line) {
    if (_discardFrame) {
      if (line.isEmpty) _discardFrame = false;
      return null;
    }
    if (line.isEmpty) {
      if (_data.isEmpty) {
        _resetFrame();
        return null;
      }
      final frame = SseFrame(
        event: _event.isEmpty ? 'message' : _event,
        data: _data.join('\n'),
        id: _id,
      );
      _resetFrame();
      return frame;
    }
    if (line.startsWith(':')) return null;
    final colon = line.indexOf(':');
    final String field;
    var value = '';
    if (colon == -1) {
      field = line;
    } else {
      field = line.substring(0, colon);
      value = line.substring(colon + 1);
      if (value.startsWith(' ')) value = value.substring(1);
    }
    switch (field) {
      case 'event':
        _event = value;
      case 'data':
        _dataChars += value.length;
        if (_dataChars > maxBufferChars) {
          _resetFrame();
          _discardFrame = true;
        } else {
          _data.add(value);
        }
      case 'id':
        if (!value.contains('\u0000')) _id = value;
    }
    return null;
  }
}
