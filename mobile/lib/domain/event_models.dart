/// Agenda et événements d'un groupe (côté membre : consulter, répondre).
library;

import 'api_enum.dart';
import 'paris_dates.dart';

enum EventCategory implements ApiEnum {
  fete('FETE', 'Fête'),
  reunion('REUNION', 'Réunion'),
  chantier('CHANTIER', 'Chantier collectif'),
  sortie('SORTIE', 'Sortie'),
  autre('AUTRE', 'Autre');

  const EventCategory(this.api, this.label);
  @override
  final String api;
  final String label;
}

/// Statut affiché : toujours dit par un mot, jamais par la couleur seule.
enum EventDisplayStatus implements ApiEnum {
  aVenir('A_VENIR', 'À venir'),
  enCours('EN_COURS', 'En cours'),
  termine('TERMINE', 'Terminé'),
  annule('ANNULE', 'Annulé'),
  enAttenteValidation('EN_ATTENTE_VALIDATION', 'En attente de validation'),
  refuse('REFUSE', 'Refusé'),
  /// Statut inconnu de cette version : dit honnêtement qu'il faut vérifier.
  inconnu(unknownApiCode, 'Statut à vérifier');

  const EventDisplayStatus(this.api, this.label);
  @override
  final String api;
  final String label;
}

enum EventStatus implements ApiEnum {
  propose('PROPOSE'),
  publie('PUBLIE'),
  refuse('REFUSE'),
  annule('ANNULE'),
  inconnu(unknownApiCode);

  const EventStatus(this.api);
  @override
  final String api;
}

enum EventResponseKind implements ApiEnum {
  vient('VIENT', 'Je viens'),
  peutEtre('PEUT_ETRE', 'Peut-être'),
  neVientPas('NE_VIENT_PAS', 'Je ne viens pas'),
  enAttente('EN_ATTENTE', "En liste d'attente");

  const EventResponseKind(this.api, this.label);
  @override
  final String api;
  final String label;
}

/// Les trois réponses qu'un membre peut donner (la liste d'attente est un
/// état décidé par le serveur).
const List<EventResponseKind> requestableResponses = [
  EventResponseKind.vient,
  EventResponseKind.peutEtre,
  EventResponseKind.neVientPas,
];

enum ParticipantsVisibility implements ApiEnum {
  liste('LISTE'),
  nombre('NOMBRE');

  const ParticipantsVisibility(this.api);
  @override
  final String api;
}

enum ResponseWindow implements ApiEnum {
  ouverte('OUVERTE'),
  fermee('FERMEE'),
  sansInscription('SANS_INSCRIPTION'),
  nonPublie('NON_PUBLIE');

  const ResponseWindow(this.api);
  @override
  final String api;
}

class EventTotals {
  const EventTotals({
    required this.vient,
    required this.peutEtre,
    required this.enAttente,
  });

  final int vient;
  final int peutEtre;
  final int enAttente;
}

class MyEventResponse {
  const MyEventResponse({
    required this.reponse,
    required this.personnes,
    this.positionAttente,
  });

  final EventResponseKind reponse;
  final int personnes;
  final int? positionAttente;
}

class AgendaEvent {
  const AgendaEvent({
    required this.id,
    required this.groupId,
    required this.projectId,
    required this.projectName,
    required this.organisateurNom,
    required this.titre,
    required this.description,
    required this.categorie,
    required this.startsAt,
    required this.endsAt,
    required this.lieu,
    required this.itineraireUrl,
    required this.inscriptionActive,
    required this.placesMax,
    required this.placesRestantes,
    required this.complet,
    required this.personnesMax,
    required this.repondreAvant,
    required this.listeAttenteActive,
    required this.visibiliteParticipants,
    required this.statut,
    required this.statutAffiche,
    required this.motifAnnulation,
    required this.motifRefus,
    required this.annuleAt,
    required this.totaux,
    required this.maReponse,
    this.canRespond = false,
    this.fenetreReponse,
    this.canSeeParticipantNames = false,
  });

  final String id;
  final String groupId;
  final String? projectId;
  final String? projectName;
  final String? organisateurNom;
  final String titre;
  final String? description;
  final EventCategory categorie;
  final DateTime startsAt;
  final DateTime? endsAt;
  final String? lieu;
  final String? itineraireUrl;
  final bool inscriptionActive;
  final int? placesMax;
  final int? placesRestantes;
  final bool complet;
  final int personnesMax;
  final DateTime? repondreAvant;
  final bool listeAttenteActive;
  final ParticipantsVisibility visibiliteParticipants;
  final EventStatus statut;
  final EventDisplayStatus statutAffiche;
  final String? motifAnnulation;
  final String? motifRefus;
  final DateTime? annuleAt;
  final EventTotals totaux;
  final MyEventResponse? maReponse;

  // Renseignés par le détail seulement.
  final bool canRespond;
  final ResponseWindow? fenetreReponse;
  final bool canSeeParticipantNames;

  bool get isCancelled => statutAffiche == EventDisplayStatus.annule;

  /// Même événement avec les totaux et places recalculés (réponse enregistrée).
  AgendaEvent withCapacity({
    required EventTotals totaux,
    required int? placesRestantes,
    required bool complet,
  }) =>
      AgendaEvent(
        id: id,
        groupId: groupId,
        projectId: projectId,
        projectName: projectName,
        organisateurNom: organisateurNom,
        titre: titre,
        description: description,
        categorie: categorie,
        startsAt: startsAt,
        endsAt: endsAt,
        lieu: lieu,
        itineraireUrl: itineraireUrl,
        inscriptionActive: inscriptionActive,
        placesMax: placesMax,
        placesRestantes: placesRestantes,
        complet: complet,
        personnesMax: personnesMax,
        repondreAvant: repondreAvant,
        listeAttenteActive: listeAttenteActive,
        visibiliteParticipants: visibiliteParticipants,
        statut: statut,
        statutAffiche: statutAffiche,
        motifAnnulation: motifAnnulation,
        motifRefus: motifRefus,
        annuleAt: annuleAt,
        totaux: totaux,
        maReponse: maReponse,
        canRespond: canRespond,
        fenetreReponse: fenetreReponse,
        canSeeParticipantNames: canSeeParticipantNames,
      );

