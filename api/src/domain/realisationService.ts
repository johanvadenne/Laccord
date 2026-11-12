import type { HomeInvalidator } from "./homeInvalidation";
import type { NotificationService } from "./notificationService";
import {
  isActiveAdminOrModerator,
  isActiveAdministrator,
  isActiveMember,
  isSujetReadOnly,
  PROJECT_CLOSED_MESSAGE,
} from "./permissions";
import { allTachesFait, canAcceptInscription } from "./realisationLifecycle";
import type { GroupRepository, RealisationRepository, SujetRepository } from "./repositories";
import {
  fail,
  ok,
  type Responsable,
  type Result,
  type Sujet,
  type Tache,
  type TacheAide,
  type TacheBenevolesCreneau,
  type TacheBenevolesInscription,
  type TacheLieu,
  type TacheLieuNiveau,
  type TacheNouvelle,
  type TacheStatut,
  type TacheType,
} from "./types";

export type RealisationError =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "WRONG_STATUS"
  | "INVALID_INPUT"
  | "ALREADY_RESPONDED"
  | "ALREADY_DESIGNATED"
  | "LIEU_ALREADY_SET"
  | "WRONG_TYPE"
  | "COMPLET"
  | "TACHES_NOT_ALL_FAIT"
  | "NO_TACHES"
  /** Tranche 8 (R-320) : le projet du sujet est clos, donc en lecture seule. */
  | "PROJECT_CLOSED";

const TACHE_STATUTS: TacheStatut[] = ["A_FAIRE", "EN_COURS", "FAIT"];

/** Sujet dont la réalisation a pu démarrer : Validé (pas encore de responsable accepté) ou déjà en Réalisation. */
function isRealisable(sujet: Sujet): boolean {
  return sujet.status === "VALIDE" || sujet.status === "REALISATION";
}

export interface RealisationService {
  designateResponsable(input: { sujetId: string; requestingUserId: string; userId: string; now: Date }): Promise<Result<Responsable, RealisationError>>;

  listResponsables(input: { sujetId: string; requestingUserId: string; now: Date }): Promise<Result<Responsable[], RealisationError>>;

  respondToResponsable(input: {
    responsableId: string;
    requestingUserId: string;
    accept: boolean;
    now: Date;
  }): Promise<Result<Responsable, RealisationError>>;

  createTache(input: {
    sujetId: string;
    requestingUserId: string;
    titre: string;
    type: TacheType;
    description?: string | null;
    echeance?: Date | null;
    chercheDeLAide?: boolean;
    now: Date;
  }): Promise<Result<Tache, RealisationError>>;

  listTaches(input: { sujetId: string; requestingUserId: string; now: Date }): Promise<Result<Tache[], RealisationError>>;

  updateTacheStatut(input: {
    tacheId: string;
    requestingUserId: string;
    statut: TacheStatut;
    now: Date;
  }): Promise<Result<Tache, RealisationError>>;

  setTacheLieu(input: {
    tacheId: string;
    requestingUserId: string;
    niveau: TacheLieuNiveau;
    lieuTexte: string;
    nomLieu?: string | null;
    precisions?: string | null;
    now: Date;
  }): Promise<Result<TacheLieu, RealisationError>>;

  createCreneau(input: {
    tacheId: string;
    requestingUserId: string;
    debut: Date;
    fin: Date;
    placesDisponibles: number;
    now: Date;
  }): Promise<Result<TacheBenevolesCreneau, RealisationError>>;

  listCreneaux(input: { tacheId: string; requestingUserId: string; now: Date }): Promise<Result<Array<TacheBenevolesCreneau & { placesRestantes: number; complet: boolean }>, RealisationError>>;

  inscrireCreneau(input: {
    creneauId: string;
    requestingUserId: string;
    quantite?: number;
    now: Date;
  }): Promise<Result<TacheBenevolesInscription, RealisationError>>;

  proposerAide(input: { tacheId: string; requestingUserId: string; now: Date }): Promise<Result<TacheAide, RealisationError>>;

  respondToAide(input: {
    aideId: string;
    requestingUserId: string;
    accept: boolean;
    now: Date;
  }): Promise<Result<TacheAide, RealisationError>>;

  addNouvelle(input: { tacheId: string; requestingUserId: string; texte: string; now: Date }): Promise<Result<TacheNouvelle, RealisationError>>;

