import 'dart:async';

import 'package:laccord_mobile/domain/announcement_models.dart';
import 'package:laccord_mobile/domain/event_models.dart';
import 'package:laccord_mobile/domain/failure.dart';
import 'package:laccord_mobile/domain/group_models.dart';
import 'package:laccord_mobile/domain/home_models.dart';
import 'package:laccord_mobile/domain/poll_models.dart';
import 'package:laccord_mobile/domain/repositories.dart';
import 'package:laccord_mobile/domain/result.dart';
import 'package:laccord_mobile/presentation/external_actions.dart';

// ---------------------------------------------------------------------------
// Accueil
// ---------------------------------------------------------------------------

HomeGroup homeGroup(
  String id, {
  String? name,
  HomeStatus status = HomeStatus.actif,
  String role = 'MEMBRE',
  bool pinned = false,
  int? position,
  int news = 0,
  int actions = 0,
  String info = 'Rien de nouveau',
  InfoLineType infoType = InfoLineType.aucune,
}) =>
    HomeGroup(
      groupId: id,
      name: name ?? 'Groupe $id',
      type: 'VILLAGE',
      role: role,
      status: status,
      epingle: pinned,
      positionEpingle: position,
      nouveautes: news,
      actionsAttendues: actions,
      ligneInfo: HomeInfoLine(type: infoType, texte: info),
      derniereActiviteAt: null,
    );

class FakeHomeRepository implements HomeRepository {
  FakeHomeRepository([List<HomeGroup> groups = const []]) : groups = List.of(groups);

  /// Liste telle que le serveur la renvoie (ordre serveur).
  List<HomeGroup> groups;
  AppFailure? loadFailure;
  AppFailure? actionFailure;
  int loadCalls = 0;

  /// Après une action réussie, la relecture suivante échoue.
  bool failLoadAfterAction = false;
  final List<String> calls = [];

  /// Si défini, `load` attend ce complétion (simule un réseau lent).
  Completer<void>? loadGate;

  @override
  Future<Result<HomeData>> load() async {
    loadCalls++;
    final gate = loadGate;
    if (gate != null) await gate.future;
    final f = loadFailure;
    if (f != null) return Err(f);
    return Ok(HomeData(groups: _sorted(), generatedAt: DateTime.utc(2026, 10, 15, 12)));
  }

  List<HomeGroup> _sorted() {
    final pinned = groups.where((g) => g.epingle).toList()
      ..sort((a, b) => (a.positionEpingle ?? 0).compareTo(b.positionEpingle ?? 0));
    final others = groups.where((g) => !g.epingle).toList();
    return [...pinned, ...others];
  }

  HomeGroup? _find(String id) {
    for (final g in groups) {
      if (g.groupId == id) return g;
    }
    return null;
  }

  void replace(String id, HomeGroup Function(HomeGroup) change) {
    groups = [for (final g in groups) g.groupId == id ? change(g) : g];
  }

  void _renumber() {
    final order = _sorted().where((g) => g.epingle).map((g) => g.groupId).toList();
    groups = [
      for (final g in groups)
        g.epingle ? _with(g, pinned: true, position: order.indexOf(g.groupId)) : g,
    ];
  }

  HomeGroup _with(HomeGroup g, {required bool pinned, int? position}) => HomeGroup(
        groupId: g.groupId,
        name: g.name,
        type: g.type,
        role: g.role,
        status: g.status,
        epingle: pinned,
        positionEpingle: pinned ? position : null,
        nouveautes: g.nouveautes,
        actionsAttendues: g.actionsAttendues,
        ligneInfo: g.ligneInfo,
        derniereActiviteAt: g.derniereActiviteAt,
      );

  @override
  Future<Result<bool>> pin(String groupId) async {
    calls.add('pin:$groupId');
    final f = actionFailure;
    if (f != null) return Err(f);
    final g = _find(groupId);
    if (g == null || g.status != HomeStatus.actif) return const Err(ForbiddenFailure());
    if (!g.epingle) {
      // Comme l'API : un nouveau groupe épinglé passe en tête de la liste.
      groups = [
        for (final x in groups)
          x.epingle ? _with(x, pinned: true, position: (x.positionEpingle ?? 0) + 1) : x,
      ];
      replace(groupId, (x) => _with(x, pinned: true, position: 0));
    }
    if (failLoadAfterAction) loadFailure = const ServerFailure();
    return const Ok(true);
  }

