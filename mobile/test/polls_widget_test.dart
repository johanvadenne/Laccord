import 'dart:async';
import 'dart:ui' show CheckedState;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart';
import 'package:laccord_mobile/domain/poll_models.dart';
import 'package:laccord_mobile/presentation/router.dart';
import 'package:laccord_mobile/presentation/widgets/selectable_chip.dart';

import 'support/community_fakes.dart';
import 'support/fakes.dart';

TestHarness _harness(List<Poll> polls) {
  final h = TestHarness(storage: signedInStorage(), now: DateTime.utc(2026, 10, 15, 12));
  h.home.groups = [homeGroup('g1', name: 'Les Voisins du Clos')];
  h.groups.groups = const [
    Group(id: 'g1', name: 'Les Voisins du Clos', type: 'ASSOCIATION', role: 'MEMBRE', status: 'ACTIF'),
  ];
  h.polls.polls = polls;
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
    tester.view.physicalSize = const Size(800, 3200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
  }
  await tester.pumpWidget(h.app(textScale: scale));
  await tester.pumpAndSettle();
  h.container.read(routerProvider).go(path);
  await tester.pumpAndSettle();
}

PollResults _visible(Poll p, List<PollOptionResult> options, {int repondants = 3, List<String>? best, List<String>? top}) =>
    PollResults(
      visible: true,
      raison: null,
      participantCount: repondants,
      seuilAnonymeMin: 3,
      view: PollResultsView(
        repondants: repondants,
        options: options,
        meilleuresOptions: best ?? const [],
        enTete: top ?? const [],
      ),
    );

PollOptionResult _res(String id, int n, int pct, {int sb = 0, int non = 0, int pctSb = 0, bool best = false}) =>
    PollOptionResult(
      optionId: id,
      position: 0,
      nombre: n,
      siBesoin: sb,
      non: non,
      pourcentage: pct,
      pourcentageSiBesoin: pctSb,
      meilleure: best,
    );

PollResults _hidden(HiddenReason reason, {int? count}) => PollResults(
      visible: false,
      raison: reason,
      participantCount: count,
      seuilAnonymeMin: 3,
      view: null,
    );