  confirmerTermine(input: { sujetId: string; requestingUserId: string; now: Date }): Promise<Result<Sujet, RealisationError>>;

  /** Vue agrégée d'une tâche pour sa page de détail : lieu, aides, nouvelles, responsables (pas de round-trips multiples côté web). */
  getTacheDetail(input: {
    tacheId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<
    Result<
      {
        tache: Tache;
        lieu: TacheLieu | null;
        responsables: Array<{ userId: string; estCoResponsable: boolean }>;
        aides: TacheAide[];
        nouvelles: TacheNouvelle[];
        isResponsable: boolean;
      },
      RealisationError
    >
  >;
}

export function createRealisationService(deps: {
  groupRepo: GroupRepository;
  sujetRepo: SujetRepository;
  realisationRepo: RealisationRepository;
  /** Tranche 6 : optionnel (même raison que les autres services) — sans lui, aucune notification n'est émise. */
  notificationService?: NotificationService;
  /** Tranche 8 : optionnel — désignation et réponse changent les actions attendues du responsable. */
  homeInvalidator?: HomeInvalidator;
}): RealisationService {
  const { groupRepo, sujetRepo, realisationRepo, notificationService, homeInvalidator } = deps;

  async function requireActiveMemberForSujet(sujetId: string, requestingUserId: string, now: Date) {
    const sujet = await sujetRepo.findSujetById(sujetId);
    if (!sujet) return fail<RealisationError>("NOT_FOUND", "Sujet introuvable.");
    const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
    if (!isActiveMember(membership)) return fail<RealisationError>("FORBIDDEN", "Seul un membre actif du groupe peut participer à la réalisation.");
    return ok({ sujet, membership });
  }

  async function loadTacheAndSujet(tacheId: string) {
    const tache = await realisationRepo.findTacheById(tacheId);
    if (!tache) return fail<RealisationError>("NOT_FOUND", "Tâche introuvable.");
    const sujet = await sujetRepo.findSujetById(tache.sujetId);
    if (!sujet) return fail<RealisationError>("NOT_FOUND", "Sujet introuvable.");
    return ok({ tache, sujet });
  }

  /** R-100/101 (étendu) : responsable(s) du sujet (désignation acceptée), administrateur, ou modérateur. */
  async function canManageTachesOf(sujetId: string, requestingUserId: string, membership: Parameters<typeof isActiveAdminOrModerator>[0]): Promise<boolean> {
    if (isActiveAdminOrModerator(membership)) return true;
    const responsable = await realisationRepo.findResponsable(sujetId, requestingUserId);
    return responsable?.statut === "ACCEPTE";
  }

  return {
    async designateResponsable({ sujetId, requestingUserId, userId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      // R-01/R-02 : garde "membre actif" même pour cette action réservée à l'administrateur.
      if (!isActiveAdministrator(membership)) return fail("FORBIDDEN", "Seul un administrateur peut désigner un responsable.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (!isRealisable(sujet)) return fail("WRONG_STATUS", "Un responsable ne peut être désigné que sur un sujet Validé.");
      const targetMembership = await groupRepo.findMembership(userId, sujet.groupId, now);
      if (!isActiveMember(targetMembership)) return fail("INVALID_INPUT", "La personne désignée doit être un membre actif du groupe.");
      const existing = await realisationRepo.findResponsable(sujetId, userId);
      if (existing) return fail("ALREADY_DESIGNATED", "Cette personne a déjà été désignée (ou a déjà répondu) pour ce sujet.");
      const responsable = await realisationRepo.createResponsable({ sujetId, userId, proposedByUserId: requestingUserId, now });
      await homeInvalidator?.invalidate({ groupId: sujet.groupId, onlyUserIds: [userId] });

      // §4.2 : "Désignation comme responsable" (membre désigné, important, e-mail).
      if (notificationService) {
        await notificationService.emit({
          type: "DESIGNATION_RESPONSABLE",
          actorUserId: requestingUserId,
          recipientUserIds: [userId],
          groupId: sujet.groupId,
          sujetId,
          lienUrl: `/sujets/${sujetId}/realisation`,
          important: true,
          context: { sujetTitle: sujet.title },
          now,
        });
      }

      return ok(responsable);
    },

    async listResponsables({ sujetId, requestingUserId, now }) {
      const found = await requireActiveMemberForSujet(sujetId, requestingUserId, now);
      if (!found.ok) return found;
      return ok(await realisationRepo.listResponsablesForSujet(sujetId));
    },

    async respondToResponsable({ responsableId, requestingUserId, accept, now }) {
      const responsable = await realisationRepo.findResponsableById(responsableId);
      if (!responsable) return fail("NOT_FOUND", "Désignation introuvable.");
      if (responsable.userId !== requestingUserId) {
        return fail("FORBIDDEN", "Seul le responsable désigné peut accepter ou refuser sa désignation.");
      }
      const sujet = await sujetRepo.findSujetById(responsable.sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      // R-01/R-02 : garde "membre actif" même pour cette action réservée au responsable désigné.
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut répondre à cette désignation.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const updated = await realisationRepo.updateResponsableStatusIfCurrent(responsableId, ["PROPOSE"], accept ? "ACCEPTE" : "REFUSE", now);
      if (!updated) return fail("ALREADY_RESPONDED", "Cette désignation a déjà reçu une réponse.");
      await homeInvalidator?.invalidate({ groupId: sujet.groupId, onlyUserIds: [requestingUserId] });
      if (accept && sujet.status === "VALIDE") {
        // Premier responsable accepté : le sujet entre en Réalisation (sinon déjà fait, no-op silencieux).
        await sujetRepo.updateSujetStatusIfCurrent(sujet.id, ["VALIDE"], "REALISATION");
      }
      return ok(updated);
    },

    async createTache({ sujetId, requestingUserId, titre, type, description, echeance, chercheDeLAide, now }) {
      const found = await requireActiveMemberForSujet(sujetId, requestingUserId, now);
      if (!found.ok) return found;
      const { sujet, membership } = found.value;
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (!isRealisable(sujet)) return fail("WRONG_STATUS", "Une tâche ne peut être créée que sur un sujet Validé (R-100/101).");
      if (!(await canManageTachesOf(sujetId, requestingUserId, membership))) {
        return fail("FORBIDDEN", "Seul un responsable du sujet, un administrateur ou un modérateur peut créer une tâche.");
      }
      const trimmedTitre = titre.trim();
      if (trimmedTitre.length === 0) return fail("INVALID_INPUT", "Le titre de la tâche est obligatoire.");
      const tache = await realisationRepo.createTache({
        sujetId,
        titre: trimmedTitre,
        type,
        description: description?.trim() || null,
        echeance: echeance ?? null,
        chercheDeLAide: chercheDeLAide ?? false,
        createdByUserId: requestingUserId,
        now,
      });
      await realisationRepo.createTacheResponsable({ tacheId: tache.id, userId: requestingUserId, estCoResponsable: false, now });
      return ok(tache);
    },

    async listTaches({ sujetId, requestingUserId, now }) {
      const found = await requireActiveMemberForSujet(sujetId, requestingUserId, now);
      if (!found.ok) return found;
      return ok(await realisationRepo.listTachesForSujet(sujetId));
    },

    async updateTacheStatut({ tacheId, requestingUserId, statut, now }) {
      const loaded = await loadTacheAndSujet(tacheId);
      if (!loaded.ok) return loaded;
      const { sujet } = loaded.value;
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut changer le statut d'une tâche.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (!(await canManageTachesOf(sujet.id, requestingUserId, membership))) {
        return fail("FORBIDDEN", "Seul un responsable de la tâche ou du sujet, un administrateur ou un modérateur peut changer son statut.");
      }
      const updated = await realisationRepo.updateTacheStatutIfCurrent(tacheId, TACHE_STATUTS, statut);
      if (!updated) return fail("NOT_FOUND", "Tâche introuvable.");
      return ok(updated);
    },

    async setTacheLieu({ tacheId, requestingUserId, niveau, lieuTexte, nomLieu, precisions, now }) {
      const loaded = await loadTacheAndSujet(tacheId);
      if (!loaded.ok) return loaded;
      const { tache, sujet } = loaded.value;
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut proposer un lieu.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (!(await canManageTachesOf(sujet.id, requestingUserId, membership))) {
        return fail("FORBIDDEN", "Seul un responsable de la tâche ou du sujet, un administrateur ou un modérateur peut proposer un lieu.");
      }
      if (tache.type !== "LIEU") return fail("WRONG_TYPE", "Cette tâche n'est pas de type Lieu.");
      const existing = await realisationRepo.findTacheLieuByTacheId(tacheId);
      if (existing) return fail("LIEU_ALREADY_SET", "Une proposition de lieu existe déjà pour cette tâche (une seule autorisée).");
      const trimmed = lieuTexte.trim();
      if (trimmed.length === 0) return fail("INVALID_INPUT", "Le lieu est obligatoire.");
      return ok(
        await realisationRepo.createTacheLieu({
          tacheId,
          niveau,
          lieuTexte: trimmed,
          nomLieu: nomLieu?.trim() || null,
          precisions: precisions?.trim() || null,
        }),
      );
    },

    async createCreneau({ tacheId, requestingUserId, debut, fin, placesDisponibles, now }) {
      const loaded = await loadTacheAndSujet(tacheId);
      if (!loaded.ok) return loaded;
      const { tache, sujet } = loaded.value;
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut créer un créneau.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (!(await canManageTachesOf(sujet.id, requestingUserId, membership))) {
        return fail("FORBIDDEN", "Seul un responsable de la tâche ou du sujet, un administrateur ou un modérateur peut créer un créneau.");
      }
      if (tache.type !== "BENEVOLES") return fail("WRONG_TYPE", "Cette tâche n'est pas de type Bénévoles.");
      if (placesDisponibles <= 0) return fail("INVALID_INPUT", "Le nombre de places doit être positif.");
      if (fin.getTime() <= debut.getTime()) return fail("INVALID_INPUT", "L'heure de fin doit être après l'heure de début.");
      return ok(await realisationRepo.createCreneau({ tacheId, debut, fin, placesDisponibles }));
    },

    async listCreneaux({ tacheId, requestingUserId, now }) {
      const loaded = await loadTacheAndSujet(tacheId);
      if (!loaded.ok) return loaded;
      const { sujet } = loaded.value;
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter les créneaux.");
      const creneaux = await realisationRepo.listCreneauxForTache(tacheId);
      const withPlaces = await Promise.all(
        creneaux.map(async (c) => {
          const inscriptions = await realisationRepo.listInscriptionsForCreneau(c.id);
          const total = inscriptions.reduce((sum, i) => sum + i.quantite, 0);
          return { ...c, placesRestantes: Math.max(0, c.placesDisponibles - total), complet: total >= c.placesDisponibles };
        }),
      );
      return ok(withPlaces);
    },

    async inscrireCreneau({ creneauId, requestingUserId, quantite, now }) {
      const creneau = await realisationRepo.findCreneauById(creneauId);
      if (!creneau) return fail("NOT_FOUND", "Créneau introuvable.");
      const loaded = await loadTacheAndSujet(creneau.tacheId);
      if (!loaded.ok) return loaded;
      const { sujet } = loaded.value;
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut s'inscrire à un créneau.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const requestedQuantite = quantite ?? 1;
      if (requestedQuantite <= 0) return fail("INVALID_INPUT", "La quantité doit être positive.");
      const existing = await realisationRepo.listInscriptionsForCreneau(creneauId);
      const accepted = canAcceptInscription({
        placesDisponibles: creneau.placesDisponibles,
        existingInscriptions: existing,
        userId: requestingUserId,
        requestedQuantite,
      });
      if (!accepted) return fail("COMPLET", "Ce créneau est complet.");
      const inscription = await realisationRepo.upsertInscriptionIfRoom({ creneauId, userId: requestingUserId, quantite: requestedQuantite, now });
      // Course possible entre la vérification ci-dessus et l'écriture atomique du dépôt : si elle a perdu la course, `null` signale "Complet" malgré la vérification optimiste.
      if (!inscription) return fail("COMPLET", "Ce créneau est complet.");
      return ok(inscription);
    },

    async proposerAide({ tacheId, requestingUserId, now }) {
      const loaded = await loadTacheAndSujet(tacheId);
      if (!loaded.ok) return loaded;
      const { tache, sujet } = loaded.value;
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut proposer son aide.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const aide = await realisationRepo.createTacheAide({ tacheId, userId: requestingUserId, now });

      // §4.2 : "Je peux aider sur ma tâche" (responsables) — pas "important" dans le catalogue câblé (gan-harness/spec.md).
      if (notificationService) {
        const responsables = await realisationRepo.listResponsablesForTache(tacheId);
        const recipientUserIds = responsables.map((r) => r.userId);
        await notificationService.emit({
          type: "AIDE_PROPOSEE",
          actorUserId: requestingUserId,
          recipientUserIds,
          groupId: sujet.groupId,
          sujetId: sujet.id,
          lienUrl: `/taches/${tacheId}`,
          important: false,
          context: { tacheTitre: tache.titre },
          now,
        });
      }

      return ok(aide);
    },

    async respondToAide({ aideId, requestingUserId, accept, now }) {
      const aide = await realisationRepo.findTacheAideById(aideId);
      if (!aide) return fail("NOT_FOUND", "Proposition d'aide introuvable.");
      const loaded = await loadTacheAndSujet(aide.tacheId);
      if (!loaded.ok) return loaded;
      const { sujet } = loaded.value;
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      // R-01/R-02 : garde "membre actif" même pour cette action réservée au(x) responsable(s) de la tâche.
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut répondre à une aide proposée.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const responsables = await realisationRepo.listResponsablesForTache(aide.tacheId);
      // R-102 : seul(s) le(s) responsable(s) de la tâche (pas l'admin/modo en tant que tel) peuvent accepter/décliner une aide.
      if (!responsables.some((r) => r.userId === requestingUserId)) {
        return fail("FORBIDDEN", "Seul(s) le(s) responsable(s) de cette tâche peuvent accepter ou décliner une aide.");
      }
      const updated = await realisationRepo.respondToAideIfProposed(aideId, { statut: accept ? "ACCEPTE" : "DECLINE", now });
      if (!updated) return fail("ALREADY_RESPONDED", "Cette proposition d'aide a déjà reçu une réponse.");
      return ok(updated);
    },

    async addNouvelle({ tacheId, requestingUserId, texte, now }) {
      const loaded = await loadTacheAndSujet(tacheId);
      if (!loaded.ok) return loaded;
      const { sujet } = loaded.value;
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut publier une mise à jour.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (!(await canManageTachesOf(sujet.id, requestingUserId, membership))) {
        return fail("FORBIDDEN", "Seul un responsable de la tâche ou du sujet, un administrateur ou un modérateur peut publier une mise à jour.");
      }
      const trimmed = texte.trim();
      if (trimmed.length === 0) return fail("INVALID_INPUT", "Le texte de la mise à jour est obligatoire.");
      return ok(await realisationRepo.addNouvelle({ tacheId, authorUserId: requestingUserId, texte: trimmed, now }));
    },

    async confirmerTermine({ sujetId, requestingUserId, now }) {
      const sujet = await sujetRepo.findSujetById(sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveAdministrator(membership)) return fail("FORBIDDEN", "Seul un administrateur peut confirmer qu'un sujet est Terminé.");
      if (isSujetReadOnly(sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      if (!isRealisable(sujet)) return fail("WRONG_STATUS", "Ce sujet n'est pas en cours de réalisation.");
      const taches = await realisationRepo.listTachesForSujet(sujetId);
      if (taches.length === 0) return fail("NO_TACHES", "Aucune tâche n'a été créée pour ce sujet.");
      if (!allTachesFait(taches)) return fail("TACHES_NOT_ALL_FAIT", "Toutes les tâches doivent être au statut Fait avant de confirmer.");
      const updated = await sujetRepo.updateSujetStatusIfCurrent(sujetId, ["VALIDE", "REALISATION"], "TERMINE");
      if (!updated) return fail("WRONG_STATUS", "Ce sujet n'est plus en cours de réalisation.");
      return ok(updated);
    },

    async getTacheDetail({ tacheId, requestingUserId, now }) {
      const loaded = await loadTacheAndSujet(tacheId);
      if (!loaded.ok) return loaded;
      const { tache, sujet } = loaded.value;
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      if (!isActiveMember(membership)) return fail("FORBIDDEN", "Seul un membre actif du groupe peut consulter cette tâche.");
      const [lieu, responsables, aides, nouvelles] = await Promise.all([
        realisationRepo.findTacheLieuByTacheId(tacheId),
        realisationRepo.listResponsablesForTache(tacheId),
        realisationRepo.listAideForTache(tacheId),
        realisationRepo.listNouvellesForTache(tacheId),
      ]);
      return ok({
        tache,
        lieu,
        responsables: responsables.map((r) => ({ userId: r.userId, estCoResponsable: r.estCoResponsable })),
        aides,
        nouvelles,
        isResponsable: responsables.some((r) => r.userId === requestingUserId),
      });
    },
  };
}
