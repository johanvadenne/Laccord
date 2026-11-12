import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/review_models.dart';

import 'support/debate_harness.dart';

PointAccord _point(String id, {PointAccordStatus status = PointAccordStatus.enCours, String text = 'Ça protège les abeilles'}) =>
    PointAccord(
      argumentId: id,
      camp: Camp.pour,
      text: text,
      status: status,
      pourAgree: 8,
      pourTotal: 10,
      contreAgree: 7,
      contreTotal: 9,
    );

CompteRendu _cr({
  CompteRenduStatus status = CompteRenduStatus.approuve,
  CompteRenduVote? vote,
  List<CompteRenduNote> notes = const [],
}) =>
    CompteRendu(
      id: 'cr1',
      status: status,
      enBref: const ['Le débat a retenu un remplacement.', 'Deux désaccords subsistent.'],
      sections: const [
        CompteRenduSection(cle: 'leSujet', titre: 'Le sujet', lignes: [
          CompteRenduLine(cle: 'a', texte: 'Remplacer les bancs'),
        ]),
        CompteRenduSection(cle: 'argumentsPour', titre: 'Raisons d’être pour', lignes: [
          CompteRenduLine(cle: 'b', texte: 'Ça protège les abeilles'),
          CompteRenduLine(cle: 'c', texte: '[Retiré] Ligne retirée'),
        ]),
        CompteRenduSection(cle: 'participation', titre: 'Participation', lignes: []),
      ],
      notes: notes,
      resultat: vote,
      relectureDeadline: DateTime.utc(2026, 10, 20, 10),
    );

void main() {
  group("points d'accord", () {
    testWidgets('masqué tant qu’il n’y en a aucun (R-642)', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text("Points d'accord"), findsNothing);
    });

    testWidgets('jusqu’à 3, statuts en texte, ratios, lien vers la contribution et « voir les autres »', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      final id = h.debate.seed('s1', Camp.pour, 'Ça protège les abeilles');
      h.review.points = PointsAccord(
        top: [_point(id), _point('x2', status: PointAccordStatus.valide, text: 'Autre')],
        othersCount: 4,
      );
      h.review.others = [_point('z1', text: 'Un point de plus')];
      await openPath(tester, h, '/sujets/s1');
      expect(find.text("Points d'accord"), findsOneWidget);
      expect(find.text('En cours'), findsOneWidget);
      expect(find.text('Validé'), findsOneWidget);
      expect(find.text('Pour : 8 D’accord sur 10 · Contre : 7 D’accord sur 9'), findsWidgets);
      await tapText(tester, 'Voir les 4 autres points d’accord');
      expect(find.text("Autres points d'accord (1)"), findsOneWidget);
      expect(find.textContaining('Un point de plus'), findsOneWidget);
    });

    testWidgets('échec de lecture des points : la page reste lisible', (tester) async {
      final h = debateHarness(debateSujet());
      addTearDown(h.dispose);
      h.review.failures['pointsAccord'] = const ServerFailure();
      h.debate.seed('s1', Camp.pour, 'Une raison');
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Une raison'), findsOneWidget);
    });
  });

  group('compte rendu', () {
    testWidgets('en bref, sections dans l’ordre de l’API, statut, relecture', (tester) async {
      final h = debateHarness(debateSujet(status: 'RELECTURE'));
      addTearDown(h.dispose);
      h.review.compteRenduValue = _cr(status: CompteRenduStatus.enRelecture);
      await openPath(tester, h, '/sujets/s1/compte-rendu');
      expect(find.text('En relecture'), findsOneWidget);
      expect(find.text('Relecture jusqu’au 20 octobre 2026.'), findsOneWidget);
      expect(find.text('En bref'), findsOneWidget);
      expect(find.text('Le débat a retenu un remplacement.'), findsOneWidget);
      final a = tester.getTopLeft(find.text('Le sujet')).dy;
      final b = tester.getTopLeft(find.text('Raisons d’être pour')).dy;
      final c = tester.getTopLeft(find.text('Participation')).dy;
      expect(a, lessThan(b));
      expect(b, lessThan(c));
      expect(find.text('Rien à afficher dans cette section.'), findsOneWidget);
    });

    testWidgets('notes signées, résultat du vote quand présent', (tester) async {
      final h = debateHarness(debateSujet(status: 'VALIDE'));
      addTearDown(h.dispose);
      h.review.compteRenduValue = _cr(
        vote: const CompteRenduVote(
          verdict: 'VALIDE',
          motifLabel: 'Majorité pour',
          pour: 76,
          contre: 30,
          abstention: 6,
        ),
        notes: const [
          CompteRenduNote(id: 'n1', type: CompteRenduNoteType.introduction, text: 'Merci à toutes et tous', authorUserId: 'u2'),
          CompteRenduNote(id: 'n2', type: CompteRenduNoteType.conclusion, text: 'À suivre', authorUserId: 'me'),
        ],
      );
      await openPath(tester, h, '/sujets/s1/compte-rendu');
      expect(find.text('Approuvé et publié'), findsOneWidget);
      expect(find.text('Introduction'), findsOneWidget);
      expect(find.text('— Béatrice, note signée'), findsOneWidget);
      expect(find.text('— Vous, note signée'), findsOneWidget);
      expect(find.text('Validé · Majorité pour'), findsOneWidget);
      expect(find.text('Pour : 76 · Contre : 30 · Abstention : 6'), findsOneWidget);
    });

    testWidgets('aucun compte rendu : message, pas d’écran vide', (tester) async {
      final h = debateHarness(debateSujet(status: 'RELECTURE'));
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1/compte-rendu');
      expect(find.text('Pas de compte rendu'), findsOneWidget);
    });

    testWidgets('lien depuis la page du sujet en relecture et en vote final', (tester) async {
      final h = debateHarness(debateSujet(status: 'RELECTURE'));
      addTearDown(h.dispose);
      h.review.compteRenduValue = _cr(status: CompteRenduStatus.enRelecture);
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Consulter le compte rendu');
      expect(find.text('Compte rendu du débat'), findsOneWidget);
    });

    testWidgets('perte de connexion : contenu conservé', (tester) async {
      final h = debateHarness(debateSujet(status: 'RELECTURE'));
      addTearDown(h.dispose);
      h.review.compteRenduValue = _cr();
      await openPath(tester, h, '/sujets/s1/compte-rendu');
      h.review.failures['compteRendu'] = const NetworkFailure();
      await tester.tap(find.byTooltip('Actualiser'));
      await tester.pumpAndSettle();
      expect(find.text('Compte rendu du débat'), findsOneWidget);
      expect(find.textContaining('Connexion perdue'), findsOneWidget);
    });

    testWidgets('accessibilité 200 % / 320 dp (compte rendu et points d’accord)', (tester) async {
      final h = debateHarness(debateSujet(status: 'RELECTURE'));
      addTearDown(h.dispose);
      h.review.compteRenduValue = _cr();
      await openPath(tester, h, '/sujets/s1/compte-rendu', scale: 2, size: const Size(320, 1600));
      expect(tester.takeException(), isNull);
      expect(await a11yScrollAudit(tester, steps: 8), isEmpty);

      final p = debateHarness(debateSujet());
      addTearDown(p.dispose);
      final id = p.debate.seed('s1', Camp.pour, 'Ça protège les abeilles');
      p.review.points = PointsAccord(top: [_point(id)], othersCount: 2);
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, p, '/sujets/s1', scale: 2, size: const Size(320, 1600));
      expect(tester.takeException(), isNull);
      expect(await a11yScrollAudit(tester, steps: 8), isEmpty);
    });
  });
}