  @override
  Future<Result<bool>> unpin(String groupId) async {
    calls.add('unpin:$groupId');
    final f = actionFailure;
    if (f != null) return Err(f);
    replace(groupId, (x) => _with(x, pinned: false));
    _renumber();
    return const Ok(false);
  }

  @override
  Future<Result<bool>> move(String groupId, {required bool up}) async {
    calls.add('${up ? 'up' : 'down'}:$groupId');
    final f = actionFailure;
    if (f != null) return Err(f);
    final g = _find(groupId);
    if (g == null || !g.epingle) {
      return const Err(RejectedFailure(code: 'NOT_PINNED', message: "Ce groupe n'est pas épinglé."));
    }
    final order = _sorted().where((x) => x.epingle).map((x) => x.groupId).toList();
    final i = order.indexOf(groupId);
    final j = up ? i - 1 : i + 1;
    if (j < 0 || j >= order.length) return const Ok(false);
    final other = order[j];
    final pi = _find(groupId)!.positionEpingle;
    final pj = _find(other)!.positionEpingle;
    replace(groupId, (x) => _with(x, pinned: true, position: pj));
    replace(other, (x) => _with(x, pinned: true, position: pi));
    return const Ok(true);
  }

  void clearNews(String? groupId) {
    groups = [
      for (final g in groups)
        (groupId == null || g.groupId == groupId)
            ? HomeGroup(
                groupId: g.groupId,
                name: g.name,
                type: g.type,
                role: g.role,
                status: g.status,
                epingle: g.epingle,
                positionEpingle: g.positionEpingle,
                nouveautes: 0,
                actionsAttendues: g.actionsAttendues,
                ligneInfo: g.ligneInfo,
                derniereActiviteAt: g.derniereActiviteAt,
              )
            : g,
    ];
  }
}

class FakeMembershipRepository implements MembershipRepository {
  FakeMembershipRepository(this.home);

  final FakeHomeRepository home;
  final Map<String, String> invitations = {};
  AppFailure? leaveFailure;
  AppFailure? joinFailure;
  final List<String> calls = [];

  @override
  Future<Result<InvitationInfo>> invitationInfo(String token) async {
    calls.add('info:$token');
    final name = invitations[token];
    if (name == null) return const Err(NotFoundFailure());
    return Ok(InvitationInfo(groupId: 'new-$token', groupName: name));
  }

  @override
  Future<Result<JoinOutcome>> join(String token) async {
    calls.add('join:$token');
    final f = joinFailure;
    if (f != null) return Err(f);
    final name = invitations[token];
    if (name == null) return const Err(NotFoundFailure());
    home.groups = [
      ...home.groups,
      homeGroup(
        'new-$token',
        name: name,
        status: HomeStatus.enAttente,
        info: 'Demande en attente de validation',
        infoType: InfoLineType.attente,
      ),
    ];
    return const Ok(JoinOutcome(membershipId: 'm1', status: 'EN_ATTENTE'));
  }

  @override
  Future<Result<void>> cancelRequest(String groupId) async {
    calls.add('cancel:$groupId');
    home.groups = home.groups.where((g) => g.groupId != groupId).toList();
    return const Ok(null);
  }

  @override
  Future<Result<void>> acknowledgeRefusal(String groupId) async {
    calls.add('ack:$groupId');
    home.groups = home.groups.where((g) => g.groupId != groupId).toList();
    return const Ok(null);
  }

  @override
  Future<Result<void>> leave(String groupId) async {
    calls.add('leave:$groupId');
    final f = leaveFailure;
    if (f != null) return Err(f);
    home.groups = home.groups.where((g) => g.groupId != groupId).toList();
    return const Ok(null);
  }
}

// ---------------------------------------------------------------------------
// Annonces
// ---------------------------------------------------------------------------

