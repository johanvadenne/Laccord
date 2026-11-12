// Parcours de bout en bout de l'APPLICATION RÉELLE (fenêtre Windows) contre une
// API LOCALE : connexion par code, accueil, page du groupe, annonce (« J'ai lu »),
// événement (réponse, liste d'attente), sondage (réponse, résultats),
// préférences de notification, quitter un groupe.
//
// Lancement (voir mobile/README.md), API démarrée avec MAIL_DRIVER=console et sa
// sortie redirigée vers un fichier :
//   flutter test integration_test/app_real_api_test.dart -d windows \
//     --dart-define=LACCORD_API_URL=http://127.0.0.1:3201 \
//     --dart-define=LACCORD_API_LOG=/chemin/vers/api.log
//
// Les adresses sont en @example.test : rien ne part en vrai. Le cookie de
// session reste en mémoire (le coffre Windows de l'utilisateur n'est pas touché).
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_repositories.dart';
import 'package:laccord_mobile/domain/result.dart';
import 'package:laccord_mobile/main.dart';
import 'package:laccord_mobile/presentation/providers.dart';

import '../test/support/local_only.dart';
import '../test/support/memory_session_storage.dart';


const _url = String.fromEnvironment('LACCORD_API_URL');
const _logPath = String.fromEnvironment('LACCORD_API_LOG');

