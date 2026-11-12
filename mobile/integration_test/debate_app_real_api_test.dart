// Parcours du DÉBAT dans l'APPLICATION RÉELLE (fenêtre Windows) contre une API
// LOCALE : lecture d'un sujet, avis, raison d'être anonyme (groupe Mixte),
// réaction, réponse, vote final secret.
//
// Lancement (voir mobile/README.md), API démarrée avec MAIL_DRIVER=console et sa
// sortie redirigée vers un fichier :
//   flutter test integration_test/debate_app_real_api_test.dart -d windows \
//     --dart-define=LACCORD_API_URL=http://127.0.0.1:3201 \
//     --dart-define=LACCORD_API_LOG=/chemin/vers/api.log
//
// Adresses en @example.test : rien ne part en vrai. Le cookie reste en mémoire.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_debate_repositories.dart';
import 'package:laccord_mobile/data/http_repositories.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/result.dart';
import 'package:laccord_mobile/main.dart';
import 'package:laccord_mobile/presentation/providers.dart';
import 'package:laccord_mobile/presentation/widgets/selectable_chip.dart';

import '../test/support/local_only.dart';
import '../test/support/memory_session_storage.dart';

const _url = String.fromEnvironment('LACCORD_API_URL');
const _logPath = String.fromEnvironment('LACCORD_API_LOG');

Future<String> _readCode(String email) async {
  final files = [for (final p in _logPath.split(',')) File(p.trim())];
  for (var i = 0; i < 60; i++) {
    for (final file in files) {
      if (!file.existsSync()) continue;
      for (final block in file.readAsStringSync().split('[mail:console]').reversed) {
        if (block.contains('À : $email')) {
          final m = RegExp(r'saisissez ce code : (\d{6})').firstMatch(block);
          if (m != null) return m.group(1)!;
        }
      }
    }
    await Future<void>.delayed(const Duration(milliseconds: 500));
  }
  fail('code introuvable pour $email');
}

class _Seed {
  _Seed(this.email, this.name) {
    storage = InMemorySessionStorage();
    api = ApiClient(baseUrl: _url, httpClient: http.Client(), storage: storage);
    debate = HttpDebateRepository(api);
  }

  final String email;
  final String name;
  late final InMemorySessionStorage storage;
  late final ApiClient api;
  late final HttpDebateRepository debate;

  Future<void> login() async {
    final auth = HttpAuthRepository(api);
    await auth.requestCode(email);
    final code = await _readCode(email);
    final r = await auth.verifyCode(email, code);
    if (r is Ok && (r as Ok).value.isNewUser == true) await auth.completeProfile(name);
  }

  Future<Map<String, dynamic>> post(String path, [Map<String, Object?> body = const {}]) async {
    final r = await api.post(path, body: body);
    if (r is Ok<Object?>) return (r.value ?? <String, dynamic>{}) as Map<String, dynamic>;
    fail('POST $path : ${(r as Err).failure.runtimeType}');
  }
}

Future<void> _until(WidgetTester tester, Finder finder, {int seconds = 25}) async {
  for (var i = 0; i < seconds * 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
    if (finder.evaluate().isNotEmpty) return;
  }
  fail('introuvable après $seconds s : $finder');
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await _until(tester, finder);
  await tester.ensureVisible(finder.first);
  await tester.pump(const Duration(milliseconds: 200));
  await tester.tap(finder.first);
  await tester.pump(const Duration(milliseconds: 400));
}