Announcement announcement(
  String id, {
  String groupId = 'g1',
  String titre = 'Coupure d\'eau jeudi',
  String texte = 'L\'eau sera coupée de 9 h à 12 h.',
  AnnouncementLevel niveau = AnnouncementLevel.information,
  AnnouncementStatus statut = AnnouncementStatus.enCours,
  bool needsRead = false,
  bool confirmed = false,
  bool isAuthor = false,
  bool pinned = false,
  String? projectId,
  String? projectName,
  DateTime? endsAt,
}) =>
    Announcement(
      id: id,
      groupId: groupId,
      projectId: projectId,
      projectName: projectName,
      auteurNom: 'Camille',
      titre: titre,
      texte: texte,
      niveau: niveau,
      statut: statut,
      epingleeAt: pinned ? DateTime.utc(2026, 10, 10) : null,
      publishAt: DateTime.utc(2026, 10, 12, 8),
      endsAt: endsAt,
      readConfirmationRequired: needsRead,
      confirmeParMoi: confirmed,
      isAuthor: isAuthor,
    );

class FakeAnnouncementRepository implements AnnouncementRepository {
  List<Announcement> items = [];
  AppFailure? listFailure;
  AppFailure? getFailure;
  AppFailure? readFailure;
  Completer<void>? readGate;

  /// Lecture lente : la réponse est figée AVANT l'attente (un serveur lent
  /// répond avec l'état d'avant), puis livrée à l'ouverture de la porte.
  Completer<void>? getGate;
  int getCalls = 0;
  int highlightCalls = 0;
  int readCalls = 0;

  int viewCalls = 0;
  final List<Map<String, Object?>> listCalls = [];

  @override
  Future<Result<PagedResult<Announcement>>> list(
    String groupId, {
    AnnouncementSection section = AnnouncementSection.enCours,
    String? projectId,
    AnnouncementLevel? niveau,
    String? query,
    int limit = 20,
    int offset = 0,
  }) async {
    listCalls.add({'section': section, 'niveau': niveau, 'q': query, 'projectId': projectId, 'offset': offset});
    final f = listFailure;
    if (f != null) return Err(f);
    // Un membre ne voit ni les annonces programmées, ni les retirées.
    final wanted = section == AnnouncementSection.enCours
        ? AnnouncementStatus.enCours
        : AnnouncementStatus.archivee;
    final q = (query ?? '').toLowerCase();
    final all = items.where((a) {
      if (a.groupId != groupId || a.statut != wanted) return false;
      if (niveau != null && a.niveau != niveau) return false;
      if (projectId != null && a.projectId != projectId) return false;
      if (q.isNotEmpty && !a.titre.toLowerCase().contains(q) && !a.texte.toLowerCase().contains(q)) {
        return false;
      }
      return true;
    }).toList();
    final page = all.skip(offset).take(limit).toList();
    return Ok(PagedResult(items: page, total: all.length, limit: limit, offset: offset));
  }

  @override
  Future<Result<List<Announcement>>> highlights(String groupId) async {
    highlightCalls++;
    final f = listFailure;
    if (f != null) return Err(f);
    return Ok(items
        .where((a) => a.groupId == groupId && a.statut == AnnouncementStatus.enCours)
        .take(3)
        .toList());
  }

  @override
  Future<Result<Announcement>> get(String announcementId) async {
    getCalls++;
    final snapshot = _snapshotGet(announcementId);
    final gate = getGate;
    if (gate != null) await gate.future;
    return snapshot;
  }

  Result<Announcement> _snapshotGet(String announcementId) {
    final f = getFailure;
    if (f != null) return Err(f);
    for (final a in items) {
      if (a.id == announcementId) {
        if (a.statut == AnnouncementStatus.programmee || a.statut == AnnouncementStatus.retiree) {
          if (!a.isAuthor) return const Err(NotFoundFailure());
        }
        return Ok(a);
      }
    }
    return const Err(NotFoundFailure());
  }

  @override
  Future<Result<ReadConfirmation>> confirmRead(String announcementId) async {
    readCalls++;
    final gate = readGate;
    if (gate != null) await gate.future;
    final f = readFailure;
    if (f != null) return Err(f);
    for (var i = 0; i < items.length; i++) {
      final a = items[i];
      if (a.id == announcementId) {
        if (!a.readConfirmationRequired) {
          return const Err(RejectedFailure(code: 'NOT_REQUIRED', message: 'Cette annonce ne demande pas de confirmation.'));
        }
        final already = a.confirmeParMoi;
        items[i] = a.copyWith(confirmeParMoi: true);
        return Ok(ReadConfirmation(alreadyConfirmed: already));
      }
    }
    return const Err(NotFoundFailure());
  }

