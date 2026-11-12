import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/event_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/presentation/external_actions.dart';
import 'package:laccord_mobile/presentation/router.dart';
import 'package:laccord_mobile/presentation/widgets/selectable_chip.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';

TestHarness _harness(List<AgendaEvent> events, {DateTime? now}) {
  final h = TestHarness(storage: signedInStorage(), now: now ?? DateTime.utc(2026, 10, 15, 12));
  h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos')];
  h.groups.groups = const [
    Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
  ];
  h.groups.projects = {
    'g1': const [Project(id: 'p1', groupId: 'g1', name: 'Embellir la place')],
  };
  h.events.events = events;
  return h;
}

Future<void> _go(
  WidgetTester tester,
  TestHarness h,
  String path, {
  double scale = 1,
  bool tall = true,
}) async {
  if (tall) {
    // Surface haute : tout l'écran est construit (listes paresseuses).
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
  }
  await tester.pumpWidget(h.app(textScale: scale));
  await tester.pumpAndSettle();
  h.container.read(routerProvider).go(path);
  await tester.pumpAndSettle();
}

void main() {
  group('agenda', () {
    testWidgets('à venir groupé par mois civil de Paris, jour et heure en texte', (tester) async {
      final h = _harness([
        agendaEvent('e1', titre: 'Marché', startsAt: DateTime.utc(2026, 10, 30, 8), endsAt: DateTime.utc(2026, 10, 30, 12)),
        // 23 h 30 UTC le 31 octobre = 0 h 30 le 1er novembre à Paris.
        agendaEvent('e2', titre: 'Veillée', startsAt: DateTime.utc(2026, 10, 31, 23, 30)),
        agendaEvent('e3', titre: 'Repas', startsAt: DateTime.utc(2026, 12, 12, 18)),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/agenda');

      expect(find.text('Octobre 2026'), findsOneWidget);
      expect(find.text('Novembre 2026'), findsOneWidget);
      expect(find.text('Décembre 2026'), findsOneWidget);
      expect(find.text('vendredi 30 octobre, de 9 h à 13 h'), findsOneWidget);
      expect(find.text('dimanche 1er novembre, 0 h 30'), findsOneWidget);
      double y(String t) => tester.getTopLeft(find.text(t)).dy;
      expect(y('Octobre 2026'), lessThan(y('Novembre 2026')));
      expect(y('Novembre 2026'), lessThan(y('Décembre 2026')));
    });

    testWidgets('statuts toujours en texte : Annulé, Complet, Liste d\'attente, ma réponse', (tester) async {
      final h = _harness([
        agendaEvent('e1', titre: 'Annulée', display: EventDisplayStatus.annule, status: EventStatus.annule),
        agendaEvent('e2', titre: 'Pleine', full: true, startsAt: DateTime.utc(2026, 11, 16, 10)),
        agendaEvent(
          'e3',
          titre: 'En attente',
          startsAt: DateTime.utc(2026, 11, 17, 10),
          mine: const MyEventResponse(reponse: EventResponseKind.enAttente, personnes: 2, positionAttente: 3),
        ),
        agendaEvent(
          'e4',
          titre: 'Je viens',
          startsAt: DateTime.utc(2026, 11, 18, 10),
          mine: const MyEventResponse(reponse: EventResponseKind.vient, personnes: 2),
        ),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/agenda');
      expect(find.text('Annulé'), findsOneWidget);
      expect(find.text('Complet'), findsOneWidget);
      expect(find.text("Liste d'attente"), findsOneWidget);
      expect(find.text("Vous êtes en liste d'attente, rang 3 (2 personnes)."), findsOneWidget);
      expect(find.text('Vous venez (2 personnes).'), findsOneWidget);
      final label = tester.getSemantics(find.bySemanticsLabel(RegExp('^Annulée'))).label;
      expect(label, contains('Annulé'));
    });

    testWidgets('passés, filtre de catégorie, retrait des filtres', (tester) async {
      final h = _harness([
        agendaEvent('e1', titre: 'Fête à venir', category: EventCategory.fete),
        agendaEvent('e2', titre: 'Réunion à venir', category: EventCategory.reunion, startsAt: DateTime.utc(2026, 11, 20, 10)),
        agendaEvent('e3', titre: 'Chantier terminé', display: EventDisplayStatus.termine, startsAt: DateTime.utc(2026, 9, 1, 10)),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/agenda');
      expect(find.text('Fête à venir'), findsOneWidget);
      expect(find.text('Chantier terminé'), findsNothing);

      await tester.tap(find.text('Toutes les catégories'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Réunion').last);
      await tester.pumpAndSettle();
      expect(h.events.listCalls.last['categorie'], EventCategory.reunion);
      expect(find.text('Réunion à venir'), findsOneWidget);
      expect(find.text('Fête à venir'), findsNothing);

      await tester.tap(find.widgetWithText(SelectableChip, 'Passés'));
      await tester.pumpAndSettle();
      expect(h.events.listCalls.last['section'], EventSection.passes);
      expect(find.text('Aucun événement ne correspond'), findsOneWidget);
      await tester.tap(find.text('Retirer les filtres'));
      await tester.pumpAndSettle();
      expect(find.text('Chantier terminé'), findsOneWidget);
    });

    testWidgets('vide et erreur', (tester) async {
      final h = _harness(const []);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/agenda');
      expect(find.text('Aucun événement à venir'), findsOneWidget);
      h.events.listFailure = const NetworkFailure();
      await tester.tap(find.widgetWithText(SelectableChip, 'Passés'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
    });
  });

  group('détail : informations', () {
    testWidgets('date Paris au passage à l\'heure d\'été, lieu, organisateur', (tester) async {
      final h = _harness([
        // 0 h 30 UTC : 1 h 30 (hiver). 1 h 30 UTC : 3 h 30 (été) car 2 h n'existe pas.
        agendaEvent('e1', titre: 'Avant', startsAt: DateTime.utc(2026, 3, 29, 0, 30)),
        agendaEvent('e2', titre: 'Après', startsAt: DateTime.utc(2026, 3, 29, 1, 30)),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(find.textContaining('dimanche 29 mars, 1 h 30', findRichText: true), findsOneWidget);
      expect(find.textContaining('Salle des fêtes', findRichText: true), findsWidgets);
      expect(find.textContaining('Camille', findRichText: true), findsOneWidget);
      h.container.read(routerProvider).go('/groupes/g1/evenements/e2');
      await tester.pumpAndSettle();
      expect(find.textContaining('dimanche 29 mars, 3 h 30', findRichText: true), findsOneWidget);
    });

    testWidgets('événement sur plusieurs jours et plusieurs mois', (tester) async {
      final h = _harness([
        agendaEvent(
          'e1',
          startsAt: DateTime.utc(2026, 10, 31, 20),
          endsAt: DateTime.utc(2026, 11, 1, 10),
        ),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(
        find.textContaining('du samedi 31 octobre, 21 h au dimanche 1er novembre, 11 h', findRichText: true),
        findsOneWidget,
      );
    });

    testWidgets('annulé : bannière avec motif, plus de réponse possible', (tester) async {
      final h = _harness([
        agendaEvent(
          'e1',
          display: EventDisplayStatus.annule,
          status: EventStatus.annule,
          canRespond: false,
          motifAnnulation: 'Mauvais temps',
          window: ResponseWindow.fermee,
        ),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(find.textContaining('Annulé le'), findsWidgets);
      expect(find.textContaining('Motif : Mauvais temps'), findsOneWidget);
      expect(find.textContaining('Les réponses sont closes : les participants ont été prévenus.'), findsOneWidget);
      expect(find.widgetWithText(OutlinedButton, 'Je viens'), findsNothing);
    });

    testWidgets('réponses closes et événement sans inscription : explications', (tester) async {
      final h = _harness([
        agendaEvent('e1', canRespond: false, window: ResponseWindow.fermee),
        agendaEvent('e2', canRespond: false, window: ResponseWindow.sansInscription, registration: false),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(find.textContaining('Les réponses sont closes'), findsOneWidget);
      h.container.read(routerProvider).go('/groupes/g1/evenements/e2');
      await tester.pumpAndSettle();
      expect(find.text("Cet événement ne demande pas d'inscription."), findsOneWidget);
    });

    testWidgets('participants : noms selon la visibilité renvoyée par l\'API', (tester) async {
      final h = _harness([agendaEvent('e1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(find.text('Alice Martin (2 personnes)'), findsOneWidget);
      expect(find.text('Chloé Durand'), findsOneWidget);
      expect(find.text('3 personnes inscrites · 1 peut-être'), findsOneWidget);

      h.events.participantsResult = const EventParticipants(
        visibilite: ParticipantsVisibility.nombre,
        totaux: EventTotals(vient: 3, peutEtre: 1, enAttente: 0),
        vient: null,
        peutEtre: null,
        enAttente: null,
        neVientPas: null,
      );
      h.events.events = [agendaEvent('e1', visibility: ParticipantsVisibility.nombre, canSeeNames: false)];
      h.container.read(routerProvider).go('/groupes/g1/evenements/e1');
      await tester.pumpAndSettle();
      // Navigation vers la même adresse : on recharge via un autre événement.
      h.events.events = [...h.events.events, agendaEvent('e2', visibility: ParticipantsVisibility.nombre, canSeeNames: false)];
      h.container.read(routerProvider).go('/groupes/g1/evenements/e2');
      await tester.pumpAndSettle();
      expect(find.textContaining('seul le nombre de participants est affiché'), findsOneWidget);
      expect(find.text('Alice Martin (2 personnes)'), findsNothing);
    });

    testWidgets('404 / 403 : message, aucune donnée résiduelle', (tester) async {
      final h = _harness([agendaEvent('e1', titre: 'Secret')]);
      addTearDown(h.dispose);
      h.events.getFailure = const NotFoundFailure();
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(find.text('Secret'), findsNothing);
      expect(find.text("Cet élément n'existe pas ou n'est plus disponible."), findsOneWidget);
      h.events.getFailure = const ForbiddenFailure();
      await tester.tap(find.text('Réessayer'));
      await tester.pumpAndSettle();
      expect(find.text("Vous n'avez pas accès à cet élément."), findsOneWidget);
    });

    testWidgets('événement proposé (non publié) : introuvable pour un membre', (tester) async {
      final h = _harness([
        agendaEvent('e1', titre: 'Proposition secrète', status: EventStatus.propose, display: EventDisplayStatus.enAttenteValidation),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(find.text('Proposition secrète'), findsNothing);
    });
  });

  group('réponse à un événement', () {
    testWidgets('Je viens avec 2 personnes : état annoncé, places restantes dites', (tester) async {
      final h = _harness([agendaEvent('e1', placesMax: 4, placesRestantes: 4, personnesMax: 4)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(find.text('Votre réponse'), findsOneWidget);

      await tester.tap(find.byTooltip('Une personne de plus'));
      await tester.pump();
      await tester.tap(find.widgetWithText(OutlinedButton, 'Je viens'));
      await tester.pumpAndSettle();

      expect(h.events.responses, [('e1', EventResponseKind.vient, 2)]);
      expect(find.text('Vous venez (2 personnes).'), findsOneWidget);
      expect(find.textContaining('Réponse enregistrée.'), findsOneWidget);
      expect(h.announcer.messages.last, startsWith('Réponse enregistrée.'));
      expect(find.bySemanticsLabel('Je viens, sélectionné'), findsOneWidget);
      // Les autres réponses restent proposées.
      expect(find.widgetWithText(OutlinedButton, 'Peut-être'), findsOneWidget);
    });

    testWidgets('même réponse : aucune requête inutile', (tester) async {
      final h = _harness([
        agendaEvent('e1', mine: const MyEventResponse(reponse: EventResponseKind.vient, personnes: 1)),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      await tester.tap(find.widgetWithText(FilledButton, 'Je viens'));
      await tester.pumpAndSettle();
      expect(h.events.responses, isEmpty);
      expect(find.text('Votre réponse est déjà enregistrée.'), findsOneWidget);
    });

    testWidgets('double appui et réseau lent : une seule requête, état optimiste puis serveur', (tester) async {
      final h = _harness([agendaEvent('e1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      final gate = Completer<void>();
      h.events.respondGate = gate;

      await tester.tap(find.widgetWithText(OutlinedButton, 'Peut-être'));
      await tester.pump();
      // Pendant l'envoi : état optimiste visible, second appui ignoré.
      expect(find.text('Envoi de votre réponse…'), findsOneWidget);
      expect(find.text('Vous avez répondu peut-être.'), findsOneWidget);
      await tester.tap(find.widgetWithText(OutlinedButton, 'Je viens'));
      await tester.tap(find.widgetWithText(FilledButton, 'Peut-être'));
      await tester.pump();
      expect(h.events.responses.length, 1);

      gate.complete();
      await tester.pumpAndSettle();
      expect(h.events.responses.length, 1);
      expect(find.textContaining('Réponse enregistrée.'), findsOneWidget);
    });

    testWidgets('échec : l\'état revient à celui du serveur, message en français', (tester) async {
      final h = _harness([agendaEvent('e1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      h.events.respondFailure = const NetworkFailure();
      await tester.tap(find.widgetWithText(OutlinedButton, 'Je viens'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      expect(find.text('Vous venez.'), findsNothing);
      expect(find.widgetWithText(OutlinedButton, 'Je viens'), findsOneWidget, reason: 'plus sélectionné');
      // Réessayer fonctionne.
      h.events.respondFailure = null;
      await tester.tap(find.widgetWithText(OutlinedButton, 'Je viens'));
      await tester.pumpAndSettle();
      expect(find.text('Vous venez.'), findsOneWidget);
    });

    testWidgets('événement complet avec liste d\'attente : rang annoncé', (tester) async {
      final h = _harness([
        agendaEvent('e1', placesMax: 2, placesRestantes: 0, full: true, waitlist: true),
      ]);
      addTearDown(h.dispose);
      h.events.othersOccupying = 2;
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(find.textContaining("« Je viens » vous place en liste d'attente"), findsOneWidget);
      await tester.tap(find.widgetWithText(OutlinedButton, 'Je viens'));
      await tester.pumpAndSettle();
      // Résumé de la réponse + état annoncé dans la région vivante.
      expect(find.textContaining("Vous êtes en liste d'attente, rang 1."), findsNWidgets(2));
      expect(find.text("Liste d'attente"), findsOneWidget);
      expect(find.bySemanticsLabel('Je viens, sélectionné'), findsOneWidget);
    });

    testWidgets('complet sans liste d\'attente : refus 409 expliqué', (tester) async {
      final h = _harness([agendaEvent('e1', placesMax: 2, placesRestantes: 0, full: true)]);
      addTearDown(h.dispose);
      h.events.othersOccupying = 2;
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(find.textContaining('« Je viens » est refusé'), findsOneWidget);
      await tester.tap(find.widgetWithText(OutlinedButton, 'Je viens'));
      await tester.pumpAndSettle();
      expect(find.text("L'événement est complet."), findsOneWidget);
      expect(find.text('Vous venez.'), findsNothing);
    });

    testWidgets('réponses closes entre-temps (409) : l\'état est relu', (tester) async {
      final h = _harness([agendaEvent('e1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      // Le serveur ferme les réponses avant l'envoi.
      h.events.events = [agendaEvent('e1', canRespond: false, window: ResponseWindow.fermee)];
      await tester.tap(find.widgetWithText(OutlinedButton, 'Je viens'));
      await tester.pumpAndSettle();
      expect(find.text('Les réponses sont closes.'), findsOneWidget);
      expect(find.textContaining('Les réponses sont closes : l'), findsOneWidget);
      expect(find.widgetWithText(OutlinedButton, 'Je viens'), findsNothing);
    });

    testWidgets('projet clos (403) : message explicite, la page reste affichée', (tester) async {
      final h = _harness([agendaEvent('e1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      h.events.respondFailure = const ForbiddenFailure(code: 'PROJECT_CLOSED', apiMessage: 'Ce projet est clos : on ne peut plus y répondre.');
      await tester.tap(find.widgetWithText(OutlinedButton, 'Je viens'));
      await tester.pumpAndSettle();
      expect(find.text('Ce projet est clos : on ne peut plus y répondre.'), findsOneWidget);
      expect(find.text('Repas des anciens'), findsWidgets);
      expect(find.widgetWithText(OutlinedButton, 'Je viens'), findsOneWidget);
    });

    testWidgets('liste d\'attente puis promotion : « Actualiser » relit la réponse du serveur', (tester) async {
      final h = _harness([
        agendaEvent(
          'e1',
          placesMax: 2,
          full: true,
          waitlist: true,
          mine: const MyEventResponse(reponse: EventResponseKind.enAttente, personnes: 1, positionAttente: 2),
        ),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      expect(find.textContaining("Vous êtes en liste d'attente, rang 2."), findsOneWidget);
      // Une place se libère : le serveur promeut le membre.
      h.events.events = [
        agendaEvent('e1', placesMax: 2, mine: const MyEventResponse(reponse: EventResponseKind.vient, personnes: 1)),
      ];
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text('Vous venez.'), findsOneWidget);
      expect(find.textContaining("liste d'attente, rang"), findsNothing);
    });

    testWidgets('nombre de personnes borné entre 1 et le maximum', (tester) async {
      final h = _harness([agendaEvent('e1', personnesMax: 2)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      IconButton button(String tip) => tester.widget<IconButton>(find.widgetWithIcon(IconButton, tip == 'plus' ? Icons.add_circle_outline : Icons.remove_circle_outline));
      expect(button('minus').onPressed, isNull);
      await tester.tap(find.byTooltip('Une personne de plus'));
      await tester.pump();
      expect(button('plus').onPressed, isNull, reason: 'maximum atteint');
      expect(find.bySemanticsLabel(RegExp('Nombre de personnes : 2')), findsOneWidget);
    });
  });

  group('Ajouter à mon agenda', () {
    testWidgets('le .ics authentifié est transmis au calendrier du système', (tester) async {
      final h = _harness([agendaEvent('e1', titre: 'Repas des anciens')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      await tester.scrollUntilVisible(find.text('Ajouter à mon agenda'), 200, scrollable: find.byType(Scrollable).first);
      await tester.tap(find.text('Ajouter à mon agenda'));
      await tester.pumpAndSettle();
      expect(h.events.calendarCalls, 1);
      expect(h.external.sharedFiles.single.content, startsWith('BEGIN:VCALENDAR'));
      expect(h.external.sharedFiles.single.fileName, 'Repas des anciens');
      expect(find.textContaining('choisissez votre application de calendrier'), findsOneWidget);
      expect(h.announcer.messages.last, contains('calendrier'));
    });

    testWidgets('aucun calendrier disponible : message honnête', (tester) async {
      final h = _harness([agendaEvent('e1')]);
      addTearDown(h.dispose);
      h.external.shareOutcome = CalendarShareOutcome.unavailable;
      await _go(tester, h, '/groupes/g1/evenements/e1');
      await tester.scrollUntilVisible(find.text('Ajouter à mon agenda'), 200, scrollable: find.byType(Scrollable).first);
      await tester.tap(find.text('Ajouter à mon agenda'));
      await tester.pumpAndSettle();
      expect(find.text("Impossible de transmettre l'événement à un calendrier sur cet appareil."), findsOneWidget);
    });

    testWidgets('partage annulé : le fichier n\'est pas annoncé comme « prêt »', (tester) async {
      final h = _harness([agendaEvent('e1')]);
      addTearDown(h.dispose);
      h.external.shareOutcome = CalendarShareOutcome.cancelled;
      await _go(tester, h, '/groupes/g1/evenements/e1');
      await tester.scrollUntilVisible(find.text('Ajouter à mon agenda'), 200, scrollable: find.byType(Scrollable).first);
      await tester.tap(find.text('Ajouter à mon agenda'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Partage annulé'), findsOneWidget);
      expect(find.textContaining('est prêt'), findsNothing);
    });

    testWidgets('fichier absent (404), invalide ou réseau coupé : messages typés, rien n\'est partagé', (tester) async {

      final h = _harness([agendaEvent('e1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      await tester.scrollUntilVisible(find.text('Ajouter à mon agenda'), 200, scrollable: find.byType(Scrollable).first);
      h.events.calendarFailure = const NetworkFailure();
      await tester.tap(find.text('Ajouter à mon agenda'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      h.events.calendarFailure = null;
      h.events.calendarContent = '<html>pas un calendrier</html>';
      await tester.tap(find.text('Ajouter à mon agenda'));
      await tester.pumpAndSettle();
      expect(find.textContaining('réponse du service est inattendue'), findsOneWidget);
      expect(h.external.sharedFiles, isEmpty);
    });

    testWidgets('l\'itinéraire s\'ouvre dans le navigateur ; un lien non https est ignoré', (tester) async {
      final h = _harness([
        agendaEvent('e1', itineraireUrl: 'https://www.openstreetmap.org/?mlat=1'),
        agendaEvent('e2', itineraireUrl: 'javascript:alert(1)'),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/evenements/e1');
      await tester.tap(find.textContaining('Itinéraire vers Salle des fêtes'));
      await tester.pumpAndSettle();
      expect(h.external.openedLinks, ['https://www.openstreetmap.org/?mlat=1']);
      h.container.read(routerProvider).go('/groupes/g1/evenements/e2');
      await tester.pumpAndSettle();
      expect(find.textContaining('Itinéraire vers'), findsNothing);
    });

    test('adresses externes : seules les adresses https sûres sont acceptées', () {
      expect(safeExternalUri('https://exemple.fr/x'), isNotNull);
      for (final bad in [
        'http://exemple.fr',
        'javascript:alert(1)',
        'file:///etc/passwd',
        'https://user:pass@exemple.fr',
        'https:///x',
        '//exemple.fr',
        '',
      ]) {
        expect(safeExternalUri(bad), isNull, reason: bad);
      }
      expect(safeIcsFileName('Repas des anciens !'), 'repas-des-anciens.ics');
      expect(safeIcsFileName('../../etc/passwd'), 'etc-passwd.ics');
      expect(safeIcsFileName('***'), 'evenement.ics');
    });
  });

  testWidgets('agenda et détail lisibles à 200 % sans débordement', (tester) async {
    tester.view.physicalSize = const Size(360 * 3, 640 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final h = _harness([
      agendaEvent(
        'e1',
        titre: 'Grand repas annuel des anciens et de tous les voisins du quartier',
        lieu: 'Salle polyvalente de la mairie annexe',
        placesMax: 10,
        placesRestantes: 2,
        full: false,
        waitlist: true,
        personnesMax: 4,
        endsAt: DateTime.utc(2026, 11, 16, 15),
      ),
    ]);
    addTearDown(h.dispose);
    await _go(tester, h, '/groupes/g1/agenda', scale: 2, tall: false);
    expect(tester.takeException(), isNull);
    h.container.read(routerProvider).go('/groupes/g1/evenements/e1');
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.scrollUntilVisible(find.text('Ajouter à mon agenda'), 200, scrollable: find.byType(Scrollable).first);
    expect(tester.takeException(), isNull);
  });
}
