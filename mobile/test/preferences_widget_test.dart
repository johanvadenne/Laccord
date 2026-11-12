import 'dart:async';
import 'dart:ui' show CheckedState;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/group_models.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/router.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';

TestHarness _harness({NotificationPreferences? prefs}) {
  final h = TestHarness(storage: signedInStorage());
  h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos')];
  h.groups.groups = const [
    Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
    Group(id: 'g2', name: 'Atelier vélo', type: 'ASSOCIATION', role: 'MEMBRE', status: 'EN_ATTENTE'),
    Group(id: 'g3', name: 'Chorale du village', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
  ];
  if (prefs != null) h.prefs.prefs = prefs;
  return h;
}

Future<void> _go(WidgetTester tester, TestHarness h, {double scale = 1}) async {
  tester.view.physicalSize = const Size(800, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(h.app(textScale: scale));
  await tester.pumpAndSettle();
  h.container.read(routerProvider).go('/preferences-notifications');
  await tester.pumpAndSettle();
}

bool _isChecked(WidgetTester tester, String label) =>
    tester.getSemantics(find.bySemanticsLabel(label)).flagsCollection.isChecked == CheckedState.isTrue;

void main() {
  testWidgets('lecture : préférence générale sélectionnée, groupes actifs seulement', (tester) async {
    final h = _harness(
      prefs: const NotificationPreferences(
        general: EmailChannel.importantes,
        groups: {'g3': GroupNotificationMode.aucune},
      ),
    );
    addTearDown(h.dispose);
    await _go(tester, h);
    expect(find.textContaining("elles ne gouvernent que l'envoi d'e-mails"), findsOneWidget);
    expect(_isChecked(tester, 'Importantes seulement'), isTrue);
    expect(_isChecked(tester, 'Toutes'), isFalse);
    expect(_isChecked(tester, 'Aucune'), isFalse);
    expect(find.text('Les Voisins du Clos'), findsOneWidget);
    expect(find.text('Chorale du village'), findsOneWidget);
    expect(find.text('Atelier vélo'), findsNothing, reason: "demande en attente : l'API répondrait 403");
    expect(find.text('Aucune (pour ce groupe)'), findsOneWidget);
    expect(find.text('Suivre la préférence générale'), findsOneWidget);
  });

  testWidgets('préférence générale enregistrée et annoncée', (tester) async {
    final h = _harness();
    addTearDown(h.dispose);
    await _go(tester, h);
    await tester.tap(find.text('Aucune'));
    await tester.pumpAndSettle();
    expect(h.prefs.saved, ['general:AUCUNE']);
    expect(_isChecked(tester, 'Aucune'), isTrue);
    expect(find.text('Préférence générale enregistrée.'), findsOneWidget);
    expect(h.announcer.messages.last, 'Préférence générale enregistrée.');
  });

  testWidgets('échec : la valeur revient à celle du serveur, message en français', (tester) async {
    final h = _harness(prefs: const NotificationPreferences(general: EmailChannel.toutes, groups: {}));
    addTearDown(h.dispose);
    await _go(tester, h);
    h.prefs.saveFailure = const NetworkFailure();
    await tester.tap(find.text('Aucune'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Connexion impossible'), findsOneWidget);
    expect(_isChecked(tester, 'Toutes'), isTrue);
    expect(_isChecked(tester, 'Aucune'), isFalse);
  });

  testWidgets('préférence par groupe', (tester) async {
    final h = _harness();
    addTearDown(h.dispose);
    await _go(tester, h);
    await tester.tap(find.text('Suivre la préférence générale').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Importantes seulement (pour ce groupe)').last);
    await tester.pumpAndSettle();
    expect(h.prefs.saved, ['g1:IMPORTANTES']);
    expect(find.text('Préférence enregistrée pour Les Voisins du Clos.'), findsOneWidget);
  });

  testWidgets('échec par groupe (403) : retour à la valeur précédente', (tester) async {
    final h = _harness();
    addTearDown(h.dispose);
    await _go(tester, h);
    h.prefs.saveFailure = const ForbiddenFailure();
    await tester.tap(find.text('Suivre la préférence générale').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Aucune (pour ce groupe)').last);
    await tester.pumpAndSettle();
    expect(find.text("Vous n'avez pas accès à cet élément."), findsOneWidget);
    expect(find.text('Aucune (pour ce groupe)'), findsNothing);
  });

  testWidgets('changements rapides : la dernière demande gagne', (tester) async {
    final h = _harness(prefs: const NotificationPreferences(general: EmailChannel.toutes, groups: {}));
    addTearDown(h.dispose);
    await _go(tester, h);
    final gate = Completer<void>();
    h.prefs.saveGate = gate;
    await tester.tap(find.text('Aucune'));
    await tester.pump();
    await tester.tap(find.text('Importantes seulement'));
    await tester.pump();
    gate.complete();
    await tester.pumpAndSettle();
    expect(h.prefs.saved, ['general:AUCUNE', 'general:IMPORTANTES']);
    expect(_isChecked(tester, 'Importantes seulement'), isTrue);
    expect(_isChecked(tester, 'Aucune'), isFalse);
  });

  testWidgets('deux modifications successives qui échouent : retour à la valeur confirmée par le serveur', (tester) async {
    final h = _harness(prefs: const NotificationPreferences(general: EmailChannel.toutes, groups: {}));
    addTearDown(h.dispose);
    await _go(tester, h);
    final gate = Completer<void>();
    h.prefs.saveGate = gate;
    h.prefs.saveFailure = const NetworkFailure();
    await tester.tap(find.text('Aucune'));
    await tester.pump();
    await tester.tap(find.text('Importantes seulement'));
    await tester.pump();
    gate.complete();
    await tester.pumpAndSettle();
    // Le serveur n'a rien enregistré : « Toutes » est toujours la valeur réelle.
    expect(_isChecked(tester, 'Toutes'), isTrue);
    expect(_isChecked(tester, 'Aucune'), isFalse);
    expect(_isChecked(tester, 'Importantes seulement'), isFalse);
  });

  testWidgets('lecture impossible : message et « Réessayer »', (tester) async {

    final h = _harness();
    addTearDown(h.dispose);
    h.prefs.loadFailure = const ServerFailure();
    await _go(tester, h);
    expect(find.textContaining('Le service rencontre un problème'), findsOneWidget);
    h.prefs.loadFailure = null;
    await tester.tap(find.text('Réessayer'));
    await tester.pumpAndSettle();
    expect(find.text('Préférence générale'), findsOneWidget);
  });

  testWidgets("accessible depuis l'accueil", (tester) async {
    final h = _harness();
    addTearDown(h.dispose);
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(h.app());
    await tester.pumpAndSettle();
    await tester.tap(find.text('Préférences de notification'));
    await tester.pumpAndSettle();
    expect(find.text('Préférence générale'), findsOneWidget);
  });

  testWidgets('lisible à 200 % sans débordement', (tester) async {
    tester.view.physicalSize = const Size(360 * 3, 640 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final h = _harness();
    addTearDown(h.dispose);
    await tester.pumpWidget(h.app(textScale: 2));
    await tester.pumpAndSettle();
    h.container.read(routerProvider).go('/preferences-notifications');
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.scrollUntilVisible(find.text('Chorale du village'), 300, scrollable: find.byType(Scrollable).first);
    expect(tester.takeException(), isNull);
  });
}