  @override
  Future<Result<void>> recordView(String announcementId) async {
    viewCalls++;
    return const Ok(null);
  }
}

// ---------------------------------------------------------------------------
// Événements
// ---------------------------------------------------------------------------

AgendaEvent agendaEvent(
  String id, {
  String groupId = 'g1',
  String titre = 'Repas des anciens',
  DateTime? startsAt,
  DateTime? endsAt,
  EventDisplayStatus display = EventDisplayStatus.aVenir,
  EventStatus status = EventStatus.publie,
  EventCategory category = EventCategory.fete,
  String? lieu = 'Salle des fêtes',
  String? itineraireUrl = 'https://www.openstreetmap.org/?mlat=45&mlon=5',
  int? placesMax,
  int? placesRestantes,
  bool full = false,
  bool waitlist = false,
  bool registration = true,
  int personnesMax = 6,
  MyEventResponse? mine,
  bool canRespond = true,
  ResponseWindow window = ResponseWindow.ouverte,
  ParticipantsVisibility visibility = ParticipantsVisibility.liste,
  bool canSeeNames = true,
  EventTotals totals = const EventTotals(vient: 3, peutEtre: 1, enAttente: 0),
  String? motifAnnulation,
  String? projectId,
  String? projectName,
}) =>
    AgendaEvent(
      id: id,
      groupId: groupId,
      projectId: projectId,
      projectName: projectName,
      organisateurNom: 'Camille',
      titre: titre,
      description: 'Un repas pour se retrouver.',
      categorie: category,
      startsAt: startsAt ?? DateTime.utc(2026, 11, 15, 11),
      endsAt: endsAt,
      lieu: lieu,
      itineraireUrl: itineraireUrl,
      inscriptionActive: registration,
      placesMax: placesMax,
      placesRestantes: placesRestantes,
      complet: full,
      personnesMax: personnesMax,
      repondreAvant: null,
      listeAttenteActive: waitlist,
      visibiliteParticipants: visibility,
      statut: status,
      statutAffiche: display,
      motifAnnulation: motifAnnulation,
      motifRefus: null,
      annuleAt: display == EventDisplayStatus.annule ? DateTime.utc(2026, 10, 14, 9) : null,
      totaux: totals,
      maReponse: mine,
      canRespond: canRespond,
      fenetreReponse: window,
      canSeeParticipantNames: canSeeNames,
    );

class FakeEventRepository implements EventRepository {
  List<AgendaEvent> events = [];
  AgendaEvent? next;
  AppFailure? listFailure;
  AppFailure? getFailure;
  AppFailure? respondFailure;
  AppFailure? calendarFailure;
  EventParticipants? participantsResult;
  AppFailure? participantsFailure;
  String calendarContent = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
  Completer<void>? respondGate;

  /// Lecture lente (voir `FakeAnnouncementRepository.getGate`).
  Completer<void>? getGate;
  int getCalls = 0;
  final List<(String, EventResponseKind, int)> responses = [];
  final List<Map<String, Object?>> listCalls = [];

  /// Capacité simulée : places occupées par d'autres personnes.
  int othersOccupying = 0;

  @override
  Future<Result<PagedResult<AgendaEvent>>> list(
    String groupId, {
    EventSection section = EventSection.aVenir,
    String? projectId,
    EventCategory? categorie,
    int limit = 20,
    int offset = 0,
  }) async {
    listCalls.add({'section': section, 'categorie': categorie, 'projectId': projectId, 'offset': offset});
    final f = listFailure;
    if (f != null) return Err(f);
    final past = section == EventSection.passes;
    final all = events.where((e) {
      if (e.groupId != groupId) return false;
      if (past != (e.statutAffiche == EventDisplayStatus.termine)) return false;
      if (categorie != null && e.categorie != categorie) return false;
      if (projectId != null && e.projectId != projectId) return false;
      return true;
    }).toList()
      ..sort((a, b) => a.startsAt.compareTo(b.startsAt));
    final page = all.skip(offset).take(limit).toList();
    return Ok(PagedResult(items: page, total: all.length, limit: limit, offset: offset));
  }

