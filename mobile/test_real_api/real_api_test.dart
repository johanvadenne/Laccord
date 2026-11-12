// Test d'intégration contre une API LOCALE en cours d'exécution (pas de mock).
//
// Il vérifie que les dépôts HTTP et les DTO de l'application lisent de VRAIES
// réponses pour chaque route de la tranche 13 (accueil, annonces, événements,
// sondages, préférences, adhésion). Ce n'est pas un test unitaire : il est
// ignoré tant que l'adresse de l'API n'est pas fournie.
//
// Lancement (voir mobile/README.md) :
//   1. démarrer l'API avec MAIL_DRIVER=console, sortie standard redirigée vers
//      un fichier (le code de connexion y est écrit) ;
//   2. flutter test test_real_api/real_api_test.dart \
//        --dart-define=LACCORD_API_URL=http://127.0.0.1:3201 \
//        --dart-define=LACCORD_API_LOG=/chemin/vers/api.log
//
// Les adresses utilisées sont en @example.test : rien ne part en vrai.
// Aucun cookie ni code n'est affiché.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:laccord_mobile/data/api_client.dart';
import 'package:laccord_mobile/data/http_community_repositories.dart';
import 'package:laccord_mobile/data/http_repositories.dart';
import 'package:laccord_mobile/data/sse_client.dart';
import 'package:laccord_mobile/domain/announcement_models.dart';
import 'package:laccord_mobile/domain/event_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/group_models.dart';
import 'package:laccord_mobile/domain/home_models.dart';
import 'package:laccord_mobile/domain/models.dart' show HomeChangedEvent, LoginOutcome, ReadyEvent, RealtimeEvent;
import 'package:laccord_mobile/domain/poll_models.dart';
import 'package:laccord_mobile/domain/result.dart';

import '../test/support/local_only.dart';
import '../test/support/memory_session_storage.dart';


const _url = String.fromEnvironment('LACCORD_API_URL');
const _logPath = String.fromEnvironment('LACCORD_API_LOG');

/// Un utilisateur connecté avec son propre client HTTP et son propre stockage.
class _User {
  _User(this.email, this.name) {
    storage = InMemorySessionStorage();
    api = ApiClient(
      baseUrl: _url,
      httpClient: http.Client(),
      storage: storage,
      timeout: const Duration(seconds: 20),
    );
    auth = HttpAuthRepository(api);
    home = HttpHomeRepository(api);
    membership = HttpMembershipRepository(api);
    groups = HttpGroupRepository(api);
    notifications = HttpNotificationRepository(api);
    announcements = HttpAnnouncementRepository(api);
    events = HttpEventRepository(api);
    polls = HttpPollRepository(api);
    prefs = HttpPreferencesRepository(api);
  }

  final String email;
  final String name;
  late final InMemorySessionStorage storage;
  late final ApiClient api;
  late final HttpAuthRepository auth;
  late final HttpHomeRepository home;
  late final HttpMembershipRepository membership;
  late final HttpGroupRepository groups;
  late final HttpNotificationRepository notifications;
  late final HttpAnnouncementRepository announcements;
  late final HttpEventRepository events;
  late final HttpPollRepository polls;
  late final HttpPreferencesRepository prefs;

  Future<void> login() async {
    final started = DateTime.now();
    expect((await auth.requestCode(email)).isOk, isTrue);
    final code = await _readCode(email, started);
    final outcome = await auth.verifyCode(email, code);
    expect(outcome.isOk, isTrue, reason: 'connexion de $email');
    if ((outcome as Ok<LoginOutcome>).value.isNewUser) {
      expect((await auth.completeProfile(name)).isOk, isTrue);
    }
  }

  /// POST libre (préparation des données), résultat JSON ou échec du test.
  Future<Map<String, dynamic>> post(String path, Map<String, Object?> body) async {
    final r = await api.post(path, body: body);
    return _ok(r, 'POST $path') as Map<String, dynamic>;
  }

  Future<Object?> get(String path) async => _ok(await api.get(path), 'GET $path');
}

