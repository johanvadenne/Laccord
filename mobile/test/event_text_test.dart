import 'package:flutter_test/flutter_test.dart';
import 'package:laccord_mobile/domain/event_models.dart';

import 'support/community_fakes.dart';

/// LOW-7 : l'API renvoie `complet=false` pour un membre en liste d'attente tant
/// qu'il reste des places (insuffisantes pour sa réponse) : l'écran ne doit pas
/// afficher « places restantes » à côté d'un rang d'attente.
void main() {
  test('places restantes pour un membre qui n\'est pas en attente', () {
    final e = agendaEvent('e1', placesMax: 10, placesRestantes: 3, waitlist: true);
    expect(eventPlacesText(e), '3 places restantes');
  });

  test('en liste d\'attente avec des places restantes : pas de « places restantes »', () {
    final e = agendaEvent(
      'e1',
      placesMax: 10,
      placesRestantes: 1,
      waitlist: true,
      mine: const MyEventResponse(reponse: EventResponseKind.enAttente, personnes: 2, positionAttente: 1),
    );
    final text = eventPlacesText(e)!;
    expect(text, isNot(contains('place restante')));
    expect(text, contains("liste d'attente"));
    expect(myResponseText(e.maReponse), contains('rang 1'));
  });

  test('complet : texte inchangé', () {
    final e = agendaEvent(
      'e1',
      placesMax: 10,
      placesRestantes: 0,
      full: true,
      waitlist: true,
      mine: const MyEventResponse(reponse: EventResponseKind.enAttente, personnes: 2, positionAttente: 1),
    );
    expect(eventPlacesText(e), "Complet · liste d'attente ouverte");
  });
}
