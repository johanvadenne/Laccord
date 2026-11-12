import 'package:flutter/material.dart';

/// Palette de la charte graphique (doc/charte-graphique.md), contrastes
/// vérifiés : texte >= 4,5:1, composants >= 3:1.
abstract final class LaccordColors {
  static const primary = Color(0xFF0F5E63);
  static const text = Color(0xFF1F2933);
  static const textSecondary = Color(0xFF52606D);
  static const border = Color(0xFF7B8794);
  static const surfaceTint = Color(0xFFE6F2F2);
  static const divider = Color(0xFFE4E7EB);
  static const action = Color(0xFFC2410C);
  static const novelty = Color(0xFF1D4ED8);
  static const success = Color(0xFF15803D);
  static const error = Color(0xFFB91C1C);

  static const darkBackground = Color(0xFF14181C);
  static const darkPrimary = Color(0xFF5EC4C9);
  static const darkText = Color(0xFFF5F7FA);
  static const darkTextSecondary = Color(0xFFB6C2CE);
  static const darkBorder = Color(0xFF616E7C);
  static const darkNovelty = Color(0xFF93B4FD);
  static const darkAction = Color(0xFFFB923C);
  static const darkError = Color(0xFFF87171);
}

const double kMinTarget = 48;

ThemeData buildTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final primary = dark ? LaccordColors.darkPrimary : LaccordColors.primary;
  final onPrimary = dark ? LaccordColors.darkBackground : Colors.white;
  final text = dark ? LaccordColors.darkText : LaccordColors.text;
  final border = dark ? LaccordColors.darkBorder : LaccordColors.border;
  final scheme = ColorScheme(
    brightness: brightness,
    primary: primary,
    onPrimary: onPrimary,
    secondary: primary,
    onSecondary: onPrimary,
    error: dark ? LaccordColors.darkError : LaccordColors.error,
    onError: onPrimary,
    surface: dark ? LaccordColors.darkBackground : Colors.white,
    onSurface: text,
    onSurfaceVariant:
        dark ? LaccordColors.darkTextSecondary : LaccordColors.textSecondary,
    outline: border,
    outlineVariant: dark ? LaccordColors.darkBorder : LaccordColors.divider,
    primaryContainer: dark ? const Color(0xFF1E2A2C) : LaccordColors.surfaceTint,
    onPrimaryContainer: text,
  );
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: scheme.surface,
    materialTapTargetSize: MaterialTapTargetSize.padded,
    visualDensity: VisualDensity.standard,
  );
  return base.copyWith(
    appBarTheme: AppBarTheme(
      backgroundColor: scheme.surface,
      foregroundColor: scheme.onSurface,
      elevation: 0,
      scrolledUnderElevation: 0,
      shape: Border(bottom: BorderSide(color: scheme.outlineVariant)),
      titleTextStyle: base.textTheme.titleLarge?.copyWith(
        color: scheme.onSurface,
        fontWeight: FontWeight.w700,
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(kMinTarget, kMinTarget),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
        textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(kMinTarget, kMinTarget),
        side: BorderSide(color: border, width: 1.5),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        minimumSize: const Size(kMinTarget, kMinTarget),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
      ),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(
        minimumSize: const Size(kMinTarget, kMinTarget),
        tapTargetSize: MaterialTapTargetSize.padded,
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(6),
        borderSide: BorderSide(color: border, width: 1.5),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(6),
        borderSide: BorderSide(color: border, width: 1.5),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(6),
        borderSide: BorderSide(color: primary, width: 2.5),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(6),
        borderSide: BorderSide(color: scheme.error, width: 2),
      ),
      focusedErrorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(6),
        borderSide: BorderSide(color: scheme.error, width: 2.5),
      ),
    ),
    dividerTheme: DividerThemeData(color: scheme.outlineVariant, space: 1),
    listTileTheme: const ListTileThemeData(minVerticalPadding: 12),
  );
}