  @override
  Future<Result<AgendaEvent?>> nextEvent(String groupId) async {
    final f = listFailure;
    if (f != null) return Err(f);
    return Ok(next);
  }

  @override
  Future<Result<AgendaEvent>> get(String eventId) async {
    getCalls++;
    final snapshot = _snapshotGet(eventId);
    final gate = getGate;
    if (gate != null) await gate.future;
    return snapshot;
  }

  Result<AgendaEvent> _snapshotGet(String eventId) {
    final f = getFailure;
    if (f != null) return Err(f);
    for (final e in events) {
      if (e.id == eventId) {
        if (e.statut == EventStatus.propose || e.statut == EventStatus.refuse) {
          return const Err(NotFoundFailure());
        }
        return Ok(e);
      }
    }
    return const Err(NotFoundFailure());
  }

  @override
  Future<Result<AgendaEvent>> respond(String eventId, EventResponseKind reponse, int personnes) async {
    responses.add((eventId, reponse, personnes));
    final gate = respondGate;
    if (gate != null) await gate.future;
    final f = respondFailure;
    if (f != null) return Err(f);
    for (var i = 0; i < events.length; i++) {
      final e = events[i];
      if (e.id != eventId) continue;
      if (!e.canRespond || e.isCancelled) {
        return const Err(RejectedFailure(code: 'RESPONSES_CLOSED', message: 'Les réponses sont closes.'));
      }
      var kind = reponse;
      int? rank;
      if (reponse == EventResponseKind.vient && e.placesMax != null) {
        final taken = othersOccupying;
        final free = e.placesMax! - taken;
        if (personnes > free) {
          if (!e.listeAttenteActive) {
            return const Err(RejectedFailure(code: 'EVENT_FULL', message: "L'événement est complet."));
          }
          kind = EventResponseKind.enAttente;
          rank = 1;
        }
      }
      final mine = MyEventResponse(reponse: kind, personnes: personnes, positionAttente: rank);
      final updated = _recomputed(e, mine);
      events[i] = updated;
      if (next?.id == eventId) next = updated;
      return Ok(updated);
    }
    return const Err(NotFoundFailure());
  }

  /// Totaux, places restantes et « complet » recalculés comme l'API : un
  /// membre en liste d'attente n'occupe pas de place, et `complet` ne dépend
  /// que des places prises (jamais du rang d'attente).
  AgendaEvent _recomputed(AgendaEvent e, MyEventResponse mine) {
    var vient = e.totaux.vient;
    var peutEtre = e.totaux.peutEtre;
    var enAttente = e.totaux.enAttente;
    final before = e.maReponse;
    if (before != null) {
      switch (before.reponse) {
        case EventResponseKind.vient:
          vient -= before.personnes;
        case EventResponseKind.peutEtre:
          peutEtre -= before.personnes;
        case EventResponseKind.enAttente:
          enAttente -= before.personnes;
        case EventResponseKind.neVientPas:
          break;
      }
    }
    switch (mine.reponse) {
      case EventResponseKind.vient:
        vient += mine.personnes;
      case EventResponseKind.peutEtre:
        peutEtre += mine.personnes;
      case EventResponseKind.enAttente:
        enAttente += mine.personnes;
      case EventResponseKind.neVientPas:
        break;
    }
    final max = e.placesMax;
    int? left;
    var full = e.complet;
    if (max != null) {
      final taken = othersOccupying + (mine.reponse == EventResponseKind.vient ? mine.personnes : 0);
      left = (max - taken).clamp(0, max);
      full = left == 0;
    }
    return e
        .withCapacity(
          totaux: EventTotals(vient: vient, peutEtre: peutEtre, enAttente: enAttente),
          placesRestantes: left ?? e.placesRestantes,
          complet: full,
        )
        .withResponse(mine);
  }

