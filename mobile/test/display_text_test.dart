import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/data/api_contract.dart';
import 'package:laccord_mobile/domain/announcement_models.dart';
import 'package:laccord_mobile/domain/display_text.dart';
import 'package:laccord_mobile/domain/event_models.dart';
import 'package:laccord_mobile/domain/home_models.dart';
import 'package:laccord_mobile/domain/poll_models.dart';

import 'support/openapi.dart';

// Les caractères invisibles sont écrits par leur nom : « RLO » est U+202E, etc.
// (voir le tableau `_names` ci-dessous).
const Map<String, int> _names = {
  'RLO': 0x202E,
  'LRE': 0x202A,
  'LRO': 0x202D,
  'PDF': 0x202C,
  'LRI': 0x2066,
  'PDI': 0x2069,
  'ZWSP': 0x200B,
  'ZWNJ': 0x200C,
  'ZWJ': 0x200D,
  'LRM': 0x200E,
  'RLM': 0x200F,
  'BOM': 0xFEFF,
};

/// Remplace chaque `<NOM>` par le caractère correspondant.
String t(String text) => text.replaceAllMapped(
      RegExp(r'<([A-Z]+)>'),
      (m) => String.fromCharCode(_names[m.group(1)]!),
    );

/// SEC-3 : le texte du serveur est affiché tel quel, sauf les caractères de
/// contrôle bidirectionnels et invisibles qui permettent de maquiller un libellé.
void main() {
  group('sanitizeDisplay', () {
    test('retire les contrôles bidirectionnels, les invisibles et le BOM', () {
      expect(sanitizeDisplay(t('a<RLO>b<LRE>c<LRO>d<LRI>e<PDI>f<PDF>')), 'abcdef');
      expect(sanitizeDisplay(t('x<ZWSP>y<ZWNJ>z<ZWJ><LRM><RLM>w<BOM>')), 'xyzw');
    });

    test('garde les accents, emoji, retours à la ligne et espaces', () {
      expect(sanitizeDisplay('Réunion 🎉 ça va ?\nligne 2'), 'Réunion 🎉 ça va ?\nligne 2');
    });

    test('borne la longueur affichée', () {
      final out = sanitizeDisplay('a' * 500, maxLength: 100);
      expect(out.runes.length, 100);
      expect(out, endsWith('…'));
      expect(sanitizeDisplay('abc', maxLength: 3), 'abc');
    });

    test('ne coupe pas un emoji en deux', () {
      final out = sanitizeDisplay('😀' * 50, maxLength: 10);
      expect(out.runes.length, 10);
      expect(out.runes.every((r) => r == 0x1F600 || r == 0x2026), isTrue);
    });
  });

  group('sanitizeLabel', () {
    test('un libellé composé uniquement de caractères invisibles devient « (sans titre) »', () {
      expect(sanitizeLabel(t('<ZWSP><RLO><LRI> <BOM>')), '(sans titre)');
      expect(sanitizeLabel(''), '(sans titre)');
      expect(sanitizeLabel('   '), '(sans titre)');
    });

    test('un libellé normal est conservé', () {
      expect(sanitizeLabel('Fête des voisins'), 'Fête des voisins');
    });
  });

  group('sanitizeOptional', () {
    test('vide ou invisible -> null', () {
      expect(sanitizeOptional(null), isNull);
      expect(sanitizeOptional(t('<ZWSP>')), isNull);
      expect(sanitizeOptional(' Salle '), 'Salle');
    });
  });

  group('appliqué aux DTO', () {
    final api = OpenApi.load();
    Object? sample(String method, String path) =>
        sampleFor(api.responseSchema(method, path, 200)!, SampleVariant.full);
    Object? parse(String method, String path, Object? json) =>
        consumedRoutes.firstWhere((r) => r.method == method && r.path == path).parse(json);

    test('annonce : titre piégé, texte, auteur', () {
      final json = sample('GET', '/annonces/{announcementId}')! as Map<String, Object?>;
      json['titre'] = t('Important<RLO> gpj.exe');
      json['texte'] = t('Bonjour<ZWSP> tout le monde');
      json['auteurNom'] = t('<ZWSP><ZWNJ>');
      final a = parse('GET', '/annonces/{announcementId}', json)! as Announcement;
      expect(a.titre, 'Important gpj.exe');
      expect(a.texte, 'Bonjour tout le monde');
      expect(a.auteurNom, isNull);
    });

    test('annonce : titre invisible -> « (sans titre) »', () {
      final json = sample('GET', '/annonces/{announcementId}')! as Map<String, Object?>;
      json['titre'] = t('<RLO><ZWSP>');
      final a = parse('GET', '/annonces/{announcementId}', json)! as Announcement;
      expect(a.titre, '(sans titre)');
    });

    test('événement : titre, lieu, description', () {
      final json = sample('GET', '/agenda/evenements/{eventId}')! as Map<String, Object?>;
      json['titre'] = t('Repas<LRI>');
      json['lieu'] = t('<ZWSP>');
      json['description'] = t('Apportez<RLO> à manger');
      final e = parse('GET', '/agenda/evenements/{eventId}', json)! as AgendaEvent;
      expect(e.titre, 'Repas');
      expect(e.lieu, isNull);
      expect(e.description, 'Apportez à manger');
    });

    test("sondage : question et libellés d'options", () {
      final json = sample('GET', '/sondages/{pollId}')! as Map<String, Object?>;
      json['question'] = t('Quel<RLO> jour ?');
      final options = json['options']! as List<Object?>;
      (options.first! as Map<String, Object?>)['label'] = t('Samedi<ZWSP>');
      final p = parse('GET', '/sondages/{pollId}', json)! as Poll;
      expect(p.question, 'Quel jour ?');
      expect(p.options.first.label, 'Samedi');
    });

    test("accueil : nom du groupe et ligne d'information", () {
      final json = sample('GET', '/accueil')! as Map<String, Object?>;
      final group = (json['groupes']! as List<Object?>).first! as Map<String, Object?>;
      group['name'] = t('Les<RLO> Voisins');
      (group['ligneInfo']! as Map<String, Object?>)['texte'] = t('Réunion<ZWSP> jeudi');
      final data = parse('GET', '/accueil', json)! as HomeData;
      expect(data.groups.first.name, 'Les Voisins');
      expect(data.groups.first.ligneInfo.texte, 'Réunion jeudi');
    });

    test('un titre démesuré est borné', () {
      final json = sample('GET', '/annonces/{announcementId}')! as Map<String, Object?>;
      json['titre'] = 'T' * 5000;
      final a = parse('GET', '/annonces/{announcementId}', json)! as Announcement;
      expect(a.titre.runes.length, lessThanOrEqualTo(maxLabelLength));
    });
  });
}