  AgendaEvent withResponse(MyEventResponse? response) => AgendaEvent(
        id: id,
        groupId: groupId,
        projectId: projectId,
        projectName: projectName,
        organisateurNom: organisateurNom,
        titre: titre,
        description: description,
        categorie: categorie,
        startsAt: startsAt,
        endsAt: endsAt,
        lieu: lieu,
        itineraireUrl: itineraireUrl,
        inscriptionActive: inscriptionActive,
        placesMax: placesMax,
        placesRestantes: placesRestantes,
        complet: complet,
        personnesMax: personnesMax,
        repondreAvant: repondreAvant,
        listeAttenteActive: listeAttenteActive,
        visibiliteParticipants: visibiliteParticipants,
        statut: statut,
        statutAffiche: statutAffiche,
        motifAnnulation: motifAnnulation,
        motifRefus: motifRefus,
        annuleAt: annuleAt,
        totaux: totaux,
        maReponse: response,
        canRespond: canRespond,
        fenetreReponse: fenetreReponse,
        canSeeParticipantNames: canSeeParticipantNames,
      );
}

/// Participants selon la visibilité renvoyée par l'API : une liste `null`
/// signifie « aucun nom pour ce membre ».
class EventParticipants {
  const EventParticipants({
    required this.visibilite,
    required this.totaux,
    required this.vient,
    required this.peutEtre,
    required this.enAttente,
    required this.neVientPas,
  });

  final ParticipantsVisibility visibilite;
  final EventTotals totaux;
  final List<EventParticipant>? vient;
  final List<EventParticipant>? peutEtre;
  final List<EventParticipant>? enAttente;
  final List<EventParticipant>? neVientPas;

  /// Au moins une liste nominative est fournie.
  bool get hasNames =>
      vient != null || peutEtre != null || enAttente != null || neVientPas != null;
}

class EventParticipant {
  const EventParticipant({
    required this.userId,
    required this.nom,
    required this.personnes,
  });

  final String userId;
  final String nom;
  final int personnes;
}

// --- Textes (alignés sur web/src/lib/events.ts) ---

/// « Complet », « Complet · liste d'attente ouverte », « 7 places restantes ».
String? eventPlacesText(AgendaEvent e) {
  if (!e.inscriptionActive) return null;
  // L'API ne marque pas l'événement « complet » tant qu'il reste des places,
  // même quand elles ne suffisent pas à la réponse d'un membre mis en liste
  // d'attente : « N places restantes » à côté de son rang prêterait à confusion.
  if (!e.complet && e.maReponse?.reponse == EventResponseKind.enAttente) {
    return "Pas assez de places pour votre réponse · liste d'attente";
  }
  if (e.complet) {

    return e.listeAttenteActive ? "Complet · liste d'attente ouverte" : 'Complet';
  }
  final left = e.placesRestantes;
  if (left == null) return null;
  return pluralFr(left, 'place restante', 'places restantes');
}

/// « 23 personnes inscrites ».
String participantsCountText(int vient) =>
    pluralFr(vient, 'personne inscrite', 'personnes inscrites');

/// Réponse de l'utilisateur dite en toutes lettres.
String? myResponseText(MyEventResponse? r) {
  if (r == null) return null;
  final people = r.personnes > 1 ? ' (${r.personnes} personnes)' : '';
  switch (r.reponse) {
    case EventResponseKind.vient:
      return 'Vous venez$people.';
    case EventResponseKind.peutEtre:
      return 'Vous avez répondu peut-être$people.';
    case EventResponseKind.neVientPas:
      return 'Vous ne venez pas.';
    case EventResponseKind.enAttente:
      final rank = r.positionAttente;
      return "Vous êtes en liste d'attente${rank != null && rank > 0 ? ', rang $rank' : ''}$people.";
  }
}

/// Étiquettes de statut d'une ligne d'agenda (texte, jamais la couleur seule).
List<String> eventStatusTags(AgendaEvent e) {
  final tags = <String>[];
  if (e.statutAffiche != EventDisplayStatus.aVenir) {
    tags.add(e.statutAffiche.label);
  }
  if (e.complet && e.statutAffiche == EventDisplayStatus.aVenir) {
    tags.add('Complet');
  }
  if (e.maReponse?.reponse == EventResponseKind.enAttente) {
    tags.add("Liste d'attente");
  }
  return tags;
}

/// Pourquoi on ne peut pas répondre (ou `null` si on le peut).
String? eventClosedText(AgendaEvent e) {
  if (e.canRespond) return null;
  if (e.fenetreReponse == ResponseWindow.sansInscription) {
    return "Cet événement ne demande pas d'inscription.";
  }
  if (e.fenetreReponse == ResponseWindow.fermee) {
    return "Les réponses sont closes : l'événement a commencé, ou la date limite de réponse est passée.";
  }
  if (e.isCancelled) {
    return 'Cet événement est annulé : on ne peut plus y répondre.';
  }
  return 'On ne peut pas répondre à cet événement pour le moment.';
}

/// Sections de l'agenda utilisées côté membre.
enum EventSection implements ApiEnum {
  aVenir('A_VENIR', 'À venir'),
  passes('PASSES', 'Passés');

  const EventSection(this.api, this.label);
  @override
  final String api;
  final String label;
}
