import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/data/api_contract.dart';
import 'package:laccord_mobile/data/contract.dart';

import 'support/openapi.dart';

/// Les DTO du client sont écrits à la main : ce test les confronte à
/// `openapi/openapi.json` pour qu'aucune dérive ne passe inaperçue.
void main() {
  final api = OpenApi.load();

  setUpAll(() => strictEnumValidation = true);
  tearDownAll(() => strictEnumValidation = false);

  test('le registre couvre chaque route consommée par les nouveaux écrans', () {
    final keys = consumedRoutes.map((r) => '${r.method} ${r.path}').toSet();
    for (final expected in const [
      'GET /accueil',
      'POST /groups/{groupId}/epingle',
      'POST /groups/{groupId}/desepingle',
      'POST /groups/{groupId}/epingle/monter',
      'POST /groups/{groupId}/epingle/descendre',
      'POST /notifications/tout-lire',
      'POST /groups/{groupId}/quitter',
      'POST /groups/{groupId}/demande/annuler',
      'POST /groups/{groupId}/demande/refus-vu',
      'GET /invitations/{token}',
      'POST /invitations/{token}/join',
      'GET /groups/{groupId}/participants',
      'GET /groups/{groupId}/projects',
      'GET /groups/{groupId}/a-la-une',
      'GET /groups/{groupId}/annonces',
      'GET /annonces/{announcementId}',
      'POST /annonces/{announcementId}/lue',
      'POST /annonces/{announcementId}/vue',
      'GET /groups/{groupId}/evenements',
      'GET /groups/{groupId}/prochain-evenement',
      'GET /agenda/evenements/{eventId}',
      'PUT /agenda/evenements/{eventId}/reponse',
      'GET /agenda/evenements/{eventId}/participants',
      'GET /groups/{groupId}/sondages',
      'GET /groups/{groupId}/sondage-a-la-une',
      'GET /sondages/{pollId}',
      'PUT /sondages/{pollId}/reponse',
      'GET /sondages/{pollId}/resultats',
      'GET /notifications/preferences',
      'POST /notifications/preferences',
      'POST /groups/{groupId}/notifications/preference',
    ]) {
      expect(keys, contains(expected));
    }
  });

  for (final route in consumedRoutes) {
    final name = '${route.method} ${route.path} (${route.status})';

    group(name, () {
      final schema = api.responseSchema(route.method, route.path, route.status);

      test('la route et sa réponse existent dans openapi.json', () {
        expect(api.hasOperation(route.method, route.path), isTrue);
        expect(schema, isNotNull);
      });

      test('la spécification du client n\'est jamais plus stricte que l\'API', () {
        expect(compareSpecToSchema(route.spec, schema!), isEmpty);
      });

      for (final variant in SampleVariant.values) {
        test('une réponse conforme à l\'API (${variant.name}) est convertie sans erreur', () {
          final sample = sampleFor(schema!, variant);
          // L'instance générée respecte bien le schéma de l'API...
          expect(validateAgainstSchema(schema, sample), isEmpty);
          // ... et le client la comprend.
          route.spec.validate(sample);
          expect(() => route.parse(sample), returnsNormally);
        });
      }

      test('un champ obligatoire manquant donne une FormatException', () {
        final sample = sampleFor(schema!, SampleVariant.full);
        final spec = route.spec;
        if (sample is Map<String, Object?> && spec is ObjSpec) {
          for (final key in spec.required.keys) {
            final broken = Map<String, Object?>.of(sample)..remove(key);
            expect(
              () => route.parse(broken),
              throwsFormatException,
              reason: 'sans $key',
            );
          }
        }
      });
    });
  }
}
