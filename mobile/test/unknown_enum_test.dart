import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/data/api_contract.dart';
import 'package:laccord_mobile/domain/announcement_models.dart';
import 'package:laccord_mobile/domain/event_models.dart';
import 'package:laccord_mobile/domain/home_models.dart';
import 'package:laccord_mobile/domain/poll_models.dart';

import 'support/openapi.dart';

/// REV-1 : une valeur d'énumération inconnue ne rend jamais un écran inutilisable.
void main() {
  final api = OpenApi.load();

  Object? sample(String method, String path) => sampleFor(
        api.responseSchema(method, path, 200)!,
        SampleVariant.full,
      );

  Object? parse(String method, String path, Object? json) =>
      consumedRoutes.firstWhere((r) => r.method == method && r.path == path).parse(json);

  List<Object?> twenty(Map<String, Object?> one) =>
      [for (var i = 0; i < 20; i++) {...one, 'id': 'id$i'}];

  test('accueil : un statut inconnu dégrade le bloc, la liste reste', () {
    final json = sample('GET', '/accueil')! as Map<String, Object?>;
    final group = (json['groupes']! as List<Object?>).first! as Map<String, Object?>;
    final groups = [
      for (var i = 0; i < 20; i++)
        {...group, 'groupId': 'g$i'},
    ];
    (groups[3]['ligneInfo']! as Map<String, Object?>)['type'] = 'NOUVEAU_TYPE';
    groups[7]['status'] = 'ARCHIVE';
    json['groupes'] = groups;
    final data = parse('GET', '/accueil', json)! as HomeData;
    expect(data.groups, hasLength(20));
    expect(data.groups[7].status, HomeStatus.inconnu);
    expect(data.groups[7].isOpenable, isFalse);
    expect(data.groups[3].ligneInfo.type, InfoLineType.aucune);
  });

  test('annonces : niveau inconnu -> Information', () {
    final json = sample('GET', '/groups/{groupId}/annonces')! as Map<String, Object?>;
    final item = (json['items']! as List<Object?>).first! as Map<String, Object?>;
    final items = twenty(item);
    (items[4]! as Map<String, Object?>)['niveau'] = 'CRITIQUE';
    json['items'] = items;
    final page = parse('GET', '/groups/{groupId}/annonces', json)! as PagedResult<Announcement>;
    expect(page.items, hasLength(20));
    expect(page.items[4].niveau, AnnouncementLevel.information);
  });

  test('agenda : catégorie et statut inconnus -> Autre / statut inconnu', () {
    final json = sample('GET', '/groups/{groupId}/evenements')! as Map<String, Object?>;
    final item = (json['items']! as List<Object?>).first! as Map<String, Object?>;
    final items = twenty(item);
    (items[2]! as Map<String, Object?>)['categorie'] = 'CONCERT';
    (items[5]! as Map<String, Object?>)['statutAffiche'] = 'REPORTE';
    json['items'] = items;
    final page = parse('GET', '/groups/{groupId}/evenements', json)! as PagedResult<AgendaEvent>;
    expect(page.items, hasLength(20));
    expect(page.items[2].categorie, EventCategory.autre);
    expect(page.items[5].statutAffiche, EventDisplayStatus.inconnu);
  });

  test('agenda : une réponse inconnue (enum d\'action) saute l\'élément', () {
    final json = sample('GET', '/groups/{groupId}/evenements')! as Map<String, Object?>;
    final item = (json['items']! as List<Object?>).first! as Map<String, Object?>;
    item['maReponse'] = {'reponse': 'VIENT', 'personnes': 1, 'positionAttente': null};
    final items = twenty(item);
    (items[9]! as Map<String, Object?>)['maReponse'] = {
      'reponse': 'PEUT_ETRE_PLUS_TARD',
      'personnes': 1,
      'positionAttente': null,
    };
    json['items'] = items;
    final page = parse('GET', '/groups/{groupId}/evenements', json)! as PagedResult<AgendaEvent>;
    expect(page.items, hasLength(19));
  });

  test('sondages : format inconnu saute l\'élément, statut inconnu dégrade', () {
    final json = sample('GET', '/groups/{groupId}/sondages')! as Map<String, Object?>;
    final item = (json['items']! as List<Object?>).first! as Map<String, Object?>;
    final items = twenty(item);
    (items[1]! as Map<String, Object?>)['format'] = 'CLASSEMENT';
    (items[6]! as Map<String, Object?>)['statut'] = 'SUSPENDU';
    json['items'] = items;
    final page = parse('GET', '/groups/{groupId}/sondages', json)! as PagedResult<Poll>;
    expect(page.items, hasLength(19));
    expect(page.items.where((p) => p.statut == PollStatus.termine), isNotEmpty);
  });

  test('résultats : raison inconnue -> masqué à la fin', () {
    final json = sample('GET', '/sondages/{pollId}/resultats')! as Map<String, Object?>;
    json['visible'] = false;
    json['raison'] = 'MODERATION';
    json['resultats'] = null;
    final r = parse('GET', '/sondages/{pollId}/resultats', json)! as PollResults;
    expect(r.raison, HiddenReason.aLaFin);
    expect(r.visible, isFalse);
  });
}
