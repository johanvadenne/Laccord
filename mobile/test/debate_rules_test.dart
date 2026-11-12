import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/access_models.dart';
import 'package:laccord_mobile/domain/debate_models.dart';
import 'package:laccord_mobile/domain/debate_rules.dart';
import 'package:laccord_mobile/domain/models.dart';

Argument arg({
  bool own = false,
  bool anon = false,
  String? display,
  int? number,
}) =>
    Argument(
      id: 'a1',
      sujetId: 's1',
      orientation: Camp.pour,
      createdAt: DateTime.utc(2026, 10, 1),
      isOwnContribution: own,
      estAnonyme: anon,
      displayAuthorUserId: display,
      pseudonymeNumero: number,
    );

Sujet sujet({String status = 'DEBAT', String? author, DateTime? closed, AnonymatMode? mode}) => Sujet(
      id: 's1',
      projectId: 'p1',
      groupId: 'g1',
      title: 'T',
      description: 'D',
      status: status,
      authorUserId: author,
      projectClosedAt: closed,
      anonymatMode: mode,
    );

SujetAccess access(
  Sujet s, {
  GroupRole role = GroupRole.membre,
  MembershipStatus status = MembershipStatus.actif,
  bool deletion = false,
  bool member = true,
}) =>
    SujetAccess(
      sujet: s,
      userId: 'me',
      membership: member ? MembershipInfo(groupId: 'g1', role: role, status: status) : null,
      anonymat: AnonymatMode.nominatif,
      deletionPending: deletion,
    );

