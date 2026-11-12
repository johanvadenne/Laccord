import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/core/theme.dart';
import 'package:laccord_mobile/domain/announcement_models.dart';
import 'package:laccord_mobile/domain/group_style.dart';
import 'package:laccord_mobile/domain/home_models.dart';
import 'package:laccord_mobile/presentation/widgets/home_widgets.dart';
import 'package:laccord_mobile/presentation/widgets/level_badge.dart';

double _channel(double v) => v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();

double _luminance(Color c) =>
    0.2126 * _channel(c.r) + 0.7152 * _channel(c.g) + 0.0722 * _channel(c.b);

/// Rapport de contraste WCAG 2.x entre deux couleurs.
double contrast(Color a, Color b) {
  final la = _luminance(a);
  final lb = _luminance(b);
  final hi = math.max(la, lb);
  final lo = math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

void main() {
  test('le calcul de contraste est correct (noir/blanc = 21, identiques = 1)', () {
    expect(contrast(Colors.black, Colors.white), closeTo(21, 0.01));
    expect(contrast(Colors.white, Colors.white), closeTo(1, 0.001));
  });

  const lightSurface = Colors.white;
  const darkSurface = LaccordColors.darkBackground;

  test('initiales de groupe : texte blanc >= 4,5:1 sur chaque fond', () {
    for (final value in groupColorValues) {
      expect(contrast(Colors.white, Color(value)), greaterThanOrEqualTo(4.5),
          reason: '#${value.toRadixString(16)}');
    }
  });

  test('couleur d\'initiale stable pour un même groupe, répartie sur la palette', () {
    expect(groupColorValue('g1'), groupColorValue('g1'));
    final used = {for (var i = 0; i < 200; i++) groupColorValue('groupe-$i')};
    expect(used.length, greaterThan(4));
    expect(groupInitial('  éléonore'), 'É');
    expect(groupInitial(''), '?');
    expect(groupInitial('42 rue'), '4');
  });

  group('indicateurs de l\'accueil', () {
    for (final brightness in Brightness.values) {
      final surface = brightness == Brightness.dark ? darkSurface : lightSurface;
      for (final type in [IndicatorType.action, IndicatorType.nouveaute]) {
        test('${type.name} en thème ${brightness.name} : texte >= 4,5:1 et bulle >= 3:1 sur la surface', () {
          final c = indicatorColors(type, brightness);
          expect(contrast(c.foreground, c.background), greaterThanOrEqualTo(4.5));
          expect(contrast(c.background, surface), greaterThanOrEqualTo(3));
        });
      }
    }

    test('les deux indicateurs se distinguent aussi par la forme (pas la couleur seule)', () {
      final action = indicatorColors(IndicatorType.action, Brightness.light).background;
      final news = indicatorColors(IndicatorType.nouveaute, Brightness.light).background;
      expect(action, isNot(news));
    });
  });

  group('niveaux d\'annonce', () {
    for (final brightness in Brightness.values) {
      final surface = brightness == Brightness.dark ? darkSurface : lightSurface;
      for (final level in AnnouncementLevel.values) {
        test('${level.api} en thème ${brightness.name}', () {
          final p = levelPalette(level, brightness);
          expect(contrast(p.foreground, p.background), greaterThanOrEqualTo(4.5));
          expect(contrast(p.border, surface), greaterThanOrEqualTo(3));
          // Le texte courant posé sur le fond du niveau reste lisible.
          expect(contrast(p.foreground, p.background), greaterThanOrEqualTo(4.5));
        });
      }
    }
  });

  group('composants de la charte utilisés par les nouveaux écrans', () {
    for (final brightness in Brightness.values) {
      test('thème ${brightness.name} : texte, texte secondaire, erreur, bordures', () {
        final scheme = buildTheme(brightness).colorScheme;
        expect(contrast(scheme.onSurface, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(contrast(scheme.onSurfaceVariant, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(contrast(scheme.error, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(contrast(scheme.primary, scheme.surface), greaterThanOrEqualTo(3), reason: 'sélection (bordure)');
        expect(contrast(scheme.outline, scheme.surface), greaterThanOrEqualTo(3), reason: 'bordures de composants');
        expect(contrast(scheme.onPrimary, scheme.primary), greaterThanOrEqualTo(4.5), reason: 'boutons pleins');
      });
    }
  });
}
