/// Champs de saisie du débat : libellé « (obligatoire) / (facultatif) »,
/// compteur de caractères annoncé avec modération, exemple dans le champ,
/// erreur de champ lisible.
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../domain/debate_rules.dart';

class DebateTextField extends StatelessWidget {
  const DebateTextField({
    super.key,
    required this.controller,
    required this.label,
    required this.max,
    this.focusNode,
    this.required = true,
    this.hint,
    this.minLines = 1,
    this.maxLines = 1,
    this.errorText,
    this.onChanged,
    this.textInputAction,
    this.private = false,
  });

  final TextEditingController controller;
  final FocusNode? focusNode;
  final String label;
  final int max;
  final bool required;

  /// Exemple affiché dans le champ (« Par exemple : Ça protège les abeilles »).
  final String? hint;
  final int minLines;
  final int maxLines;
  final String? errorText;
  final ValueChanged<String>? onChanged;
  final TextInputAction? textInputAction;

  /// Champ sensible (commentaire d'un vote secret) : ni suggestions, ni
  /// correction automatique, ni apprentissage du clavier sur ce texte.
  final bool private;

  @override
  Widget build(BuildContext context) {
    final suffix = required ? ' (obligatoire)' : ' (facultatif)';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: TextField(
        controller: controller,
        focusNode: focusNode,
        inputFormatters: [Utf16LengthLimiter(max)],
        minLines: minLines,
        maxLines: maxLines,
        onChanged: onChanged,
        textInputAction: textInputAction,
        keyboardType: maxLines > 1 ? TextInputType.multiline : TextInputType.text,
        textCapitalization: TextCapitalization.sentences,
        enableSuggestions: !private,
        autocorrect: !private,
        enableIMEPersonalizedLearning: !private,
        decoration: InputDecoration(
          labelText: '$label$suffix',
          hintText: hint,
          errorText: errorText,
          errorMaxLines: 4,
          floatingLabelBehavior: FloatingLabelBehavior.always,
          counter: ValueListenableBuilder<TextEditingValue>(
            valueListenable: controller,
            builder: (context, value, _) {
              final length = value.text.length;
              // Annoncé seulement à quelques seuils, pas à chaque frappe.
              return Semantics(
                liveRegion: shouldAnnounceCounter(length, max),
                label: counterText(length, max),
                excludeSemantics: true,
                child: Text(counterText(length, max)),
              );
            },
          ),
        ),
      ),
    );
  }
}

/// Limite le texte à [max] unités UTF-16 (la mesure du serveur), sans jamais
/// couper une paire de substitution (emoji) en deux.
class Utf16LengthLimiter extends TextInputFormatter {
  const Utf16LengthLimiter(this.max);

  final int max;

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final text = newValue.text;
    if (text.length <= max) return newValue;
    var end = max;
    final last = text.codeUnitAt(end - 1);
    // Une moitié haute de paire à la coupure : on retire aussi cette moitié.
    if (last >= 0xD800 && last <= 0xDBFF) end--;
    final cut = text.substring(0, end);
    return TextEditingValue(
      text: cut,
      selection: TextSelection.collapsed(offset: end),
    );
  }
}
