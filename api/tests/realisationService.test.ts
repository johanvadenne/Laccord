import { describe, expect, it } from "vitest";
import { createRealisationService } from "../src/domain/realisationService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryRealisationRepo } from "./support/memoryRealisationRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

const NOW = new Date("2026-01-01T10:00:00Z");

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const sujetRepo = new MemorySujetRepo();
  const realisationRepo = new MemoryRealisationRepo();
  const service = createRealisationService({ groupRepo, sujetRepo, realisationRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "modo1", groupId: group.id, role: "MODERATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "resp1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member2", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "suspendu1", groupId: group.id, role: "MEMBRE", status: "SUSPENDU" });

  const sujet = await sujetRepo.createSujet({
    projectId: "proj1",
    groupId: group.id,
    title: "Installer une aire de jeux",
    description: "Faut-il installer une aire de jeux ?",
    authorUserId: "admin1",
    status: "VALIDE",
  });

  return { groupRepo, sujetRepo, realisationRepo, service, sujet, group };
}

async function setupWithAcceptedResponsable() {
  const ctx = await setup();
  const designated = await ctx.service.designateResponsable({ sujetId: ctx.sujet.id, requestingUserId: "admin1", userId: "resp1", now: NOW });
  if (!designated.ok) throw new Error("setup failed");
  const accepted = await ctx.service.respondToResponsable({ responsableId: designated.value.id, requestingUserId: "resp1", accept: true, now: NOW });
  if (!accepted.ok) throw new Error("setup failed");
  return { ...ctx, responsableId: designated.value.id };
}

describe("realisationService.designateResponsable (§12)", () => {
  it("refuses a non-administrator", async () => {
    const { service, sujet } = await setup();
    const result = await service.designateResponsable({ sujetId: sujet.id, requestingUserId: "modo1", userId: "resp1", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("refuses when the sujet isn't Validé (or already in Réalisation)", async () => {
    const { service, sujetRepo, group } = await setup();
    const other = await sujetRepo.createSujet({ projectId: "p", groupId: group.id, title: "T", description: "D", authorUserId: "admin1", status: "DEBAT" });
    const result = await service.designateResponsable({ sujetId: other.id, requestingUserId: "admin1", userId: "resp1", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("WRONG_STATUS");
  });

  it("designates a responsable with status Proposé", async () => {
    const { service, sujet } = await setup();
    const result = await service.designateResponsable({ sujetId: sujet.id, requestingUserId: "admin1", userId: "resp1", now: NOW });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.statut).toBe("PROPOSE");
  });

  it("refuses designating the same person twice (unicité)", async () => {
    const { service, sujet } = await setup();
    await service.designateResponsable({ sujetId: sujet.id, requestingUserId: "admin1", userId: "resp1", now: NOW });
    const second = await service.designateResponsable({ sujetId: sujet.id, requestingUserId: "admin1", userId: "resp1", now: NOW });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ALREADY_DESIGNATED");
  });
});

describe("realisationService.respondToResponsable — seul le responsable désigné répond", () => {
  it("refuses anyone else, including an administrator, from accepting on their behalf", async () => {
    const { service, sujet } = await setup();
    const designated = await service.designateResponsable({ sujetId: sujet.id, requestingUserId: "admin1", userId: "resp1", now: NOW });
    if (!designated.ok) throw new Error("setup failed");
    const result = await service.respondToResponsable({ responsableId: designated.value.id, requestingUserId: "admin1", accept: true, now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("refuses a suspended designated user (R-01/02 guard even for the designated person)", async () => {
    const { service, sujet, groupRepo, group } = await setup();
    await groupRepo.createMembership({ userId: "futur-suspendu", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
    const designated = await service.designateResponsable({ sujetId: sujet.id, requestingUserId: "admin1", userId: "futur-suspendu", now: NOW });
    if (!designated.ok) throw new Error("setup failed");
    await groupRepo.updateMembershipStatus((await groupRepo.findMembership("futur-suspendu", group.id, NOW))!.id, "SUSPENDU");
    const result = await service.respondToResponsable({ responsableId: designated.value.id, requestingUserId: "futur-suspendu", accept: true, now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("accepting moves the sujet from Validé to Réalisation", async () => {
    const { sujetRepo, sujet } = await setupWithAcceptedResponsable();
    const updated = await sujetRepo.findSujetById(sujet.id);
    expect(updated?.status).toBe("REALISATION");
  });

  it("refusing leaves the sujet Validé, visible as Refusé for the admin to designate someone else", async () => {
    const { service, sujetRepo, sujet } = await setup();
    const designated = await service.designateResponsable({ sujetId: sujet.id, requestingUserId: "admin1", userId: "resp1", now: NOW });
    if (!designated.ok) throw new Error("setup failed");
    const refused = await service.respondToResponsable({ responsableId: designated.value.id, requestingUserId: "resp1", accept: false, now: NOW });
    expect(refused.ok).toBe(true);
    if (refused.ok) expect(refused.value.statut).toBe("REFUSE");
    const updated = await sujetRepo.findSujetById(sujet.id);
    expect(updated?.status).toBe("VALIDE");
    const other = await service.designateResponsable({ sujetId: sujet.id, requestingUserId: "admin1", userId: "member1", now: NOW });
    expect(other.ok).toBe(true);
  });

  it("refuses a second response to the same designation (concurrency guard)", async () => {
    const { service, responsableId } = await setupWithAcceptedResponsable();
    const second = await service.respondToResponsable({ responsableId, requestingUserId: "resp1", accept: false, now: NOW });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ALREADY_RESPONDED");
  });
});

describe("realisationService.createTache — Simple/Lieu/Bénévoles (R-100/101)", () => {
  it("refuses a plain member who isn't a responsable, admin or modérateur", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const result = await service.createTache({ sujetId: sujet.id, requestingUserId: "member1", titre: "Acheter le matériel", type: "SIMPLE", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("refuses a suspended responsable (R-01/02 guard on a responsable-only action)", async () => {
    const { service, groupRepo, group, sujet, responsableId } = await setupWithAcceptedResponsable();
    void responsableId;
    await groupRepo.updateMembershipStatus((await groupRepo.findMembership("resp1", group.id, NOW))!.id, "SUSPENDU");
    const result = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Tâche", type: "SIMPLE", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("lets the accepted responsable create a Lieu tâche and propose a lieu once", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Trouver un lieu", type: "LIEU", now: NOW });
    expect(tache.ok).toBe(true);
    if (!tache.ok) return;
    const lieu = await service.setTacheLieu({ now: new Date(), tacheId: tache.value.id, requestingUserId: "resp1", niveau: "VILLE", lieuTexte: "Place du marché" });
    expect(lieu.ok).toBe(true);
    const second = await service.setTacheLieu({ now: new Date(), tacheId: tache.value.id, requestingUserId: "resp1", niveau: "VILLE", lieuTexte: "Autre place" });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("LIEU_ALREADY_SET");
  });

  it("refuses setTacheLieu on a non-Lieu tâche", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Simple", type: "SIMPLE", now: NOW });
    if (!tache.ok) throw new Error("setup failed");
    const result = await service.setTacheLieu({ now: new Date(), tacheId: tache.value.id, requestingUserId: "resp1", niveau: "VILLE", lieuTexte: "X" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("WRONG_TYPE");
  });

  it("allows the sujet's administrator to create a tâche even without being a designated responsable", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const result = await service.createTache({ sujetId: sujet.id, requestingUserId: "admin1", titre: "Vérifier le budget", type: "SIMPLE", now: NOW });
    expect(result.ok).toBe(true);
  });
});

describe("realisationService — 'Je peux aider' -> acceptation -> co-responsable (R-102)", () => {
  it("lets a member propose help, and the tâche's responsable accept it, making them a co-responsable", async () => {
    const { service, realisationRepo, sujet } = await setupWithAcceptedResponsable();
    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Trouver un lieu", type: "LIEU", now: NOW });
    if (!tache.ok) throw new Error("setup failed");
    const aide = await service.proposerAide({ tacheId: tache.value.id, requestingUserId: "member1", now: NOW });
    expect(aide.ok).toBe(true);
    if (!aide.ok) return;
    const accepted = await service.respondToAide({ aideId: aide.value.id, requestingUserId: "resp1", accept: true, now: NOW });
    expect(accepted.ok).toBe(true);
    if (accepted.ok) expect(accepted.value.statut).toBe("ACCEPTE");
    const responsables = await realisationRepo.listResponsablesForTache(tache.value.id);
    expect(responsables.some((r) => r.userId === "member1" && r.estCoResponsable)).toBe(true);
  });

  it("refuses an administrator (not a responsable of the tâche) from accepting the aide", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Tâche", type: "SIMPLE", now: NOW });
    if (!tache.ok) throw new Error("setup failed");
    const aide = await service.proposerAide({ tacheId: tache.value.id, requestingUserId: "member1", now: NOW });
    if (!aide.ok) throw new Error("setup failed");
    const result = await service.respondToAide({ aideId: aide.value.id, requestingUserId: "admin1", accept: true, now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("lets the newly accepted co-responsable in turn accept help on the same tâche", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Tâche", type: "SIMPLE", now: NOW });
    if (!tache.ok) throw new Error("setup failed");
    const firstAide = await service.proposerAide({ tacheId: tache.value.id, requestingUserId: "member1", now: NOW });
    if (!firstAide.ok) throw new Error("setup failed");
    await service.respondToAide({ aideId: firstAide.value.id, requestingUserId: "resp1", accept: true, now: NOW });

    const secondAide = await service.proposerAide({ tacheId: tache.value.id, requestingUserId: "member2", now: NOW });
    if (!secondAide.ok) throw new Error("setup failed");
    const result = await service.respondToAide({ aideId: secondAide.value.id, requestingUserId: "member1", accept: true, now: NOW });
    expect(result.ok).toBe(true);
  });
});

describe("realisationService — créneau Bénévoles 'Complet' (R-100 à R-102)", () => {
  it("refuses an inscription beyond the available places", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Tenir un stand", type: "BENEVOLES", now: NOW });
    if (!tache.ok) throw new Error("setup failed");
    const creneau = await service.createCreneau({ now: new Date(),
      tacheId: tache.value.id,
      requestingUserId: "resp1",
      debut: new Date("2026-02-01T09:00:00Z"),
      fin: new Date("2026-02-01T12:00:00Z"),
      placesDisponibles: 2,
    });
    if (!creneau.ok) throw new Error("setup failed");

    const first = await service.inscrireCreneau({ creneauId: creneau.value.id, requestingUserId: "member1", now: NOW });
    expect(first.ok).toBe(true);
    const second = await service.inscrireCreneau({ creneauId: creneau.value.id, requestingUserId: "member2", quantite: 2, now: NOW });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("COMPLET");

    const list = await service.listCreneaux({ now: new Date(), tacheId: tache.value.id, requestingUserId: "member1" });
    expect(list.ok).toBe(true);
    if (list.ok) {
      expect(list.value[0]?.placesRestantes).toBe(1);
      expect(list.value[0]?.complet).toBe(false);
    }
  });

  it("lets a user change their own quantité without self-blocking", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Tenir un stand", type: "BENEVOLES", now: NOW });
    if (!tache.ok) throw new Error("setup failed");
    const creneau = await service.createCreneau({ now: new Date(),
      tacheId: tache.value.id,
      requestingUserId: "resp1",
      debut: new Date("2026-02-01T09:00:00Z"),
      fin: new Date("2026-02-01T12:00:00Z"),
      placesDisponibles: 3,
    });
    if (!creneau.ok) throw new Error("setup failed");
    await service.inscrireCreneau({ creneauId: creneau.value.id, requestingUserId: "member1", quantite: 1, now: NOW });
    const changed = await service.inscrireCreneau({ creneauId: creneau.value.id, requestingUserId: "member1", quantite: 3, now: NOW });
    expect(changed.ok).toBe(true);
  });

  it("refuses creating a créneau on a non-Bénévoles tâche", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Simple", type: "SIMPLE", now: NOW });
    if (!tache.ok) throw new Error("setup failed");
    const result = await service.createCreneau({ now: new Date(), tacheId: tache.value.id, requestingUserId: "resp1", debut: NOW, fin: new Date(NOW.getTime() + 1000), placesDisponibles: 1 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("WRONG_TYPE");
  });
});

describe("realisationService.confirmerTermine — Terminé uniquement si toutes les tâches sont Fait ET confirmation explicite", () => {
  it("refuses a non-administrator", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Tâche", type: "SIMPLE", now: NOW });
    const result = await service.confirmerTermine({ now: new Date(), sujetId: sujet.id, requestingUserId: "resp1" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("refuses when no tâche exists at all", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const result = await service.confirmerTermine({ now: new Date(), sujetId: sujet.id, requestingUserId: "admin1" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NO_TACHES");
  });

  it("refuses while any tâche isn't Fait", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Tâche", type: "SIMPLE", now: NOW });
    if (!tache.ok) throw new Error("setup failed");
    const result = await service.confirmerTermine({ now: new Date(), sujetId: sujet.id, requestingUserId: "admin1" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("TACHES_NOT_ALL_FAIT");
  });

  it("getTacheDetail aggregates lieu, responsables, aides and nouvelles for the tâche detail page", async () => {
    const { service, sujet } = await setupWithAcceptedResponsable();
    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Trouver un lieu", type: "LIEU", now: NOW });
    if (!tache.ok) throw new Error("setup failed");
    await service.setTacheLieu({ now: new Date(), tacheId: tache.value.id, requestingUserId: "resp1", niveau: "VILLE", lieuTexte: "Place du marché" });
    await service.addNouvelle({ tacheId: tache.value.id, requestingUserId: "resp1", texte: "On avance bien", now: NOW });
    const aide = await service.proposerAide({ tacheId: tache.value.id, requestingUserId: "member1", now: NOW });
    if (!aide.ok) throw new Error("setup failed");

    const detail = await service.getTacheDetail({ now: new Date(), tacheId: tache.value.id, requestingUserId: "member2" });
    expect(detail.ok).toBe(true);
    if (!detail.ok) return;
    expect(detail.value.lieu?.lieuTexte).toBe("Place du marché");
    expect(detail.value.responsables.some((r) => r.userId === "resp1")).toBe(true);
    expect(detail.value.aides).toHaveLength(1);
    expect(detail.value.nouvelles).toHaveLength(1);
    expect(detail.value.isResponsable).toBe(false);
  });
});

describe("realisationService.confirmerTermine — Terminé uniquement si toutes les tâches sont Fait ET confirmation explicite (bis)", () => {
  it("confirms Terminé once every tâche is Fait and the administrator confirms", async () => {
    const { service, sujetRepo, sujet } = await setupWithAcceptedResponsable();
    const tache1 = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Tâche 1", type: "SIMPLE", now: NOW });
    const tache2 = await service.createTache({ sujetId: sujet.id, requestingUserId: "resp1", titre: "Tâche 2", type: "SIMPLE", now: NOW });
    if (!tache1.ok || !tache2.ok) throw new Error("setup failed");
    await service.updateTacheStatut({ now: new Date(), tacheId: tache1.value.id, requestingUserId: "resp1", statut: "FAIT" });
    await service.updateTacheStatut({ now: new Date(), tacheId: tache2.value.id, requestingUserId: "admin1", statut: "FAIT" });
    const result = await service.confirmerTermine({ now: new Date(), sujetId: sujet.id, requestingUserId: "admin1" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("TERMINE");
    const sujetUpdated = await sujetRepo.findSujetById(sujet.id);
    expect(sujetUpdated?.status).toBe("TERMINE");
  });
});
