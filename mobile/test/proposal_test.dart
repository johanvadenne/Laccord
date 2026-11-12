import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/access_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/models.dart';

import 'support/debate_harness.dart';
import 'support/fakes.dart';

TestHarness _harness({
  GroupRole role = GroupRole.membre,
  MembershipStatus status = MembershipStatus.actif,
  bool closed = false,
}) {
  final h = debateHarness(debateSujet(), role: role, status: status);
  h.groups.projects = {
    'g1': [Project(id: 'p1', groupId: 'g1', name: 'Embellir la place', closed: closed)],
  };
  h.groups.participants = {'g1': const []};
  h.groups.sujets = {'p1': <Sujet>[]};
  return h;
}

void main() {
  group('proposer un sujet', () {
    testWidgets('membre actif : bouton, formulaire, message sur la suite, retour sur la proposition', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await openPath(tester, h, '/projets/p1');
      await tapText(tester, 'Proposer un sujet');
      expect(find.text('Titre du sujet (obligatoire)'), findsOneWidget);
      expect(find.text('Description (obligatoire)'), findsOneWidget);
      await tapText(tester, 'Proposer ce sujet');
      expect(find.textContaining('saisissez un texte'), findsWidgets);
      expect(h.proposals.proposed, isEmpty);
      await tester.enterText(find.byType(TextField).at(0), 'Un nouveau banc');
      await tester.enterText(find.byType(TextField).at(1), 'Pour se reposer');
      await tapText(tester, 'Proposer ce sujet');
      expect(h.proposals.proposed.single.title, 'Un nouveau banc');
      expect(
        find.text('Votre proposition sera examinée par un administrateur ou un modérateur.'),
        findsOneWidget,
      );
    });

    testWidgets('ouverture directe : autre message', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.proposals.nextStatus = 'PROPOSE';
      await openPath(tester, h, '/projets/p1/sujet-nouveau');
      await tester.enterText(find.byType(TextField).at(0), 'Un banc');
      await tester.enterText(find.byType(TextField).at(1), 'Description');
      await tapText(tester, 'Proposer ce sujet');
      expect(find.text('Votre proposition est publiée : le sujet est ouvert.'), findsOneWidget);
    });

    testWidgets('projet clos ou membre suspendu : pas de bouton, formulaire bloqué', (tester) async {
      final closed = _harness(closed: true);
      addTearDown(closed.dispose);
      await openPath(tester, closed, '/projets/p1');
      expect(find.text('Proposer un sujet'), findsNothing);
      expect(find.textContaining('Ce projet est clos'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, closed, '/projets/p1/sujet-nouveau');
      expect(find.textContaining('Ce projet est clos'), findsOneWidget);
      expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed, isNull);

      final suspended = _harness(status: MembershipStatus.suspendu);
      addTearDown(suspended.dispose);
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, suspended, '/projets/p1');
      expect(find.text('Proposer un sujet'), findsNothing);
    });

    testWidgets('réponse perdue : Vérifier retrouve la proposition', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.proposals.lostResponse = true;
      await openPath(tester, h, '/projets/p1/sujet-nouveau');
      await tester.enterText(find.byType(TextField).at(0), 'Un banc');
      await tester.enterText(find.byType(TextField).at(1), 'Description');
      await tapText(tester, 'Proposer ce sujet');
      expect(find.textContaining('Nous ne savons pas'), findsOneWidget);
      // Le serveur a bien enregistré : la liste du projet la contient.
      h.groups.sujets = {'p1': [h.proposals.proposed.single]};
      await tapText(tester, 'Vérifier');
      expect(h.proposals.proposed, hasLength(1));
      expect(find.text('Un banc'), findsOneWidget);
    });

    testWidgets('texte du serveur relayé, brouillon conservé', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.proposals.failure = const RejectedFailure(
        code: 'INVALID_INPUT',
        message: 'Le titre est trop court.',
        fieldErrors: {'title': 'Le titre est trop court.'},
      );
      await openPath(tester, h, '/projets/p1/sujet-nouveau');
      await tester.enterText(find.byType(TextField).at(0), 'Un banc');
      await tester.enterText(find.byType(TextField).at(1), 'Description');
      await tapText(tester, 'Proposer ce sujet');
      expect(find.text('Le titre est trop court.'), findsWidgets);
      expect(find.text('Un banc'), findsOneWidget);
    });

    testWidgets('accessibilité 200 % / 320 dp', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      await openPath(tester, h, '/projets/p1/sujet-nouveau', scale: 2, size: const Size(320, 1600));
      expect(tester.takeException(), isNull);
      expect(await a11yScrollAudit(tester, steps: 6), isEmpty);
    });
  });

  group('créer un projet', () {
    testWidgets('administrateur et modérateur voient le bouton ; un membre non', (tester) async {
      final admin = _harness(role: GroupRole.administrateur);
      addTearDown(admin.dispose);
      await openPath(tester, admin, '/groupes/g1');
      expect(find.text('Créer un projet'), findsOneWidget);

      final modo = _harness(role: GroupRole.moderateur);
      addTearDown(modo.dispose);
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, modo, '/groupes/g1');
      expect(find.text('Créer un projet'), findsOneWidget);

      final member = _harness();
      addTearDown(member.dispose);
      await tester.pumpWidget(const SizedBox());
      await openPath(tester, member, '/groupes/g1');
      expect(find.text('Créer un projet'), findsNothing);
    });

    testWidgets('nom 2 à 120, champs facultatifs, projet créé', (tester) async {
      final h = _harness(role: GroupRole.administrateur);
      addTearDown(h.dispose);
      await openPath(tester, h, '/groupes/g1/projet/nouveau');
      expect(find.text('Nom du projet (obligatoire)'), findsOneWidget);
      for (final l in ['Pourquoi ce projet ? (facultatif)', 'Quoi ? (facultatif)', 'Qui ? (facultatif)', 'Quand ? (facultatif)']) {
        expect(find.text(l), findsOneWidget);
      }
      await tester.enterText(find.byType(TextField).first, 'A');
      await tapText(tester, 'Créer le projet');
      expect(find.textContaining('au moins 2'), findsOneWidget);
      expect(h.proposals.created, isEmpty);
      await tester.enterText(find.byType(TextField).first, 'Jardin partagé');
      await tapText(tester, 'Créer le projet');
      expect(h.proposals.created.single.name, 'Jardin partagé');
    });

    testWidgets('refus 403 de l’API : message clair, brouillon conservé', (tester) async {
      final h = _harness();
      addTearDown(h.dispose);
      h.proposals.failure = const ForbiddenFailure(
        code: 'FORBIDDEN',
        apiMessage: 'Seuls les administrateurs et les modérateurs peuvent créer un projet.',
      );
      await openPath(tester, h, '/groupes/g1/projet/nouveau');
      await tester.enterText(find.byType(TextField).first, 'Jardin');
      await tapText(tester, 'Créer le projet');
      expect(find.textContaining('Seuls les administrateurs et les modérateurs'), findsWidgets);
      expect(find.text('Jardin'), findsOneWidget);
    });

    testWidgets('accessibilité 200 % / 320 dp', (tester) async {
      final h = _harness(role: GroupRole.administrateur);
      addTearDown(h.dispose);
      await openPath(tester, h, '/groupes/g1/projet/nouveau', scale: 2, size: const Size(320, 1800));
      expect(tester.takeException(), isNull);
      expect(await a11yScrollAudit(tester, steps: 8), isEmpty);
    });
  });
}