void main() {
  group('liste des sondages', () {
    testWidgets('en cours : « Sondage indicatif », format, échéance, à répondre', (tester) async {
      final h = _harness([
        poll('p1', question: 'Quel jour pour la fête ?', count: 4),
        poll('p2', question: 'Déjà répondu', answered: true),
        poll('p3', question: 'Terminé', status: PollStatus.termine),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages');
      expect(find.text('Quel jour pour la fête ?'), findsOneWidget);
      expect(find.text('Terminé'), findsNothing, reason: 'dans sa section');
      expect(find.text('Sondage indicatif'), findsNWidgets(2));
      expect(find.text('À répondre'), findsOneWidget);
      expect(find.text('Question à choix'), findsNWidgets(2));
      expect(find.textContaining('Se termine dans 5 jours · 4 personnes ont répondu.'), findsOneWidget);
      final label = tester.getSemantics(find.bySemanticsLabel(RegExp('^Sondage indicatif : Quel jour'))).label;
      expect(label, contains('À répondre'));

      await tester.tap(find.widgetWithText(SelectableChip, 'Terminés'));
      await tester.pumpAndSettle();
      expect(find.text('Terminé'), findsWidgets);
      expect(find.text('Quel jour pour la fête ?'), findsNothing);
    });

    testWidgets('vide et erreur', (tester) async {
      final h = _harness(const []);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages');
      expect(find.text('Aucun sondage en cours'), findsOneWidget);
      h.polls.listFailure = const ServerFailure();
      await tester.tap(find.widgetWithText(SelectableChip, 'Terminés'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Le service rencontre un problème'), findsOneWidget);
    });
  });

  group('répondre : question à choix', () {
    testWidgets('mode d\'anonymat et mention « indicatif » AVANT de répondre', (tester) async {
      final h = _harness([poll('p1', anonymous: true)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      final mode = tester.getTopLeft(find.text('Sondage anonyme')).dy;
      final form = tester.getTopLeft(find.text('Votre réponse')).dy;
      expect(mode, lessThan(form));
      expect(find.text('Sondage indicatif'), findsOneWidget);
      expect(find.textContaining('Un sondage est indicatif'), findsOneWidget);
      expect(find.textContaining('à partir de 3 répondants'), findsWidgets);
    });

    testWidgets('sondage nominatif : mode et visibilité des résultats dits', (tester) async {
      final h = _harness([poll('p1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      expect(find.text('Réponses nominatives'), findsOneWidget);
      expect(find.text('Les résultats sont visibles à la fin du sondage.'), findsOneWidget);
    });

    testWidgets('choix unique : sélection exclusive, envoi, modification', (tester) async {
      final h = _harness([poll('p1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');

      // Rien de choisi : message, aucune requête.
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(find.text('Choisissez une réponse avant de valider.'), findsOneWidget);
      expect(h.polls.submitted, isEmpty);

      await tester.tap(find.text('Samedi'));
      await tester.pump();
      await tester.tap(find.text('Dimanche'));
      await tester.pump();
      final checked = tester.getSemantics(find.bySemanticsLabel('Dimanche'));
      expect(checked.flagsCollection.isChecked, CheckedState.isTrue);
      expect(tester.getSemantics(find.bySemanticsLabel('Samedi')).flagsCollection.isChecked, CheckedState.isFalse);
      expect(checked.flagsCollection.isInMutuallyExclusiveGroup, isTrue);

      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(h.polls.submitted.single.map((a) => a.optionId), ['o2']);
      expect(find.textContaining('Réponse enregistrée.'), findsOneWidget);
      expect(h.announcer.messages.last, startsWith('Réponse enregistrée.'));
      expect(find.text('Modifier ma réponse'), findsOneWidget);

      // Modification jusqu'à la clôture.
      await tester.tap(find.text('Lundi'));
      await tester.pump();
      await tester.tap(find.text('Modifier ma réponse'));
      await tester.pumpAndSettle();
      expect(h.polls.submitted.last.map((a) => a.optionId), ['o3']);
      expect(tester.getSemantics(find.bySemanticsLabel('Lundi')).flagsCollection.isChecked, CheckedState.isTrue);
    });

    testWidgets('réponse anonyme : confirmation qui rappelle l\'anonymat', (tester) async {
      final h = _harness([poll('p1', anonymous: true)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      await tester.tap(find.text('Samedi'));
      await tester.pump();
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Elle reste anonyme'), findsOneWidget);
    });

    testWidgets('choix multiple : cases à cocher, plusieurs réponses', (tester) async {
      final h = _harness([poll('p1', multiple: true)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      expect(find.text('Choisissez une ou plusieurs réponses'), findsOneWidget);
      await tester.tap(find.text('Samedi'));
      await tester.tap(find.text('Lundi'));
      await tester.pump();
      expect(tester.getSemantics(find.bySemanticsLabel('Samedi')).flagsCollection.isInMutuallyExclusiveGroup, isFalse);
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(h.polls.submitted.single.map((a) => a.optionId), ['o1', 'o3']);
      // Décocher.
      await tester.tap(find.text('Samedi'));
      await tester.pump();
      expect(tester.getSemantics(find.bySemanticsLabel('Samedi')).flagsCollection.isChecked, CheckedState.isFalse);
    });

    testWidgets('double envoi et réseau lent : une seule requête', (tester) async {
      final h = _harness([poll('p1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      await tester.tap(find.text('Samedi'));
      await tester.pump();
      final gate = Completer<void>();
      h.polls.respondGate = gate;
      await tester.tap(find.text('Répondre'));
      await tester.pump();
      await tester.tap(find.text('Envoi…'), warnIfMissed: false);
      await tester.pump();
      expect(h.polls.submitted.length, 1);
      gate.complete();
      await tester.pumpAndSettle();
      expect(h.polls.submitted.length, 1);
      expect(find.text('Modifier ma réponse'), findsOneWidget);
    });

    testWidgets('échec réseau : la sélection est conservée, message, nouvel essai', (tester) async {
      final h = _harness([poll('p1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      await tester.tap(find.text('Dimanche'));
      await tester.pump();
      h.polls.respondFailure = const NetworkFailure();
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
      expect(tester.getSemantics(find.bySemanticsLabel('Dimanche')).flagsCollection.isChecked, CheckedState.isTrue);
      h.polls.respondFailure = null;
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(find.text('Modifier ma réponse'), findsOneWidget);
    });

    testWidgets('429 : message adapté ; 409 sondage terminé entre-temps : formulaire retiré', (tester) async {
      final h = _harness([poll('p1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      await tester.tap(find.text('Samedi'));
      await tester.pump();
      h.polls.respondFailure = const RateLimitedFailure(message: 'Trop de réponses en peu de temps.');
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(find.text('Trop de réponses en peu de temps.'), findsOneWidget);

      h.polls.respondFailure = null;
      h.polls.polls = [poll('p1', status: PollStatus.termine)];
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(find.text('Ce sondage est terminé : on ne peut plus répondre.'), findsWidgets);
      expect(find.text('Répondre'), findsNothing);
    });

    testWidgets('projet clos (403) : message explicite, sélection conservée', (tester) async {
      final h = _harness([poll('p1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      await tester.tap(find.text('Samedi'));
      await tester.pump();
      h.polls.respondFailure = const ForbiddenFailure(code: 'PROJECT_CLOSED', apiMessage: 'Ce projet est clos.');
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(find.text('Ce projet est clos.'), findsOneWidget);
      expect(find.text('Quel jour pour la fête ?'), findsOneWidget);
    });

    testWidgets('clôture pendant la saisie : « Actualiser » retire le formulaire', (tester) async {
      final h = _harness([poll('p1')]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      expect(find.text('Répondre'), findsOneWidget);
      h.polls.polls = [poll('p1', status: PollStatus.termine)];
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text('Répondre'), findsNothing);
      expect(find.text('Ce sondage est terminé : on ne peut plus répondre.'), findsOneWidget);
    });

    testWidgets('sondage terminé : formulaire absent, réponse passée rappelée', (tester) async {
      final h = _harness([poll('p1', status: PollStatus.termine, answered: true)]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      expect(find.text('Ce sondage est terminé : on ne peut plus répondre.'), findsOneWidget);
      expect(find.text('Vous aviez répondu.'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Répondre'), findsNothing);
    });

    testWidgets('403 / 404 : message clair, aucune donnée', (tester) async {
      final h = _harness([poll('p1', question: 'Question secrète')]);
      addTearDown(h.dispose);
      h.polls.getFailure = const ForbiddenFailure();
      await _go(tester, h, '/groupes/g1/sondages/p1');
      expect(find.text('Question secrète'), findsNothing);
      expect(find.text("Vous n'avez pas accès à cet élément."), findsOneWidget);
    });
  });

  group('sondage de dates', () {
    final datesPoll = poll('p2', format: PollFormat.dates, question: 'Quelle date pour l\'assemblée ?');

    testWidgets('chaque cellule est annoncée « date : valeur, sélectionné »', (tester) async {
      final h = _harness([datesPoll]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p2');
      expect(find.text('mardi 3 novembre, 18 h'), findsOneWidget);
      expect(find.bySemanticsLabel('mardi 3 novembre, 18 h : Oui'), findsOneWidget);
      expect(find.bySemanticsLabel('mardi 3 novembre, 18 h : Si besoin'), findsOneWidget);
      expect(find.bySemanticsLabel('mercredi 4 novembre, 18 h : Non'), findsOneWidget);

      await tester.tap(find.widgetWithText(OutlinedButton, 'Oui').first);
      await tester.pump();
      expect(find.bySemanticsLabel('mardi 3 novembre, 18 h : Oui, sélectionné'), findsOneWidget);
      // Un seul choix par date : changer remplace.
      await tester.tap(find.widgetWithText(OutlinedButton, 'Non').first);
      await tester.pump();
      expect(find.bySemanticsLabel('mardi 3 novembre, 18 h : Oui, sélectionné'), findsNothing);
      expect(find.bySemanticsLabel('mardi 3 novembre, 18 h : Non, sélectionné'), findsOneWidget);
    });

    testWidgets('date manquante : message précis, aucune requête ; complet : envoi', (tester) async {
      final h = _harness([datesPoll]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p2');
      await tester.tap(find.widgetWithText(OutlinedButton, 'Oui').first);
      await tester.pump();
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Il manque votre réponse pour la date 2.'), findsOneWidget);
      expect(h.polls.submitted, isEmpty);

      await tester.tap(find.widgetWithText(OutlinedButton, 'Si besoin').last);
      await tester.pump();
      await tester.tap(find.text('Répondre'));
      await tester.pumpAndSettle();
      expect(h.polls.submitted.single.map((a) => (a.optionId, a.valeur)), [
        ('d1', AnswerValue.oui),
        ('d2', AnswerValue.siBesoin),
      ]);
      // La sélection suit la réponse du serveur.
      expect(find.bySemanticsLabel('mercredi 4 novembre, 18 h : Si besoin, sélectionné'), findsOneWidget);
    });

    testWidgets('réponse existante préremplie', (tester) async {
      final h = _harness([
        poll(
          'p2',
          format: PollFormat.dates,
          answered: true,
          mine: const [
            PollChoice(optionId: 'd1', valeur: AnswerValue.non),
            PollChoice(optionId: 'd2', valeur: AnswerValue.oui),
          ],
        ),
      ]);
      addTearDown(h.dispose);
      await _go(tester, h, '/groupes/g1/sondages/p2');
      expect(find.bySemanticsLabel('mardi 3 novembre, 18 h : Non, sélectionné'), findsOneWidget);
      expect(find.bySemanticsLabel('mercredi 4 novembre, 18 h : Oui, sélectionné'), findsOneWidget);
      expect(find.text('Modifier ma réponse'), findsOneWidget);
    });
  });

  group('résultats', () {
    testWidgets('visibles : barres avec nombre et pourcentage écrits, « En tête »', (tester) async {
      final p = poll('p1', answered: true, count: 3);
      final h = _harness([p]);
      addTearDown(h.dispose);
      h.polls.resultsById['p1'] = _visible(
        p,
        [_res('o1', 2, 67), _res('o2', 1, 33), _res('o3', 0, 0)],
        top: const ['o1'],
      );
      await _go(tester, h, '/groupes/g1/sondages/p1');
      expect(find.text('3 personnes ont répondu.'), findsOneWidget);
      expect(find.text('2 personnes, 67 %'), findsOneWidget);
      expect(find.text('1 personne, 33 %'), findsOneWidget);
      expect(find.text('0 personne, 0 %'), findsOneWidget);
      expect(find.text('En tête'), findsOneWidget);
      expect(find.bySemanticsLabel('Samedi : 2 personnes, 67 %. En tête'), findsOneWidget);
    });

    testWidgets('sondage de dates : valeurs textuelles par date et meilleure date en texte', (tester) async {
      final p = poll('p2', format: PollFormat.dates, status: PollStatus.termine, answered: true);
      final h = _harness([p]);
      addTearDown(h.dispose);
      h.polls.resultsById['p2'] = _visible(
        p,
        [
          _res('d1', 3, 100, sb: 0, non: 0, best: true),
          _res('d2', 1, 33, sb: 1, pctSb: 33, non: 1),
        ],
        best: const ['d1'],
      );
      await _go(tester, h, '/groupes/g1/sondages/p2');
      expect(find.text('Meilleure date : mardi 3 novembre, 18 h'), findsOneWidget);
      expect(find.text('Meilleure date'), findsOneWidget, reason: 'étiquette textuelle sur la ligne');
      expect(find.text('Oui : 3 (100 %)'), findsOneWidget);
      expect(find.text('Si besoin : 1 (33 %)'), findsOneWidget);
      expect(find.text('Non : 1'), findsOneWidget);
      expect(
        find.bySemanticsLabel(RegExp(r'^mardi 3 novembre, 18 h : Oui 3 \(100 %\), Si besoin 0 \(0 %\), Non 0\. Meilleure date')),
        findsOneWidget,
      );
    });

    testWidgets('égalité de dates : toutes les meilleures dates dites', (tester) async {
      final p = poll('p2', format: PollFormat.dates, status: PollStatus.termine);
      final h = _harness([p]);
      addTearDown(h.dispose);
      h.polls.resultsById['p2'] = _visible(
        p,
        [_res('d1', 2, 50, best: true), _res('d2', 2, 50, best: true)],
        repondants: 4,
        best: const ['d1', 'd2'],
      );
      await _go(tester, h, '/groupes/g1/sondages/p2');
      expect(
        find.text('Meilleures dates (égalité) : mardi 3 novembre, 18 h ; mercredi 4 novembre, 18 h'),
        findsOneWidget,
      );
    });

    testWidgets('masqués : raison dite, aucun nombre affiché', (tester) async {
      final cases = {
        HiddenReason.repondreDAbord: 'Répondez au sondage pour voir les résultats.',
        HiddenReason.aLaFin: 'Les résultats seront visibles à la fin du sondage.',
        HiddenReason.seuil: "Pas assez de réponses pour protéger l'anonymat",
        HiddenReason.scellement: 'en cours de mise sous scellé',
      };
      for (final entry in cases.entries) {
        final h = _harness([poll('p1')]);
        addTearDown(h.dispose);
        h.polls.resultsById['p1'] = _hidden(entry.key);
        await _go(tester, h, '/groupes/g1/sondages/p1');
        expect(find.textContaining(entry.value), findsOneWidget, reason: entry.key.api);
        expect(find.textContaining('personnes, '), findsNothing);
        await tester.pumpWidget(const SizedBox());
      }
    });

    testWidgets('sondage nominatif masqué avec effectif connu : seul le total est dit', (tester) async {
      final h = _harness([poll('p1')]);
      addTearDown(h.dispose);
      h.polls.resultsById['p1'] = _hidden(HiddenReason.aLaFin, count: 5);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      expect(find.text('5 personnes ont répondu.'), findsOneWidget);
    });

    testWidgets('jamais de résultat anonyme avant la fin, même si le serveur en envoyait', (tester) async {
      final p = poll('p1', anonymous: true, answered: true);
      final h = _harness([p]);
      addTearDown(h.dispose);
      h.polls.resultsById['p1'] = _visible(p, [_res('o1', 3, 100)], top: const ['o1']);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      expect(find.textContaining('100 %'), findsNothing);
      expect(find.text('Les résultats seront visibles à la fin du sondage.'), findsOneWidget);
    });

    testWidgets('SEALING_PENDING (503) : message, délai conseillé, « Réessayer » puis résultats', (tester) async {
      final p = poll('p1', anonymous: true, status: PollStatus.termine, answered: true);
      final h = _harness([p]);
      addTearDown(h.dispose);
      h.polls.resultsFailure = const UnavailableFailure(code: 'SEALING_PENDING', retryAfterSeconds: 60);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      expect(find.textContaining('mise sous scellé'), findsOneWidget);
      expect(find.textContaining('environ 1 minute'), findsOneWidget);
      expect(find.text('Sondage anonyme'), findsOneWidget, reason: 'le sondage reste affiché');
      expect(find.textContaining('%'), findsNothing);

      h.polls.resultsFailure = null;
      h.polls.resultsById['p1'] = _visible(p, [_res('o1', 3, 100)], top: const ['o1']);
      await tester.tap(find.text('Réessayer'));
      await tester.pumpAndSettle();
      expect(find.text('3 personnes, 100 %'), findsOneWidget);
      expect(find.textContaining('mise sous scellé'), findsNothing);
    });

    testWidgets('échec des résultats : aucune valeur périmée n\'est conservée', (tester) async {
      final p = poll('p1', answered: true);
      final h = _harness([p]);
      addTearDown(h.dispose);
      h.polls.resultsById['p1'] = _visible(p, [_res('o1', 3, 100)], top: const ['o1']);
      await _go(tester, h, '/groupes/g1/sondages/p1');
      expect(find.text('3 personnes, 100 %'), findsOneWidget);
      h.polls.resultsFailure = const NetworkFailure();
      await tester.tap(find.text('Samedi').first);
      await tester.pump();
      await tester.tap(find.text('Modifier ma réponse'));
      await tester.pumpAndSettle();
      expect(find.text('3 personnes, 100 %'), findsNothing);
      expect(find.textContaining('Connexion impossible'), findsOneWidget);
    });
  });

  testWidgets('liste, choix, dates et résultats lisibles à 200 % sans débordement', (tester) async {
    tester.view.physicalSize = const Size(360 * 3, 640 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final choice = poll(
      'p1',
      question: 'Quel jour retenons-nous pour la grande fête annuelle des voisins ?',
      anonymous: true,
      answered: true,
      options: const [
        PollOption(id: 'o1', position: 0, label: 'Samedi en fin d\'après-midi, à la salle', startsAt: null, endsAt: null),
        PollOption(id: 'o2', position: 1, label: 'Dimanche midi, sous les platanes', startsAt: null, endsAt: null),
      ],
    );
    final dates = poll('p2', format: PollFormat.dates, question: 'Quelle date pour l\'assemblée générale ?', status: PollStatus.termine, answered: true);
    final h = _harness([choice, dates]);
    addTearDown(h.dispose);
    h.polls.resultsById['p2'] = _visible(
      dates,
      [_res('d1', 3, 100, best: true), _res('d2', 1, 33, sb: 1, pctSb: 33, non: 1)],
      best: const ['d1'],
    );
    await _go(tester, h, '/groupes/g1/sondages', scale: 2, tall: false);
    expect(tester.takeException(), isNull);
    h.container.read(routerProvider).go('/groupes/g1/sondages/p1');
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.scrollUntilVisible(find.text('Résultats'), 300, scrollable: find.byType(Scrollable).first);
    expect(tester.takeException(), isNull);
    h.container.read(routerProvider).go('/groupes/g1/sondages/p2');
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Résultats'), 300, scrollable: find.byType(Scrollable).first);
    await tester.scrollUntilVisible(find.text('Non : 1'), 300, scrollable: find.byType(Scrollable).first);
    expect(tester.takeException(), isNull);
  });
}