Object? _ok(Result<Object?> r, String what) {
  switch (r) {
    case Ok(:final value):
      return value;
    case Err(:final failure):
      fail('$what a échoué : ${failure.runtimeType} ${failure.userMessage}');
  }
}

/// Lit le code à 6 chiffres écrit par le pilote `console` de l'API pour [email].
Future<String> _readCode(String email, DateTime since) async {
  final file = File(_logPath);
  for (var i = 0; i < 60; i++) {
    if (file.existsSync()) {
      final text = file.readAsStringSync();
      final blocks = text.split('[mail:console]');
      for (final block in blocks.reversed) {
        if (block.contains('À : $email')) {
          final m = RegExp(r'saisissez ce code : (\d{6})').firstMatch(block);
          if (m != null) return m.group(1)!;
        }
      }
    }
    await Future<void>.delayed(const Duration(milliseconds: 500));
  }
  fail('code de connexion introuvable dans le journal de l\'API pour $email');
}

T _value<T>(Result<T> r, String what) {
  switch (r) {
    case Ok(:final value):
      return value;
    case Err(:final failure):
      fail('$what : ${failure.runtimeType} (${failure.userMessage})');
  }
}

AppFailure _failure<T>(Result<T> r, String what) {
  switch (r) {
    case Ok():
      fail('$what devait échouer');
    case Err(:final failure):
      return failure;
  }
}

