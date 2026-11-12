/// Inventaire des routes de l'API consommées par l'application, avec la
/// spécification de leur réponse et la fonction de conversion. Le test
/// `test/openapi_contract_test.dart` le confronte à `openapi/openapi.json`.
library;

import 'contract.dart';
import 'dto.dart';
import 'dto_announcements.dart';
import 'dto_choix.dart';
import 'dto_debate.dart';
import 'dto_discussion.dart';
import 'dto_events.dart';
import 'dto_home.dart';
import 'dto_polls.dart';
import 'dto_preferences.dart';
import 'dto_review.dart';
import 'dto_vote_final.dart';

class RouteContract {
  const RouteContract(
    this.method,
    this.path,
    this.status,
    this.spec,
    this.parse,
  );

  final String method;
  final String path;
  final int status;
  final Spec spec;

  /// Conversion complète d'une réponse (valide d'abord, lève une
  /// [FormatException] si le contrat n'est pas respecté).
  final Object? Function(Object? json) parse;
}

const ObjSpec _notificationSpec = ObjSpec(
  required: {
    'id': StrSpec(),
    'groupId': StrSpec(),
    'sujetId': StrSpec(nullable: true),
    'type': StrSpec(),
    'titre': StrSpec(),
    'lienUrl': StrSpec(),
    'important': BoolSpec(),
    'groupedCount': NumSpec(),
    'createdAt': StrSpec(),
    'luAt': StrSpec(nullable: true),
  },
);

const ListSpec _notificationsSpec = ListSpec(
  ObjSpec(
    required: {
      'day': StrSpec(),
      'notifications': ListSpec(_notificationSpec),
    },
  ),
);

Object? _checked(Spec spec, Object? json) {
  spec.validate(json);
  return json;
}

