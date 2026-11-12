import { randomUUID } from "node:crypto";
import { ProjectClosedError, type VoteFinalRepository, type VoteSealOutcome, type VoteTally } from "../../src/domain/repositories";
import type { VoteFinalBallot, VoteFinalSeal, VoteFinalValeur } from "../../src/domain/types";

interface Participation {
  id: string;
  sujetId: string;
  userId: string;
  /** Choix en attente (equivalent de l'enveloppe) ; `null` apres le scellement. */
  choice: { valeur: VoteFinalValeur; commentaire: string | null } | null;
}

/**
 * Double en memoire du depot du vote final SECRET : les memes garanties que Prisma (le choix est lie a la participation tant que le
 * vote est ouvert, les bulletins n'existent qu'apres le scellement, sans cle vers la personne).
 */
export class MemoryVoteFinalRepo implements VoteFinalRepository {
  participations: Participation[] = [];
  ballots: VoteFinalBallot[] = [];
  seals: VoteFinalSeal[] = [];
  /** Avis initiaux (SujetAvis) par sujet : sert a l'evolution des avis au scellement. */
  avisBySujet: Record<string, Array<{ userId: string; valeur: "POUR" | "CONTRE" | "ABSTENTION" | string }>> = {};
  /** Simule un projet clos entre la lecture et l'ecriture (garde atomique). */
  projectClosed = false;

  async castVote(data: { sujetId: string; userId: string; valeur: VoteFinalValeur; commentaire: string | null; now: Date }): Promise<"SAVED" | "SEALED"> {
    if (this.projectClosed) throw new ProjectClosedError();
    if (this.seals.some((s) => s.sujetId === data.sujetId)) return "SEALED";
    const existing = this.participations.find((p) => p.sujetId === data.sujetId && p.userId === data.userId);
    const choice = { valeur: data.valeur, commentaire: data.commentaire };
    if (existing) existing.choice = choice;
    else this.participations.push({ id: randomUUID(), sujetId: data.sujetId, userId: data.userId, choice });
    return "SAVED";
  }

  async findOwnVote(sujetId: string, userId: string): Promise<{ valeur: VoteFinalValeur } | null> {
    const p = this.participations.find((x) => x.sujetId === sujetId && x.userId === userId);
    return p?.choice ? { valeur: p.choice.valeur } : null;
  }

  async countParticipants(sujetId: string): Promise<number> {
    const seal = this.seals.find((s) => s.sujetId === sujetId);
    return seal ? seal.participantCount : this.participations.filter((p) => p.sujetId === sujetId).length;
  }

  async sealIfDecided(sujetId: string, now: Date, decide: (tally: VoteTally) => boolean): Promise<VoteSealOutcome> {
    const existing = this.seals.find((s) => s.sujetId === sujetId);
    if (existing) return { kind: "SEALED", seal: existing, sealedNow: false };
    const open = this.participations.filter((p) => p.sujetId === sujetId && p.choice !== null);
    const tally: VoteTally = {
      pour: open.filter((p) => p.choice?.valeur === "POUR").length,
      contre: open.filter((p) => p.choice?.valeur === "CONTRE").length,
      abstention: open.filter((p) => p.choice?.valeur === "ABSTENTION").length,
    };
    if (!decide(tally)) return { kind: "OPEN", tally };
    const avis = new Map((this.avisBySujet[sujetId] ?? []).map((a) => [a.userId, a.valeur] as const));
    let qualifiedCount = 0;
    let avantPourCount = 0;
    let apresPourCount = 0;
    for (const p of open) {
      const initial = avis.get(p.userId);
      if (initial === undefined) continue;
      qualifiedCount += 1;
      if (initial === "POUR") avantPourCount += 1;
      if (p.choice?.valeur === "POUR") apresPourCount += 1;
    }
    const shuffled = [...open].sort(() => Math.random() - 0.5);
    for (const p of shuffled) {
      this.ballots.push({
        id: randomUUID(),
        sujetId,
        valeur: p.choice!.valeur,
        commentaire: p.choice!.commentaire,
        commentaireMasqueAt: null,
        commentaireMasqueMotif: null,
        commentaireMasqueByUserId: null,
      });
    }
    for (const p of open) p.choice = null;
    const seal: VoteFinalSeal = { sujetId, sealedAt: now, participantCount: open.length, ...tally, qualifiedCount, avantPourCount, apresPourCount };
    this.seals.push(seal);
    return { kind: "SEALED", seal, sealedNow: true };
  }

  /** Test : simule des votes de l'ancienne table non convertis. */
  legacyPendingSujets = new Set<string>();

  async conversionPending(sujetId: string): Promise<boolean> {
    return this.legacyPendingSujets.has(sujetId);
  }

  async findSeal(sujetId: string): Promise<VoteFinalSeal | null> {
    return this.seals.find((s) => s.sujetId === sujetId) ?? null;
  }

  async listBallots(sujetId: string): Promise<VoteFinalBallot[]> {
    return this.ballots.filter((b) => b.sujetId === sujetId);
  }

  async findBallotById(id: string): Promise<VoteFinalBallot | null> {
    return this.ballots.find((b) => b.id === id) ?? null;
  }

  async maskCommentIfNotAlready(id: string, data: { motif: string; maskedByUserId: string; now: Date }): Promise<VoteFinalBallot | null> {
    const record = this.ballots.find((b) => b.id === id);
    if (!record || record.commentaireMasqueAt !== null) return null;
    record.commentaireMasqueAt = data.now;
    record.commentaireMasqueMotif = data.motif;
    record.commentaireMasqueByUserId = data.maskedByUserId;
    return record;
  }

  async convertLegacyVotes(): Promise<{ converted: number; sealed: number; failed: number; skippedOrphans: number }> {
    return { converted: 0, sealed: 0, failed: 0, skippedOrphans: 0 };
  }
}
