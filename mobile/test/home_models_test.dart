import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/home_models.dart';

HomeGroup hg(
  String id, {
  int actions = 0,
  int news = 0,
  bool pinned = false,
  int? position,
  HomeStatus status = HomeStatus.actif,
  String info = 'Rien de nouveau',
  DateTime? activity,
}) =>
    HomeGroup(
      groupId: id,
      name: 'Groupe $id',
      type: 'VILLAGE',
      role: 'MEMBRE',
      status: status,
      epingle: pinned,
      positionEpingle: position,
      nouveautes: news,
      actionsAttendues: actions,
      ligneInfo: HomeInfoLine(type: InfoLineType.aucune, texte: info),
      derniereActiviteAt: activity,
    );

void main() {
  group('indicateur : priorité des actions et plafond « 99+ »', () {
    test('aucune action ni nouveauté : pas de bulle', () {
      final i = buildHomeIndicator(0, 0);
      expect(i.type, IndicatorType.aucun);
      expect(i.affichage, '');
      expect(i.texte, '');
    });

    test('les actions attendues priment sur les nouveautés', () {
      final i = buildHomeIndicator(2, 40);
      expect(i.type, IndicatorType.action);
      expect(i.compte, 2);
      expect(i.texte, '2 actions attendues');
    });

    test('nouveautés seules', () {
      final i = buildHomeIndicator(0, 7);
      expect(i.type, IndicatorType.nouveaute);
      expect(i.texte, '7 nouveautés');
      expect(buildHomeIndicator(0, 1).texte, '1 nouveauté');
      expect(buildHomeIndicator(1, 0).texte, '1 action attendue');
    });

    test('plafond « 99+ » visuel, nombre exact dans le texte', () {
      expect(bubbleText(99), '99');
      expect(bubbleText(100), '99+');
      final i = buildHomeIndicator(150, 0);
      expect(i.affichage, '99+');
      expect(i.texte, '150 actions attendues');
      expect(buildHomeIndicator(0, 101).affichage, '99+');
    });

    test('le bloc dérive son indicateur de ses compteurs', () {
      expect(hg('a', actions: 3, news: 9).indicateur.type, IndicatorType.action);
    });
  });

  group('fusion d\'une mise à jour temps réel (R-222)', () {
    test('le contenu est mis à jour, l\'ordre affiché est conservé', () {
      final current = [hg('a'), hg('b'), hg('c')];
      final fresh = [hg('c', actions: 1), hg('a'), hg('b')];
      final merge = mergeHomeUpdate(current, fresh);
      expect(merge.items.map((g) => g.groupId), ['a', 'b', 'c']);
      expect(merge.items[2].actionsAttendues, 1);
      expect(merge.orderChanged, isTrue);
    });

    test('même ordre : pas de changement d\'ordre en attente', () {
      final current = [hg('a'), hg('b')];
      final merge = mergeHomeUpdate(current, [hg('a', news: 2), hg('b')]);
      expect(merge.orderChanged, isFalse);
      expect(merge.items.first.nouveautes, 2);
    });

    test('groupe nouveau non inséré (ordre à appliquer), groupe disparu retiré tout de suite', () {
      final merge = mergeHomeUpdate([hg('a'), hg('b')], [hg('a'), hg('z')]);
      expect(merge.items.map((g) => g.groupId), ['a']);
      expect(merge.orderChanged, isTrue);
    });

    test("une suppression n'est pas un réordonnancement : rien n'est en attente", () {
      final merge = mergeHomeUpdate([hg('a'), hg('b'), hg('c')], [hg('a'), hg('c')]);
      expect(merge.items.map((g) => g.groupId), ['a', 'c']);
      expect(merge.orderChanged, isFalse);
    });

    test("les positions d'épinglage des données fraîches sont reprises", () {
      final merge = mergeHomeUpdate(
        [hg('a', pinned: true, position: 0), hg('b', pinned: true, position: 1)],
        [hg('b', pinned: true, position: 0)],
      );
      expect(merge.items.single.positionEpingle, 0);
    });
  });

  group('annonce de mise à jour', () {
    test('un simple décalage de la date d\'activité n\'est pas un changement visible', () {
      final a = [hg('a', activity: DateTime.utc(2026, 1, 1))];
      final b = [hg('a', activity: DateTime.utc(2026, 2, 1))];
      expect(hasMeaningfulHomeChange(a, b), isFalse);
    });

    test('une ligne d\'information, un compteur ou la liste qui changent sont annoncés', () {
      expect(hasMeaningfulHomeChange([hg('a')], [hg('a', info: 'Nouveau')]), isTrue);
      expect(hasMeaningfulHomeChange([hg('a')], [hg('a', news: 1)]), isTrue);
      expect(hasMeaningfulHomeChange([hg('a')], [hg('a'), hg('b')]), isTrue);
      expect(hasMeaningfulHomeChange([hg('a')], [hg('a', pinned: true, position: 0)]), isTrue);
    });
  });

  test('seuls les blocs actifs et suspendus s\'ouvrent', () {
    expect(hg('a').isOpenable, isTrue);
    expect(hg('a', status: HomeStatus.suspendu).isOpenable, isTrue);
    expect(hg('a', status: HomeStatus.enAttente).isOpenable, isFalse);
    expect(hg('a', status: HomeStatus.refuse).isOpenable, isFalse);
  });
}