Future<String> _readCode(String email) async {
  final file = File(_logPath);
  for (var i = 0; i < 60; i++) {
    if (file.existsSync()) {
      final blocks = file.readAsStringSync().split('[mail:console]');
      for (final block in blocks.reversed) {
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
  }

  final String email;
  final String name;
  late final InMemorySessionStorage storage;
  late final ApiClient api;

  Future<void> login() async {
    final auth = HttpAuthRepository(api);
    await auth.requestCode(email);
    final code = await _readCode(email);
    final r = await auth.verifyCode(email, code);
    if (r is Ok && (r as Ok).value.isNewUser == true) await auth.completeProfile(name);
  }

  Future<Map<String, dynamic>> post(String path, Map<String, Object?> body) async {
    final r = await api.post(path, body: body);
    if (r is Ok<Object?>) return (r.value ?? <String, dynamic>{}) as Map<String, dynamic>;
    fail('POST $path : ${(r as Err).failure.runtimeType}');
  }
}

/// Fait avancer le temps réel jusqu'à ce que [finder] trouve quelque chose.
Future<void> _until(WidgetTester tester, Finder finder, {int seconds = 20}) async {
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
  await tester.pump(const Duration(milliseconds: 300));
}

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final notLocal = nonLocalHostError(_url);
  final skip = notLocal ??
      (_url.isEmpty || _logPath.isEmpty ? 'LACCORD_API_URL / LACCORD_API_LOG non définis' : null);

  testWidgets('refuse tout hôte non local (jamais de données créées ailleurs)', (tester) async {
    expect(nonLocalHostError(_url), isNull);
  });

  testWidgets('parcours membre complet sur Windows contre l\'API locale', (tester) async {
    final stamp = DateTime.now().millisecondsSinceEpoch;
    final alice = _Seed('app13-$stamp-alice@example.test', 'Alice Admin');
    await alice.login();
    final group = await alice.post('/groups', {'name': 'Parcours $stamp'});
    final groupId = group['id'] as String;
    final invitation = await alice.post('/groups/$groupId/invitations', <String, Object?>{});
    final token = invitation['token'] as String;
    final start = DateTime.now().toUtc().add(const Duration(days: 12));
    await alice.post('/groups/$groupId/annonces', {
      'titre': 'Réunion de quartier',
      'texte': 'Rendez-vous à la salle des fêtes.',
      'niveau': 'IMPORTANT',
      'readConfirmationRequired': true,
    });
    await alice.post('/groups/$groupId/evenements', {
      'titre': 'Repas des voisins',
      'categorie': 'FETE',
      'startsAt': start.toIso8601String(),
      'lieu': 'Salle des fêtes',
      'inscriptionActive': true,
      'placesMax': 5,
      'personnesMax': 3,
    });
    await alice.post('/groups/$groupId/sondages', {
      'question': 'Quel jour pour la fête ?',
      'format': 'CHOIX',
      'options': ['Samedi', 'Dimanche'],
      'anonyme': false,
      'resultatsApresReponse': true,
      'dureeJours': 3,
    });
    await alice.post('/groups/$groupId/sondages', {
      'question': 'Quelles dates pour l\'assemblée ?',
      'format': 'DATES',
      'dates': [
        {'startsAt': start.toIso8601String()},
        {'startsAt': start.add(const Duration(days: 1)).toIso8601String()},
      ],
      'anonyme': false,
      'dureeJours': 3,
    });

    // Bob rejoint par code ; Alice valide.
    final bobEmail = 'app13-$stamp-bob@example.test';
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

    // --- Connexion par e-mail + code ---
    await _until(tester, find.text('Connexion'));
    await tester.enterText(find.byType(TextField).first, bobEmail);
    await _tap(tester, find.widgetWithText(FilledButton, 'Recevoir le code'));
    final code = await _readCode(bobEmail);
    await _until(tester, find.text('Code à 6 chiffres'));
    await tester.enterText(find.byType(TextField).last, code);
    await _tap(tester, find.widgetWithText(FilledButton, 'Se connecter'));
    await _until(tester, find.text('Votre profil'), seconds: 20);
    await tester.enterText(find.byType(TextField).first, 'Bob Membre');
    await _tap(tester, find.widgetWithText(FilledButton, 'Enregistrer et continuer'));
    await _until(tester, find.text('Mes groupes'));

    // --- Rejoindre par lien collé ---
    await _until(tester, find.text("Aucun groupe pour l'instant"));
    await _tap(tester, find.widgetWithText(FilledButton, 'Rejoindre un groupe'));
    await tester.enterText(find.byType(TextField).first, '$_url/rejoindre/$token');
    await _tap(tester, find.text('Continuer'));
    await _until(tester, find.textContaining('Parcours $stamp'));
    await _tap(tester, find.text('Demander à rejoindre'));
    await _until(tester, find.textContaining('Votre demande est envoyée'));
    // L'administratrice valide la demande.
    final list = await alice.api.get('/groups/$groupId/membership-requests');
    final requests = (list as Ok<Object?>).value! as List<dynamic>;
    final membershipId = (requests.first as Map<String, dynamic>)['membershipId'] as String;
    await alice.post('/groups/$groupId/members/$membershipId/validate', <String, Object?>{});
    await _tap(tester, find.text('Retour à mes groupes'));
    await _until(tester, find.text('Parcours $stamp'));

    // --- Accueil : bloc avec actions attendues, puis page du groupe ---
    expect(find.textContaining('!'), findsWidgets, reason: 'pastille de l\'accueil');
    await _tap(tester, find.text('Parcours $stamp'));
    await _until(tester, find.text('À la une'));
    expect(find.text('Réunion de quartier'), findsWidgets);
    expect(find.text('Important'), findsWidgets, reason: 'niveau dit par un mot');

    // --- Annonce : J'ai lu ---
    await _tap(tester, find.text('Toutes les annonces'));
    await _until(tester, find.text('Réunion de quartier'));
    await _tap(tester, find.text('Réunion de quartier'));
    await _until(tester, find.text("J'ai lu cette annonce"));
    await _tap(tester, find.text("J'ai lu cette annonce"));
    await _until(tester, find.text('Lecture confirmée'));
    await _back(tester);
    await _back(tester);
    await tester.pump(const Duration(milliseconds: 500));

    // --- Agenda : réponse « Je viens » avec 2 personnes ---
    await _tap(tester, find.text('Agenda'));
    await _until(tester, find.text('Repas des voisins'));
    await _tap(tester, find.text('Repas des voisins'));
    await _until(tester, find.text('Votre réponse'));
    await _tap(tester, find.byTooltip('Une personne de plus'));
    await _tap(tester, find.widgetWithText(OutlinedButton, 'Je viens'));
    await _until(tester, find.textContaining('Vous venez (2 personnes).'));
    await _back(tester);
    await _back(tester);
    await tester.pump(const Duration(milliseconds: 500));

    // --- Sondages : choix puis résultats visibles après réponse ---
    await _tap(tester, find.widgetWithText(OutlinedButton, 'Sondages'));
    await _until(tester, find.textContaining('Quel jour pour la fête ?'));
    await _tap(tester, find.textContaining('Quel jour pour la fête ?'));
    await _until(tester, find.text('Réponses nominatives'));
    await _tap(tester, find.text('Dimanche'));
    await _tap(tester, find.widgetWithText(FilledButton, 'Répondre'));
    await _until(tester, find.textContaining('Réponse enregistrée.'));
    await _until(tester, find.textContaining('100 %'));
    await _back(tester);
    await _until(tester, find.textContaining('Quelles dates pour l'));
    await _tap(tester, find.textContaining('Quelles dates pour l'));
    await _until(tester, find.text('Votre disponibilité pour chaque date'));
    final oui = find.widgetWithText(OutlinedButton, 'Oui');
    await _tap(tester, oui.first);
    await _tap(tester, find.widgetWithText(OutlinedButton, 'Si besoin').last);
    await _tap(tester, find.widgetWithText(FilledButton, 'Répondre'));
    await _until(tester, find.textContaining('Réponse enregistrée.'));
    await _back(tester);
    await _back(tester);
    await tester.pump(const Duration(milliseconds: 500));

    // --- Préférences de notification ---
    await _back(tester);
    await _until(tester, find.text('Mes groupes'));
    await _tap(tester, find.text('Préférences de notification'));
    await _until(tester, find.text('Préférence générale'));
    await _tap(tester, find.text('Aucune').first);
    await _until(tester, find.text('Préférence générale enregistrée.'));
    await _back(tester);

    // --- Menu du groupe : épingler ---
    await _tap(tester, find.byTooltip('Actions pour Parcours $stamp'));
    await _tap(tester, find.text('Épingler en haut'));
    await _until(tester, find.text('Épinglé'));

    // --- Quitter le groupe (membre simple) ---
    await _tap(tester, find.text('Parcours $stamp'));
    await _until(tester, find.text('À la une'));
    await _tap(tester, find.byTooltip('Paramètres du groupe Parcours $stamp'));
    await _tap(tester, find.widgetWithText(OutlinedButton, 'Quitter le groupe'));
    await _tap(tester, find.text('Oui, quitter le groupe'));
    await _until(tester, find.text("Aucun groupe pour l'instant"));

    await binding.takeScreenshot('parcours-membre-windows').catchError((Object _) => <int>[]);
  }, skip: skip != null, timeout: const Timeout(Duration(minutes: 5)));
}

/// Retour arrière par le bouton de la barre d'application (libellé français).
Future<void> _back(WidgetTester tester) async {
  await _tap(tester, find.byTooltip('Retour'));
  await tester.pump(const Duration(milliseconds: 500));
}
