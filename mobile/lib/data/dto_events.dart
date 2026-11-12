/// Événements : agenda, détail, réponse, participants.
library;

import '../domain/announcement_models.dart' show PagedResult;
import '../domain/api_enum.dart';
import '../domain/event_models.dart';
import 'contract.dart';
import 'json_read.dart';

const ObjSpec _totalsSpec = ObjSpec(
  required: {
    'vient': IntSpec(),
    'peutEtre': IntSpec(),
    'enAttente': IntSpec(),
  },
);

final ObjSpec _myResponseSpec = ObjSpec(
  required: {
    'reponse': EnumSpec(apiCodes(EventResponseKind.values)),
    'personnes': const IntSpec(),
    'positionAttente': const IntSpec(nullable: true),
  },
  nullable: true,
);

final Map<String, Spec> _eventFields = {
  'id': const StrSpec(),
  'groupId': const StrSpec(),
  'projectId': const StrSpec(nullable: true),
  'projectName': const StrSpec(nullable: true),
  'organisateurNom': const StrSpec(nullable: true),
  'titre': const StrSpec(),
  'description': const StrSpec(nullable: true),
  'categorie': EnumSpec(apiCodes(EventCategory.values)),
  'startsAt': const StrSpec(),
  'endsAt': const StrSpec(nullable: true),
  'lieu': const StrSpec(nullable: true),
  'itineraireUrl': const StrSpec(nullable: true),
  'inscriptionActive': const BoolSpec(),
  'placesMax': const IntSpec(nullable: true),
  'placesRestantes': const IntSpec(nullable: true),
  'complet': const BoolSpec(),
  'personnesMax': const IntSpec(),
  'repondreAvant': const StrSpec(nullable: true),
  'listeAttenteActive': const BoolSpec(),
  'visibiliteParticipants': EnumSpec(apiCodes(ParticipantsVisibility.values)),
  'statut': EnumSpec(apiCodes(EventStatus.values)),
  'statutAffiche': EnumSpec(apiCodes(EventDisplayStatus.values)),
  'motifRefus': const StrSpec(nullable: true),
  'motifAnnulation': const StrSpec(nullable: true),
  'annuleAt': const StrSpec(nullable: true),
  'totaux': _totalsSpec,
  'maReponse': _myResponseSpec,
};

/// Événement d'une liste (agenda, « À la une »).
final ObjSpec eventSpec = ObjSpec(required: _eventFields);

/// Détail : ajoute ce que le membre peut faire.
final ObjSpec eventDetailSpec = ObjSpec(
  required: {
    ..._eventFields,
    'canRespond': const BoolSpec(),
    'fenetreReponse': EnumSpec(apiCodes(ResponseWindow.values)),
    'canSeeParticipantNames': const BoolSpec(),
  },
);

final ObjSpec eventPageSpec = ObjSpec(
  required: {
    'items': ListSpec(eventSpec),
    'total': const IntSpec(),
    'limit': const IntSpec(),
    'offset': const IntSpec(),
  },
);

/// `evenement` vaut `null` quand il n'y a aucun événement à venir.
final ObjSpec nextEventSpec = ObjSpec(
  required: {
    'evenement': ObjSpec(required: _eventFields, nullable: true),
  },
);

const ObjSpec _participantSpec = ObjSpec(
  required: {
    'userId': StrSpec(),
    'nom': StrSpec(),
    'personnes': IntSpec(),
  },
);

/// Listes nominatives : absentes (`null`) selon la visibilité.
final ObjSpec eventParticipantsSpec = ObjSpec(
  required: {
    'visibilite': EnumSpec(apiCodes(ParticipantsVisibility.values)),
    'totaux': _totalsSpec,
    'vient': const ListSpec(_participantSpec, nullable: true),
    'peutEtre': const ListSpec(_participantSpec, nullable: true),
    'enAttente': const ListSpec(_participantSpec, nullable: true),
    'neVientPas': const ListSpec(_participantSpec, nullable: true),
  },
);

EventTotals _totals(Object? json) {
  final m = asObj(json);
  return EventTotals(
    vient: integer(m, 'vient'),
    peutEtre: integer(m, 'peutEtre'),
    enAttente: integer(m, 'enAttente'),
  );
}