  @override
  Future<Result<EventParticipants>> participants(String eventId) async {
    final f = participantsFailure;
    if (f != null) return Err(f);
    return Ok(participantsResult ??
        const EventParticipants(
          visibilite: ParticipantsVisibility.liste,
          totaux: EventTotals(vient: 3, peutEtre: 1, enAttente: 0),
          vient: [
            EventParticipant(userId: 'u1', nom: 'Alice Martin', personnes: 2),
            EventParticipant(userId: 'u2', nom: 'Bruno Petit', personnes: 1),
          ],
          peutEtre: [EventParticipant(userId: 'u3', nom: 'Chloé Durand', personnes: 1)],
          enAttente: null,
          neVientPas: null,
        ));
  }

  int calendarCalls = 0;

  @override
  Future<Result<String>> calendarFile(String eventId) async {
    calendarCalls++;
    final f = calendarFailure;
    if (f != null) return Err(f);
    return Ok(calendarContent);
  }
}

// ---------------------------------------------------------------------------
// Sondages
// ---------------------------------------------------------------------------

Poll poll(
  String id, {
  String groupId = 'g1',
  String question = 'Quel jour pour la fête ?',
  PollFormat format = PollFormat.choix,
  bool multiple = false,
  bool anonymous = false,
  PollStatus status = PollStatus.enCours,
  bool answered = false,
  List<PollChoice> mine = const [],
  bool canRespond = true,
  List<PollOption>? options,
  DateTime? endsAt,
  int? count,
}) =>
    Poll(
      id: id,
      groupId: groupId,
      projectId: null,
      projectName: null,
      auteurNom: 'Camille',
      question: question,
      format: format,
      multiple: multiple,
      anonyme: anonymous,
      resultatsApresReponse: false,
      endsAt: endsAt ?? DateTime.utc(2026, 10, 20, 10),
      closedAt: status == PollStatus.termine ? DateTime.utc(2026, 10, 14) : null,
      statut: status,
      participantCount: count,
      aRepondu: answered,
      options: options ??
          (format == PollFormat.choix
              ? const [
                  PollOption(id: 'o1', position: 0, label: 'Samedi', startsAt: null, endsAt: null),
                  PollOption(id: 'o2', position: 1, label: 'Dimanche', startsAt: null, endsAt: null),
                  PollOption(id: 'o3', position: 2, label: 'Lundi', startsAt: null, endsAt: null),
                ]
              : [
                  PollOption(id: 'd1', position: 0, label: null, startsAt: DateTime.utc(2026, 11, 3, 17), endsAt: null),
                  PollOption(id: 'd2', position: 1, label: null, startsAt: DateTime.utc(2026, 11, 4, 17), endsAt: null),
                ]),
      monChoix: mine,
      canRespond: canRespond && status == PollStatus.enCours,
    );

class FakePollRepository implements PollRepository {
  List<Poll> polls = [];
  Poll? highlighted;
  AppFailure? listFailure;
  AppFailure? getFailure;
  AppFailure? respondFailure;
  AppFailure? resultsFailure;
  Map<String, PollResults> resultsById = {};
  Completer<void>? respondGate;

  /// Lecture lente (voir `FakeAnnouncementRepository.getGate`).
  Completer<void>? getGate;
  int getCalls = 0;
  final List<List<PollAnswer>> submitted = [];
  int resultsCalls = 0;

  @override
  Future<Result<PagedResult<Poll>>> list(
    String groupId, {
    PollSection section = PollSection.enCours,
    String? projectId,
    int limit = 20,
    int offset = 0,
  }) async {
    final f = listFailure;
    if (f != null) return Err(f);
    final wanted = section == PollSection.enCours ? PollStatus.enCours : PollStatus.termine;
    final all = polls.where((p) => p.groupId == groupId && p.statut == wanted).toList();
    return Ok(PagedResult(items: all.skip(offset).take(limit).toList(), total: all.length, limit: limit, offset: offset));
  }

  @override
  Future<Result<Poll?>> highlight(String groupId) async {
    final f = listFailure;
    if (f != null) return Err(f);
    return Ok(highlighted);
  }

  @override
  Future<Result<Poll>> get(String pollId) async {
    getCalls++;
    final snapshot = _snapshotGet(pollId);
    final gate = getGate;
    if (gate != null) await gate.future;
    return snapshot;
  }

  Result<Poll> _snapshotGet(String pollId) {
    final f = getFailure;
    if (f != null) return Err(f);
    for (final p in polls) {
      if (p.id == pollId) return Ok(p);
    }
    return const Err(NotFoundFailure());
  }


