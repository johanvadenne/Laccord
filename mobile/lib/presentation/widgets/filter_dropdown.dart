import 'package:flutter/material.dart';

import '../../core/theme.dart';

/// Liste déroulante étiquetée (filtre). Chaque entrée porte un texte complet ;
/// la valeur `null` signifie « aucun filtre ».
class FilterDropdown<T> extends StatelessWidget {
  const FilterDropdown({
    super.key,
    required this.label,
    required this.value,
    required this.options,
    required this.onChanged,
  });

  final String label;
  final T? value;

  /// Couples (valeur, texte affiché). La première entrée est en général
  /// `(null, 'Tous')`.
  final List<(T?, String)> options;
  final ValueChanged<T?> onChanged;

  @override
  Widget build(BuildContext context) {
    return InputDecorator(
      decoration: InputDecoration(
        labelText: label,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<T?>(
          value: value,
          isExpanded: true,
          itemHeight: null,
          menuMaxHeight: 360,
          items: [
            for (final (v, text) in options)
              DropdownMenuItem<T?>(
                value: v,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: kMinTarget),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: Text(text),
                  ),
                ),
              ),
          ],
          onChanged: onChanged,
        ),
      ),
    );
  }
}