AgendaEvent _event(Map<String, dynamic> m, {required bool detail}) {
  final mine = m['maReponse'];
  return AgendaEvent(
    id: str(m, 'id'),
    groupId: str(m, 'groupId'),
    projectId: strOrNull(m, 'projectId'),
    projectName: labelOrNull(m, 'projectName'),
    organisateurNom: labelOrNull(m, 'organisateurNom'),
    titre: label(m, 'titre'),
    description: bodyOrNull(m, 'description'),
    categorie: parseEnumOr(EventCategory.values, m['categorie'], EventCategory.autre),
    startsAt: dateTime(m, 'startsAt'),
    endsAt: dateTimeOrNull(m, 'endsAt'),
    lieu: labelOrNull(m, 'lieu'),
    itineraireUrl: strOrNull(m, 'itineraireUrl'),
    inscriptionActive: boolean(m, 'inscriptionActive'),
    placesMax: intOrNull(m, 'placesMax'),
    placesRestantes: intOrNull(m, 'placesRestantes'),
    complet: boolean(m, 'complet'),
    personnesMax: integer(m, 'personnesMax'),
    repondreAvant: dateTimeOrNull(m, 'repondreAvant'),
    listeAttenteActive: boolean(m, 'listeAttenteActive'),
    visibiliteParticipants:
        parseEnumOr(
          ParticipantsVisibility.values,
          m['visibiliteParticipants'],
          ParticipantsVisibility.nombre,
        ),
    statut: parseEnumOr(EventStatus.values, m['statut'], EventStatus.inconnu),
    statutAffiche: parseEnumOr(
      EventDisplayStatus.values,
      m['statutAffiche'],
      EventDisplayStatus.inconnu,
    ),
    motifAnnulation: bodyOrNull(m, 'motifAnnulation'),
    motifRefus: bodyOrNull(m, 'motifRefus'),
    annuleAt: dateTimeOrNull(m, 'annuleAt'),
    totaux: _totals(m['totaux']),
    maReponse: mine == null
        ? null
        : MyEventResponse(
            reponse: parseEnum(EventResponseKind.values, asObj(mine)['reponse']),
            personnes: integer(asObj(mine), 'personnes'),
            positionAttente: intOrNull(asObj(mine), 'positionAttente'),
          ),
    canRespond: detail && boolean(m, 'canRespond'),
    fenetreReponse: detail
        ? parseEnumOr(ResponseWindow.values, m['fenetreReponse'], ResponseWindow.fermee)
        : null,
    canSeeParticipantNames: detail && boolean(m, 'canSeeParticipantNames'),
  );
}

PagedResult<AgendaEvent> eventPageFromJson(Object? json) {
  eventPageSpec.validate(json);
  final m = asObj(json);
  return PagedResult(
    items: parseItems(listOf(m, 'items'), (e) => _event(e, detail: false)),
    total: integer(m, 'total'),
    limit: integer(m, 'limit'),
    offset: integer(m, 'offset'),
  );
}

AgendaEvent? nextEventFromJson(Object? json) {
  nextEventSpec.validate(json);
  final e = asObj(json)['evenement'];
  return e == null ? null : _event(asObj(e), detail: false);
}

AgendaEvent eventDetailFromJson(Object? json) {
  eventDetailSpec.validate(json);
  return _event(asObj(json), detail: true);
}

List<EventParticipant>? _participants(Map<String, dynamic> m, String key) {
  if (m[key] == null) return null;
  return [
    for (final p in listOf(m, key))
      EventParticipant(
        userId: str(asObj(p), 'userId'),
        nom: label(asObj(p), 'nom'),
        personnes: integer(asObj(p), 'personnes'),
      ),
  ];
}

EventParticipants eventParticipantsFromJson(Object? json) {
  eventParticipantsSpec.validate(json);
  final m = asObj(json);
  return EventParticipants(
    visibilite: parseEnumOr(ParticipantsVisibility.values, m['visibilite'], ParticipantsVisibility.nombre),
    totaux: _totals(m['totaux']),
    vient: _participants(m, 'vient'),
    peutEtre: _participants(m, 'peutEtre'),
    enAttente: _participants(m, 'enAttente'),
    neVientPas: _participants(m, 'neVientPas'),
  );
}
