import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/access_models.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/review_models.dart';
import 'package:laccord_mobile/domain/vote_final_models.dart';

import 'support/debate_fakes.dart';
import 'support/debate_harness.dart';
import 'support/fakes.dart';

TestHarness _h(
  String status, {
  GroupRole role = GroupRole.administrateur,
  String author = 'u2',
}) {
  final h = debateHarness(debateSujet(status: status, author: author), role: role);
  h.admin.onStatus = (id, s) => h.groups.sujetById = {id: debateSujet(status: s, author: author)};
  return h;
}

void main() {
  group('proposition en attente', () {
    testWidgets('modérateur : valider avec confirmation', (tester) async {
      final h = _h('EN_ATTENTE_VALIDATION', role: GroupRole.moderateur);
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Administration'), findsOneWidget);
      await tapText(tester, 'Valider cette proposition');
      expect(find.text('Valider cette proposition ?'), findsOneWidget);
      await tapText(tester, 'Annuler');
      expect(h.admin.calls, isEmpty);
      await tapText(tester, 'Valider cette proposition');
      await tester.tap(find.text('Valider').last);
      await tester.pumpAndSettle();
      expect(h.admin.calls, ['validate']);
      expect(find.text('Sujet proposé'), findsOneWidget);
    });

    testWidgets('refuser : motif obligatoire, relayé au serveur', (tester) async {
      final h = _h('EN_ATTENTE_VALIDATION');
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Refuser cette proposition');
      await tapText(tester, 'Refuser la proposition');
      expect(find.textContaining('saisissez un texte'), findsOneWidget);
      expect(h.admin.calls, isEmpty);
      await tester.enterText(find.byType(TextField).first, 'Hors budget');
      await tapText(tester, 'Refuser la proposition');
      expect(h.admin.calls, ['refuse']);
      expect(h.admin.bodies.single['motif'], 'Hors budget');
    });

    testWidgets('un simple membre ne voit aucune action d’administration', (tester) async {
      final h = _h('EN_ATTENTE_VALIDATION', role: GroupRole.membre, author: meId);
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Administration'), findsNothing);
      expect(find.text('Valider cette proposition'), findsNothing);
      expect(find.textContaining('en attente de validation'), findsWidgets);
    });

    testWidgets('refus de l’API relayé (403)', (tester) async {
      final h = _h('EN_ATTENTE_VALIDATION', role: GroupRole.moderateur);
      addTearDown(h.dispose);
      h.admin.failures['validate'] = const ForbiddenFailure(
        code: 'FORBIDDEN',
        apiMessage: 'Réservé aux administrateurs et modérateurs.',
      );
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Valider cette proposition');
      await tester.tap(find.text('Valider').last);
      await tester.pumpAndSettle();
      expect(find.text('Réservé aux administrateurs et modérateurs.'), findsOneWidget);
    });
  });

  group('ouverture du vote ou du débat, clôture du débat', () {
    testWidgets('administrateur seulement', (tester) async {
      final modo = _h('PROPOSE', role: GroupRole.moderateur);
      addTearDown(modo.dispose);
      await openPath(tester, modo, '/sujets/s1');
      expect(find.text('Ouvrir le débat directement'), findsNothing);

      final h = _h('PROPOSE');
      addTearDown(h.dispose);
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Ouvrir le débat directement');
      await tester.tap(find.text('Ouvrir le débat').last);
      await tester.pumpAndSettle();
      expect(h.admin.calls, ['openDebat']);
      expect(find.text('Étape 4 sur 9 : Débat'), findsOneWidget);
    });

    testWidgets('ouvrir le vote d’intérêt', (tester) async {
      final h = _h('PROPOSE');
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, "Ouvrir un vote d'intérêt");
      await tester.tap(find.text('Ouvrir le vote').last);
      await tester.pumpAndSettle();
      expect(h.admin.calls, ['openVoteInteret']);
    });

    testWidgets('clore le débat : confirmation forte et irréversible', (tester) async {
      final h = _h('DEBAT');
      addTearDown(h.dispose);
      await openPath(tester, h, '/sujets/s1');
      await tapText(tester, 'Clore le débat et passer au compte rendu');
      expect(find.textContaining('définitive et irréversible'), findsOneWidget);
      await tapText(tester, 'Annuler');
      expect(h.admin.calls, isEmpty);
      await tapText(tester, 'Clore le débat et passer au compte rendu');
      await tester.tap(find.text('Clore définitivement'));
      await tester.pumpAndSettle();
      expect(h.admin.calls, ['closeDebate']);
      expect(find.text('Étape 5 sur 9 : Relecture'), findsOneWidget);
    });

    testWidgets('projet clos : aucune action', (tester) async {
      final h = debateHarness(debateSujet(status: 'DEBAT', closedAt: DateTime.utc(2026, 9, 1)));
      addTearDown(h.dispose);
      h.identity.setMembership(GroupRole.administrateur, MembershipStatus.actif);
      await openPath(tester, h, '/sujets/s1');
      expect(find.text('Clore le débat et passer au compte rendu'), findsNothing);
    });
  });

  testWidgets('valider un point d’accord (administration seulement)', (tester) async {
    final h = _h('DEBAT', role: GroupRole.moderateur);
    addTearDown(h.dispose);
    final id = h.debate.seed('s1', Camp.pour, 'Ça protège les abeilles');
    h.review.points = PointsAccord(
      top: [
        PointAccord(
          argumentId: id,
          camp: Camp.pour,
          text: 'Ça protège les abeilles',
          status: PointAccordStatus.enCours,
          pourAgree: 8,
          pourTotal: 10,
          contreAgree: 7,
          contreTotal: 9,
        ),
      ],
      othersCount: 0,
    );
    await openPath(tester, h, '/sujets/s1');
    await tapText(tester, 'Valider ce point d’accord');
    await tester.tap(find.text('Valider').last);
    await tester.pumpAndSettle();
    expect(h.admin.calls, ['validatePointAccord']);

    final member = _h('DEBAT', role: GroupRole.membre);
    addTearDown(member.dispose);
    member.review.points = h.review.points;
    await tester.pumpWidget(const SizedBox());
    await openPath(tester, member, '/sujets/s1');
    expect(find.text('Valider ce point d’accord'), findsNothing);
  });

  group('clôture manuelle', () {
    testWidgets('question : issue, réponse retenue, commentaire', (tester) async {
      final h = _h('DEBAT', role: GroupRole.moderateur);
      addTearDown(h.dispose);
      h.discussion.questionList.add(Question(
        id: 'q1',
        sujetId: 's1',
        authorUserId: 'u2',
        title: 'Où ?',
        status: QuestionStatus.ouverte,
        createdAt: DateTime.utc(2026, 10, 1),
      ));
      h.discussion.responses['q1'] = [
        QuestionResponse(
          id: 'r1',
          questionId: 'q1',
          authorUserId: 'u3',
          text: 'Au lac',
          createdAt: DateTime.utc(2026, 10, 2),
          supportCount: 0,
          ownSupport: false,
        ),
      ];
      await openPath(tester, h, '/sujets/s1/questions/q1');
      await tapText(tester, 'Clôturer manuellement');
      await tapText(tester, 'Clôturer définitivement');
      expect(find.text('Choisissez une issue (obligatoire).'), findsOneWidget);
      await tapChip(tester, 'Répondue');
      await tapText(tester, 'Clôturer définitivement');
      expect(find.textContaining('faites un choix (obligatoire)'), findsOneWidget);
      await tapChip(tester, 'Au lac — Chloé');
      await tester.enterText(find.byType(TextField).first, 'Clôture après 7 jours');
      await tapText(tester, 'Clôturer définitivement');
      expect(h.admin.calls, ['closeQuestion']);
      expect(h.admin.bodies.single['retained'], 'r1');
    });

    testWidgets('membre : bouton absent ; problème : issue non résolue', (tester) async {
      final member = _h('DEBAT', role: GroupRole.membre);
      addTearDown(member.dispose);
      member.discussion.problemeList.add(Probleme(
        id: 'p1',
        sujetId: 's1',
        authorUserId: 'u2',
        title: 'Piqûres',
        status: ProblemeStatus.ouvert,
        createdAt: DateTime.utc(2026, 10, 1),
      ));
      await openPath(tester, member, '/sujets/s1/problemes/p1');
      expect(find.text('Clôturer manuellement'), findsNothing);

      final h = _h('DEBAT', role: GroupRole.administrateur);
      addTearDown(h.dispose);
      h.discussion.problemeList.add(member.discussion.problemeList.single);
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, h, '/sujets/s1/problemes/p1');
      await tapText(tester, 'Clôturer manuellement');
      await tapChip(tester, 'Non résolu');
      await tapText(tester, 'Clôturer définitivement');
      expect(h.admin.calls, ['closeProbleme']);
    });
  });

  group('vote final : masquer un commentaire', () {
    FinalVoteState revealed() => const FinalVoteState(
          revealed: true,
          participantCount: 20,
          activeMemberCount: 40,
          warnLowParticipation: false,
          verdict: FinalVerdict.valide,
          tally: FinalVoteTally(pour: 12, contre: 6, abstention: 2),
          commentsByReponse: {
            FinalVoteValue.pour: FinalVoteCommentGroup(count: 1, comments: [
              FinalVoteComment(id: 'c1', text: 'Un commentaire', masked: false),
            ]),
          },
        );

    testWidgets('administrateur seulement, motif obligatoire', (tester) async {
      final h = _h('VALIDE');
      addTearDown(h.dispose);
      h.voteFinal
        ..revealed = true
        ..revealedState = revealed();
      await openPath(tester, h, '/sujets/s1/vote-final');
      await tapText(tester, 'Masquer ce commentaire');
      await tapText(tester, 'Confirmer le masquage');
      expect(find.textContaining('saisissez un texte'), findsOneWidget);
      await tester.enterText(find.byType(TextField).first, 'Propos déplacés');
      await tapText(tester, 'Confirmer le masquage');
      expect(h.admin.calls, ['maskVoteComment:c1']);

      final modo = _h('VALIDE', role: GroupRole.moderateur);
      addTearDown(modo.dispose);
      modo.voteFinal
        ..revealed = true
        ..revealedState = revealed();
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, modo, '/sujets/s1/vote-final');
      expect(find.text('Masquer ce commentaire'), findsNothing);
    });
  });

  group('compte rendu : signaler une erreur', () {
    CompteRendu cr(CompteRenduStatus s) => CompteRendu(
          id: 'cr1',
          status: s,
          enBref: const [],
          sections: const [
            CompteRenduSection(cle: 'argumentsPour', titre: 'Raisons d’être pour', lignes: []),
            CompteRenduSection(cle: 'participation', titre: 'Participation', lignes: []),
          ],
          notes: const [],
        );

    testWidgets('en relecture, sections non protégées seulement', (tester) async {
      final h = _h('RELECTURE', role: GroupRole.membre);
      addTearDown(h.dispose);
      h.review.compteRenduValue = cr(CompteRenduStatus.enRelecture);
      await openPath(tester, h, '/sujets/s1/compte-rendu');
      expect(find.text('Signaler un problème sur cette section'), findsOneWidget);
      await tapText(tester, 'Signaler un problème sur cette section');
      await tapText(tester, 'Envoyer le signalement');
      expect(find.textContaining('saisissez un texte'), findsOneWidget);
      await tapChip(tester, 'Oubli');
      await tester.enterText(find.byType(TextField).first, 'Il manque une raison');
      await tapText(tester, 'Envoyer le signalement');
      expect(h.admin.calls, ['reportCompteRendu:argumentsPour:OUBLI']);
      expect(find.textContaining('Signalement enregistré'), findsOneWidget);
    });

    testWidgets('compte rendu approuvé : pas de signalement', (tester) async {
      final h = _h('VOTE_FINAL', role: GroupRole.membre);
      addTearDown(h.dispose);
      h.review.compteRenduValue = cr(CompteRenduStatus.approuve);
      await openPath(tester, h, '/sujets/s1/compte-rendu');
      expect(find.text('Signaler un problème sur cette section'), findsNothing);
    });
  });

  testWidgets('accessibilité 200 % / 320 dp du bloc Administration', (tester) async {
    final h = _h('DEBAT');
    addTearDown(h.dispose);
    await openPath(tester, h, '/sujets/s1', scale: 2, size: const Size(320, 1600));
    expect(tester.takeException(), isNull);
    expect(await a11yScrollAudit(tester, steps: 8), isEmpty);
  });
}