final List<RouteContract> consumedRoutes = [
  // Accueil et appartenance
  RouteContract('GET', '/accueil', 200, homeSpec, homeFromJson),
  RouteContract('POST', '/groups/{groupId}/epingle', 200, pinSpec, pinnedFromJson),
  RouteContract('POST', '/groups/{groupId}/desepingle', 200, pinSpec, pinnedFromJson),
  RouteContract('POST', '/groups/{groupId}/epingle/monter', 200, pinMoveSpec, movedFromJson),
  RouteContract('POST', '/groups/{groupId}/epingle/descendre', 200, pinMoveSpec, movedFromJson),
  RouteContract('POST', '/notifications/tout-lire', 200, markAllSpec, markAllCountFromJson),
  RouteContract('POST', '/groups/{groupId}/quitter', 200, leaveSpec, leaveFromJson),
  RouteContract('POST', '/groups/{groupId}/demande/annuler', 200, groupIdOnlySpec, groupIdFromJson),
  RouteContract('POST', '/groups/{groupId}/demande/refus-vu', 200, groupIdOnlySpec, groupIdFromJson),
  RouteContract('GET', '/invitations/{token}', 200, invitationInfoSpec, invitationInfoFromJson),
  RouteContract('POST', '/invitations/{token}/join', 200, joinSpec, joinFromJson),
  RouteContract('GET', '/groups/{groupId}/participants', 200, participantsSpec, participantsFromJson),
  RouteContract('GET', '/groups/{groupId}/projects', 200, projectListSpec, projectListFromJson),
  // Annonces
  RouteContract('GET', '/groups/{groupId}/a-la-une', 200, highlightsSpec, highlightsFromJson),
  RouteContract('GET', '/groups/{groupId}/annonces', 200, announcementPageSpec, announcementPageFromJson),
  RouteContract('GET', '/annonces/{announcementId}', 200, announcementDetailSpec, announcementFromJson),
  RouteContract('POST', '/annonces/{announcementId}/lue', 200, readConfirmationSpec, readConfirmationFromJson),
  RouteContract('POST', '/annonces/{announcementId}/vue', 200, viewRecordedSpec, viewRecordedFromJson),
  // Événements
  RouteContract('GET', '/groups/{groupId}/evenements', 200, eventPageSpec, eventPageFromJson),
  RouteContract('GET', '/groups/{groupId}/prochain-evenement', 200, nextEventSpec, nextEventFromJson),
  RouteContract('GET', '/agenda/evenements/{eventId}', 200, eventDetailSpec, eventDetailFromJson),
  RouteContract('PUT', '/agenda/evenements/{eventId}/reponse', 200, eventDetailSpec, eventDetailFromJson),
  RouteContract('GET', '/agenda/evenements/{eventId}/participants', 200, eventParticipantsSpec, eventParticipantsFromJson),
  // Sondages
  RouteContract('GET', '/groups/{groupId}/sondages', 200, pollPageSpec, pollPageFromJson),
  RouteContract('GET', '/groups/{groupId}/sondage-a-la-une', 200, pollHighlightSpec, pollHighlightFromJson),
  RouteContract('GET', '/sondages/{pollId}', 200, pollDetailSpec, pollDetailFromJson),
  RouteContract('PUT', '/sondages/{pollId}/reponse', 200, pollDetailSpec, pollDetailFromJson),
  RouteContract('GET', '/sondages/{pollId}/resultats', 200, pollResultsSpec, pollResultsFromJson),
  // Préférences de notification
  RouteContract('GET', '/notifications/preferences', 200, preferencesSpec, preferencesFromJson),
  RouteContract('POST', '/notifications/preferences', 200, generalPreferenceSpec, generalPreferenceFromJson),
  RouteContract('POST', '/groups/{groupId}/notifications/preference', 200, groupPreferenceSpec, groupPreferenceFromJson),
  // Débat (tranche 16)
  RouteContract('GET', '/me', 200, meSpec, meFromJson),
  RouteContract('GET', '/groups', 200, groupListSpec, groupListFromJson),
  RouteContract('GET', '/projects/{projectId}', 200, projectDetailSpec, projectDetailFromJson),
  RouteContract('GET', '/projects/{projectId}/sujets', 200, sujetListSpec, sujetListFromJson),
  RouteContract('GET', '/sujets/{sujetId}', 200, sujetSpec, sujetDetailFromJson),
  RouteContract('POST', '/projects/{projectId}/sujets', 201, sujetSpec, sujetDetailFromJson),
  RouteContract('POST', '/groups/{groupId}/projects', 201, projectDetailSpec, projectDetailFromJson),
  RouteContract('GET', '/groups/{groupId}/members/names', 200, memberNamesSpec, memberNamesFromJson),
  RouteContract('GET', '/sujets/{sujetId}/vote-interet', 200, interestSpec, interestFromJson),
  RouteContract('POST', '/sujets/{sujetId}/vote-interet', 200, interestVoteSpec, interestVoteFromJson),
  RouteContract('GET', '/sujets/{sujetId}/avis', 200, avisSpec, avisFromJson),
  RouteContract('POST', '/sujets/{sujetId}/avis', 200, avisVoteSpec, avisVoteFromJson),
  RouteContract('GET', '/sujets/{sujetId}/balance', 200, balanceSpec, balanceFromJson),
  RouteContract('GET', '/sujets/{sujetId}/arguments', 200, argumentListSpec, argumentListFromJson),
  RouteContract('POST', '/sujets/{sujetId}/arguments', 201, argumentSpec, argumentFromJson),
  RouteContract('POST', '/arguments/{argumentId}/react', 200, reactionCountsSpec, reactionCountsFromJson),
  RouteContract('GET', '/arguments/{argumentId}/replies', 200, replyListSpec, replyListFromJson),
  RouteContract('POST', '/arguments/{argumentId}/replies', 201, createdIdSpec, createdIdFromJson),
  RouteContract('PATCH', '/arguments/{argumentId}', 200, argumentSpec, argumentFromJson),
  RouteContract('POST', '/arguments/{argumentId}/withdraw', 200, withdrawSpec, withdrawDeletedFromJson),
  RouteContract('POST', '/arguments/{argumentId}/precise', 201, argumentSpec, argumentFromJson),
  RouteContract('POST', '/arguments/{argumentId}/report', 201, reportSpec, reportAutoMaskedFromJson),
  RouteContract('GET', '/sujets/{sujetId}/questions', 200, questionListSpec, questionListFromJson),
  RouteContract('POST', '/sujets/{sujetId}/questions', 201, questionSpec, questionFromJson),
  RouteContract('GET', '/questions/{questionId}', 200, questionSpec, questionFromJson),
  RouteContract('POST', '/questions/{questionId}/interest', 200, interestedCountSpec, interestedCountFromJson),
  RouteContract('GET', '/questions/{questionId}/responses', 200, questionResponseListSpec, questionResponseListFromJson),
  RouteContract('POST', '/questions/{questionId}/responses', 201, createdIdSpec, createdIdFromJson),
  RouteContract('POST', '/responses/{responseId}/support', 200, supportCountSpec, supportCountFromJson),
  RouteContract('POST', '/questions/{questionId}/retain', 200, questionSpec, questionFromJson),
  RouteContract('GET', '/sujets/{sujetId}/problemes', 200, problemeListSpec, problemeListFromJson),
  RouteContract('POST', '/sujets/{sujetId}/problemes', 201, problemeSpec, problemeFromJson),
  RouteContract('GET', '/problemes/{problemeId}', 200, problemeSpec, problemeFromJson),
  RouteContract('GET', '/problemes/{problemeId}/avis', 200, problemeAvisSpec, problemeAvisFromJson),
  RouteContract('POST', '/problemes/{problemeId}/avis', 200, problemeAvisSpec, problemeAvisFromJson),
  RouteContract('GET', '/problemes/{problemeId}/solutions', 200, solutionListSpec, solutionListFromJson),
  RouteContract('POST', '/problemes/{problemeId}/solutions', 201, solutionSpec, solutionFromJson),
  RouteContract('POST', '/solutions/{solutionId}/support', 200, supportCountSpec, supportCountFromJson),
  RouteContract('POST', '/solutions/{solutionId}/improvements', 201, solutionSpec, solutionFromJson),
  RouteContract('GET', '/solutions/{solutionId}/replies', 200, solutionReplyListSpec, solutionReplyListFromJson),
  RouteContract('POST', '/solutions/{solutionId}/replies', 201, createdIdSpec, createdIdFromJson),
  RouteContract('GET', '/sujets/{sujetId}/vote-final/results', 200, finalVoteStateSpec, finalVoteStateFromJson),
  RouteContract('POST', '/sujets/{sujetId}/vote-final', 200, finalVoteReceiptSpec, finalVoteReceiptFromJson),
  RouteContract('GET', '/sujets/{sujetId}/points-accord', 200, pointsAccordSpec, pointsAccordFromJson),
  RouteContract('GET', '/sujets/{sujetId}/points-accord/autres', 200, pointsAccordListSpec, pointsAccordListFromJson),
  RouteContract('GET', '/sujets/{sujetId}/compte-rendu', 200, compteRenduViewSpec, compteRenduFromJson),
  RouteContract('GET', '/sujets/{sujetId}/choix', 200, choixListSpec, choixListFromJson),
  RouteContract('POST', '/sujets/{sujetId}/choix', 201, choixCreatedSpec, choixCreatedFromJson),
  RouteContract('GET', '/choix/{choixId}', 200, choixSpec, choixFromJson),
  RouteContract('GET', '/choix/{choixId}/options', 200, choixOptionListSpec, choixOptionListFromJson),
  RouteContract('POST', '/choix/{choixId}/options', 201, choixOptionSpec, choixOptionFromJson),
  RouteContract('POST', '/choix-options/{optionId}/avantages-inconvenients', 201, choixItemSpec, choixItemFromJson),
  RouteContract('POST', '/choix-items/{itemId}/react', 200, reactionCountsSpec, reactionCountsFromJson),
  RouteContract('GET', '/choix/{choixId}/balance', 200, choixBalanceSpec, choixBalanceFromJson),
  RouteContract('GET', '/choix/{choixId}/avis-rapide', 200, choixAvisSpec, choixAvisFromJson),
  RouteContract('POST', '/choix/{choixId}/avis-rapide', 200, choixAvisPostSpec, choixAvisPostFromJson),
  RouteContract('POST', '/choix/{choixId}/vote', 200, choixResultsSpec, choixResultsFromJson),
  RouteContract('GET', '/choix/{choixId}/results', 200, choixResultsSpec, choixResultsFromJson),
  RouteContract('POST', '/sujets/{sujetId}/validate', 200, sujetSpec, sujetDetailFromJson),
  RouteContract('POST', '/sujets/{sujetId}/refuse', 200, sujetSpec, sujetDetailFromJson),
  RouteContract('POST', '/sujets/{sujetId}/open-vote-interet', 200, sujetSpec, sujetDetailFromJson),
  RouteContract('POST', '/sujets/{sujetId}/open-debat', 200, sujetSpec, sujetDetailFromJson),
  RouteContract('POST', '/sujets/{sujetId}/cloturer-debat', 201, createdIdSpec, createdIdFromJson),
  RouteContract('POST', '/arguments/{argumentId}/point-accord/valider', 200, pointAccordSpec, pointAccordFromJson),
  RouteContract('POST', '/questions/{questionId}/close', 200, questionSpec, questionFromJson),
  RouteContract('POST', '/problemes/{problemeId}/close', 200, problemeSpec, problemeFromJson),
  RouteContract('POST', '/votes-finaux/{voteId}/masquer', 200, createdIdSpec, createdIdFromJson),
  RouteContract('POST', '/comptes-rendus/{compteRenduId}/signalements', 201, createdIdSpec, createdIdFromJson),
  // Centre de notifications (tranche 7, conservé)
  RouteContract('GET', '/notifications', 200, _notificationsSpec, (j) => notificationsFromJson(_checked(_notificationsSpec, j))),
  RouteContract('POST', '/notifications/{notificationId}/lue', 200, _notificationSpec, (j) => notificationFromJson(_checked(_notificationSpec, j))),
];