Future<void> _back(WidgetTester tester) async {
  await _tap(tester, find.byTooltip('Retour'));
  await tester.pump(const Duration(milliseconds: 500));
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final notLocal = nonLocalHostError(_url);
  final skip = notLocal ??
      (_url.isEmpty || _logPath.isEmpty ? 'LACCORD_API_URL / LACCORD_API_LOG non définis' : null);

  testWidgets('refuse tout hôte non local', (tester) async {
    expect(nonLocalHostError(_url), isNull);
  });

  testWidgets('débat sur Windows : lecture, avis, raison d\'être anonyme, réaction, réponse, vote final', (tester) async {
    final stamp = DateTime.now().millisecondsSinceEpoch;
    final alice = _Seed('app16-$stamp-alice@example.test', 'Alice Durand');
    await alice.login();
    final group = await alice.post('/groups', {'name': 'Débat réel $stamp'});
    final groupId = group['id'] as String;
    await alice.post('/groups/$groupId/anonymat-mode', {'mode': 'MIXTE'});
    final project = await alice.post('/groups/$groupId/projects', {'name': 'Projet débat', 'pourquoi': 'Tester'});
    final projectId = project['id'] as String;
    final invitation = await alice.post('/groups/$groupId/invitations');
    final token = invitation['token'] as String;

    // Deux sujets : un en débat, un au vote final.
    Future<String> sujetEnDebat(String title) async {
      final s = await alice.post('/projects/$projectId/sujets', {'title': title, 'description': 'Description de $title'});
      final id = s['id'] as String;
      if (s['status'] == 'EN_ATTENTE_VALIDATION') await alice.post('/sujets/$id/validate');
      await alice.post('/sujets/$id/open-debat');
      return id;
    }

    final debatId = await sujetEnDebat('Débat réel');
    final finalId = await sujetEnDebat('Sujet au vote final');
    final first = await alice.debate.createArgument(
      debatId,
      orientation: Camp.pour,
      text: 'Ça protège les abeilles',
    );
    expect((first as Ok<Argument>).value.isOwnContribution, isTrue);
    final cr = await alice.post('/sujets/$finalId/cloturer-debat');
    await alice.post('/comptes-rendus/${cr['id']}/approuver');

    // Bob, dans l'application réelle.
    final bobEmail = 'app16-$stamp-bob@example.test';
    final storage = InMemorySessionStorage();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiBaseUrlProvider.overrideWithValue(_url),
          sessionStorageProvider.overrideWithValue(storage),
        ],
        child: const LaccordApp(),
      ),
    );
    await tester.pump(const Duration(seconds: 1));
    await _until(tester, find.text('Connexion'));
    await tester.enterText(find.byType(TextField).first, bobEmail);
    await _tap(tester, find.widgetWithText(FilledButton, 'Recevoir le code'));
    final code = await _readCode(bobEmail);
    await _until(tester, find.text('Code à 6 chiffres'));
    await tester.enterText(find.byType(TextField).last, code);
    await _tap(tester, find.widgetWithText(FilledButton, 'Se connecter'));
    await _until(tester, find.text('Votre profil'));
    await tester.enterText(find.byType(TextField).first, 'Bob Martin');
    await _tap(tester, find.widgetWithText(FilledButton, 'Enregistrer et continuer'));
    await _until(tester, find.text('Mes groupes'));
    await _until(tester, find.text("Aucun groupe pour l'instant"));
    await _tap(tester, find.widgetWithText(FilledButton, 'Rejoindre un groupe'));
    await tester.enterText(find.byType(TextField).first, '$_url/rejoindre/$token');
    await _tap(tester, find.text('Continuer'));
    await _tap(tester, find.text('Demander à rejoindre'));
    await _until(tester, find.textContaining('Votre demande est envoyée'));
    final list = await alice.api.get('/groups/$groupId/membership-requests');
    final membershipId = ((list as Ok<Object?>).value! as List<dynamic>).first['membershipId'] as String;
    await alice.post('/groups/$groupId/members/$membershipId/validate');
    await _tap(tester, find.text('Retour à mes groupes'));

    // Groupe -> projet -> sujet.
    await _tap(tester, find.text('Débat réel $stamp'));
    await _until(tester, find.text('Projet débat'));
    await _tap(tester, find.text('Projet débat'));
    await _until(tester, find.text('Débat réel'));
    await _tap(tester, find.text('Débat réel'));
    await _until(tester, find.text('Étape 4 sur 9 : Débat'));
    expect(find.textContaining('Consultation seule'), findsNothing);
    await _until(tester, find.text('Ça protège les abeilles'));
    expect(find.text('— Alice Durand'), findsOneWidget);
    expect(find.text('Participer'), findsOneWidget);

    // Avis : la répartition apparaît après le sien.
    expect(find.text('Donnez votre avis pour voir la répartition des avis du groupe.'), findsOneWidget);
    await _tap(tester, find.widgetWithText(SelectableChip, 'Pour').first);
    await _until(tester, find.textContaining('Répartition :'));

    // Réaction à la contribution d'Alice.
    await _tap(tester, find.widgetWithText(SelectableChip, "D'accord (0)"));
    await _until(tester, find.text("D'accord (1)"));

    // Raison d'être anonyme (groupe Mixte).
    await _tap(tester, find.text('Participer'));
    await _tap(tester, find.text('Donner une raison d’être contre'));
    await _until(tester, find.textContaining('Publier anonymement'));
    await tester.enterText(find.byType(TextField).first, 'Risque pour les enfants');
    await _tap(tester, find.textContaining('Publier anonymement'));
    await _tap(tester, find.widgetWithText(FilledButton, 'Donner une raison d’être contre'));
    await _until(tester, find.text('Risque pour les enfants'));
    expect(find.textContaining('contribution anonyme'), findsWidgets);
    expect(find.textContaining('Vous (Membre'), findsWidgets);

    // Côté serveur, Alice voit « Membre N » : jamais le nom de Bob.
    final seen = (await alice.debate.arguments(debatId, Camp.contre) as Ok<List<Argument>>).value.single;
    expect(seen.displayAuthorUserId, isNull);
    expect(seen.estAnonyme, isTrue);

    // Réponse à la contribution d'Alice.
    await _tap(tester, find.textContaining('Voir le détail'));
    await tester.enterText(find.byType(TextField).first, 'Je suis d\'accord');
    await _tap(tester, find.widgetWithText(FilledButton, 'Envoyer la réponse'));
    await _until(tester, find.text('Je suis d\'accord'));
    await _back(tester);

    // Vote final secret.
    await _until(tester, find.text('Sujet au vote final'));
    await _tap(tester, find.text('Sujet au vote final'));
    await _until(tester, find.text('Vote final en cours'));
    await _tap(tester, find.text('Voter / consulter la participation'));
    await _until(tester, find.text('Proposition soumise au vote'));
    expect(find.textContaining('Moins de 10 membres actifs'), findsOneWidget);
    await _tap(tester, find.widgetWithText(SelectableChip, 'Pour'));
    await _tap(tester, find.widgetWithText(FilledButton, 'Voter'));
    await _until(tester, find.text('Récapitulatif avant envoi'));
    await _tap(tester, find.widgetWithText(FilledButton, 'Confirmer mon vote'));
    await _until(tester, find.textContaining('Vous avez voté Pour'));
    final state = (await HttpVoteFinalRepository(alice.api).state(finalId) as Ok).value;
    expect(state.participantCount, 1);
    expect(state.ownVote, isNull, reason: 'Alice ne voit jamais le vote de Bob');
    expect(state.revealed, isFalse);
    // Rien du vote n'a été écrit dans le stockage de session.
    expect(await storage.readProfilePending(), isFalse);
  }, skip: skip != null, timeout: const Timeout(Duration(minutes: 6)));
}