  @override
  Future<Result<Poll>> respond(String pollId, List<PollAnswer> answers) async {
    submitted.add(answers);
    final gate = respondGate;
    if (gate != null) await gate.future;
    final f = respondFailure;
    if (f != null) return Err(f);
    for (var i = 0; i < polls.length; i++) {
      final p = polls[i];
      if (p.id != pollId) continue;
      if (p.statut != PollStatus.enCours) {
        return const Err(RejectedFailure(code: 'POLL_CLOSED', message: 'Ce sondage est terminé.'));
      }
      if (p.format == PollFormat.choix && !p.multiple && answers.length != 1) {
        return const Err(RejectedFailure(code: 'MULTIPLE_NOT_ALLOWED', message: 'Une seule réponse est possible.'));
      }
      final updated = Poll(
        id: p.id,
        groupId: p.groupId,
        projectId: p.projectId,
        projectName: p.projectName,
        auteurNom: p.auteurNom,
        question: p.question,
        format: p.format,
        multiple: p.multiple,
        anonyme: p.anonyme,
        resultatsApresReponse: p.resultatsApresReponse,
        endsAt: p.endsAt,
        closedAt: p.closedAt,
        statut: p.statut,
        // Comme l'API : le compte n'est jamais révélé pour un sondage anonyme en
        // cours, sinon il augmente à la première réponse d'un membre.
        participantCount: p.anonyme ? p.participantCount : (p.participantCount ?? 0) + (p.aRepondu ? 0 : 1),
        aRepondu: true,

        options: p.options,
        monChoix: [
          for (final a in answers) PollChoice(optionId: a.optionId, valeur: a.valeur ?? AnswerValue.oui),
        ],
        canRespond: p.canRespond,
      );
      polls[i] = updated;
      if (highlighted?.id == pollId) highlighted = updated;
      return Ok(updated);

    }
    return const Err(NotFoundFailure());
  }

  @override
  Future<Result<PollResults>> results(String pollId) async {
    resultsCalls++;
    final f = resultsFailure;
    if (f != null) return Err(f);
    final r = resultsById[pollId];
    if (r != null) return Ok(r);
    return const Ok(
      PollResults(
        visible: false,
        raison: HiddenReason.aLaFin,
        participantCount: null,
        seuilAnonymeMin: 3,
        view: null,
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Préférences
// ---------------------------------------------------------------------------

class FakePreferencesRepository implements PreferencesRepository {
  NotificationPreferences prefs = const NotificationPreferences(
    general: EmailChannel.toutes,
    groups: {},
  );
  AppFailure? loadFailure;
  AppFailure? saveFailure;
  Completer<void>? saveGate;
  final List<String> saved = [];

  @override
  Future<Result<NotificationPreferences>> load() async {
    final f = loadFailure;
    return f == null ? Ok(prefs) : Err(f);
  }

  @override
  Future<Result<EmailChannel>> setGeneral(EmailChannel channel) async {
    saved.add('general:${channel.api}');
    final gate = saveGate;
    if (gate != null) await gate.future;
    final f = saveFailure;
    if (f != null) return Err(f);
    prefs = prefs.withGeneral(channel);
    return Ok(channel);
  }

  @override
  Future<Result<GroupNotificationMode>> setGroup(String groupId, GroupNotificationMode mode) async {
    saved.add('$groupId:${mode.api}');
    final gate = saveGate;
    if (gate != null) await gate.future;
    final f = saveFailure;
    if (f != null) return Err(f);
    prefs = prefs.withGroup(groupId, mode);
    return Ok(mode);
  }
}

// ---------------------------------------------------------------------------
// Sorties de l'application
// ---------------------------------------------------------------------------

class FakeExternalActions implements ExternalActions {
  final List<String> openedLinks = [];
  final List<({String fileName, String content})> sharedFiles = [];
  bool openResult = true;
  CalendarShareOutcome shareOutcome = CalendarShareOutcome.shared;

  @override
  Future<bool> openWebLink(String url) async {
    openedLinks.add(url);
    return openResult;
  }

  @override
  Future<CalendarShareOutcome> shareCalendar({required String fileName, required String content}) async {
    sharedFiles.add((fileName: fileName, content: content));
    return shareOutcome;
  }
}
