import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/access_models.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/failure.dart';

import 'support/debate_harness.dart';

void main() {
  group('page sujet : lecture à chaque étape', () {
    testWidgets('débat : statut en texte, échéance Paris, plus de « consultation seule »', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Remplacer les bancs de la place'), findsOneWidget);
      expect(find.text('Étape 4 sur 9 : Débat'), findsOneWidget);
      expect(find.text('Échéance : Se termine demain à 18 h'), findsOneWidget);
      expect(find.textContaining('Consultation seule'), findsNothing);
      expect(find.text('Participer'), findsOneWidget);
      expect(find.text('Votre avis pour l\'instant'), findsOneWidget);
    });

    for (final c in <(String, String, String)>[
      ('EN_ATTENTE_VALIDATION', 'Étape 1 sur 9 : En attente de validation', 'Proposition en attente de validation'),
      ('PROPOSE', 'Étape 2 sur 9 : Proposé', "Ce sujet a été validé. Il n'est pas encore en débat."),
      ('VOTE_INTERET', "Étape 3 sur 9 : Vote d'intérêt", "Ce sujet mérite-t-il d'être débattu ?"),
      ('PAS_RETENU', 'Pas retenu', 'Sujet pas retenu'),
      ('REFUSE', 'Refusé', 'Proposition refusée'),
      ('RELECTURE', 'Étape 5 sur 9 : Relecture', 'Relecture du compte rendu'),
      ('VOTE_FINAL', 'Étape 6 sur 9 : Vote final', 'Vote final en cours'),
      ('VALIDE', 'Étape 7 sur 9 : Validé', 'Sujet validé'),
      ('REFUSE_AU_VOTE', 'Refusé au vote', 'Refusé au vote'),
      ('REALISATION', 'Étape 8 sur 9 : En réalisation', 'Réalisation en cours'),
      ('TERMINE', 'Étape 9 sur 9 : Terminé', 'Sujet terminé'),
      ('AUTRE_INCONNU', 'Statut inconnu', 'Ce statut n\'est pas connu'),
    ]) {
      testWidgets('étape ${c.$1}', (tester) async {
        final h = debateHarness(debateSujet(status: c.$1, author: 'me'));
        addTearDown(h.dispose);
        await openPath(tester, h, '/sujets/s1');
        expect(find.text(c.$2), findsWidgets);
        expect(find.textContaining(c.$3), findsWidgets);
        expect(find.textContaining('Consultation seule'), findsNothing);
      });
    }

    testWidgets('réalisation : le suivi des tâches est dit être sur le web, sans faux bouton', (tester) async {
      final h = debateHarness(debateSujet(status: 'REALISATION'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(find.textContaining("depuis l'application web"), findsOneWidget);
      expect(find.text('Participer'), findsNothing);
    });

    testWidgets('proposition en attente : invisible pour un simple membre', (tester) async {
      final h = debateHarness(debateSujet(status: 'EN_ATTENTE_VALIDATION', author: 'u2'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(find.textContaining("n'est visible que par son auteur"), findsOneWidget);
      expect(find.text('Les bancs sont abîmés, que fait-on ?'), findsNothing);
    });

    testWidgets('refus : le motif est affiché', (tester) async {
      final h = debateHarness(debateSujet(status: 'REFUSE', refusMotif: 'Hors budget'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Motif : Hors budget'), findsOneWidget);
    });

    testWidgets('sujet inaccessible : message sans donnée résiduelle', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.groups.forbiddenSujets = {'s1'};
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Sujet introuvable'), findsOneWidget);
      expect(find.text('Remplacer les bancs de la place'), findsNothing);
    });
  });

  group('rôles et lecture seule', () {
    testWidgets('projet clos : message, pas de bouton Participer', (tester) async {
      final h = debateHarness(debateSujet(closedAt: DateTime.utc(2026, 9, 1)));
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Ça protège les abeilles');
      await openPath(tester, h, '/sujets/s1');
      expect(
        find.text('Ce projet est clos : vous pouvez tout lire, plus rien ne peut être ajouté.'),
        findsOneWidget,
      );
      expect(find.text('Participer'), findsNothing);
      expect(find.text('Ça protège les abeilles'), findsOneWidget);
      expect(find.text("D'accord (0)"), findsOneWidget);
    });

    testWidgets('membre suspendu : aucun contenu du débat', (tester) async {
      final h = debateHarness(debateSujet(), status: MembershipStatus.suspendu);
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Ça protège les abeilles');
      await openPath(tester, h, '/sujets/s1');
      expect(find.textContaining('Seul un membre actif'), findsOneWidget);
      expect(find.text('Ça protège les abeilles'), findsNothing);
      expect(find.text('Participer'), findsNothing);
    });

    testWidgets('suppression de compte en cours : lecture et message dédié', (tester) async {
      final h = debateHarness(debateSujet(), deletion: true);
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(find.textContaining('vous pouvez seulement'), findsOneWidget);
      expect(find.text('Participer'), findsNothing);
    });
  });

  group('balance et auteurs', () {
    testWidgets('trois par camp, « voir les autres », Pour avant Contre', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      for (var i = 1; i <= 5; i++) {
        h.debate.seed('s1', Camp.pour, 'Pour numéro $i', dAccord: 10 - i);
      }
      h.debate.seed('s1', Camp.contre, 'Contre numéro 1');
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Pour numéro 1'), findsOneWidget);
      expect(find.text('Pour numéro 3'), findsOneWidget);
      expect(find.text('Pour numéro 4'), findsNothing);
      expect(find.text('Voir les 2 autres raisons d’être pour'), findsOneWidget);
      final pourY = tester.getTopLeft(find.text('Raisons d’être pour (5)')).dy;
      final contreY = tester.getTopLeft(find.text('Raisons d’être contre (1)')).dy;
      expect(pourY, lessThan(contreY));
      await tapText(tester, 'Voir les 2 autres raisons d’être pour');
      expect(find.text('Pour numéro 5'), findsOneWidget);
      expect(find.textContaining('Voir les 2 autres'), findsNothing);
    });

    testWidgets('auteurs : Nominatif, Vous, nom inconnu', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Par Béa', author: 'u2');
      h.debate.seed('s1', Camp.pour, 'Par inconnu', author: 'uX');
      h.debate.seed('s1', Camp.contre, 'Par moi', author: meIdForTest);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('— Béatrice'), findsOneWidget);
      expect(find.text('— Un membre du groupe'), findsOneWidget);
      expect(find.text('— Vous'), findsOneWidget);
    });

    testWidgets('échec des noms : contributions lisibles, « Un membre du groupe »', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.debate.namesFailure = const NetworkFailure();
      h.debate.seed('s1', Camp.pour, 'Par Béa', author: 'u2');
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Par Béa'), findsOneWidget);
      expect(find.text('— Un membre du groupe'), findsOneWidget);
      expect(find.textContaining('noms des membres sont indisponibles'), findsOneWidget);
    });

    testWidgets('mode Anonyme : Membre N, jamais de nom ; sa propre : Vous (Membre N)', (tester) async {
      final h = debateHarness(debateSujet(mode: AnonymatMode.anonyme));
      addTearDown(h.dispose);
      h.debate.seed('s1', Camp.pour, 'Par un autre', author: 'u2');
      h.debate.seed('s1', Camp.contre, 'Par moi', author: meIdForTest);
      await openPath(tester, h, '/sujets/s1');
      expect(find.textContaining('Béatrice'), findsNothing);
      expect(find.text('— Membre 1 (contribution anonyme)'), findsOneWidget);
      expect(find.text('— Vous (Membre 2) (contribution anonyme)'), findsOneWidget);
    });

    testWidgets('retiré, masqué, précisé', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final w = h.debate.seed('s1', Camp.pour, 'à retirer', author: 'u2');
      h.debate.stored(w).withdrawn = true;
      final m = h.debate.seed('s1', Camp.pour, 'secret', author: 'u2');
      h.debate.stored(m)
        ..masked = true
        ..maskedReason = 'Masqué : propos inappropriés';
      final p = h.debate.seed('s1', Camp.contre, 'ancienne version', author: 'u2');
      h.debate.stored(p).precisedBy = 'a99';
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Retiré par son auteur'), findsOneWidget);
      expect(find.text('Masqué : propos inappropriés'), findsOneWidget);
      expect(find.text('secret'), findsNothing);
      expect(find.textContaining('Précisé par son auteur'), findsOneWidget);
      expect(find.text('Voir la nouvelle version'), findsOneWidget);
    });
  });

  testWidgets('accessibilité : 320 dp, texte à 200 %, cibles et libellés', (tester) async {
    final h = debateHarness(debateSujet());
    addTearDown(h.dispose);
    h.debate.seed('s1', Camp.pour, 'Ça protège les abeilles', dAccord: 24);
    h.debate.seed('s1', Camp.contre, 'Risque pour les enfants', author: meIdForTest);
    await openPath(tester, h, '/sujets/s1', scale: 2, size: const Size(320, 1800));
    expect(tester.takeException(), isNull);
    final problems = await a11yScrollAudit(tester);
    expect(problems, isEmpty);
    await tester.scrollUntilVisible(
      find.text("D'accord (24)"),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    expect(
      tester.getSemantics(find.bySemanticsLabel(RegExp(r"D'accord, 24 personnes"))),
      isNotNull,
    );
  });
}

const String meIdForTest = 'me';