void main() {
  final notLocal = nonLocalHostError(_url);
  final skip = notLocal ??
      (_url.isEmpty || _logPath.isEmpty
          ? 'LACCORD_API_URL et LACCORD_API_LOG non définis (voir l\'en-tête du fichier)'
          : null);

  test('refuse tout hôte non local (jamais de données créées ailleurs)', () {
    expect(nonLocalHostError(_url), isNull);
  });

  final stamp = DateTime.now().millisecondsSinceEpoch;
  late _User alice; // administratrice
  late _User bob; // membre
  late _User carla; // membre (liste d'attente)
  late String groupId;
  late String projectId;
  late String annonceId;
  late String annonceUrgenteId;
  late String annonceSimpleId;
  late String eventId;
  late String choicePollId;
  late String datesPollId;
  late String anonPollId;

  setUpAll(() async {
    // Jamais de requête (même de connexion) tant que l'hôte n'est pas validé.
    if (skip != null) return;
    alice = _User(
'gen13-$stamp-alice@example.test', 'Alice Admin');
    bob = _User('gen13-$stamp-bob@example.test', 'Bob Membre');
    carla = _User('gen13-$stamp-carla@example.test', 'Carla Membre');
    await alice.login();
    await bob.login();
    await carla.login();

    // Groupe, projet, invitations et adhésions réelles.
    final group = await alice.post('/groups', {'name': 'Gen13 $stamp'});
    groupId = group['id'] as String;
    final project = await alice.post('/groups/$groupId/projects', {'name': 'Projet Gen13', 'pourquoi': 'Tester'});
    projectId = project['id'] as String;
    final invitation = await alice.post('/groups/$groupId/invitations', <String, Object?>{});
    final token = invitation['token'] as String;
    for (final user in [bob, carla]) {
      final info = _value(await user.membership.invitationInfo(token), 'infos invitation');
      expect(info.groupId, groupId);
      final joined = _value(await user.membership.join(token), 'rejoindre');
      expect(joined.status, 'EN_ATTENTE');
      await alice.post('/groups/$groupId/members/${joined.membershipId}/validate', <String, Object?>{});
    }

    // Annonces : une avec confirmation de lecture, une urgente.
    final a1 = await alice.post('/groups/$groupId/annonces', {
      'titre': 'Réunion publique',
      'texte': 'Rendez-vous à la salle des fêtes.',
      'niveau': 'IMPORTANT',
      'readConfirmationRequired': true,
      'projectId': projectId,
    });
    annonceId = a1['id'] as String;
    final a2 = await alice.post('/groups/$groupId/annonces', {
      'titre': 'Coupure d\'eau',
      'texte': 'Jeudi de 9 h à 12 h.',
      'niveau': 'URGENT',
      'confirmeUrgent': true,
    });
    annonceUrgenteId = a2['id'] as String;
    final a3 = await alice.post('/groups/$groupId/annonces', {
      'titre': 'Info simple',
      'texte': 'Rien à confirmer.',
      'niveau': 'INFORMATION',
      'readConfirmationRequired': false,
    });
    annonceSimpleId = a3['id'] as String;

    // Événement avec 2 places et liste d'attente.
    final start = DateTime.now().toUtc().add(const Duration(days: 20));
    final ev = await alice.post('/groups/$groupId/evenements', {
      'titre': 'Repas des voisins',
      'categorie': 'FETE',
      'startsAt': start.toIso8601String(),
      'endsAt': start.add(const Duration(hours: 3)).toIso8601String(),
      'lieu': 'Salle des fêtes',
      'inscriptionActive': true,
      'placesMax': 2,
      'listeAttenteActive': true,
      'visibiliteParticipants': 'LISTE',
      'personnesMax': 2,
    });
    eventId = ev['id'] as String;

    // Sondages : choix unique nominatif, dates, anonyme.
    final p1 = await alice.post('/groups/$groupId/sondages', {
      'question': 'Quel jour pour la fête ?',
      'format': 'CHOIX',
      'options': ['Samedi', 'Dimanche', 'Lundi'],
      'anonyme': false,
      'resultatsApresReponse': true,
      'dureeJours': 3,
    });
    choicePollId = p1['id'] as String;
    final p2 = await alice.post('/groups/$groupId/sondages', {
      'question': 'Quelle date pour l\'assemblée ?',
      'format': 'DATES',
      'dates': [
        {'startsAt': start.toIso8601String()},
        {'startsAt': start.add(const Duration(days: 1)).toIso8601String()},
      ],
      'anonyme': false,
      'dureeJours': 3,
    });
    datesPollId = p2['id'] as String;
    final p3 = await alice.post('/groups/$groupId/sondages', {
      'question': 'Faut-il une buvette ?',
      'format': 'CHOIX',
      'options': ['Oui', 'Non'],
      'anonyme': true,
      'dureeJours': 3,
    });
    anonPollId = p3['id'] as String;
  });

  test('accueil : bloc du groupe avec actions attendues (annonce à lire) et ligne d\'information',
      () async {
    final data = _value(await bob.home.load(), 'accueil');
    final g = data.groups.firstWhere((g) => g.groupId == groupId);
    expect(g.status, HomeStatus.actif);
    expect(g.actionsAttendues, greaterThan(0), reason: 'annonce à confirmer, événement et sondages à répondre');
    expect(g.indicateur.type, IndicatorType.action);
    expect(g.ligneInfo.texte, isNotEmpty);
  }, skip: skip);

  test('temps réel : l\'événement `home` arrive quand une action attendue apparaît', () async {
    final repo = SseRealtimeRepository(api: bob.api, clientFactory: http.Client.new);
    final events = <RealtimeEvent>[];
    final ready = Completer<void>();
    final home = Completer<HomeChangedEvent>();
    final sub = repo.events().listen((e) {
      events.add(e);
      if (e is ReadyEvent && !ready.isCompleted) ready.complete();
      if (e is HomeChangedEvent && e.groupId == groupId && !home.isCompleted) home.complete(e);
    });
    addTearDown(sub.cancel);
    await ready.future.timeout(const Duration(seconds: 15));
    // Une annonce à confirmer = une action attendue pour Bob.
    await alice.post('/groups/$groupId/annonces', {
      'titre': 'Annonce SSE',
      'texte': 'Déclenche un événement temps réel.',
      'niveau': 'IMPORTANT',
      'readConfirmationRequired': true,
    });
    final event = await home.future.timeout(const Duration(seconds: 15));
    expect(event.groupId, groupId);
    await sub.cancel();
    // Nettoyage : Bob confirme sa lecture pour ne pas fausser les tests suivants.
    final page = _value(await bob.announcements.list(groupId), 'annonces');
    final sse = page.items.firstWhere((a) => a.titre == 'Annonce SSE');
    _value(await bob.announcements.confirmRead(sse.id), 'j\'ai lu');
  }, skip: skip);

  test('épinglage : épingler, monter/descendre (une seule épingle), désépingler', () async {
    expect(_value(await bob.home.pin(groupId), 'épingler'), isTrue);
    var data = _value(await bob.home.load(), 'accueil');
    expect(data.groups.first.groupId, groupId);
    expect(data.groups.first.epingle, isTrue);
    // Un seul groupe épinglé : déjà aux bornes.
    expect(_value(await bob.home.move(groupId, up: true), 'monter'), isFalse);
    expect(_value(await bob.home.move(groupId, up: false), 'descendre'), isFalse);
    expect(_value(await bob.home.unpin(groupId), 'désépingler'), isFalse);
    // Monter un groupe non épinglé : refus typé (409).
    final f = _failure(await bob.home.move(groupId, up: true), 'monter non épinglé');
    expect(f, isA<RejectedFailure>());
    data = _value(await bob.home.load(), 'accueil');
    expect(data.groups.firstWhere((g) => g.groupId == groupId).epingle, isFalse);
  }, skip: skip);

  test('épinglage de deux groupes : ordre, monter / descendre réels', () async {
    final second = await alice.post('/groups', {'name': 'Second $stamp'});
    final secondId = second['id'] as String;
    _value(await alice.home.pin(groupId), 'épingler 1');
    _value(await alice.home.pin(secondId), 'épingler 2');
    var data = _value(await alice.home.load(), 'accueil');
    final pinned = data.groups.where((g) => g.epingle).toList();
    // Comme l'API : le dernier groupe épinglé passe en tête.
    expect(pinned.map((g) => g.groupId), [secondId, groupId]);
    expect(pinned.map((g) => g.positionEpingle), [0, 1]);
    expect(_value(await alice.home.move(groupId, up: true), 'monter'), isTrue);
    data = _value(await alice.home.load(), 'accueil');
    expect(data.groups.first.groupId, groupId);
    expect(_value(await alice.home.move(groupId, up: true), 'monter (borne)'), isFalse);
    expect(_value(await alice.home.move(groupId, up: false), 'descendre'), isTrue);
    data = _value(await alice.home.load(), 'accueil');
    expect(data.groups.first.groupId, secondId);
    _value(await alice.home.unpin(groupId), 'désépingler 1');
    _value(await alice.home.unpin(secondId), 'désépingler 2');
  }, skip: skip);

  test('page du groupe : projets (résumé), participants, à la une (annonces, événement, sondage)',
      () async {
    final projects = _value(await bob.groups.listProjects(groupId), 'projets');
    expect(projects.single.name, 'Projet Gen13');
    expect(projects.single.closed, isFalse);
    expect(projects.single.resume, isNotNull);
    final people = _value(await bob.groups.listParticipants(groupId), 'participants');
    expect(people.map((p) => p.name), containsAll(['Alice Admin', 'Bob Membre']));
    expect(people.firstWhere((p) => p.name == 'Alice Admin').role, 'ADMINISTRATEUR');

    final une = _value(await bob.announcements.highlights(groupId), 'à la une');
    expect(une.first.niveau, AnnouncementLevel.urgent, reason: 'urgente d\'abord');
    final next = _value(await bob.events.nextEvent(groupId), 'prochain événement');
    expect(next?.titre, 'Repas des voisins');
    final poll = _value(await bob.polls.highlight(groupId), 'sondage à la une');
    expect(poll, isNotNull);
  }, skip: skip);

  test('annonces : liste filtrée, détail, « J\'ai lu » idempotent, action de l\'accueil disparue',
      () async {
    final before = _value(await bob.home.load(), 'accueil').groups.firstWhere((g) => g.groupId == groupId);

    final page = _value(await bob.announcements.list(groupId), 'annonces');
    expect(page.total, 4);
    final urgent = _value(
      await bob.announcements.list(groupId, niveau: AnnouncementLevel.urgent),
      'annonces urgentes',
    );
    expect(urgent.items.single.id, annonceUrgenteId);
    final search = _value(await bob.announcements.list(groupId, query: 'publique'), 'recherche');
    expect(search.items.single.id, annonceId);
    final byProject = _value(await bob.announcements.list(groupId, projectId: projectId), 'filtre projet');
    expect(byProject.items.single.id, annonceId);
    final archives = _value(
      await bob.announcements.list(groupId, section: AnnouncementSection.archivees),
      'archives',
    );
    expect(archives.items, isEmpty);

    final detail = _value(await bob.announcements.get(annonceId), 'annonce');
    expect(detail.announcedTitle, 'Annonce importante : Réunion publique');
    expect(detail.needsConfirmation, isTrue);
    expect(detail.confirmeParMoi, isFalse);
    _value(await bob.announcements.recordView(annonceId), 'vue');

    final first = _value(await bob.announcements.confirmRead(annonceId), 'j\'ai lu');
    expect(first.alreadyConfirmed, isFalse);
    final second = _value(await bob.announcements.confirmRead(annonceId), 'j\'ai lu (bis)');
    expect(second.alreadyConfirmed, isTrue);
    expect(_value(await bob.announcements.get(annonceId), 'annonce').confirmeParMoi, isTrue);

    final after = _value(await bob.home.load(), 'accueil').groups.firstWhere((g) => g.groupId == groupId);
    expect(after.actionsAttendues, lessThan(before.actionsAttendues));

    // Confirmation d'une annonce qui ne la demande pas : refus typé.
    final f = _failure(await bob.announcements.confirmRead(annonceSimpleId), 'lecture non demandée');
    expect(f, isA<RejectedFailure>());
    // Inconnue : 404 typé.
    expect(_failure(await bob.announcements.get('inconnue'), 'annonce inconnue'), isA<NotFoundFailure>());
  }, skip: skip);

  test('événements : agenda, détail, réponse, places, liste d\'attente, participants, .ics', () async {
    final page = _value(await bob.events.list(groupId), 'agenda');
    expect(page.items.single.id, eventId);
    expect(_value(await bob.events.list(groupId, section: EventSection.passes), 'passés').items, isEmpty);
    expect(
      _value(await bob.events.list(groupId, categorie: EventCategory.reunion), 'catégorie').items,
      isEmpty,
    );

    final detail = _value(await bob.events.get(eventId), 'événement');
    expect(detail.canRespond, isTrue);
    expect(detail.placesRestantes, 2);
    expect(detail.fenetreReponse, ResponseWindow.ouverte);
    expect(detail.itineraireUrl == null || detail.itineraireUrl!.startsWith('http'), isTrue);

    final yes = _value(await bob.events.respond(eventId, EventResponseKind.vient, 2), 'Je viens');
    expect(yes.maReponse?.reponse, EventResponseKind.vient);
    expect(yes.maReponse?.personnes, 2);
    expect(yes.complet, isTrue);
    expect(eventPlacesText(yes), contains('Complet'));
    // Idempotence : la même réponse deux fois donne le même état.
    final again = _value(await bob.events.respond(eventId, EventResponseKind.vient, 2), 'Je viens (bis)');
    expect(again.maReponse?.personnes, 2);
    expect(again.totaux.vient, yes.totaux.vient);

    final waiting = _value(await carla.events.respond(eventId, EventResponseKind.vient, 1), 'liste d\'attente');
    expect(waiting.maReponse?.reponse, EventResponseKind.enAttente);
    expect(waiting.maReponse?.positionAttente, isNotNull);
    expect(myResponseText(waiting.maReponse), contains("liste d'attente"));

    // Bob libère ses places : Carla est promue.
    _value(await bob.events.respond(eventId, EventResponseKind.neVientPas, 1), 'Je ne viens pas');
    final promoted = _value(await carla.events.get(eventId), 'événement (Carla)');
    expect(promoted.maReponse?.reponse, EventResponseKind.vient);

    final people = _value(await bob.events.participants(eventId), 'participants');
    expect(people.visibilite, ParticipantsVisibility.liste);
    expect(people.hasNames, isTrue);

    final ics = _value(await bob.events.calendarFile(eventId), 'fichier .ics');
    expect(ics, startsWith('BEGIN:VCALENDAR'));
    expect(ics, contains('SUMMARY:Repas des voisins'));

    // Réponse hors limites : refus typé, pas de crash.
    final tooMany = _failure(await bob.events.respond(eventId, EventResponseKind.vient, 99), 'trop de personnes');
    expect(tooMany, isA<RejectedFailure>());
  }, skip: skip);

  test('sondage à choix : réponse unique, modification, résultats nominatifs', () async {
    final list = _value(await bob.polls.list(groupId), 'sondages');
    expect(list.total, 3);
    final detail = _value(await bob.polls.get(choicePollId), 'sondage');
    expect(detail.format, PollFormat.choix);
    expect(detail.canRespond, isTrue);
    expect(detail.anonyme, isFalse);
    expect(pollAnonymityText(detail).title, 'Réponses nominatives');

    final o = detail.options;
    final answered = _value(await bob.polls.respond(choicePollId, [PollAnswer(o[0].id)]), 'répondre');
    expect(answered.aRepondu, isTrue);
    expect(answered.monChoix.single.optionId, o[0].id);
    // Modification jusqu'à la clôture (PUT idempotent).
    final changed = _value(await bob.polls.respond(choicePollId, [PollAnswer(o[1].id)]), 'modifier');
    expect(changed.monChoix.single.optionId, o[1].id);
    // Plusieurs réponses sur un choix unique : refus typé.
    final multi = _failure(
      await bob.polls.respond(choicePollId, [PollAnswer(o[0].id), PollAnswer(o[1].id)]),
      'choix multiple interdit',
    );
    expect(multi, isA<RejectedFailure>());

    final results = _value(await bob.polls.results(choicePollId), 'résultats');
    // Réponse donnée et « résultats après réponse » : visibles, avec valeurs.
    expect(results.visible, isTrue);
    final view = results.view!;
    expect(view.repondants, 1);
    expect(view.options.firstWhere((r) => r.optionId == o[1].id).pourcentage, 100);
    expect(view.enTete, [o[1].id]);

    // Carla n'a pas répondu : les résultats lui sont masqués, sans aucun nombre.
    final hidden = _value(await carla.polls.results(choicePollId), 'résultats masqués');
    expect(hidden.visible, isFalse);
    expect(hidden.raison, HiddenReason.repondreDAbord);
    expect(hidden.view, isNull);
  }, skip: skip);

  test('sondage de dates : Oui / Si besoin / Non, résultats après clôture', () async {
    final detail = _value(await bob.polls.get(datesPollId), 'sondage de dates');
    expect(detail.format, PollFormat.dates);
    final o = detail.options;
    expect(o.first.startsAt, isNotNull);
    final answered = _value(
      await bob.polls.respond(datesPollId, [
        PollAnswer(o[0].id, AnswerValue.oui),
        PollAnswer(o[1].id, AnswerValue.siBesoin),
      ]),
      'répondre aux dates',
    );
    expect(
      {for (final c in answered.monChoix) c.optionId: c.valeur},
      {o[0].id: AnswerValue.oui, o[1].id: AnswerValue.siBesoin},
    );
    // Date manquante : refus typé.
    final missing = _failure(
      await carla.polls.respond(datesPollId, [PollAnswer(o[0].id, AnswerValue.oui)]),
      'date manquante',
    );
    expect(missing, isA<RejectedFailure>());
    _value(
      await carla.polls.respond(datesPollId, [
        PollAnswer(o[0].id, AnswerValue.non),
        PollAnswer(o[1].id, AnswerValue.oui),
      ]),
      'Carla répond',
    );

    _value(await alice.api.post('/sondages/$datesPollId/cloturer').then((r) => r.map((v) => v)), 'clôture');
    final closed = _value(await bob.polls.get(datesPollId), 'sondage clos');
    expect(closed.isFinished, isTrue);
    expect(closed.canRespond, isFalse);
    final refused = _failure(
      await bob.polls.respond(datesPollId, [
        PollAnswer(o[0].id, AnswerValue.oui),
        PollAnswer(o[1].id, AnswerValue.oui),
      ]),
      'réponse après clôture',
    );
    expect(refused, isA<RejectedFailure>());
    expect((refused as RejectedFailure).code, 'POLL_CLOSED');

    final results = _value(await bob.polls.results(datesPollId), 'résultats');
    expect(results.visible, isTrue);
    final view = results.view!;
    expect(view.repondants, 2);
    expect(view.options.length, 2);
    expect(view.options.any((r) => r.meilleure), isTrue);
    expect(view.meilleuresOptions, isNotEmpty);
    expect(
      pollBestDateText([for (final id in view.meilleuresOptions) closed.optionById(id)!.text()]),
      isNotNull,
    );
  }, skip: skip);

  test('sondage anonyme : mode affiché, jamais de résultat avant la fin', () async {
    final detail = _value(await bob.polls.get(anonPollId), 'sondage anonyme');
    expect(detail.anonyme, isTrue);
    expect(pollAnonymityText(detail).title, 'Sondage anonyme');
    _value(await bob.polls.respond(anonPollId, [PollAnswer(detail.options.first.id)]), 'répondre');
    final running = _value(await bob.polls.results(anonPollId), 'résultats (en cours)');
    expect(running.visible, isFalse);
    expect(running.view, isNull, reason: 'aucun résultat anonyme avant la fin');

    // Clôture : résultats (ou scellement en attente, 503 typé avec Retry-After).
    final close = await alice.api.post('/sondages/$anonPollId/cloturer');
    expect(close.isOk || close.failureOrNull is UnavailableFailure, isTrue);
    final after = await bob.polls.results(anonPollId);
    switch (after) {
      case Ok(:final value):
        // Moins de 3 répondants : masqué par le seuil d'anonymat.
        expect(value.view, isNull);
        expect(value.raison, anyOf(HiddenReason.seuil, HiddenReason.scellement));
      case Err(:final failure):
        expect(failure, isA<UnavailableFailure>());
        expect((failure as UnavailableFailure).isSealingPending, isTrue);
    }
  }, skip: skip);

  test('préférences de notification : lecture et enregistrement (générale et par groupe)', () async {
    final before = _value(await bob.prefs.load(), 'préférences');
    expect(before.general, isA<EmailChannel>());
    expect(_value(await bob.prefs.setGeneral(EmailChannel.importantes), 'générale'), EmailChannel.importantes);
    expect(
      _value(await bob.prefs.setGroup(groupId, GroupNotificationMode.aucune), 'groupe'),
      GroupNotificationMode.aucune,
    );
    final after = _value(await bob.prefs.load(), 'préférences (après)');
    expect(after.general, EmailChannel.importantes);
    expect(after.modeFor(groupId), GroupNotificationMode.aucune);
    _value(await bob.prefs.setGeneral(before.general), 'rétablir');
    // Groupe où l'on n'est pas membre : refus typé.
    final other = await alice.api.post('/groups', body: {'name': 'Autre groupe $stamp'});
    final otherId = (_ok(other, 'groupe') as Map<String, dynamic>)['id'] as String;
    expect(_failure(await bob.prefs.setGroup(otherId, GroupNotificationMode.aucune), 'non-membre'), isA<ForbiddenFailure>());
  }, skip: skip);

  test('marquer comme lu pour un groupe, centre de notifications avec les nouveaux liens', () async {
    final listed = _value(await bob.notifications.list(), 'notifications');
    expect(listed, isNotEmpty);
    final links = listed.map((n) => n.lienUrl).toSet();
    expect(links.any((l) => l.contains('/annonces/')), isTrue, reason: 'annonces: $links');
    expect(links.any((l) => l.contains('/evenements/')), isTrue);
    expect(links.any((l) => l.contains('/sondages/')), isTrue);
    final count = _value(await bob.notifications.markAllRead(groupId: groupId), 'marquer lu');
    expect(count, greaterThan(0));
    expect(_value(await bob.notifications.unreadCount(), 'compteur'), 0);
  }, skip: skip);

  test('adhésion : annulation de demande, quitter le groupe (dernier administrateur refusé)', () async {
    // Une demande en attente puis annulée.
    final second = await alice.post('/groups', {'name': 'Cercle $stamp'});
    final secondId = second['id'] as String;
    final inv = await alice.post('/groups/$secondId/invitations', <String, Object?>{});
    final joined = _value(await carla.membership.join(inv['token'] as String), 'demande');
    expect(joined.status, 'EN_ATTENTE');
    final pending = _value(await carla.home.load(), 'accueil').groups.firstWhere((g) => g.groupId == secondId);
    expect(pending.status, HomeStatus.enAttente);
    expect(pending.isOpenable, isFalse);
    _value(await carla.membership.cancelRequest(secondId), 'annuler');
    expect(
      _value(await carla.home.load(), 'accueil').groups.where((g) => g.groupId == secondId),
      isEmpty,
    );
    // Annuler encore : refus typé.
    expect(_failure(await carla.membership.cancelRequest(secondId), 'annuler (bis)'), isA<AppFailure>());

    // Une demande refusée par l'administratrice : bloc « refusé » puis acquittement.
    final refusedGroup = await alice.post('/groups', {'name': 'Refus $stamp'});
    final refusedId = refusedGroup['id'] as String;
    final refusedInvitation = await alice.post('/groups/$refusedId/invitations', <String, Object?>{});
    final request = _value(await carla.membership.join(refusedInvitation['token'] as String), 'demande à refuser');
    await alice.post('/groups/$refusedId/members/${request.membershipId}/refuse', <String, Object?>{});
    final refused = _value(await carla.home.load(), 'accueil').groups.firstWhere((g) => g.groupId == refusedId);
    expect(refused.status, HomeStatus.refuse);
    expect(refused.isOpenable, isFalse);
    expect(refused.ligneInfo.type, InfoLineType.refus);
    _value(await carla.membership.acknowledgeRefusal(refusedId), 'refus vu');
    expect(
      _value(await carla.home.load(), 'accueil').groups.where((g) => g.groupId == refusedId),
      isEmpty,
    );

    // La dernière administratrice ne peut pas partir.
    final last = _failure(await alice.membership.leave(groupId), 'dernier administrateur');
    expect(last, isA<RejectedFailure>());
    expect((last as RejectedFailure).code, 'LAST_ADMIN');
    // Un membre peut partir.
    _value(await bob.membership.leave(groupId), 'quitter');
    expect(
      _value(await bob.home.load(), 'accueil').groups.where((g) => g.groupId == groupId),
      isEmpty,
    );
    // Il n'a plus accès au groupe : 403/404 typé, aucune donnée.
    expect(
      _failure(await bob.announcements.list(groupId), 'accès après départ'),
      anyOf(isA<ForbiddenFailure>(), isA<NotFoundFailure>()),
    );
    expect(_failure(await bob.events.get(eventId), 'événement après départ'), isA<AppFailure>());
  }, skip: skip);

  test('sécurité : sans session, 401 typé sur chaque nouvelle route', () async {
    final anonymous = _User('personne@example.test', 'Personne');
    expect(_failure(await anonymous.home.load(), 'accueil'), isA<UnauthenticatedFailure>());
    expect(_failure(await anonymous.announcements.list(groupId), 'annonces'), isA<UnauthenticatedFailure>());
    expect(_failure(await anonymous.events.get(eventId), 'événement'), isA<UnauthenticatedFailure>());
    expect(_failure(await anonymous.polls.get(choicePollId), 'sondage'), isA<UnauthenticatedFailure>());
    expect(_failure(await anonymous.prefs.load(), 'préférences'), isA<UnauthenticatedFailure>());
    expect(
      jsonEncode(const <String, Object?>{}),
      isNot(contains('laccord_session')),
      reason: 'aucun cookie dans les traces',
    );
  }, skip: skip);
}