void main() {
  final names = <String, String?>{'u2': 'Béa', 'u3': null};

  group('argumentAuthorLabel (miroir du web)', () {
    test('propre contribution', () {
      expect(argumentAuthorLabel(arg(own: true), names), 'Vous');
      expect(argumentAuthorLabel(arg(own: true, anon: true, number: 4), names), 'Vous (Membre 4)');
      expect(argumentAuthorLabel(arg(own: true, anon: true), names), 'Vous');
      expect(argumentAuthorLabel(arg(own: true, number: 4), names), 'Vous');
    });
    test('auteur nominatif : nom résolu, sinon Un membre du groupe', () {
      expect(argumentAuthorLabel(arg(display: 'u2'), names), 'Béa');
      expect(argumentAuthorLabel(arg(display: 'u3'), names), 'Un membre du groupe');
      expect(argumentAuthorLabel(arg(display: 'inconnu'), names), 'Un membre du groupe');
      expect(argumentAuthorLabel(arg(display: 'u2'), const {}), 'Un membre du groupe');
    });
    test('anonyme : Membre N ou Membre anonyme, jamais de nom', () {
      expect(argumentAuthorLabel(arg(anon: true, number: 2), names), 'Membre 2');
      expect(argumentAuthorLabel(arg(anon: true), names), 'Membre anonyme');
      expect(argumentAuthorLabel(arg(), names), 'Membre anonyme');
    });
    test('même contribution anonyme : aucune déduction possible entre deux lecteurs', () {
      final other = argumentAuthorLabel(arg(anon: true, number: 2), names);
      final author = argumentAuthorLabel(arg(own: true, anon: true, number: 2), names);
      expect(other, 'Membre 2');
      expect(author, 'Vous (Membre 2)');
    });
  });

  group('memberAuthorLabel', () {
    test('identifiant nul : Membre anonyme', () {
      expect(memberAuthorLabel(null, 'me', names), 'Membre anonyme');
    });
    test('soi-même : Vous', () {
      expect(memberAuthorLabel('me', 'me', names), 'Vous');
    });
    test('nom résolu ou repli', () {
      expect(memberAuthorLabel('u2', 'me', names), 'Béa');
      expect(memberAuthorLabel('u3', 'me', names), 'Un membre du groupe');
      expect(memberAuthorLabel('zz', 'me', names), 'Un membre du groupe');
      expect(memberAuthorLabel('u2', null, names), 'Béa');
    });
  });

  test('mode d\'anonymat effectif', () {
    expect(effectiveAnonymat(null, null), AnonymatMode.nominatif);
    expect(effectiveAnonymat(null, AnonymatMode.mixte), AnonymatMode.mixte);
    expect(effectiveAnonymat(AnonymatMode.anonyme, AnonymatMode.mixte), AnonymatMode.anonyme);
    // Jamais supposé : groupe illisible sans mode propre au sujet = inconnu.
    expect(effectiveAnonymat(null, null, groupKnown: false), AnonymatMode.inconnu);
    expect(effectiveAnonymat(AnonymatMode.mixte, null, groupKnown: false), AnonymatMode.mixte);
    expect(effectiveAnonymat(null, AnonymatMode.inconnu), AnonymatMode.inconnu);
  });

  group('droits', () {
    test('membre actif en débat', () {
      final a = access(sujet());
      expect(a.canParticipate, isTrue);
      expect(a.canVoteInterest, isFalse);
    });
    test('projet clos : lecture seule', () {
      final a = access(sujet(closed: DateTime.utc(2026, 9, 1)));
      expect(a.canParticipate, isFalse);
      expect(a.writeBlock, ParticipationBlock.projectClosed);
      expect(writeBlockMessage(a.writeBlock), contains('Ce projet est clos'));
    });
    test('suspendu, en attente, non membre', () {
      for (final status in [MembershipStatus.suspendu, MembershipStatus.enAttente]) {
        expect(access(sujet(), status: status).canParticipate, isFalse);
      }
      expect(access(sujet(), member: false).writeBlock, ParticipationBlock.notActive);
    });
    test('suppression de compte en cours', () {
      final a = access(sujet(), deletion: true);
      expect(a.writeBlock, ParticipationBlock.deletionPending);
      expect(writeBlockMessage(a.writeBlock), contains('seulement'));
    });
    test('rôles et auteur', () {
      expect(access(sujet(), role: GroupRole.administrateur).isAdmin, isTrue);
      expect(access(sujet(), role: GroupRole.moderateur).isAdminOrModo, isTrue);
      expect(access(sujet(), role: GroupRole.moderateur).isAdmin, isFalse);
      expect(access(sujet(author: 'me')).isAuthor, isTrue);
      expect(access(sujet(author: 'x')).canSeePending, isFalse);
      expect(access(sujet(status: 'VOTE_FINAL')).canVoteFinal, isTrue);
    });
  });

  group('échéance (Europe/Paris)', () {
    test('demain à 18 h en heure d\'été', () {
      final s = Sujet(
        id: 's',
        projectId: 'p',
        groupId: 'g',
        title: 't',
        description: '',
        status: 'DEBAT',
        debatDeadlineAt: DateTime.utc(2026, 10, 16, 16),
      );
      expect(stageDeadlineText(s, DateTime.utc(2026, 10, 15, 12)), 'Se termine demain à 18 h');
    });
    test('changement d\'heure : 18 h en hiver', () {
      final s = Sujet(
        id: 's',
        projectId: 'p',
        groupId: 'g',
        title: 't',
        description: '',
        status: 'DEBAT',
        debatDeadlineAt: DateTime.utc(2026, 11, 2, 17),
      );
      expect(stageDeadlineText(s, DateTime.utc(2026, 11, 1, 12)), 'Se termine demain à 18 h');
    });
    test('dépassée, prolongée, absente', () {
      final past = Sujet(
        id: 's',
        projectId: 'p',
        groupId: 'g',
        title: 't',
        description: '',
        status: 'VOTE_FINAL',
        voteFinalDeadline: DateTime.utc(2026, 10, 10, 10),
        voteFinalProlongeAt: DateTime.utc(2026, 10, 20, 10),
      );
      expect(stageDeadlineText(past, DateTime.utc(2026, 10, 15)), contains('Se termine dans 5 jours'));
      expect(stageDeadlineText(past, DateTime.utc(2026, 10, 15)), contains('prolongée'));
      expect(stageDeadlineText(past, DateTime.utc(2026, 10, 25)), startsWith('Échéance dépassée'));
      expect(stageDeadlineText(sujet(status: 'VALIDE'), DateTime.utc(2026, 10, 15)), isNull);
    });
  });

  group('saisie', () {
    test('validateText', () {
      expect(validateText('', label: 'Texte', max: 5), contains('obligatoire'));
      expect(validateText('abcdef', label: 'Texte', max: 5), contains('5 caractères'));
      expect(validateText('abc', label: 'Texte', max: 5), isNull);
      expect(validateText('', label: 'Détail', max: 5, required: false), isNull);
      expect(validateText('a', label: 'Nom', max: 5, min: 2), contains('au moins 2'));
    });
    test('comptage en unités UTF-16 comme le serveur (un emoji vaut 2)', () {
      final emoji = String.fromCharCodes([0x1F600]); // 2 unités UTF-16
      expect(emoji.length, 2);
      expect(validateText(emoji * 3, label: 'T', max: 5), contains('5 caractères'));
      expect(validateText(emoji * 2, label: 'T', max: 5), isNull);
    });
    test('horloge de Paris', () {
      expect(parisClock(DateTime.utc(2026, 10, 15, 12, 32)), '14:32');
    });
  });
}
